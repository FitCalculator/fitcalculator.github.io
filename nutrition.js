/* Fitcalculator — calcul nutrition : objectifs caloriques, glucides selon les jours de séance,
   contrôle des macros d'un aliment. Aucune dépendance (ni DOM, ni profil, ni Supabase) :
   chargé avant app.js, et testé tel quel par tests/*.test.mjs. */
function normTxt(t){ return String(t||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/œ/g,"oe").replace(/[^a-z0-9%]+/g," ").trim(); }

const PHASE_FACTOR = { cut:0.82, maintien:1.0, bulk:1.10 };
const ACTIVITY_BY_FREQ = {2:1.375, 3:1.465, 4:1.55, 5:1.64};
/* dépense au repos (Mifflin-St Jeor) et dépense totale selon le nombre de séances (bornées de 2 à 5, 4 par défaut) */
function energyOf(w,h,a,gender,freq){
  const bmr = 10*w + 6.25*h - 5*a + (gender==="femme" ? -161 : 5);
  return { bmr, tdee: bmr * ACTIVITY_BY_FREQ[Math.min(5,Math.max(2,parseInt(freq)||4))] };
}
/* objectifs du jour de base. diet : "omni" (défaut), "vegetarien" ou "vegan" */
function computeGoals(w,h,a,gender,phase,freq,diet){
  const { tdee } = energyOf(w,h,a,gender,freq);
  const kcal = Math.round((tdee*(PHASE_FACTOR[phase]||0.82))/10)*10;
  const prot = Math.round(w*(phase==="bulk"?1.8:2.1)*(diet==="vegan"?1.1:1)); // protéines végétales un peu moins bien assimilées
  const fat = Math.round(w*0.9);
  const carb = Math.max(0, Math.round((kcal - prot*4 - fat*9)/4));
  return { kcal, prot, fat, carb };
}

/* ===== Glucides selon les jours de séance : plus de glucides les jours d'entraînement, même moyenne sur la semaine =====
   base : { kcal, prot, carb, fat } ; nTrain : jours de séance prévus par semaine ; train : ce jour est-il un jour de séance */
function carbShift(carbGoal, nTrain, enabled){
  const m = 7-nTrain;
  if(enabled===false || !nTrain || !m) return { up:0, down:0 };
  const up = Math.round(carbGoal*0.2/5)*5;
  return { up, down: Math.round(up*nTrain/m/5)*5 };
}
function dayGoals(base, nTrain, enabled, train){
  const g = { kcal:base.kcal, prot:base.prot, carb:base.carb, fat:base.fat, train:false, shift:0 };
  const c = carbShift(base.carb, nTrain, enabled);
  if(!c.up) return g;
  g.train = !!train;
  g.shift = g.train ? c.up : -c.down;
  g.carb = Math.max(50, base.carb + g.shift);
  g.kcal = base.kcal + (g.carb - base.carb)*4;
  return g;
}

/* kcal cohérentes avec les macros (4/4/9) : sinon on fait confiance aux macros */
function fixMacros(k, p, c, f){
  const atw = 4*p + 4*c + 9*f;
  if(atw > 20 && Math.abs(k-atw)/atw > 0.2) k = atw;
  return { k:Math.round(k), p:Math.round(p*10)/10, c:Math.round(c*10)/10, f:Math.round(f*10)/10 };
}
/* ===== Contrôle des macros d'un aliment (valeurs /100 g) — testé par tests/macro-check.test.mjs =====
   Une valeur manquante, ou des kcal qui ne collent pas avec les macros, déclenchent une correction par l'IA.
   Les fibres comptent 2 kcal/g et certaines tables les incluent dans les glucides : on accepte les deux façons.
   L'alcool (7 kcal/g) et les polyols (« sans sucres ») faussent le calcul : pas de contrôle des kcal pour eux. */
