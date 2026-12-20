/* Fitcalculator — journal du jour : totaux, fibres, fer et oméga-3 d'une liste d'entrées.
   Aucune dépendance au DOM ni au profil (normTxt vient de nutrition.js). La valeur d'un aliment
   (fibres, fer…) est fournie par l'appelant, qui sait où la chercher. Testé par tests/journal.test.mjs. */

/* objectif de fibres : 30 g/jour (repère Anses adulte) */
const FIBER_GOAL = 30;

/* kcal, protéines, glucides et lipides mangés (une valeur absente compte 0, jamais NaN) */
function dayTotals(entries){
  const t = { kcal:0, protein:0, carbs:0, fat:0 };
  (entries||[]).forEach(e=>{ t.kcal += +e.kcal||0; t.protein += +e.protein||0; t.carbs += +e.carbs||0; t.fat += +e.fat||0; });
  return t;
}

/* index nom d'aliment (et nom anglais) -> valeur, le premier trouvé gagne (listes par ordre de priorité).
   pick(f) renvoie la valeur, ou undefined si l'aliment n'en a pas. */
function nameIndex(lists, pick){
  const m = new Map(), add = (key, v)=>{ const k = normTxt(key||""); if(k && !m.has(k)) m.set(k, v); };
  lists.forEach(list=>(list||[]).forEach(f=>{ const v = pick(f); if(v!==undefined){ add(f.name, v); if(f.en) add(f.en, v); } }));
  return m;
}

/* fibres du jour. fiberOf(entrée) -> grammes, ou null si inconnu (compté dans na, jamais comme 0).
   Les compléments ne comptent pas. */
function dayFiber(entries, fiberOf){
  let sum = 0, na = 0;
  (entries||[]).forEach(e=>{ if(e.fromSupplement) return; const v = fiberOf(e); if(v==null) na++; else sum += v; });
  return { sum, na };
}

/* fer (mg) et oméga-3 (g) du jour. microOf(entrée) -> { fe, o3 } pour 100 g, ou rien si inconnu. */
function dayMicro(entries, microOf){
  const r = { fe:0, o3:0, feNa:0, o3Na:0 };
  (entries||[]).forEach(e=>{
    if(e.fromSupplement) return;
    const g = Number(e.grams)||0, v = g ? microOf(e) : null;
    if(v && typeof v.fe==="number") r.fe += v.fe*g/100; else r.feNa++;
    if(v && typeof v.o3==="number") r.o3 += v.o3*g/100; else r.o3Na++;
  });
  return r;
}

/* 3,4 sous 10, sinon entier ; virgule en français */
function decimalTxt(v, lang){ const r = v < 10 ? Math.round(v*10)/10 : Math.round(v); return lang==="en" ? String(r) : String(r).replace(".", ","); }
