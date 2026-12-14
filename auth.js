/* Fitcalculator — écran de connexion Supabase + stockage des données par compte.
   L'app (src/app.html) a été écrite pour l'API window.claude (db/user/sample) :
   ce fichier fournit la même API, branchée sur Supabase, puis lance l'app une fois connecté. */
(function(){
  const cfg = window.FC_CONFIG || {};
  const $ = id => document.getElementById(id);

  if(!window.supabase || !cfg.supabaseUrl){
    document.body.innerHTML = '<p style="padding:40px;font-family:sans-serif;color:#fff">Impossible de charger Supabase. Vérifie ta connexion internet puis recharge.</p>';
    return;
  }
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  window.fcSupabase = sb;

  /* ---------- API « db » façon documents/collections, stockée dans la table user_docs ---------- */
  function makeDb(uid){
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

  /* ---------- écran de connexion ---------- */
  let mode = "login"; // login | signup | forgot | recover
  const EN = (()=>{ try{ const l = localStorage.getItem("fc_lang"); if(l==="fr" || l==="en") return l==="en"; }catch(e){} return !/^fr\b/i.test(navigator.language||""); })();
  const L = (fr, en) => EN ? en : fr;
  const TXT = EN ? {
    login:   { title: "Sign in",          sub: "Get back to your tracking, meals and workouts.", btn: "Sign in" },
    signup:  { title: "Create an account", sub: "Your data will be tied to this account and available on all your devices.", btn: "Create my account" },
    forgot:  { title: "Forgot password",  sub: "We'll email you a link to choose a new one.", btn: "Send the link" },
    recover: { title: "New password",     sub: "Choose your new password.", btn: "Save" }
  } : {
    login:   { title: "Connexion",          sub: "Retrouve ton suivi, tes repas et tes séances.", btn: "Se connecter" },
    signup:  { title: "Créer un compte",    sub: "Tes données seront liées à ce compte et disponibles sur tous tes appareils.", btn: "Créer mon compte" },
    forgot:  { title: "Mot de passe oublié", sub: "On t'envoie un lien par e-mail pour en choisir un nouveau.", btn: "Envoyer le lien" },
    recover: { title: "Nouveau mot de passe", sub: "Choisis ton nouveau mot de passe.", btn: "Enregistrer" }
  };
  if(EN){
    document.documentElement.lang = "en";
    const lab = (id, t) => { const el = document.querySelector('label[for="'+id+'"]'); if(el) el.textContent = t; };
    lab("auEmail", "Email"); lab("auPass", "Password"); lab("auPass2", "Confirm password");
    const fg = $("auForgot"); if(fg) fg.textContent = "Forgot password?";
  }
  document.querySelectorAll("#authScreen [data-lang]").forEach(b => {
    b.classList.toggle("on", (b.dataset.lang === "en") === EN);
    b.addEventListener("click", () => { try{ localStorage.setItem("fc_lang", b.dataset.lang); }catch(e){} location.reload(); });
  });
  function setMode(m){
    mode = m;
    const t = TXT[m];
    $("auTitle").textContent = t.title; $("auSub").textContent = t.sub; $("auBtn").textContent = t.btn;
    $("auEmailRow").style.display = m === "recover" ? "none" : "";
    $("auPassRow").style.display = m === "forgot" ? "none" : "";
    $("auPass2Row").style.display = (m === "signup" || m === "recover") ? "" : "none";
    $("auPass").autocomplete = m === "login" ? "current-password" : "new-password";
    $("auSwitch").innerHTML = m === "login"
      ? L('Pas encore de compte ? <button type="button" data-m="signup">Créer un compte</button>', 'No account yet? <button type="button" data-m="signup">Create an account</button>')
      : m === "recover" ? ""
      : L('Déjà inscrit ? <button type="button" data-m="login">Se connecter</button>', 'Already registered? <button type="button" data-m="login">Sign in</button>');
    $("auForgot").style.display = m === "login" ? "" : "none";
    msg("");
  }
  function msg(t, ok){ const m = $("auMsg"); m.textContent = t; m.className = "au-msg" + (ok ? " ok" : t ? " err" : ""); }
  function frError(e){
    const s = (e && e.message || "").toLowerCase();
    if(s.includes("invalid login")) return L("E-mail ou mot de passe incorrect.", "Wrong email or password.");
    if(s.includes("email not confirmed")) return L("Confirme d'abord ton adresse : clique sur le lien reçu par e-mail.", "Confirm your address first: click the link you received by email.");
    if(s.includes("already registered") || s.includes("already been registered")) return L("Un compte existe déjà avec cet e-mail. Connecte-toi.", "An account already exists with this email. Sign in.");
    if(s.includes("password should be") || s.includes("at least")) return L("Mot de passe trop court (6 caractères minimum).", "Password too short (6 characters minimum).");
    if(s.includes("rate limit") || s.includes("too many")) return L("Trop de tentatives. Réessaie dans quelques minutes.", "Too many attempts. Try again in a few minutes.");
    if(s.includes("valid email") || s.includes("invalid email")) return L("Adresse e-mail invalide.", "Invalid email address.");
    if(s.includes("fetch") || s.includes("network")) return L("Pas de connexion internet.", "No internet connection.");
    return L("Erreur : ", "Error: ") + (e && e.message || L("inconnue", "unknown"));
  }
  async function submit(ev){
    ev.preventDefault();
    const email = $("auEmail").value.trim(), pass = $("auPass").value, pass2 = $("auPass2").value;
    if((mode === "signup" || mode === "recover") && pass !== pass2){ msg(L("Les deux mots de passe ne correspondent pas.", "The two passwords don't match.")); return; }
    const btn = $("auBtn"); btn.disabled = true; const old = btn.textContent; btn.textContent = "…";
    try{
      if(mode === "login"){
        const r = await sb.auth.signInWithPassword({ email, password: pass }); if(r.error) throw r.error;
      } else if(mode === "signup"){
        const r = await sb.auth.signUp({ email, password: pass, options: { emailRedirectTo: location.origin + location.pathname } });
        if(r.error) throw r.error;
        if(!r.data.session){ setMode("login"); $("auEmail").value = email; msg(L("Compte créé. Ouvre l'e-mail de confirmation, clique sur le lien, puis connecte-toi ici.", "Account created. Open the confirmation email, click the link, then sign in here."), true); }
      } else if(mode === "forgot"){
        const r = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }); if(r.error) throw r.error;
        msg(L("Si un compte existe pour cette adresse, un e-mail vient d'être envoyé.", "If an account exists for this address, an email has just been sent."), true);
      } else if(mode === "recover"){
        const r = await sb.auth.updateUser({ password: pass }); if(r.error) throw r.error;
        msg("Mot de passe modifié.", true); recovering = false; const s = await sb.auth.getSession(); if(s.data.session) start(s.data.session);
      }
    }catch(e){ msg(frError(e)); }
    btn.disabled = false; if(btn.textContent === "…") btn.textContent = old;
  }

  /* ---------- capture des erreurs (envoyées une fois connecté) ---------- */
  const reportQueue = []; let reported = 0; const seenErr = new Set();
  function report(message, stack){
    try{
      message = String(message || "Erreur inconnue").slice(0, 1500);
      if(/ResizeObserver loop|^Script error\.?$|chrome-extension|moz-extension|safari-extension/i.test(message + " " + (stack || ""))) return;
      const k = message + "|" + String(stack || "").slice(0, 160);
      if(seenErr.has(k) || ++reported > 8) return;
      seenErr.add(k);
      const m = document.documentElement.innerHTML.match(/>v(\d+)</);
      const rec = { message, stack: String(stack || "").slice(0, 6000), url: location.pathname + location.hash, ua: navigator.userAgent.slice(0, 300), version: m ? m[1] : null };
      if(window.fcReportError) window.fcReportError(rec); else reportQueue.push(rec);
    }catch(e){}
  }
  window.addEventListener("error", e => { if(e && e.message) report(e.message + (e.lineno ? " (ligne " + e.lineno + ")" : ""), e.error && e.error.stack); });
  window.addEventListener("unhandledrejection", e => { const r = e && e.reason; if(r && /fetch|network|load failed/i.test(String(r.message || r))) return; report("Promesse rejetée : " + (r && r.message || r), r && r.stack); });
  window.fcReport = report; // utilisable par l'app : window.fcReport("message", stack)

  /* ---------- lancement de l'app une fois connecté ---------- */
  let started = false, recovering = false;
  function start(session){
    if(started || recovering) return;
    started = true;
    const uid = session.user.id, email = session.user.email || "";
    window.__fcUid = uid;
    const db = makeDb(uid);
    // IA : fonction serveur « ai » (Mistral) ; la clé reste côté Supabase, le jeton de session sert d'identification
    const sample = { json: async (prompt) => {
      const { data, error } = await sb.functions.invoke("ai", { body: { prompt: String(prompt) } });
      if(error){
        let code = "ai_error";
        try{ const b = await error.context.json(); if(b && b.error) code = b.error; }catch(e){}
        const err = new Error(code); err.code = code; throw err;
      }
      return data && data.data;
    } };
    window.claude = { use: async n => n === "db" ? db : n === "user" ? { id: async () => uid, email: async () => email } : n === "sample" ? sample : null };
    // base commune d'aliments (table foods) : lue par tous les comptes, enrichie par les produits scannés
    window.fcShared = {
      list: async () => {
        const r = await sb.from("foods").select("name,kcal,protein,carbs,fat,state,source,barcode").order("name").limit(10000);
        if(r.error) throw r.error; return r.data || [];
      },
      // seuls les produits scannés (code-barres) rejoignent la base commune ; les saisies manuelles restent dans le compte
      add: async f => {
        const code = String(f.barcode || "").replace(/\D/g, "");
        if(code.length < 8 || code.length > 14) return;
        const r = await sb.from("foods").upsert({
          name: String(f.name).slice(0, 80), name_key: (String(f.key).slice(0, 64) + " #" + code).slice(0, 80),
          kcal: f.k, protein: f.p || 0, carbs: f.c || 0, fat: f.f || 0,
          state: f.state === "cru" || f.state === "cuit" ? f.state : null,
          source: "scan", barcode: code, created_by: uid
        }, { onConflict: "barcode", ignoreDuplicates: true });
        if(r.error) throw r.error;
      }
    };
    // utilisé par la feuille Paramètres de l'app (section Compte)
    let curEmail = email;
    sb.auth.onAuthStateChange((ev, ses) => { if(ses && ses.user && ses.user.email) curEmail = ses.user.email; });
    const back = location.origin + location.pathname;
    window.fcAccount = {
      get email(){ return curEmail; },
      changePassword: async pw => { const r = await sb.auth.updateUser({ password: pw }); if(r.error) throw new Error(frError(r.error)); },
      changeEmail: async mail => { const r = await sb.auth.updateUser({ email: mail }, { emailRedirectTo: back }); if(r.error) throw new Error(frError(r.error)); },
      sendReset: async () => { const r = await sb.auth.resetPasswordForEmail(curEmail, { redirectTo: back }); if(r.error) throw new Error(frError(r.error)); },
      logout: async () => { await sb.auth.signOut(); location.reload(); },
      exportAll: async () => {
        const r = await sb.from("user_docs").select("path,data,updated_at").order("path").limit(20000);
        if(r.error) throw new Error(r.error.message);
        return r.data || [];
      },
      listErrors: async () => {
        const a = await sb.from("app_admins").select("user_id").eq("user_id", uid).maybeSingle();
        if(a.error || !a.data) return null;          // pas administrateur : section masquée
        const r = await sb.from("app_errors").select("message,version,ua,created_at").order("created_at", { ascending: false }).limit(15);
        if(r.error) throw new Error(r.error.message);
        return r.data || [];
      },
      deleteAccount: async () => {
        const r = await sb.rpc("delete_my_account");
        if(r.error) throw new Error(r.error.message);
        try{ Object.keys(localStorage).filter(k => k.includes(uid)).forEach(k => localStorage.removeItem(k)); }catch(e){}
        try{ await sb.auth.signOut({ scope: "local" }); }catch(e){}
        location.reload();
      }
    };
    /* ----- notifications même app fermée (Web Push, envoyées par la fonction Supabase send-reminders) ----- */
    const VAPID_PUB = "BO9cUyQuEJs1rv4FLs2z2KPAfAMb92ERc-OmCQZGL69WEftQSe5dFBCnq5OcF7DtQwO1QyGSpRUxnBreweXXPFM";
    const u8 = b64 => { const p = "=".repeat((4 - b64.length % 4) % 4); const raw = atob((b64 + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, c => c.charCodeAt(0)); };
    window.fcPush = {
      supported: () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
      subscribe: async () => {
        const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, rj) => setTimeout(() => rj(new Error("service worker indisponible")), 8000))]);
        let sub = await reg.pushManager.getSubscription();
        if(!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(VAPID_PUB) });
        const j = sub.toJSON();
        const r = await sb.from("push_subscriptions").upsert({ endpoint: j.endpoint, user_id: uid, sub: j, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Paris" });
        if(r.error) throw new Error(r.error.message);
        return true;
      },
      unsubscribe: async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = reg && await reg.pushManager.getSubscription();
        if(sub){ await sb.from("push_subscriptions").delete().eq("endpoint", sub.endpoint); await sub.unsubscribe(); }
      },
      test: async (lang) => {
        const r = await sb.functions.invoke("send-reminders", { body: { test: true, lang: lang || (EN ? "en" : "fr") } });
        if(r.error) throw new Error(r.error.message || String(r.error));
        return r.data;
      }
    };
    /* ----- suivi des erreurs : chaque plantage est enregistré (table app_errors) et l'admin est prévenu ----- */
    window.fcReportError = rec => { sb.from("app_errors").insert(Object.assign({ user_id: uid }, rec)).then(() => {}, () => {}); };
    reportQueue.splice(0).forEach(r => window.fcReportError(r));
    document.body.classList.remove("fc-locked");
    $("authScreen").remove();
    // le code de l'app est dans des fichiers à part (mis en cache) : on les lance dans l'ordre, après la connexion
    JSON.parse($("appMain").textContent).forEach(src => {
      const s = document.createElement("script");
      s.src = src; s.async = false;
      document.body.appendChild(s);
    });
  }

  if("serviceWorker" in navigator && location.protocol !== "file:"){
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  document.querySelector("#authForm").addEventListener("submit", submit);
  $("auSwitch").addEventListener("click", e => { const b = e.target.closest("[data-m]"); if(b) setMode(b.dataset.m); });
  $("auForgot").addEventListener("click", () => setMode("forgot"));
  setMode("login");

  sb.auth.onAuthStateChange((event, session) => {
    if(event === "PASSWORD_RECOVERY"){ recovering = true; document.body.classList.add("fc-locked"); setMode("recover"); return; }
    if(session && !started && !recovering) start(session);
    if(event === "SIGNED_OUT" && started) location.reload();
  });
  // hors ligne avec un jeton expiré : on ouvre quand même l'app avec le compte mémorisé (les écritures attendent le réseau)
  function offlineSession(){
    try{
      const k = Object.keys(localStorage).find(x => /^sb-.*-auth-token$/.test(x));
      const v = k && JSON.parse(localStorage.getItem(k));
      return v && v.user && v.user.id ? { user: v.user } : null;
    }catch(e){ return null; }
  }
  sb.auth.getSession().then(r => {
    if(r.data && r.data.session && !recovering) start(r.data.session);
    else if(!navigator.onLine && offlineSession()) start(offlineSession());
    else document.body.classList.add("fc-ready");
  });
})();