const MACRO_KEYS = ["k","p","c","f"];
const MACRO_NO_ATWATER = /\b(alcool|alcools|alcoolise|alcoolique|petillant|creme de cassis|biere|bieres|vin|vins|cidre|poire|whisky|vodka|rhum|gin|pastis|liqueur|champagne|cocktail|sake|aperitif|porto|martini|cognac|armagnac|calvados|eau de vie|sangria|kir|marsala|spritz|vermouth|mousseux|vinaigre|sans sucre|sans sucres|sugar free|edulcore|edulcorant|polyol|polyols|maltitol|erythritol|xylitol|chewing gum|beer|wine|cider|rum|brandy|liquor)\b/;
function macroIssue(f){
  if(!f) return null;
  const miss = MACRO_KEYS.filter(x=>(f.miss||[]).includes(x) || typeof f[x]!=="number" || !isFinite(f[x]) || f[x]<0);
  if(miss.length) return { type:"missing", miss };
  const k = f.k, p = f.p, c = f.c, l = f.f, fb = typeof f.fb==="number" && f.fb>0 ? f.fb : 0;
  if(k>900 || p>100 || c>100 || l>100 || p+c+l>102) return { type:"incoherent", why:"range" };
  if(MACRO_NO_ATWATER.test(normTxt(f.name))) return null;
  const hi = 4*p + 4*c + 9*l + 2*fb, lo = Math.max(4*p + 9*l, 4*p + 4*c + 9*l - 2*fb);
  if(k < lo*0.75 - 15 || k > hi*1.25 + 15) return { type:"incoherent", why:"kcal", expected:Math.round((lo+hi)/2) };
  return null;
}
/* on ne corrige ni ce que l'IA a déjà donné, ni ce que la personne a tapé elle-même */
function needsMacroFix(f){
  if(!f || (f.custom && (f.source==="ia" || f.source==="iafix" || (f.source==="user" && !f.barcode)))) return false;
  return !!macroIssue(f);
}
function macroFixPrompt(foods){
  const v = (f,x,u)=>(f.miss||[]).includes(x) || typeof f[x]!=="number" || !isFinite(f[x]) ? "?"+u : f[x]+u;
  return "Ces aliments viennent d'une base nutritionnelle mais leurs valeurs pour 100 g sont manquantes (?) ou incohérentes "+
    "(les kcal doivent valoir à peu près 4×protéines + 4×glucides + 9×lipides + 2×fibres, sauf alcool). "+
    "Pour chacun, donne les valeurs correctes pour 100 g de ce produit tel qu'il est vendu ou décrit : complète ce qui manque, "+
    "corrige ce qui est faux, garde les valeurs qui sont justes. Base-toi sur l'étiquette du produit si tu la connais, sinon sur les tables CIQUAL/USDA.\n"+
    foods.map((f,i)=>(i+1)+". "+f.name+" : "+v(f,"k"," kcal")+", protéines "+v(f,"p"," g")+", glucides "+v(f,"c"," g")+", lipides "+v(f,"f"," g")+
      (typeof f.fb==="number" ? ", fibres "+f.fb+" g" : "")).join("\n")+
    "\nRéponds UNIQUEMENT avec un JSON {\"items\":[{\"kcal\":nombre,\"protein\":nombre,\"carbs\":nombre,\"fat\":nombre}]} dans le même ordre, sans texte autour.";
}
/* réponse de l'IA pour un aliment : retenue seulement si elle est complète et cohérente */
function readMacroFix(f, a){
  if(!a) return null;
  const n = x=>typeof x==="string" ? Number(x.replace(",", ".")) : Number(x);
  const k = n(a.kcal), p = n(a.protein), c = n(a.carbs), l = n(a.fat);
  if(![k,p,c,l].every(x=>isFinite(x) && x>=0) || k>900 || (k===0 && p+c+l>0)) return null;
  const r = x=>Math.round(x*10)/10, out = { name:f.name, k:Math.round(k), p:r(p), c:r(c), f:r(l) };
  if(typeof f.fb==="number") out.fb = f.fb;
  return macroIssue(out) ? null : { k:out.k, p:out.p, c:out.c, f:out.f };
}
/* ===== fin du contrôle des macros ===== */

/* ===== Étiquette Open Food Facts et compléments scannés ===== */
/* fiche produit → valeurs pour 100 g (k, p, c, f, fb), portion en grammes, et la liste de ce qui manque */
function offLabel(pr){
  const n = (pr && pr.nutriments) || {};
  const has = x=>x!=null && x!=="" && isFinite(Number(x));
  const r1 = x=>Math.round((Number(x)||0)*10)/10;
  let k = n["energy-kcal_100g"];
  if(!has(k) && has(n["energy_100g"])) k = n["energy_100g"]/4.184;
  const miss = [[k,"k"],[n.proteins_100g,"p"],[n.carbohydrates_100g,"c"],[n.fat_100g,"f"]].filter(([x])=>!has(x)).map(([,m])=>m);
  return { k:Math.round(Number(k)||0), p:r1(n.proteins_100g), c:r1(n.carbohydrates_100g), f:r1(n.fat_100g),
    fb:has(n.fiber_100g) ? r1(n.fiber_100g) : null, serving:r1(pr && pr.serving_quantity), miss };
}
/* produit scanné → complément. type : famille reconnue d'après le nom ({id, grams}) ou null.
   grams = 0 quand la dose n'est indiquée nulle part ; doseFrom : "label", "type" (dose habituelle) ou null. */
