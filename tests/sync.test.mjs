// File hors ligne (sync.js) : makeDb est branché sur un faux Supabase en mémoire, avec un faux réseau.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const code = readFileSync(fileURLToPath(new URL("../sync.js", import.meta.url)), "utf8");
const tick = () => new Promise((r) => setTimeout(r, 5));

/* Faux Supabase : même forme de réponses que supabase-js ({ data, error }). Hors ligne, fetch échoue
   comme dans le navigateur (TypeError « Failed to fetch »). reject : le serveur refuse (ex. RLS). */
function fakeSupabase(net) {
  const rows = new Map(), calls = [];
  const call = (what, fn) => {
    calls.push(what);
    if (!net.online) return Promise.reject(new TypeError("Failed to fetch"));
    if (net.reject) return Promise.resolve({ data: null, error: { message: "new row violates row-level security policy" } });
    return Promise.resolve(fn());
  };
  const sb = {
    from: () => ({
      upsert: (row) => call("set " + row.path, () => { rows.set(row.path, row); return { data: null, error: null }; }),
      delete: () => ({ eq: (_k, path) => call("del " + path, () => { rows.delete(path); return { data: null, error: null }; }) }),
      select: () => ({
        eq: (k, v) => {
          const list = () => ({ data: [...rows.values()].filter((r) => r[k] === v).map((r) => ({ path: r.path, data: r.data })), error: null });
          const p = call("get " + v, list);
          return { then: (a, b) => p.then(a, b), maybeSingle: () => p.then((r) => ({ data: r.data ? r.data[0] || null : null, error: r.error })) };
        },
      }),
    }),
  };
  return { sb, rows, calls };
}

function setup({ online = true, storage = {} } = {}) {
  const net = { online, reject: false };
  const listeners = {};
  const ctx = vm.createContext({
    localStorage: { getItem: (k) => storage[k] ?? null, setItem: (k, v) => { storage[k] = v; } },
    navigator: { get onLine() { return net.online; } },
    window: { addEventListener: (t, f) => { (listeners[t] ||= []).push(f); }, dispatchEvent: () => true },
    CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
    setTimeout: (f, ms) => { const t = setTimeout(f, ms); t.unref?.(); return t; },
    setInterval: () => 0,
    Promise, JSON, Error, TypeError, Date, Object, String,
  });
  vm.runInContext(code, ctx);
  const { sb, rows, calls } = fakeSupabase(net);
  const db = ctx.makeDb(sb, "u1");
  const goOnline = async () => { net.online = true; (listeners.online || []).forEach((f) => f()); await tick(); };
  const queue = () => JSON.parse(storage.fc_pending_u1 || "{}");
  return { db, net, rows, calls, storage, goOnline, queue, ctx };
}

test("en ligne : l'écriture part tout de suite, la file reste vide", async () => {
  const s = setup();
  await s.db.doc("data/users/u1/profile").set({ kcal: 2200 });
  assert.equal(s.rows.get("data/users/u1/profile").data.kcal, 2200);
  assert.equal(s.rows.get("data/users/u1/profile").coll, "data/users/u1");
  assert.equal(s.rows.get("data/users/u1/profile").user_id, "u1");
  assert.deepEqual(s.queue(), {});
});

test("hors ligne : l'écriture attend dans la file, se relit, puis part au retour du réseau", async () => {
  const s = setup({ online: false });
  await s.db.doc("data/users/u1/logs/2026-12-20").set({ entries: [{ name: "Riz", kcal: 130 }] });
  assert.equal(s.rows.size, 0);
  assert.deepEqual(Object.keys(s.queue()), ["data/users/u1/logs/2026-12-20"]);
  const snap = await s.db.doc("data/users/u1/logs/2026-12-20").get();   // relue depuis la file
  assert.equal(snap.exists, true);
  assert.equal(snap.data().entries[0].name, "Riz");
  await s.goOnline();
  assert.equal(s.rows.get("data/users/u1/logs/2026-12-20").data.entries[0].kcal, 130);
  assert.deepEqual(s.queue(), {});
});

test("la file survit à la fermeture de l'app et part à l'ouverture suivante", async () => {
  const first = setup({ online: false });
  await first.db.doc("data/users/u1/weights/w").set({ "2026-12-20": 72.4 });
  const again = setup({ online: true, storage: first.storage });   // nouvelle ouverture, même appareil
  await tick();
  assert.equal(again.rows.get("data/users/u1/weights/w").data["2026-12-20"], 72.4);
  assert.deepEqual(again.queue(), {});
});

test("coupure réseau pendant l'envoi : l'écriture reste dans la file, sans erreur affichée", async () => {
  const s = setup();
  s.net.online = false;
  // navigator.onLine peut encore dire « en ligne » alors que la requête échoue : on simule ce cas
  Object.defineProperty(s.ctx.navigator, "onLine", { get: () => true });
  await s.db.doc("data/users/u1/profile").set({ kcal: 2000 });
  assert.deepEqual(Object.keys(s.queue()), ["data/users/u1/profile"]);
});

test("refus du serveur (pas un problème de réseau) : erreur renvoyée, rien ne reste coincé dans la file", async () => {
  const s = setup();
  s.net.reject = true;
  await assert.rejects(s.db.doc("data/users/u1/profile").set({ kcal: 1 }), /row-level security/);
  assert.deepEqual(s.queue(), {});
});

test("suppression hors ligne : le document disparaît tout de suite des listes", async () => {
  const s = setup();
  await s.db.doc("data/users/u1/seances/a").set({ title: "Push", date: "2026-12-19" });
  await s.db.doc("data/users/u1/seances/b").set({ title: "Pull", date: "2026-12-20" });
  s.net.online = false;
  await s.db.doc("data/users/u1/seances/a").delete();
  s.net.online = true;                                   // relecture : la file passe d'abord
  const res = await s.db.collection("data/users/u1/seances").orderBy("date", "desc").get();
  assert.deepEqual(res.docs.map((d) => d.id), ["b"]);
  assert.equal(s.rows.has("data/users/u1/seances/a"), false);
});

test("listes : filtre, tri et limite", async () => {
  const s = setup();
  for (const [id, d] of [["a", "2026-12-18"], ["b", "2026-12-20"], ["c", "2026-12-19"]])
    await s.db.doc("data/users/u1/seances/" + id).set({ date: d });
  const res = await s.db.collection("data/users/u1/seances").where("date", ">=", "2026-12-19").orderBy("date", "desc").limit(1).get();
  assert.deepEqual(res.docs.map((d) => d.id), ["b"]);
  assert.equal(res.size, 1);
});

test("une écriture plus récente faite pendant l'envoi de la file n'est pas perdue", async () => {
  const s = setup({ online: false });
  await s.db.doc("data/users/u1/profile").set({ v: 1 });
  s.net.online = true;
  const flushing = s.goOnline();                                  // la file part (v: 1)…
  await s.db.doc("data/users/u1/profile").set({ v: 2 });          // …pendant qu'une nouvelle valeur arrive
  await flushing; await tick();
  assert.equal(s.rows.get("data/users/u1/profile").data.v, 2);
  assert.deepEqual(s.queue(), {});
});
