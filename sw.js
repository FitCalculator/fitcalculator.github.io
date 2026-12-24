/* Fitcalculator — fonctionnement hors ligne : l'app et ses scripts sont gardés en cache.
   Les données (Supabase) ne passent jamais par ce cache : la file d'attente d'auth.js s'en charge. */
const CACHE = "fitcalc-v119";
const SHELL = ["./", "index.html", "design.css?v=119", "config.js", "sync.js?v=119", "erreurs.js?v=119", "auth.js?v=119", "data/i18n-en.js?v=119", "data/foods.js?v=119", "data/exercises.js?v=119", "data/exercise-figures.js?v=119", "nutrition.js?v=119", "journal.js?v=119", "semaine.js?v=119", "recherche-aliments.js?v=119", "repas-ecrit.js?v=119", "portions.js?v=119", "produits.js?v=119", "coach-repas.js?v=119", "app.js?v=119",
  "manifest.webmanifest", "ciqual.json", "icon-192.png", "icon-512.png",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if(req.method !== "GET") return;
  const url = new URL(req.url);
  const same = url.origin === self.location.origin;
  if(!same && url.hostname !== "cdn.jsdelivr.net") return;   // Supabase, Open Food Facts… : toujours en direct
  if(req.mode === "navigate" || (same && /\.(html|js|webmanifest)$|\/$|\/produits\/(complements\/)?index\.json$/.test(url.pathname))){
    // réseau d'abord (pour avoir la dernière version), cache si hors ligne
    e.respondWith(fetch(req).then(res => { const cp = res.clone(); caches.open(CACHE).then(c => c.put(req, cp)); return res; })
      .catch(() => caches.match(req).then(r => r || caches.match("index.html"))));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if(res.ok || res.type === "opaque"){ const cp = res.clone(); caches.open(CACHE).then(c => c.put(req, cp)); }
    return res;
  })));
});
self.addEventListener("push", e => {
  let d = {};
  try{ d = e.data ? e.data.json() : {}; }catch(_){ d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Fitcalculator", { body: d.body || "", tag: d.tag || "fc", icon: "icon-192.png", badge: "icon-192.png", data: { url: "./" } }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => {
    for(const c of cs){ if("focus" in c) return c.focus(); }
    return self.clients.openWindow("./");
  }));
});
