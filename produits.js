/* Fitcalculator — grande base de produits de marque (Open Food Facts), découpée en petits fichiers par début de mot.
   La base (dossier produits/) est refaite chaque semaine par scripts/base-marques.mjs : elle n'est pas dans le dépôt.
   Ici : choisir quels fichiers lire pour une recherche, les charger une seule fois, donner les produits trouvés.
   Aucune dépendance au DOM ; normTxt vient de nutrition.js, foodQueryToks de recherche-aliments.js. */
const PRODUITS_MAX = 1500;        // produits par fichier (environ 35 Ko compressés)
const PRODUITS_PROFONDEUR = 6;    // longueur maximale d'un début de mot
const PRODUITS_MORCEAUX = 12;     // morceaux au plus pour un même mot (18 000 produits)

/* début de mot le plus long de l'index qui couvre ce mot, ou null si aucun produit ne peut correspondre */
function produitsDebut(index, mot){
  if(!index[mot.slice(0,2)]) return null;
  let d = mot.slice(0,2);
  while(d.length < mot.length && index[mot.slice(0, d.length+1)]) d = mot.slice(0, d.length+1);
  // début trop fréquent, donc redécoupé : si la suite du mot n'existe pas, aucun produit ne le contient
  if(d.length < mot.length && d.length < PRODUITS_PROFONDEUR && index[d][0] > PRODUITS_MAX) return null;
  return d;
}
/* fichiers à lire pour ces mots, le plus petit ensemble qui contient toutes les réponses */
function produitsPlan(index, mots){
  mots = mots.filter(m=>m.length > 1);
  if(!mots.length) return [];
  const debuts = mots.map(m=>produitsDebut(index, m));
  if(debuts.includes(null)) return [];
  if(new Set(debuts).size===1 && mots.length===1) return [debuts[0]+"-0"];   // un seul mot : les plus scannés suffisent
  const entier = d=>index[d][1]*PRODUITS_MAX >= index[d][0];
  // le mot le plus rare dont tous les produits sont lisibles ; sinon le plus rare, avec ses produits les plus scannés
  const d = debuts.sort((a,b)=>(entier(b)-entier(a)) || index[a][0]-index[b][0])[0];
  return Array.from({ length:index[d][1] }, (_,i)=>d+"-"+i);
}
/* serving : poids d'une portion (g) ; piece : { u, g } = unité nommée sur l'étiquette (« tranche », « carre », « pot »…,
   ou « piece » pour un biscuit, une galette…) et son poids en grammes. Absents quand l'étiquette ne les donne pas. */
function produitDe([n,b,k,p,c,f,fb,x,s,u,g]){
  const o = { name: b ? n+" – "+b : n, k, p, c, f, fb, off:1, brand:normTxt(b), hay:" "+normTxt(n+" "+(b||"")+" "+(x||"")) };
  if(s) o.serving = s;
  if(u==="gelule"){ o.unit = "gelule"; o.serving = g; }   // complément : dose en nombre de gélules
  else if(u && g) o.piece = { u, g };
  if(k==null){ o.miss = ["k","p","c","f"]; o.k = o.p = o.c = o.f = 0; }   // complément dont la fiche n'a pas de valeurs
  return o;
}
/* lire(chemin) → Promise(JSON), rejetée si le fichier manque. onAjout(produits) : appelé quand de nouveaux produits arrivent.
   secours() → Promise(lignes) : ancienne base d'un seul bloc, si l'index est introuvable. */
function makeProduits(lire, onAjout, secours){
  let index = null, date = "", bloc = null, pIndex = null;
  const morceaux = new Map(), encours = new Map(), connus = new Set();
  function ajouter(liste){
    const neufs = liste.filter(f=>{ const k = normTxt(f.name); if(connus.has(k)) return false; connus.add(k); return true; });
    if(neufs.length) onAjout(neufs);
  }
  function chargerIndex(){
    if(!pIndex) pIndex = lire("index.json").then(d=>{ index = d.debuts; date = d.date; })
      .catch(()=>secours().then(l=>{ bloc = l.map(produitDe); ajouter(bloc); }))
      .catch(()=>{ pIndex = null; });   // hors ligne : on réessaiera à la prochaine recherche
    return pIndex;
  }
  function charger(nom){
    if(morceaux.has(nom)) return Promise.resolve();
    if(!encours.has(nom)) encours.set(nom, lire(nom+".json?d="+date).then(l=>{ const p = l.map(produitDe); morceaux.set(nom, p); ajouter(p); })
      .catch(()=>{}).finally(()=>encours.delete(nom)));
    return encours.get(nom);
  }
  const plan = q=>produitsPlan(index, foodQueryToks(q));
  return {
    /* tout ce qu'il faut pour cette recherche est-il chargé ? */
    pret(q){ return !!bloc || (!!index && plan(q).every(n=>morceaux.has(n))); },
    async preparer(q){ await chargerIndex(); if(index) await Promise.all(plan(q).map(charger)); },
    /* produits chargés à examiner pour cette recherche, les plus scannés d'abord */
    liste(q){ return bloc || (index ? plan(q).flatMap(n=>morceaux.get(n)||[]) : []); }
  };
}
