/* Fitcalculator — contexte des erreurs : l'écran ouvert et les derniers gestes, ajoutés à chaque erreur
   enregistrée (table Supabase app_errors, colonne stack). Aucune donnée personnelle : on garde le nom
   technique du bouton ou du champ touché, jamais son texte ni sa valeur (ni aliment, ni poids, ni saisie).
   Utilisé par auth.js, testé par tests/erreurs.test.mjs. */
const ERR_VIEWS = { "view-today": "Aujourd'hui", "view-seances": "Séances", "view-agenda": "Progrès", "view-profil": "Profil" };

/* nom technique d'un élément : son id fixe (lettres et tirets), sinon ses attributs data- sans leur valeur, sinon sa classe */
function errTarget(el){
  const t = el && el.closest && el.closest("button,a,summary,label,input,select,textarea");
  if(!t) return null;
  if(/^[a-z][a-z-]*$/i.test(t.id || "")) return "#" + t.id;
  if(t.dataset.view) return "onglet " + (ERR_VIEWS["view-" + t.dataset.view] || "?");
  const names = t.getAttributeNames().filter(n => n.startsWith("data-"));
  if(names.length) return names.slice(0, 2).join(" ");
  return t.tagName.toLowerCase() + (t.classList.length ? "." + t.classList[0] : "");
}

/* now : horloge en ms (remplaçable dans les tests) */
function makeErrTrace(doc, now){
  now = now || Date.now;
  const born = now(), acts = [], ago = t => Math.round((now() - t) / 1000) + " s avant";
  function note(kind, el){
    const name = errTarget(el); if(!name) return;
    const what = kind + " " + name, last = acts[acts.length - 1];
    if(last && last.what === what) last.t = now(); else acts.push({ what, t: now() });
    if(acts.length > 5) acts.shift();
  }
  function screen(){
    if(doc.getElementById("authScreen")) return "Connexion";
    const v = doc.querySelector(".view.active"), sheets = [...doc.querySelectorAll(".sheet-overlay.open")].map(s => s.id);
    return (v && ERR_VIEWS[v.id] || "inconnu") + (sheets.length ? ", fenêtre " + sheets.join(" + ") : "");
  }
  return {
    note,
    context: () => "Écran : " + screen() + "\n" +
      "Derniers gestes : " + (acts.length ? acts.slice().reverse().map(a => a.what + " (" + ago(a.t) + ")").join(" ; ") : "aucun") + "\n" +
      "App ouverte depuis " + Math.round((now() - born) / 1000) + " s"
  };
}
