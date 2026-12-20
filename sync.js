/* Fitcalculator — stockage des données d'un compte (table Supabase user_docs) avec une file hors ligne :
   une écriture qui échoue faute de réseau attend dans localStorage (fc_pending_<compte>), survit à la
   fermeture de l'app et part au retour de la connexion. Utilisé par auth.js : makeDb(client Supabase, id du compte).
   Testé avec un faux Supabase par tests/sync.test.mjs. */
/* ---------- API « db » façon documents/collections, stockée dans la table user_docs ---------- */
function makeDb(sb, uid){
  const T = "user_docs";
  const collOf = p => p.split("/").slice(0, -1).join("/");
  const snapOf = row => ({ exists: !!row, id: row ? row.path.split("/").pop() : null, data: () => row ? row.data : undefined });
  const fail = e => { throw new Error(e.message || String(e)); };

  /* ----- hors ligne : les écritures qui échouent faute de réseau attendent ici, puis partent au retour de la connexion ----- */
  const QK = "fc_pending_" + uid;
  let pending = {};
  try{ pending = JSON.parse(localStorage.getItem(QK) || "{}"); }catch(e){}
  const isNet = e => !navigator.onLine || /fetch|network|load failed|timeout|offline/i.test(String(e && (e.message || e)));
  function emit(){
    const n = Object.keys(pending).length;
    try{ localStorage.setItem(QK, JSON.stringify(pending)); }catch(e){}
    window.fcSyncState = { pending: n, online: navigator.onLine };
    window.dispatchEvent(new CustomEvent("fc-sync", { detail: window.fcSyncState }));
  }
  async function rawSet(path, v){
    const r = await sb.from(T).upsert({ user_id: uid, path, coll: collOf(path), data: v, updated_at: new Date().toISOString() });
    if(r.error) fail(r.error);
  }
  async function rawDel(path){ const r = await sb.from(T).delete().eq("path", path); if(r.error) fail(r.error); }
  let flushing = null;
  function flush(){
    if(flushing) return flushing;
    if(!Object.keys(pending).length || !navigator.onLine) return Promise.resolve();
    flushing = (async () => {
      for(const path of Object.keys(pending)){
        const op = pending[path];
        try{ if(op.op === "del") await rawDel(path); else await rawSet(path, op.data); if(pending[path] === op) delete pending[path]; }
        catch(e){ if(isNet(e)) break; delete pending[path]; }
      }
      emit();
    })().finally(() => { flushing = null; });
    return flushing;
  }
  window.addEventListener("online", () => { flush(); });
  window.addEventListener("offline", emit);
  setInterval(() => { if(Object.keys(pending).length) flush(); }, 30000);
  const flushFirst = () => Promise.race([flush(), new Promise(r => setTimeout(r, 5000))]);
  async function write(path, op){
    pending[path] = op; emit();             // d'abord dans la file (survit à une fermeture de l'app)
    if(!navigator.onLine) return;
    try{ if(op.op === "del") await rawDel(path); else await rawSet(path, op.data); if(pending[path] === op){ delete pending[path]; emit(); } }
    catch(e){ if(!isNet(e)){ if(pending[path] === op){ delete pending[path]; emit(); } throw e; } }
  }
  setTimeout(() => { emit(); flush(); }, 0);

  function doc(path){
    return {
      get: async () => {
        await flushFirst();
        if(pending[path]) return snapOf(pending[path].op === "del" ? null : { path, data: pending[path].data });
        const r = await sb.from(T).select("path,data").eq("path", path).maybeSingle(); if(r.error) fail(r.error); return snapOf(r.data);
      },
      set: v => write(path, { op: "set", data: JSON.parse(JSON.stringify(v)) }),
      delete: () => write(path, { op: "del" })
    };
  }
  function collection(path){
    const filters = []; let order = null, lim = null;
    const cmp = (a, op, b) => op === "==" ? a == b : op === ">=" ? a >= b : op === "<=" ? a <= b : op === ">" ? a > b : op === "<" ? a < b : op === "!=" ? a != b : true;
    const q = {
      where: (f, op, v) => { filters.push([f, op, v]); return q; },
      orderBy: (f, dir) => { order = [f, dir === "desc" ? -1 : 1]; return q; },
      limit: n => { lim = n; return q; },
      doc: id => doc(path + "/" + id),
      get: async () => {
        await flushFirst();
        const r = await sb.from(T).select("path,data").eq("coll", path);
        if(r.error) fail(r.error);
        const byPath = {};
        (r.data || []).forEach(row => { byPath[row.path] = row; });
        Object.keys(pending).forEach(pp => { if(collOf(pp) === path){ if(pending[pp].op === "del") delete byPath[pp]; else byPath[pp] = { path: pp, data: pending[pp].data }; } });
        let rows = Object.values(byPath).filter(row => filters.every(([f, op, v]) => cmp((row.data || {})[f], op, v)));
        if(order) rows.sort((a, b) => { const x = (a.data || {})[order[0]], y = (b.data || {})[order[0]]; return (x > y ? 1 : x < y ? -1 : 0) * order[1]; });
        if(lim != null) rows = rows.slice(0, lim);
        const docs = rows.map(snapOf);
        return { docs, size: docs.length, empty: !docs.length, forEach: fn => docs.forEach(fn) };
      }
    };
    return q;
  }
  return { doc, collection };
}