function suppFromLabel(food, type){
  const miss = (food.miss||[]).slice();
  const per100 = { k:food.k||0, p:food.p||0, c:food.c||0, f:food.f||0 };
  const powder = !!type && type.id!=="none";
  let grams = food.serving>0 ? food.serving : 0;
  if(grams > 100 && !(type && type.id==="gainer")) grams = 0;   // poids du pot saisi à la place de la dose
  let doseFrom = grams ? "label" : null;
  // poudre protéinée dont les macros « pour 100 g » tiennent dans une seule dose : la fiche a été remplie par dose
  const sum = per100.p + per100.c + per100.f;
  const perDose = powder && grams>0 && grams<=60 && sum>=grams*0.5 && sum<=grams*1.02;
  if(perDose) for(const x of ["k","p","c","f"]) per100[x] = per100[x]*100/grams;
  if(!grams && powder){ grams = type.grams; doseFrom = "type"; }
  if(miss.length===1 && miss[0]==="k"){ per100.k = 4*per100.p + 4*per100.c + 9*per100.f; miss.pop(); }
  return { name:String(food.name||"").replace(/\s*\([^()]*\d[^()]*\)$/, ""), grams, doseFrom, per100, miss, perDose };
}
function suppDose(per100, grams){
  const g = Number(grams)>0 ? Number(grams) : 0, r1 = x=>Math.round(x*g/10)/10;
  return { k:Math.round(per100.k*g/100), p:r1(per100.p), c:r1(per100.c), f:r1(per100.f) };
}
/* même produit, même code : un UPC américain à 12 chiffres est un EAN-13 qui commence par 0. Le premier chiffre
   d'un EAN-13 est imprimé à part, à gauche des barres : s'il est oublié, le chiffre de contrôle permet de le retrouver. */
function barcodeOf(x){
  const c = String(x||"").replace(/\D/g, "");
  return c.length===12 ? (10 - c.split("").reduce((s,n,i)=>s + Number(n)*(i%2 ? 1 : 3), 0)%10)%10 + c : c.length===14 && c[0]==="0" ? c.slice(1) : c;
}
/* chiffre de contrôle juste (EAN-8, EAN-13, GTIN-14) : évite d'enregistrer un code mal tapé */
function barcodeOk(x){
  const c = barcodeOf(x);
  if(!/^(\d{8}|\d{13}|\d{14})$/.test(c)) return false;
  const d = c.split("").map(Number), key = d.pop();
  return (10 - d.reverse().reduce((s,n,i)=>s + n*(i%2 ? 1 : 3), 0)%10)%10 === key;
}
/* ce que lit la caméra → code du produit, ou "" si ce n'en est pas un. Les boîtes de pharmacie ont parfois
   un Code 128 ou un carré Data Matrix (GS1 : « 01 » puis 14 chiffres) à la place du code-barres habituel. */
function scannedCode(raw, format){
  const t = String(raw||"").replace(/^\]\w\d/, "").replace(/[\x00-\x1f()]/g, "");
  if(/ean|upc/i.test(format||"")) return barcodeOf(t);
  const gs1 = t.match(/^01(\d{14})/), c = gs1 ? gs1[1] : /^\d{13,14}$/.test(t) || (/^\d{12}$/.test(t) && barcodeOf(t)[0]==="0") ? t : "";
  return c && barcodeOk(c) ? barcodeOf(c) : "";
}
/* produit scanné → ligne de la base commune (table foods), ou null si les valeurs manquent ou sont douteuses :
   le premier envoi fixe les valeurs pour tout le monde. */
function sharedFoodRow(f){
  const barcode = barcodeOf(f && f.barcode), name = String(f && f.name || "").trim().slice(0, 80);
  if(!/^\d{8,14}$/.test(barcode) || name.length < 2 || macroIssue(f)) return null;
  const sum = f.p + f.c + f.f, fit = sum>100 ? 100/sum : 1;   // arrondis d'étiquette : la base refuse plus de 100 g pour 100 g
  const down = x=>fit<1 ? Math.floor(x*fit*10)/10 : Math.round(x*10)/10;
  return { name, name_key:(normTxt(name).slice(0, 64)+" #"+barcode).slice(0, 80), barcode, source:"scan",
    kcal:Math.round(f.k*10)/10, protein:down(f.p), carbs:down(f.c), fat:down(f.f),
    state:f.state==="cru" || f.state==="cuit" ? f.state : null,
    fiber:typeof f.fb==="number" && f.fb>=0 && f.fb<=100 ? Math.round(f.fb*10)/10 : null,
    serving:f.serving>0 && f.serving<=2000 ? Math.round(f.serving*10)/10 || null : null,
    unit:f.unit==="gelule" ? "gelule" : null,
    estimated:f.source==="iafix" };
}
