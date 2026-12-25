/* Fitcalculator — code de l'application, lancé par auth.js une fois connecté
   (après data/i18n-en.js, data/foods.js et data/exercises.js). */
/* ===== Langue : français / anglais =====
   Toute l'interface est écrite en français ; en anglais, chaque texte affiché passe par le dictionnaire
   (texte entier d'abord, puis morceaux connus). Les saisies de l'utilisateur ne sont jamais touchées. */
const LANG = (()=>{ try{ const l = localStorage.getItem("fc_lang"); if(l==="fr" || l==="en") return l; }catch(e){} return /^fr\b/i.test(navigator.language||"") ? "fr" : "en"; })();
const LOCALE = ()=> LANG==="en" ? "en-GB" : "fr-FR";
const tr = (()=>{
  if(LANG!=="en") return s=>s;
  const dict = new Map(Object.entries(I18N_EN));
  const SHORT = new Set(["bol","pot","cru","sur"]);
  const keys = [...dict.keys()].filter(k=>k.length>=4 || SHORT.has(k)).sort((a,b)=>b.length-a.length);
  const esc = x=>x.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  const L = "A-Za-zÀ-ÖØ-öø-ÿŒœ";
  const re = new RegExp("(^|[^"+L+"])("+keys.map(esc).join("|")+")(?=[^"+L+"]|$)", "g");
  return function(str){
    if(str==null) return str;
    str = String(str);
    const t = str.trim(); if(!t) return str;
    const ex = dict.get(t);
    const out = ex!=null ? str.replace(t, ex) : str.replace(re, (m, p, k)=>p + dict.get(k));
    return out.replace(/(^|[\s·(])G(\s?\d)/g, "$1C$2").replace(/(^|[\s·(])L(\s?\d)/g, "$1F$2");
  };
})();
if(LANG==="en"){
  document.documentElement.lang = "en";
  const DONE = new WeakMap(), ADONE = new WeakMap();
  const ATTRS = ["placeholder","title","aria-label","label"];
  const SKIP = /^(SCRIPT|STYLE|TEXTAREA|INPUT|SELECT)$/;
  const noTr = el=>!el || (el.closest && el.closest("[data-notr]"));
  const trText = n=>{
    const v = n.nodeValue;
    if(!v || DONE.get(n)===v || !/[A-Za-zÀ-ÿ]/.test(v)) return;
    const p = n.parentNode;
    if(!p || (p.nodeName!=="OPTION" && SKIP.test(p.nodeName)) || p.isContentEditable || noTr(p)) return;
    const o = tr(v); DONE.set(n, o); if(o!==v) n.nodeValue = o;
  };
  const trAttrs = el=>{
    if(!el.getAttribute || noTr(el)) return;
    let memo = ADONE.get(el); if(!memo){ memo = {}; ADONE.set(el, memo); }
    for(const a of ATTRS){ const v = el.getAttribute(a); if(!v || memo[a]===v) continue; const o = tr(v); memo[a] = o; if(o!==v) el.setAttribute(a, o); }
  };
  const walk = root=>{
    if(root.nodeType===3) return trText(root);
    if(root.nodeType!==1 || root.nodeName==="SCRIPT" || root.nodeName==="STYLE") return;
    trAttrs(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);
    let n; while((n = w.nextNode())){ if(n.nodeType===3) trText(n); else trAttrs(n); }
  };
  new MutationObserver(ms=>{
    for(const m of ms){
      if(m.type==="characterData") trText(m.target);
      else if(m.type==="attributes") trAttrs(m.target);
      else m.addedNodes.forEach(walk);
    }
  }).observe(document.documentElement, { subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:ATTRS });
  walk(document.body);
}
(function(){
"use strict";

/* ---------- state ---------- */
const todayKey = () => {
  const d = new Date();
  return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
};
const DKEY = todayKey();
let LOGKEY = DKEY; // jour dont le journal est affiché et modifié (aujourd'hui, ou un jour passé ouvert depuis l'agenda)

let profile = { kcalGoal:2200, protGoal:155, carbGoal:250, fatGoal:65, weight:72, height:182, age:23, gender:"homme", phase:"cut", goalsAuto:true, freq:4, programEdits:{}, exerciseRenames:{} };
let todayLog = { entries: [], steps: 0, cardio: [] };
let weights = {}; // { "YYYY-MM-DD": kg } — poids à jeun
let supplements = []; // {id,name,dose,times:[...]}
let suppTakenToday = {}; // {suppId: [time,...]}
let activeSeance = null; // {id,title,startedAt,exercises:[{name,sets:[{reps,weight}]}]}
let seanceHistory = []; // sorted desc
let deletedSeanceIds = [];
let deletedSuppIds = [];
/* écrit dans le cloud sans jamais pouvoir bloquer l'affichage (erreurs sync ou async ignorées) */
function cloudTry(fn){ if(!db || !userId) return; try{ const p = fn(); if(p && p.catch) p.catch(()=>{}); }catch(e){} } // "tombstones" : séances supprimées à ne jamais réafficher, même si le cloud n'a pas encore reçu la suppression

let db = null, user = null, userId = null, sampleFn = null;
let unsub = [];

/* poids d'une unité / portion (pour « 2 œufs », « 1 banane », ou quand aucune quantité n'est donnée) */
const FOOD_UNITS = {
  "Burger poulet frit / pané (type fast-food)":185, 
  "Crêpe nature (maison)":60, "Crêpe nature (du commerce)":40, "Crêpe au sucre (du commerce)":40, "Galette de sarrasin (nature)":70, "Gaufre (liégeoise ou bruxelloise)":50, "Mousse au chocolat (pot du commerce)":60, "Pain naan":100, "Samoussa (légumes)":50, "Falafel":17, 
  "Croque-madame":200, "Accras de morue":20, "Hot-dog":150, "Chausson aux pommes":120, "Croissant aux amandes":100, "Madeleine":25, "Éclair (chocolat ou café)":90, "Pain aux raisins":110, "Nems au porc":40, "Big Mac (McDonald's)":215, "Cheeseburger (McDonald's)":118, "Tacos M (O'Tacos)":442, 
  "Poulet rôti entier (avec peau, partie mangeable)":650, "Demi-poulet rôti (avec peau, partie mangeable)":325, "Quart de poulet rôti (cuisse avec peau)":180, "Poulet braisé entier (avec peau, partie mangeable)":600, "Demi-poulet braisé (avec peau, partie mangeable)":300, "Cuisse de poulet braisée (avec peau)":170, "Ailes de poulet (cuites, partie mangeable)":30, "Banane plantain frite (alloco)":150, "Banane plantain (cuite à l'eau)":180, "Banane plantain (crue)":250, "Poisson braisé (partie mangeable)":300, "Beignets africains (puff-puff)":25, "Injera":160, "Msemen":80, "Brick au thon":70, 
  "Poire":170, "Pêche":150, "Nectarine":150, "Abricot":45, "Prune":40, "Kiwi":75, "Clémentine":70, "Pamplemousse":250, "Citron":60, "Figue fraîche":50, "Fruit de la passion":20, "Dattes séchées":8, "Abricots secs":8, "Pruneaux":10, "Figues sèches":20, "Poivron rouge (cru)":150, "Poivron vert (cru)":150, "Oignon (cru)":100, "Ail":5, "Steak haché végétal":100, "Merguez (cuite)":50, "Saucisse de Toulouse (cuite)":100, "Jambon cru":15, "Surimi":17, "Nuggets de poulet":20, "Cordon bleu":100, "Tortilla de blé":60, "Pain pita":70, "Biscottes":9, "Galettes de riz":9, "Croissant":60, "Pain au chocolat":70, "Pancakes (maison)":50, "Yaourt 0%":125, "Yaourt aux fruits":125, "Petit-suisse":60, "Camembert":30, "Beurre":10, "Biscuits secs":8, "Cookie":30, "Pain de mie Harrys American Sandwich nature":27, "Pain de mie Harrys American Sandwich complet":27, "Pain de mie Harrys 100% mie nature":25, "Pain de mie Harrys 100% mie complet":25, "Pain de mie Harrys sans sucres ajoutés":25, "Pain de mie Harrys Beau & Bon céréales":27, "Pain de mie Harrys Extra Moelleux":25, "Pain de mie Jacquet nature":25, "Pain de mie Jacquet complet":25, "Pain de mie Jacquet céréales":25, "Pain de mie Pasquier brioché":28, "Pain de mie marque distributeur nature":25, "Pain de mie marque distributeur complet":25, "Brioche tranchée Harrys":28, "Camembert Président":30, "Babybel original":20, "Babybel light":20, "La Vache qui rit original":17, "La Vache qui rit légère":17, "Kiri":20, "Mozzarella Galbani":125, "Mozzarella Galbani light":125, "Leerdammer original":25, "Leerdammer light":25, "Fromage à raclette":30, "HiPRO nature (Danone)":160, "YoPRO nature (Yoplait)":160, "Danone Velouté nature":125,
  "Crème de riz":50, "Crème de riz Myprotein (nature)":50, "Crème de riz Myprotein (aromatisée)":50, "Crème de riz Prozis":50, "Crème de riz Eafit":50, "Crème de riz Nutrimuscle (bio)":50, "Crème de riz Bulk":50, "Crème de riz Eric Favre":50, "Crème de riz Foodspring":50,
  "Œufs durs / coque / pochés":55, "Œuf au plat (avec matière grasse)":60, "Omelette nature":165, "Œufs brouillés (avec matière grasse)":110,
  "Blanc de poulet (tranches, type jambon)":20, "Blanc de dinde (tranches, type jambon)":20, "Blanc d'œuf":33, "Banane":120, "Pomme":150, "Orange":150, "Avocat":150, "Tomate":120, "Carotte (crue)":80,
  "Yaourt nature":125, "Yaourt grec":150, "Skyr":150, "Fromage blanc 0%":100, "Compote sans sucre":100,
  "Pain blanc":40, "Pain complet":35, "Pain de mie":28, "Barre protéinée":60, "Whey (poudre)":30,
  "Steak de bœuf (cuit)":120, "Bœuf haché 5%":100, "Bœuf haché 15%":100, "Pizza (margherita)":350, "Burger (maison, simple)":250,
  "Sushi (saumon avocat)":30, "Jambon blanc":40, "Emmental":30, "Mozzarella":125, "Huile d'olive":10, "Beurre de cacahuète":15,
  "Miel":10, "Sucre":5, "Amandes":30, "Noix":30, "Chocolat noir 70%":20, "Lait demi-écrémé":250, "Lait entier":250, "Flocons d'avoine":60,
  "Muesli":50, "Frites":150, "Houmous":50, "Salade verte":50
};
/* portion par défaut si rien n'est précisé */
const DEFAULT_PORTION = { "Fromage râpé":30, "Flan pâtissier":100, "Tarte aux pommes":120, "Pad thaï":350, "Bo bun":450, "Assiette kebab (viande, frites, salade, sauce)":400, "Sauce blanche (kebab)":40, 
  "Attiéké sec (industriel, à réhydrater)":80, "Blanquette de veau":350, "Bœuf bourguignon":350, "Hachis parmentier":350, "Tartiflette":350, "Gratin dauphinois":250, "Pot-au-feu":400, "Paella":350, "Moussaka":350, "Choucroute garnie":400, "Cassoulet":350, "Tiramisu":120, "Pizza 4 fromages":250, "Quiche lorraine":150, "Chili con carne":350, 
  "Attiéké (nature)":250, "Garba (attiéké au thon frit)":450, "Thiéboudienne (tieb, riz au poisson)":450, "Thiébou yapp (riz à la viande)":450, "Riz jollof":350, "Mafé (bœuf, sauce arachide)":350, "Mafé de poulet":350, "Poulet yassa":350, "Poulet DG":400, "Kedjenou de poulet":350, "Brochettes de bœuf (suya / dibi)":150, "Sauce graine":250, "Sauce gombo":250, "Ndolé":250, "Saka-saka (pondu)":250, "Foutou banane":300, "Fufu de manioc":300, "Manioc (cuit)":250, "Igname (cuite)":250, "Gari (sec)":60, "Niébé (cuit)":200, "Bissap (jus sucré)":250, "Jus de gingembre (sucré)":250, "Couscous royal":450, "Couscous poulet":450, "Couscous agneau":450, "Couscous légumes":400, "Tajine de poulet (olives et citron)":350, "Tajine d'agneau aux pruneaux":350, "Tajine kefta aux œufs":300, "Tajine de légumes":350, "Harira":300, "Chorba":300, "Pastilla au poulet":200, "Pain marocain (khobz)":100, "Chakchouka":250, "Loubia (haricots blancs en sauce)":300, "Foul (fèves en sauce)":250, "Poulet rôti sans la peau":200, "Poulet tandoori":200, "Couscous (plat)":450, 
  "Riz blanc (cuit)":200, "Riz basmati (cuit)":200, "Riz complet (cuit)":200, "Pâtes (cuites)":220, "Pâtes complètes (cuites)":220,
  "Quinoa (cuit)":180, "Pommes de terre (cuites)":250, "Patate douce (cuite)":250, "Lentilles (cuites)":200, "Pois chiches (cuits)":150,
  "Poulet (blanc, cuit)":150, "Poulet (cuisse, cuite)":150, "Dinde (cuite)":150, "Saumon (cuit)":150, "Cabillaud (cuit)":150, "Thon (boîte, naturel)":100,
  "Brocoli (cuit)":150, "Haricots verts (cuits)":150, "Courgette (cuite)":150, "Crevettes (cuites)":120, "Porc (filet, cuit)":150 };
const MEALS = [
  {id:"breakfast", label:"Petit-déj", emoji:""},
  {id:"lunch", label:"Déjeuner", emoji:""},
  {id:"snack", label:"Collation", emoji:""},
  {id:"dinner", label:"Dîner", emoji:""}
];
function guessMeal(t){ t = t || nowTime(); return t < "10:30" ? "breakfast" : t < "15:00" ? "lunch" : t < "18:00" ? "snack" : "dinner"; }
function mealOf(e){ return e.fromSupplement ? "supp" : (e.meal || guessMeal(e.time)); }
let customFoods = []; // aliments estimés par l'IA, mémorisés pour ne plus jamais recalculer
let baseFoods = FOOD_DB; // base intégrée, remplacée par la base commune (Supabase) quand elle est disponible
let ciqualFoods = [], offFoods = [];
const CIQ_EN = new Map();
function allFoods(){ return customFoods.concat(baseFoods); } // priorité aux aliments déjà validés par l'utilisateur
function refreshFoodDatalist(){
  const seen = new Set(), opts = [];
  allFoods().forEach(f=>{ const k = f.name.toLowerCase(); if(!seen.has(k)){ seen.add(k); opts.push('<option value="'+escapeHtml(foodLabel(f))+'">'); } });
  document.getElementById("foodDataList").innerHTML = opts.join("");
}
refreshFoodDatalist();
loadCiqual();
let sharedLoaded = false;
const shareTried = new Set(); // codes déjà envoyés depuis l'ouverture de l'appli
/* règle d'or : tout produit scanné rejoint la base commune, pour que chacun le retrouve avec sa marque et ses macros.
   Une fiche Open Food Facts y va tout de suite ; une saisie à la main (typed) attend que d'autres comptes saisissent
   les mêmes valeurs (seuil : food_votes_needed, dans la base). Une estimation de l'IA ou une moyenne reste privée. */
function shareScan(f, confirm){
  const row = window.fcShared && f.barcode && !f.nog && f.source!=="iafix" ? sharedFoodRow(f) : null;
  if(!row || (!confirm && shareTried.has(row.barcode)) || baseFoods.some(b=>b.barcode===row.barcode)) return Promise.resolve(null);
  shareTried.add(row.barcode);
  const send = f.typed ? window.fcShared.submit(row, confirm)
    : window.fcShared.add(row).then(r=>{
        if(r.reason==="unverified") return window.fcShared.submit(row, false);   // pas (ou plus) la fiche d'Open Food Facts
        if(r.reason==="source" || r.reason==="network") shareTried.delete(row.barcode);
        return r;
      });
  return send.catch(e=>{
    shareTried.delete(row.barcode); // réessayé à la prochaine ouverture (shareMissingScans)
    const m = String(e && e.message || e);
    if(window.fcReport && !/fetch|network|load failed|send a request/i.test(m)) window.fcReport("Base commune : "+m+" ("+row.barcode+")");
    return null;
  });
}
/* produits scannés hors ligne, ou jamais arrivés dans la base commune */
function shareMissingScans(){ if(sharedLoaded) customFoods.forEach(f=>{ if(f.barcode) shareScan(f); }); }
function loadSharedFoods(){
  if(!window.fcShared) return;
  window.fcShared.list().then(rows=>{
    const shared = (rows||[]).map(r=>{
      const o = { name:r.name, k:+r.kcal, p:+r.protein, c:+r.carbs, f:+r.fat, state:r.state||undefined, shared:true, source:r.source };
      if(r.fiber!=null) o.fb = +r.fiber;
      if(r.corrected_at) o.corrected = true;
      if(r.barcode){ o.barcode = r.barcode; if(r.serving!=null) o.serving = +r.serving; if(r.unit) o.unit = r.unit; if(r.estimated) o.estimated = true; }
      return o;
    });
    // un produit scanné ne remplace jamais un aliment de base du même nom, et deux marques peuvent porter le même nom
    const scans = shared.filter(f=>f.barcode);
    const byKey = new Map(shared.filter(f=>!f.barcode).map(f=>[normTxt(f.name), f]));
    const ordered = FOOD_DB.map(f=>{ const k = normTxt(f.name), sh = byKey.get(k); if(sh){ byKey.delete(k); if(f.fb!=null && sh.fb==null) sh.fb = f.fb; return sh; } return f; });
    baseFoods = ordered.concat([...byKey.values()], scans);
    // valeurs corrigées après un signalement : elles remplacent aussi la copie gardée dans ce compte
    const right = new Map(scans.filter(f=>f.corrected).map(f=>[f.barcode, f]));
    if(right.size) customFoods = customFoods.map(x=>{ const f = right.get(x.barcode); return f ? Object.assign({}, x, { k:f.k, p:f.p, c:f.c, f:f.f }) : x; });
    fibIdx = null;
    refreshFoodDatalist();
    sharedLoaded = true; shareMissingScans();
  }).catch(()=>{});
}
/* ===== Fibres : objectif 30 g/jour (repère Anses adulte). Valeur par aliment retrouvée par son nom ;
   inconnue -> N/A (jamais comptée comme 0). ===== */
let fibIdx = null, fibIdxSig = "";
function fiberIndex(){
  const sig = customFoods.length+"|"+baseFoods.length+"|"+ciqualFoods.length+"|"+offFoods.length;
  if(fibIdx && sig===fibIdxSig) return fibIdx;
  fibIdx = nameIndex([customFoods, baseFoods, ciqualFoods, offFoods], f=>typeof f.fb==="number" ? f.fb : undefined); fibIdxSig = sig; return fibIdx;
}
/* Fibres des produits Open Food Facts mémorisées sur l'appareil (nom -> g/100 g, null = absent / sans fibres connues),
   pour ne pas relire la base de marques à chaque ouverture juste pour afficher les fibres du journal. */
const OFF_FIB_KEY = "fc_off_fib";
let offFibCache = {};
try{ offFibCache = JSON.parse(localStorage.getItem(OFF_FIB_KEY)||"{}") || {}; }catch(e){ offFibCache = {}; }
let offFibSaveT = 0;
function rememberOffFib(k, v){
  if(Object.keys(offFibCache).length > 3000) offFibCache = {};
  offFibCache[k] = typeof v==="number" ? v : null;
  clearTimeout(offFibSaveT);
  offFibSaveT = setTimeout(()=>{ try{ localStorage.setItem(OFF_FIB_KEY, JSON.stringify(offFibCache)); }catch(e){} }, 500);
}
function entryFiber(e){
  if(typeof e.fiber==="number") return e.fiber;
  const g = Number(e.grams)||0; if(!g) return null;
  const k = normTxt(e.name||"");
  let v = fiberIndex().get(k);
  if(v==null && k){
    if(Object.prototype.hasOwnProperty.call(offFibCache, k)) v = offFibCache[k];
    else if(offPret(e.name)) rememberOffFib(k, null);   // base de marques lue pour ce nom : vraiment inconnu, on ne la relit plus pour lui
    else if(/ – /.test(e.name||"") || ciqualFoods.length) wantOffFib(e.name); // produit de marque, ou nom absent de l'appli et de Ciqual
  } else if(v!=null && offFoods.length && !Object.prototype.hasOwnProperty.call(offFibCache, k) && offFibOf(k)!==undefined) rememberOffFib(k, v);
  return typeof v==="number" ? v*g/100 : null;
}
/* fibres d'un produit OFF par nom (undefined s'il n'est pas dans la base de marques lue) */
let offFibIdx = null;
function offFibOf(k){
  if(!offFibIdx){ offFibIdx = new Map(); offFoods.forEach(f=>{ const n = normTxt(f.name); if(!offFibIdx.has(n)) offFibIdx.set(n, f.fb); }); }
  return offFibIdx.get(k);
}
function fibNum(v){ return decimalTxt(v, LANG); }
/* ===== Fer et oméga-3 (ALA) : simples repères pour les régimes végétariens et vegan ===== */
let microIdx = null, microIdxSig = "";
function microIndex(){
  const sig = customFoods.length+"|"+baseFoods.length+"|"+ciqualFoods.length;
  if(microIdx && sig===microIdxSig) return microIdx;
  microIdx = nameIndex([customFoods, baseFoods, ciqualFoods], f=>typeof f.fe==="number" || typeof f.o3==="number" ? { fe:f.fe, o3:f.o3 } : undefined); microIdxSig = sig; return microIdx;
}
function microGoals(){ return { fe: profile.gender==="femme" ? 16 : 11, o3: Math.round(goalsFor(LOGKEY).kcal*0.01/9*10)/10 }; }
function microHtml(entries){
  if(userDiet()==="omni") return "";
  const M = dayMicro(entries, e=>microIndex().get(normTxt(e.name||""))), G = microGoals();
  const num = v=>decimalTxt(v, LANG);
  const row = (l, v, g, u, cls)=>'<div class="macro-row"><div class="lbl">'+l+'</div><div class="bar-track"><div class="bar-fill '+cls+'" style="width:'+(clamp(v/Math.max(g,0.1),0,1)*100)+'%"></div></div><div class="val">'+num(v)+'/'+num(g)+u+'</div></div>';
  const en = LANG==="en";
  let tip = "";
  if(M.fe < G.fe*0.8) tip = en ? "Idea for iron: lentils, tofu or chickpeas, with a citrus fruit or a kiwi in the same meal."
                               : "Idée pour le fer : lentilles, tofu ou pois chiches, avec un agrume ou un kiwi dans le même repas.";
  else if(M.o3 < G.o3*0.8) tip = en ? "Idea for omega-3: 1 tbsp of ground flaxseed or chia, a handful of walnuts, or rapeseed oil in your dressing."
                                    : "Idée pour les oméga-3 : 1 c. à soupe de graines de lin moulues ou de chia, une poignée de noix, ou de l'huile de colza en vinaigrette.";
  const na = Math.max(M.feNa, M.o3Na);
  return '<div class="micro-box" data-notr>'+
    '<div class="micro-h">'+(en ? "Iron and omega-3" : "Fer et oméga-3")+'</div>'+
    row(en ? "Iron" : "Fer", M.fe, G.fe, " mg", "fe-fill")+
    row(en ? "Omega-3" : "Oméga-3", M.o3, G.o3, " g", "o3-fill")+
    (tip ? '<div class="micro-tip">'+tip+'</div>' : '')+
    '<div class="fib-na">'+(na ? (en ? "No data for "+na+" food"+(na>1?"s":"")+" · " : "Pas de donnée pour "+na+" aliment"+(na>1?"s":"")+" · ") : "")+
      (en ? "Guidelines from Anses, estimates" : "Repères Anses, estimations")+'</div></div>';
}
function fiberTxt(e){ const v = entryFiber(e); return v==null ? "Fib N/A" : "Fib "+fibNum(v); }
function fiberNaNote(na){
  if(!na) return "";
  return LANG==="en" ? "Fiber N/A for "+na+" food"+(na>1?"s":"")+" (no data)"
                     : "Fibres N/A pour "+na+" aliment"+(na>1?"s":"")+" (pas de donnée)";
}
function findFood(name){
  const n = name.trim().toLowerCase();
  if(!n) return null;
  return allFoods().find(f=>f.name.toLowerCase()===n) || (LANG==="en" ? allFoods().find(f=>tr(f.name).toLowerCase()===n) : null)
    || ciqualFoods.find(f=>f.name.toLowerCase()===n || f.en.toLowerCase()===n)
    || offFoods.find(f=>f.name.toLowerCase()===n) || null;
}
/* ===== Produits de marque : Open Food Facts (ODbL), triés (kcal cohérentes avec les macros, comparés aux produits
   semblables) et dédoublonnés. Plus de 500 000 produits, refaits chaque semaine (scripts/base-marques.mjs) : on ne lit
   que le petit fichier utile à la recherche en cours (produits.js). off.json, l'ancienne base, sert de secours. ===== */
const offDb = makeProduits(
  chemin=>fetch("produits/"+chemin).then(r=>{ if(!r.ok) throw new Error("HTTP "+r.status); return r.json(); }),
  neufs=>{ offFoods = offFoods.concat(neufs); fibIdx = null; offFibIdx = null; microIdx = null; },
  ()=>fetch("off.json").then(r=>{ if(!r.ok) throw new Error("HTTP "+r.status); return r.json(); }));
function offPret(q){ return offDb.pret(q); }
/* recherche en cours de frappe : on attend une petite pause, puis la liste affichée est relancée avec les produits arrivés */
let offTypeT = 0;
function ensureOff(q){
  clearTimeout(offTypeT);
  offTypeT = setTimeout(()=>{ offDb.preparer(q||"").then(()=>{ if(q && offPret(q)) try{ refreshOpenSearch(); }catch(e){} }); }, 200);
}
/* fibres du journal : les noms inconnus sont cherchés ensemble, puis l'écran est redessiné une fois */
const offFibWanted = new Set(); let offFibT = 0;
function wantOffFib(name){
  if(offFibWanted.has(name)) return;   // demandé une seule fois par ouverture (hors ligne : à la prochaine)
  offFibWanted.add(name);
  clearTimeout(offFibT);
  offFibT = setTimeout(()=>offReady([...offFibWanted], 15000).then(()=>{ try{ renderToday(); }catch(e){} }), 300);
}
/* attend les produits utiles à ces recherches (au plus quelques secondes, ex. réseau lent) */
function offReady(qs, ms){ return Promise.race([Promise.all([].concat(qs).map(q=>offDb.preparer(q))), new Promise(r=>setTimeout(r, ms||5000))]); }
/* la base vient d'arriver : la recherche en cours (liste de suggestions ouverte) est relancée avec les produits de marque */
function refreshOpenSearch(){
  const a = document.activeElement, id = a && a.id;
  if(id==="mAddName" || id==="fName") a.dispatchEvent(new Event("input"));
  else if(id==="eName") renderEditSuggest();
  if(document.getElementById("sheetFood").classList.contains("open")) updateShareRow();
}
/* ===== Table Ciqual 2025 (Anses, Licence Ouverte) : ~3 300 aliments génériques en français et en anglais,
   chargés à part pour ne pas alourdir l'ouverture. Les aliments de l'appli restent prioritaires. ===== */
function loadCiqual(){
  try{
    fetch("ciqual.json").then(r=>r.ok ? r.json() : []).then(rows=>{
      const have = new Set(baseFoods.map(f=>normTxt(f.name)));
      rows.forEach(r=>CIQ_EN.set(r[0], r[1]));
      ciqualFoods = rows.filter(r=>!have.has(normTxt(r[0]))).map(([name,en,k,p,c,f,fb,fe,o3])=>({ name, en, k, p, c, f, fb, fe, o3, ciq:1, hay:" "+normTxt(name+" "+en) }));
      fibIdx = null; microIdx = null; try{ renderToday(); }catch(e){}
    }).catch(()=>{});
  }catch(e){}
}
function foodSrcNote(list){
  const a = [];
  if(list.some(f=>f.ciq)) a.push("Anses, table Ciqual 2025");
  if(list.some(f=>f.off)) a.push("Open Food Facts (ODbL)");
  return a.length ? '<div class="ciq-src" data-notr>'+escapeHtml((LANG==="en" ? "Sources: " : "Sources : ")+a.join(" · "))+'</div>' : "";
}
function ciqualHits(q, limit){ return listHits(ciqualFoods, q, limit, f=>LANG==="en" ? f.en : f.name); }
function offHits(q, limit){ return listHits(offPret(q) ? offDb.liste(q) : offFoods, q, limit, f=>f.name); }
/* recherche d'aliments : ceux de l'appli d'abord, puis la table Ciqual */
function searchFoods(q, limit){
  limit = limit || 6;
  const nq = normTxt(q); if(nq.length < 2) return [];
  if(!offPret(q)) ensureOff(q);
  const base = allFoods().filter(f=>foodHit(f, nq));
  const ciq = ciqualHits(q, limit), off = offHits(q, limit);
  // une marque tapée (« harrys », « danone ») : les produits de marque passent devant
  const brandAsked = off.some(f=>f.brand && foodQueryToks(q).some(t=>f.brand.startsWith(t)));
  const extra = []; const A = brandAsked ? off : ciq, B = brandAsked ? ciq : off;
  for(let i=0; i<limit && (i<A.length || i<B.length); i++){ if(A[i]) extra.push(A[i]); if(B[i]) extra.push(B[i]); }
  const keep = Math.max(limit - Math.min(extra.length, Math.ceil(limit/2)), 0);
  const out = base.slice(0, keep).concat(extra);
  for(const f of base.slice(keep)){ if(out.length >= limit) break; out.push(f); }
  return out.slice(0, limit);
}
function foodHit(f, nq){ return normTxt(f.name).includes(nq) || (LANG==="en" && normTxt(tr(f.name)).includes(nq)); }
function matchFoods(name, limit){
  const n = name.trim().toLowerCase();
  if(n.length < 2) return [];
  const nq = normTxt(n);
  return searchFoods(n, limit||6);
}
function slugify(s){
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,80) || "aliment";
}
function guessState(name){
  const n = name.toLowerCase();
  if(/\bcru|crue|frais|fraiche|nature\b/.test(n)) return "cru";
  if(/\bcuit|cuite|grillé|grillée|rôti|rôtie|bouilli|poêlé|cuisson/.test(n)) return "cuit";
  if(/pomme|banane|orange|fraise|raisin|salade|tomate|concombre|carotte crue/.test(n)) return "cru";
  return "cuit";
}

/* ---------- helpers ---------- */
function fmt(n){ return Math.round(n).toLocaleString(LOCALE()); }
function clamp(v,a,b){ return Math.max(a,Math.min(b,v)); }
function escapeHtml(s){
  return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function nowTime(){
  const d = new Date();
  return String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");
}


/* ---------- champs numériques : la virgule du clavier iPhone ----------
   Un <input type="number"> refuse « 72,5 » sur iOS en français (valeur vide). On passe ces champs
   en texte avec clavier décimal, et la lecture de .value convertit la virgule en point. */
(function(){
  const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  function fixNum(el){
    if(el.__numFix || el.type!=="number") return;
    el.__numFix = true;
    const intOnly = el.getAttribute("inputmode")==="numeric" || (!el.step && !/decimal/.test(el.getAttribute("inputmode")||"") && !/Weight|Grams|grams|wInput|eP|eC|eF|Prot|Carb|Fat/.test(el.id||el.className||""));
    el.type = "text";
    el.setAttribute("inputmode", intOnly ? "numeric" : "decimal");
    el.setAttribute("autocomplete", "off");
    Object.defineProperty(el, "value", {
      configurable:true,
      get(){ return desc.get.call(this).replace(/\s/g,"").replace(/,/g,"."); },
      set(v){ desc.set.call(this, v); }
    });
  }
  const scan = root=>{ if(root.querySelectorAll) root.querySelectorAll('input[type="number"]').forEach(fixNum); };
  scan(document);
  new MutationObserver(ms=>ms.forEach(m=>m.addedNodes.forEach(n=>{ if(n.nodeType===1){ if(n.matches && n.matches('input[type="number"]')) fixNum(n); scan(n); } }))).observe(document.body, {childList:true, subtree:true});
})();
/* ---------- navigation ---------- */
function showView(name){
  if(name==="complements") name = "today"; // ancien lien : les compléments sont sur Aujourd'hui depuis la v101
  setTimeout(()=>{ try{ updateSessionPill(); }catch(e){} }, 0);
  document.querySelectorAll(".view").forEach(v=>v.classList.remove("active"));
  document.getElementById("view-"+name).classList.add("active");
  document.querySelectorAll(".tab-btn").forEach(b=>b.classList.toggle("active", b.dataset.view===name));
  if(location.hash.slice(1) !== name) history.replaceState(null,"","#"+name);
}
document.addEventListener("click", e=>{ const g = e.target.closest("[data-goview]"); if(g){ showView(g.dataset.goview); window.scrollTo(0,0); } });
document.querySelectorAll(".tab-btn").forEach(b=>{
  b.addEventListener("click", ()=>{
    document.querySelectorAll(".sheet-overlay.open").forEach(o=>closeSheet(o.id));
    showView(b.dataset.view);
    if(b.dataset.view==="agenda") loadAgenda();
  });
});
function isAgendaActive(){ return document.getElementById("view-agenda").classList.contains("active"); }
window.addEventListener("hashchange", ()=>{
  const v = location.hash.slice(1);
  if(["today","agenda","seances","complements","profil"].includes(v)) showView(v);
});

/* ---------- sheets ---------- */
const OFF_SHEETS = ["sheetMeal","sheetFood","sheetEdit","sheetChat"];
/* iPhone : avec le clavier, Safari réduit la zone visible et fait défiler la page ; le coach plein écran se cale sur cette zone */
function fitChat(){
  const ov = document.getElementById("sheetChat");
  if(!document.body.classList.contains("chat-open")){ ov.style.top = ov.style.height = ""; ov.classList.remove("kb"); return; }
  const vv = window.visualViewport;
  if(!vv){ ov.style.top = "0px"; ov.style.height = window.innerHeight+"px"; return; }
  ov.style.top = vv.offsetTop+"px"; ov.style.height = vv.height+"px";
  const kb = vv.height < window.innerHeight*0.8;
  if(kb && !ov.classList.contains("kb")){ const m = document.getElementById("chatMsgs"); setTimeout(()=>{ m.scrollTop = m.scrollHeight; }, 0); }
  ov.classList.toggle("kb", kb);
}
if(window.visualViewport){ visualViewport.addEventListener("resize", fitChat); visualViewport.addEventListener("scroll", fitChat); }
window.addEventListener("resize", fitChat);
function setChatOpen(on){ document.documentElement.classList.toggle("chat-open", on); document.body.classList.toggle("chat-open", on); fitChat(); }
/* champs de texte à la hauteur de leur contenu, pour les navigateurs sans « field-sizing: content » (iPhone pas à jour) */
const GROW_CSS = !!(window.CSS && CSS.supports && CSS.supports("field-sizing", "content"));
function growText(ta){
  if(GROW_CSS || !ta) return;
  ta.style.height = "";
  if(ta.value){ ta.style.height = "0"; ta.style.height = (ta.scrollHeight + ta.offsetHeight - ta.clientHeight) + "px"; }
}
document.addEventListener("input", e=>{ if(e.target.matches && e.target.matches("#mText,.ses-note")) growText(e.target); });
function openSheet(id){ document.getElementById(id).classList.add("open"); document.getElementById(id).querySelectorAll("#mText,.ses-note").forEach(growText); if(id==="sheetChat") setChatOpen(true); if(OFF_SHEETS.includes(id)) ensureOff(); if(id==="sheetFood") setTimeout(()=>{ try{ updateShareRow(); }catch(e){} }, 0); }
function closeSheet(id){ document.getElementById(id).classList.remove("open"); if(id==="sheetChat") setChatOpen(false); if(id==="sheetScan") try{ stopScan(); }catch(e){} }
document.querySelectorAll("[data-close]").forEach(b=>{
  b.addEventListener("click", ()=>closeSheet(b.dataset.close));
});
document.querySelectorAll(".sheet-overlay").forEach(ov=>{
  // le coach (plein écran) se ferme seulement par sa croix
  ov.addEventListener("click", e=>{ if(e.target!==ov || ov.id==="sheetChat") return;
    if(ov.id==="sheetSeance") closeSeanceEditor(); else closeSheet(ov.id); });
});

/* tirer une fenêtre vers le bas par son en-tête la ferme, comme sa croix (qui garde ses propres vérifications) */
document.querySelectorAll(".sheet-overlay:not(#sheetChat) .sheet-head").forEach(head=>{
  const sheet = head.closest(".sheet"); let from = null, dy = 0;
  const end = close=>{ if(from===null) return; from = null; sheet.classList.remove("pulled"); sheet.style.transform = ""; if(close) head.querySelector(".sheet-close").click(); };
  head.addEventListener("pointerdown", e=>{ if(!e.isPrimary || e.button || e.target.closest(".sheet-close")) return; from = e.clientY; dy = 0; sheet.classList.add("pulled"); head.setPointerCapture(e.pointerId); });
  head.addEventListener("pointermove", e=>{ if(from===null) return; dy = Math.max(0, e.clientY-from); sheet.style.transform = "translateY("+dy+"px)"; });
  head.addEventListener("pointerup", ()=>end(dy > 90));
  head.addEventListener("pointercancel", ()=>end(false));
});

/* confirm()/alert() sont bloqués dans ce bac à sable : on remplace par une vraie confirmation dans la page */
let confirmCallback = null;
function askConfirm(message, onYes, okLabel){
  document.getElementById("confirmMsg").textContent = LANG==="en" ? message : String(message).replace(/ ([?!:;»])/g, "\u00a0$1"); // pas de « ? » seul en début de ligne
  document.getElementById("confirmOk").textContent = okLabel || "Confirmer";
  confirmCallback = onYes;
  openSheet("sheetConfirm");
}
document.getElementById("confirmCancel").addEventListener("click", ()=>{ closeSheet("sheetConfirm"); confirmCallback = null; });
document.getElementById("confirmOk").addEventListener("click", ()=>{
  closeSheet("sheetConfirm");
  const cb = confirmCallback; confirmCallback = null;
  if(cb) cb();
});

/* suppression immédiate + "Annuler" quelques secondes, plus fiable visuellement qu'une confirmation préalable */
let toastTimer = null;
function showUndoToast(message, onUndo){
  const el = document.getElementById("undoToast");
  el.querySelector(".toast-msg").textContent = message;
  const undoBtn = el.querySelector(".toast-undo");
  el.classList.add("show");
  clearTimeout(toastTimer);
  undoBtn.onclick = ()=>{
    clearTimeout(toastTimer);
    el.classList.remove("show");
    undoBtn.onclick = null;
    if(onUndo) onUndo();
  };
  toastTimer = setTimeout(()=>{ el.classList.remove("show"); undoBtn.onclick = null; }, 5000);
}

/* nom d'aliment affiché : traduction complète, sinon on ne mélange pas les langues */
function foodLabel(x){
  if(x && typeof x==="object"){ if(LANG==="en" && x.en) return x.en; x = x.name; }
  const n = cleanName(x);
  if(LANG!=="en") return n;
  if(I18N_EN[n]) return I18N_EN[n];
  if(CIQ_EN.has(n)) return CIQ_EN.get(n);
  const m = n.match(/^(.*?)\s*\(≈ ([^)]*)\)$/);
  if(m){ const base = foodLabel(m[1]), al = I18N_EN[m[2]] || I18N_EN[m[2].charAt(0).toUpperCase()+m[2].slice(1)]; return al ? base+" (≈ "+al+")" : base; }
  const br = n.match(/^(.+?)\s+[–-]\s+(.+)$/);
  if(br){ const gen = I18N_EN[br[1]]; return gen ? gen+" – "+br[2] : n; }
  return tr(n);
}
function cleanName(n){ return String(n||"").replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\uFE0F?\s*/u,""); }
/* ========== RÉGLAGES : couleurs ========== */
const ACCENTS = [
  {id:"orange", name:"Orange", c:"#ff6a39"}, {id:"red", name:"Rouge", c:"#ff5a5f"}, {id:"pink", name:"Rose", c:"#ff5fa2"},
  {id:"violet", name:"Violet", c:"#a78bfa"}, {id:"blue", name:"Bleu", c:"#5b9dff"}, {id:"teal", name:"Turquoise", c:"#2ec4b6"},
  {id:"green", name:"Vert", c:"#3ccf72"}, {id:"gold", name:"Or", c:"#f2b632"}
];
/* v98 : apparence claire, sombre ou comme le téléphone (les anciens fonds sombres passent en « sombre ») */
const MODES = [{id:"auto", name:"Comme le téléphone"}, {id:"light", name:"Clair"}, {id:"dark", name:"Sombre"}];
function themeOf(){
  const t = Object.assign({accent:"orange"}, profile.theme||{});
  if(!t.mode) t.mode = profile.theme && profile.theme.bg ? "dark" : "auto";
  return t;
}
const DARK_MQ = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
function applyTheme(){
  const t = themeOf(), root = document.documentElement;
  const a = ACCENTS.find(x=>x.id===t.accent) || ACCENTS[0];
  const dark = t.mode==="dark" || (t.mode==="auto" && DARK_MQ && DARK_MQ.matches);
  root.dataset.theme = dark ? "dark" : "light";
  try{ localStorage.setItem("fc_mode", themeOf().mode); }catch(e){}
  root.style.setProperty("--ember", a.c);
  ["--bg","--bg2","--bg3"].forEach(k=>root.style.removeProperty(k));
  root.classList.remove("flat-panels");
  const meta = document.querySelector('meta[name="theme-color"]'); if(meta) meta.setAttribute("content", dark ? "#000000" : "#FFFFFF");
}
if(DARK_MQ && DARK_MQ.addEventListener) DARK_MQ.addEventListener("change", ()=>{ try{ applyTheme(); }catch(e){} });
function renderSettings(){
  const t = themeOf();
  document.getElementById("swAccent").innerHTML = ACCENTS.map(a=>'<button type="button" class="sw'+(a.id===t.accent?' on':'')+'" data-acc="'+a.id+'" style="--c:'+a.c+'" aria-label="'+a.name+'" title="'+a.name+'"></button>').join("");
  document.getElementById("swBg").innerHTML = MODES.map(m=>'<button type="button" class="chip'+(m.id===t.mode?' active':'')+'" data-mode="'+m.id+'">'+m.name+'</button>').join("");
  const set = (k,v)=>{ profile.theme = Object.assign(themeOf(), {[k]:v}); applyTheme(); renderSettings(); saveProfile(); };
  document.querySelectorAll("#swAccent [data-acc]").forEach(b=>b.addEventListener("click", ()=>set("accent", b.dataset.acc)));
  document.querySelectorAll("#swBg [data-mode]").forEach(b=>b.addEventListener("click", ()=>set("mode", b.dataset.mode)));
}

/* ---- petits chiffres animés ---- */
const REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function animateNum(el, to){
  const from = el.dataset.v!=null ? parseFloat(el.dataset.v) : to;
  el.dataset.v = to;
  if(REDUCED || Math.abs(to-from) < 1){ el.textContent = fmt(to); return; }
  const t0 = performance.now(), d = 650;
  const step = t=>{ const k = Math.min(1,(t-t0)/d), e = 1-Math.pow(1-k,3); el.textContent = fmt(from+(to-from)*e); if(k<1 && el.dataset.v==to) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

/* ========== ACCUEIL : cartes repliables (touche le titre) ========== */
const COLLAPSE_KEY = "fitcalc_collapsed";
let collapsedCards = {};
try{ collapsedCards = JSON.parse(localStorage.getItem(COLLAPSE_KEY)||"{}") || {}; }catch(e){ collapsedCards = {}; }
const COLLAPSED_DEFAULT = { activityCard:1, sportCard:1, sesProgCard:1 }; // v98 : repliées tant qu'on ne les a pas ouvertes
function isCollapsed(id){ return id in collapsedCards ? !!collapsedCards[id] : !!COLLAPSED_DEFAULT[id]; }
function applyCollapsed(){
  document.querySelectorAll("#view-today .card[id], #view-profil .card[id], #activityCard, #sesHistCard, #sesProgCard, #sportCard").forEach(c=>c.classList.toggle("collapsed", isCollapsed(c.id)));
}
["view-today","view-profil","view-seances"].forEach(v=>document.getElementById(v).addEventListener("click", e=>{
  const h = e.target.closest("h3");
  if(!h || e.target.closest("button,input,select,a")) return;
  const card = h.closest(".card");
  if(!card || !card.id) return;
  if(h.parentElement!==card && !(h.parentElement.classList.contains("panel-head") && h.parentElement.parentElement===card)) return;
  const on = !card.classList.contains("collapsed");
  card.classList.toggle("collapsed", on);
  collapsedCards[card.id] = on ? 1 : 0;
  try{ localStorage.setItem(COLLAPSE_KEY, JSON.stringify(collapsedCards)); }catch(err){}
}));
document.querySelectorAll(":is(#view-today,#view-profil,#view-seances) .card[id] > h3, :is(#view-today,#view-profil,#view-seances) .card[id] > .panel-head > h3").forEach(h=>{ h.setAttribute("role","button"); });

/* ========== OBJECTIFS DU JOUR : plus de glucides les jours d'entraînement, même moyenne sur la semaine ========== */
const TRAIN_DEFAULT = {2:[1,4], 3:[1,3,5], 4:[1,2,4,5], 5:[1,2,3,5,6]};
function trainDays(){ return Array.isArray(profile.trainDays) && profile.trainDays.length ? profile.trainDays : TRAIN_DEFAULT[Math.min(5,Math.max(2,profileFreq()))]; }
function weekdayOf(dk){ return ((new Date(dk+"T12:00:00").getDay()+6)%7)+1; } // 1 = lundi … 7 = dimanche
function isTrainDay(dk){
  if(trainDays().includes(weekdayOf(dk))) return true;
  return seanceHistory.some(x=>x && dayKeyOf(x.startedAt||x.date)===dk) || (dk===DKEY && !!activeSeance);
}
function cycleShift(){ return carbShift(profile.carbGoal, trainDays().length, profile.carbCycle); }
function goalsFor(dk){ // calcul dans nutrition.js (dayGoals)
  const base = { kcal:profile.kcalGoal, prot:profile.protGoal, carb:profile.carbGoal, fat:profile.fatGoal };
  return dayGoals(base, trainDays().length, profile.carbCycle, isTrainDay(dk));
}
/* ========== ACCUEIL : en-tête, tags et tuiles ========== */
function renderHero(eaten, act){
  const TG = goalsFor(LOGKEY);
  const now = new Date();
  document.getElementById("heroDay").textContent = LOGKEY===DKEY ? "Aujourd'hui" : dayLabel(LOGKEY);
  const left = TG.kcal + act.bonus - eaten;
  const hi = profile.firstName ? "Salut "+profile.firstName+" · " : "";
  document.getElementById("heroSub").textContent = hi + (left >= 0 ? "encore "+fmt(left)+" kcal aujourd'hui" : "objectif dépassé de "+fmt(-left)+" kcal");
  if(!hi) document.getElementById("heroSub").textContent = LOGKEY!==DKEY ? (left >= 0 ? fmt(left)+" kcal sous l'objectif ce jour-là" : "Objectif dépassé de "+fmt(-left)+" kcal ce jour-là") : left >= 0 ? "Encore "+fmt(left)+" kcal à manger aujourd'hui" : "Objectif dépassé de "+fmt(-left)+" kcal";
  const phase = {cut:"Sèche", maintien:"Maintien", bulk:"Prise de masse"}[profile.phase||"cut"];
  const tags = [phase, TG.shift ? (TG.train ? "Jour d'entraînement · +" : "Jour de repos · −")+Math.abs(TG.shift)+" g gluc." : null, "Objectif "+fmt(TG.kcal)+" kcal", fmt(profile.protGoal)+" g de protéines", profileFreq()+(profileFreq()>=5?"+":"")+" séances/sem", GOALS[trainingGoal()].label];
  document.getElementById("heroTags").innerHTML = tags.filter(Boolean).map(t=>'<span class="tag">'+escapeHtml(t)+'</span>').join("");
  // tuile kcal : curseur = part de l'objectif consommée
  const goal = Math.max(1, TG.kcal + act.bonus);
  const pct = Math.round(eaten/goal*100);
  const kb = document.getElementById("tKbar");
  kb.style.width = clamp(pct, 0, 100)+"%"; kb.classList.toggle("over", pct>100);
  document.getElementById("tKpct").textContent = pct+" % de l'objectif";
  document.getElementById("tKleft").textContent = eaten>goal ? fmt(eaten-goal)+" au-dessus" : act.total>0 ? fmt(act.total)+" brûlées" : "";
  document.getElementById("kcalDayType").textContent = TG.shift ? (TG.train ? "Jour d'entraînement : un peu plus de glucides" : "Jour de repos : un peu moins de glucides") : "";
  // tuile poids : valeur du jour (ou dernière), tendance, curseur dans la plage des 30 derniers jours
  const keys = Object.keys(weights).sort();
  const last = keys.length ? keys[keys.length-1] : null;
  const wv = document.getElementById("tWv"), ws = document.getElementById("tWs"), wc = null;
  if(LOGKEY!==DKEY){ const w = weights[LOGKEY]; wv.innerHTML = (w ? escapeHtml(fmtW(w)) : '—')+' <small>kg</small>'; ws.textContent = w ? "Pesée de ce jour-là" : "Pas de pesée ce jour-là"; document.getElementById("tWmin").textContent = ""; document.getElementById("tWmax").textContent = ""; return; }
  if(!last){ wv.innerHTML = '— <small>kg</small>'; ws.textContent = "Pèse-toi ce matin"; document.getElementById("tWmin").textContent = ""; document.getElementById("tWmax").textContent = ""; return; }
  wv.innerHTML = escapeHtml(fmtW(weights[last]))+' <small>kg</small>';
  const cur = avgWeight(addDays(DKEY,-6), DKEY), prev = avgWeight(addDays(DKEY,-13), addDays(DKEY,-7));
  if(cur.n && prev.n){ const ch = cur.avg - prev.avg; ws.textContent = (ch>0?"+":"")+fmtW(ch)+" kg / semaine"; }
  else ws.textContent = last===DKEY ? "Pesé ce matin" : "Dernière pesée le "+new Date(last+"T12:00:00").toLocaleDateString(LOCALE(),{day:"numeric",month:"short"});
  document.getElementById("tWmin").textContent = "Moyenne 7 j";
  document.getElementById("tWmax").textContent = cur.n ? fmtW(cur.avg)+" kg" : "—";
}
document.getElementById("tileW").addEventListener("click", ()=>{ if(LOGKEY!==DKEY) return; const i = document.getElementById("wInput"); i.scrollIntoView({behavior:"smooth", block:"center"}); setTimeout(()=>i.focus(), 300); });
document.getElementById("tileK").addEventListener("click", ()=>openMealSheet());
document.getElementById("btnAddMealTop").addEventListener("click", ()=>openMealSheet());
document.getElementById("btnAddFoodMain").addEventListener("click", ()=>openMealSheet());


/* ========== COACH REPAS ==========
   Principe : l'app calcule tout (ce qu'il reste, portions, macros) ; une IA ne fait que reformuler.
   - Aujourd'hui : réponses générées localement à partir de ces calculs.
   - Sur iOS : un module natif pourra fournir window.fcLocalAI.respond({question, context, options})
     (Apple Intelligence, modèle intégré à l'iPhone). Il peut aussi appeler window.fcCoach.context()
     et window.fcCoach.suggest(meal, mode) comme « outils ». Si fcLocalAI n'existe pas ou échoue,
     la réponse locale est utilisée. */
/* ===== Mon frigo : familles d'aliments (cru ou cuit, marque, variante → même famille) ===== */
const FOOD_FAMILIES = [
  [/eminces vegetaux|hache vegetal|burger vegetal|steak vegetal|steak hache vegetal|nuggets vegetaux|saucisse vegetale|lardons vegetaux|jambon vegetal|boulettes vegetales|cordon bleu vegetal|poisson pane vegetal|mycoproteine/, "Substituts végétaux"],
  [/tempeh/, "Tempeh"], [/seitan/, "Seitan"], [/proteines de (soja|pois) texturees/, "Protéines texturées"], [/proteine vegetale/, "Protéine végétale"],
  [/yaourt au soja/, "Yaourt soja"], [/edamame/, "Edamame"], [/houmous/, "Houmous"],
  [/crepe|galette de sarrasin/, "Crêpes"], [/gaufre|flan patissier|tarte aux pommes|mousse au chocolat/, "Pâtisseries"],
  [/big mac|cheeseburger|o tacos/, "Fast-food"], [/eclair|madeleine|chausson|croissant aux amandes|pain aux raisins|tiramisu/, "Pâtisseries"],
  [/couscous/, "Couscous"], [/tajine/, "Tajine"], [/plantain|alloco/, "Banane plantain"], [/attieke|garba/, "Attiéké"],
  [/thieboudienne|thiebou|jollof|mafe|yassa|poulet dg|kedjenou|sauce graine|sauce gombo|ndole|saka saka|foutou|fufu/, "Plats africains"],
  [/harira|chorba|pastilla|msemen|khobz|brick|chakchouka|loubia|foul /, "Plats du Maghreb"],
  [/creme de riz/, "Crème de riz"], [/galettes de riz/, "Galettes de riz"],
  [/tranches type jambon|jambon blanc/, "Jambon / blanc de volaille"], [/jambon cru/, "Jambon cru"],
  [/steak hache vegetal/, "Steak végétal"], [/poulet|aiguillettes/, "Poulet"], [/dinde/, "Dinde"],
  [/boeuf hache|steak hache/, "Bœuf haché"], [/steak de boeuf|rumsteck|bavette|entrecote|roti de boeuf/, "Steak de bœuf"],
  [/porc/, "Porc"], [/veau/, "Veau"], [/saumon fume/, "Saumon fumé"], [/saumon/, "Saumon"],
  [/thon boite|thon a l huile/, "Thon en boîte"], [/thon/, "Thon frais"], [/cabillaud|colin|merlu|dorade|sole/, "Poisson blanc"],
  [/truite/, "Truite"], [/crevettes/, "Crevettes"], [/moules/, "Moules"],
  [/blanc d oeuf/, "Blancs d'œufs"], [/oeuf|omelette/, "Œufs"], [/tofu/, "Tofu"],
  [/nouilles/, "Nouilles"], [/\briz\b/, "Riz"], [/pates/, "Pâtes"], [/quinoa/, "Quinoa"], [/semoule/, "Semoule"], [/boulgour/, "Boulgour"],
  [/gnocchis/, "Gnocchis"], [/patate douce/, "Patate douce"], [/pommes de terre|puree/, "Pommes de terre"],
  [/lentilles/, "Lentilles"], [/pois chiches/, "Pois chiches"], [/haricots rouges/, "Haricots rouges"],
  [/flocons d avoine|farine d avoine/, "Flocons d'avoine"], [/muesli|granola/, "Muesli / granola"],
  [/\bpain\b(?! d epices| au chocolat)|baguette/, "Pain"], [/tortilla/, "Tortillas"],
  [/skyr|hipro|yopro/, "Skyr"], [/fromage blanc/, "Fromage blanc"], [/yaourt grec|fage/, "Yaourt grec"], [/yaourt|veloute/, "Yaourt"],
  [/cottage/, "Cottage cheese"], [/\blait\b|boisson soja|alpro/, "Lait"], [/whey/, "Whey"],
  [/feta/, "Feta"], [/mozzarella/, "Mozzarella"], [/parmesan/, "Parmesan"], [/emmental|comte|fromage rape/, "Fromage râpé / emmental"],
  [/philadelphia|st moret|chevre frais|boursin/, "Fromage frais"],
  [/brocoli/, "Brocoli"], [/haricots verts/, "Haricots verts"], [/courgette/, "Courgette"], [/epinards/, "Épinards"],
  [/carotte/, "Carottes"], [/tomates cerises|^tomate/, "Tomates"], [/poivron/, "Poivrons"], [/champignons/, "Champignons"],
  [/salade verte|roquette|mache/, "Salade"], [/beurre de cacahuete|beurre d amande/, "Beurre de cacahuète"],
  [/amandes|noisettes|^noix$/, "Amandes / noix"], [/fraises|framboises|myrtilles|mures/, "Fruits rouges"]
];
/* toujours dans un placard : ne comptent jamais comme « manquants » */
const PANTRY = /^(huile|sauce|vinaigrette|pesto|moutarde|miel|ail|citron|sirop d erable|vinaigre|sel|poivre)/;
function famOf(key){
  for(const [re, lab] of FOOD_FAMILIES) if(re.test(key)) return lab;
  const f = allFoods().find(x=>normTxt(x.name)===key);
  return f ? cleanName(f.name).replace(/\s*\((?:cuite?s?|crue?s?)\)\s*$/i, "") : key;
}
function fridgeList(){ return Array.isArray(profile.fridge) ? profile.fridge : []; }
let coachFridge = null; // { fams:Set, strict:bool } pour la réponse en cours
/* frigo / coach en anglais : on ramène les aliments courants à leur nom français avant l'analyse */
const EN_FOOD_WORDS = [["greek yogurt","yaourt grec"],["greek yoghurt","yaourt grec"],["cottage cheese","cottage cheese"],["peanut butter","beurre de cacahuete"],["cream of rice","creme de riz"],["sweet potatoes","patate douce"],["sweet potato","patate douce"],["ground beef","boeuf hache"],["minced beef","boeuf hache"],["white fish","poisson blanc"],["rice cakes","galettes de riz"],["egg whites","blancs d oeufs"],["chickpeas","pois chiches"],["kidney beans","haricots rouges"],["green beans","haricots verts"],["oats","flocons d avoine"],["chicken","poulet"],["turkey","dinde"],["beef","boeuf"],["steak","steak"],["pork","porc"],["ham","jambon"],["tuna","thon"],["salmon","saumon"],["cod","cabillaud"],["shrimp","crevettes"],["prawns","crevettes"],["eggs","oeufs"],["egg","oeuf"],["rice","riz"],["pasta","pates"],["noodles","nouilles"],["potatoes","pommes de terre"],["potato","pommes de terre"],["bread","pain"],["couscous","semoule"],["lentils","lentilles"],["yogurt","yaourt"],["yoghurt","yaourt"],["cheese","fromage"],["milk","lait"],["banana","banane"],["apple","pomme"],["berries","fruits rouges"],["broccoli","brocoli"],["spinach","epinards"],["zucchini","courgette"],["courgettes","courgette"],["carrots","carottes"],["tomatoes","tomates"],["tomato","tomate"],["avocado","avocat"],["mushrooms","champignons"],["peppers","poivrons"],["lettuce","salade"],["cucumber","concombre"],["onion","oignon"],["almonds","amandes"],["nuts","noix"],["honey","miel"],["fish","poisson"]];
function enToFr(t){ if(LANG!=="en") return t; let x = " "+normTxt(t)+" "; EN_FOOD_WORDS.forEach(([e,f])=>{ x = x.replace(new RegExp(" "+e+"(?= )","g"), " "+f); }); return x.trim(); }
function fridgeFromText(t){
  t = enToFr(t);
  const found = new Set();
  const n = normTxt(t), sing = n.split(" ").map(w=>w.length>3 && /[sx]$/.test(w) ? w.slice(0,-1) : w).join(" ");
  FOOD_FAMILIES.forEach(([re, lab])=>{ const r = new RegExp("\\b(?:"+re.source.replace(/\^|\$/g, "")+")"); if(r.test(n) || r.test(sing)) found.add(lab); });
  // aliments hors familles (avocat, banane, pomme…) cités tels quels
  allFoods().forEach(f=>{ const k = normTxt(f.name).replace(/\s+(cuite?s?|crue?s?)$/, ""); if(k.length>3 && !/ /.test(k) && new RegExp("\\b"+k+"\\b").test(sing)) found.add(famOf(normTxt(f.name))); });
  return found;
}
/* Variante précise citée (« riz cassé », « pâtes complètes »…) : famille → aliment exact à utiliser dans la recette */
function fridgePrefs(t){
  const n = " "+normTxt(enToFr(t))+" ", best = new Map();
  allFoods().forEach(f=>{
    const key = normTxt(f.name);
    if(/\bcru(e|es|s)?\b/.test(key)) return;
    const names = [key.replace(/\s+(cuite?s?)$/, "")].concat((typeof FOOD_ALIASES!=="undefined" && FOOD_ALIASES[f.name]) || [], f.aliases || []).map(x=>normTxt(x));
    names.forEach(nm=>{
      if(!nm || nm.split(" ").length < 2 || !n.includes(" "+nm+" ")) return;
      const fam = famOf(key), prev = best.get(fam);
      if(!prev || nm.length > prev.len) best.set(fam, { key, len: nm.length });
    });
  });
  const out = new Map(); best.forEach((v, k)=>out.set(k, v.key)); return out;
}
function coachFood(key){ return allFoods().find(f=>normTxt(f.name)===key) || null; }
function coachRecentSet(){ const s = new Set(); try{ recentFoods().forEach(e=>s.add(normTxt(e.name))); }catch(e){} return s; }
function dayKeyOf(x){ const d = new Date(x); if(isNaN(d)) return ""; return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }
function coachContext(){
  const act = activityKcal(todayLog);
  const eaten = dayTotals(todayLog.entries);
  const TG = goalsFor(LOGKEY);
  const goal = {kcal:TG.kcal+act.bonus, protein:profile.protGoal, carbs:TG.carb+Math.round(act.bonus/4), fat:profile.fatGoal};
  const left = {kcal:goal.kcal-eaten.kcal, protein:goal.protein-eaten.protein, carbs:goal.carbs-eaten.carbs, fat:goal.fat-eaten.fat};
  const mealsDone = MEALS.filter(m=>todayLog.entries.some(e=>(e.meal||guessMeal(e.time))===m.id)).map(m=>m.id);
  let trained = LOGKEY===DKEY && !!activeSeance;
  try{ trained = trained || seanceHistory.some(x=>dayKeyOf(x.startedAt||x.date)===LOGKEY); }catch(e){}
  return { time: nowTime(), nextMeal: guessMeal(), goal, eaten, left, mealsDone, trainedToday: trained,
    phase: profile.phase||"cut", firstName: profile.firstName||"",
    eatenToday: todayLog.entries.map(e=>({name:e.name, grams:Math.round(e.grams||0), kcal:Math.round(e.kcal||0), meal:e.meal||guessMeal(e.time)})) };
}
/* Ajuste les portions d'un repas type pour coller à la cible (kcal, protéines, glucides, lipides) */
function fitTemplate(tpl, T){
  const fr = coachFridge && coachFridge.fams.size ? coachFridge.fams : null;
  const missing = [];
  const slots = tpl.slots.map(s=>{
    const alts = s.key.split("|").filter(k=>{ const f = coachFood(k); return f && dietOK(f); });
    if(!alts.length) return Object.assign({}, s, { f:null });
    let key = alts[0]; s = Object.assign({}, s, { first: alts[0] });
    if(fr){
      const inF = alts.find(k=>fr.has(famOf(k)));
      if(inF) key = inF;
      else if(!PANTRY.test(key)){ const lab = famOf(key); if(!missing.includes(lab)) missing.push(lab); }
    }
    if(fr && coachFridge.pref){ const p = coachFridge.pref.get(famOf(key)); if(p && p !== key && coachFood(p)) key = p; }
    return Object.assign({}, s, { key, f: coachFood(key) });
  });
  if(slots.some(s=>!s.f)) return null;
  const items = fitPortions(slots, T);
  const total = totalOf(items);
  const main = slots.find(s=>s.role==="P");
  // le titre suit l'ingrédient réellement utilisé (« Dinde, quinoa… » → « Poulet, quinoa… »)
  let title = tpl.title;
  slots.forEach(s=>{
    if(!s.first || s.first===s.key) return;
    const a = famOf(s.first), b = famOf(s.key);
    if(a===b) return;
    title = title.replace(new RegExp("(^|[\\s,'’-])"+a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")+"[sx]?(?=$|[\\s,'’-])", "i"), (m0, pre)=>pre+(m0.slice(pre.length)[0]===m0.slice(pre.length)[0].toUpperCase() ? b : b.toLowerCase()));
  });
  const uses = fr ? new Set(slots.map(s=>famOf(s.key)).filter(f=>fr.has(f))).size : 0;
  return { title, tip: tpl.tip, extra: tpl.extra, items, total, err: coachErr(total, T), key: main ? famOf(main.key) : tpl.title, missing, uses };
}
const coachShown = new Map(); // plats déjà proposés pendant cette session

function userDiet(){ return profile.diet==="vegan" || profile.diet==="vegetarien" ? profile.diet : "omni"; }
function dietOK(f){ const u = userDiet(); if(u==="omni") return true; const d = dietOf(f); return u==="vegan" ? d==="vegan" : d!=="omni"; }
/* une recette type reste proposée si chaque ingrédient a une variante compatible avec le régime */
function tplDietOK(t){
  if(t.vegOnly && userDiet()==="omni") return false;
  if(userDiet()==="omni") return true;
  return t.slots.every(sl=>sl.key.split("|").some(k=>{ const f = coachFood(k); return f && dietOK(f); }));
}
function bestTemplates(list, T, avoid, n){
  list = list.filter(tplDietOK);
  const eatenKeys = new Set(todayLog.entries.map(e=>normTxt(e.name)));
  const rec = coachRecentSet();
  let res = list.map(t=>fitTemplate(t, T)).filter(Boolean).map(o=>{
    let pen = 0;
    if(eatenKeys.has(o.key)) pen += 0.25;                 // varier par rapport à ce qui a déjà été mangé aujourd'hui
    if(avoid && avoid.has(o.key)) pen += 0.6;              // pas deux fois la même protéine dans un plan
    if(o.items.some(i=>rec.has(normTxt(i.name)))) pen -= 0.08; // léger bonus pour les aliments habituels
    pen += 0.15 * (coachShown.get(o.title) || 0) + Math.random() * 0.06; // varier d'une demande à l'autre
    const st = starchOf(o.items); if(st==="potato") pen += 0.06;  // éviter que les pommes de terre écrasent pâtes et riz
    if(st && todayLog.entries.some(e=>starchOf([e])===st)) pen += 0.1; // varier avec le féculent déjà mangé aujourd'hui
    if(coachFridge && coachFridge.fams.size) pen += o.missing.length * (coachFridge.strict ? 1.5 : 0.7); // priorité à ce qu'il y a dans le frigo
    return Object.assign(o, { score: o.err + pen });
  }).sort((a,b)=>a.score-b.score);
  // l'utilisateur a cité des aliments : uniquement les recettes qui les utilisent (s'il y en a)
  if(coachFridge && coachFridge.said && res.length){ const mx = Math.max(...res.map(o=>o.uses||0)); if(mx > 0) res = res.filter(o=>(o.uses||0) === mx); }
  const out = [], used = new Set(), starchUsed = new Set();
  for(const o of res){ if(used.has(o.key)) continue; const st = starchOf(o.items); if(st && starchUsed.has(st) && (n||3) > 1) continue; used.add(o.key); if(st) starchUsed.add(st); out.push(o); if(out.length===(n||3)) break; }
  if(out.length < (n||3)) for(const o of res){ if(out.includes(o) || used.has(o.key)) continue; used.add(o.key); out.push(o); if(out.length===(n||3)) break; }
  return out;
}

function listFor(meal, mode, ctx){
  if(mode==="sweet") return MEAL_TEMPLATES.sweet;
  if(mode==="protein") return MEAL_TEMPLATES.protein;
  if(mode==="workout") return ctx.trainedToday ? MEAL_TEMPLATES.post : MEAL_TEMPLATES.pre;
  if(meal==="breakfast") return MEAL_TEMPLATES.breakfast;
  if(meal==="snack") return MEAL_TEMPLATES.snack;
  return MEAL_TEMPLATES.main;
}
/* Collation(s) pour combler ce qui reste après le repas principal */
function sideSnacks(L, avoid, ctx){
  const out = [];
  for(let n = 0; n < 2 && L.kcal >= 150; n++){
    const o = bestTemplates(MEAL_TEMPLATES.snack, capT(L, SIDE_MAX), avoid, 8).find(x=>!avoid.has(x.key) && !avoid.has("t:"+x.title));
    if(!o) break;
    avoid.add(o.key); avoid.add("t:"+o.title); o.meal = "snack"; o.side = true; out.push(o);
    L = nonNeg({ kcal:L.kcal-o.total.kcal, protein:L.protein-o.total.protein, carbs:L.carbs-o.total.carbs, fat:L.fat-o.total.fat });
  }
  return { snacks: out, left: L };
}
function coachSuggest(meal, mode){
  const ctx = coachContext();
  meal = meal || ctx.nextMeal;
  if(ctx.left.kcal < 120 && mode!=="protein") return { ctx, meal, target:nonNeg(ctx.left), options:[], reason:"done" };
  const T = mealTarget(ctx, meal, mode);
  const isMain = meal==="lunch" || meal==="dinner";
  let cand = bestTemplates(listFor(meal, mode, ctx), T, null, isMain ? 8 : 3);
  if(isMain){ const ok = cand.filter(o=>o.total.kcal <= MAIN_MAX+10); if(ok.length) cand = ok; }
  const options = cand.slice(0,3).map(o=>Object.assign(o, { meal }));
  // repas habituels enregistrés qui rentrent dans le budget du repas
  (profile.savedMeals||[]).forEach(m=>{
    if(m.meal && m.meal!==meal) return;
    const items = (m.items||[]).map(e=>({name:e.name, grams:Math.round(e.grams||0), kcal:e.kcal||0, protein:e.protein||0, carbs:e.carbs||0, fat:e.fat||0}));
    if(!items.length) return;
    const total = totalOf(items), err = coachErr(total, T);
    if(err < 0.9) options.push({ title:m.name+" (ton repas habituel)", items, total, err, meal, key:"saved:"+m.id, score:err-0.1 });
  });
  options.sort((a,b)=>a.score-b.score);
  let side = [];
  if(!mode && (meal==="dinner" || (meal==="lunch" && remainingMeals(ctx).length<=2)) && options[0]){
    const after = nonNeg({ kcal:ctx.left.kcal-options[0].total.kcal, protein:ctx.left.protein-options[0].total.protein, carbs:ctx.left.carbs-options[0].total.carbs, fat:ctx.left.fat-options[0].total.fat });
    if(meal==="dinner" || after.kcal > MAIN_MAX) side = sideSnacks(after, new Set(options.map(o=>o.key)), ctx).snacks;
  }
  const shown = options.slice(0,3).concat(side); shown.forEach(o=>coachShown.set(o.title, (coachShown.get(o.title)||0) + 1));
  return { ctx, meal, target:T, options: shown, side: side.length };
}
/* Plan pour finir la journée : un repas par moment restant, le dernier boucle le compte */
function coachPlan(wanted){
  const ctx = coachContext();
  let L = nonNeg(ctx.left);
  if(L.kcal < 150) return { ctx, meals:[], options:[], reason:"done" };
  let ms = remainingMeals(ctx, wanted);
  // le soir avec beaucoup à manger : un vrai repas complet plutôt qu'une simple collation
  if(!ms.includes("lunch") && !ms.includes("dinner") && L.kcal >= 500) ms = ms.slice(0,-1).concat(["dinner"]);
  const avoid = new Set(), options = [];
  ms.forEach((meal, i)=>{
    const rest = ms.slice(i), wsum = rest.reduce((a,m)=>a+MEAL_W[m],0);
    const frac = i===ms.length-1 ? 1 : MEAL_W[meal]/wsum;
    let T = { kcal:L.kcal*frac, protein:L.protein*frac, carbs:L.carbs*frac, fat:L.fat*frac };
    const isMain = meal==="lunch" || meal==="dinner";
    if(isMain) T = capT(T, MAIN_MAX);
    const cand = bestTemplates(listFor(meal, null, ctx), T, avoid, isMain ? 6 : 1);
    const o = (isMain && cand.find(x=>x.total.kcal <= MAIN_MAX+10)) || cand[0];
    if(!o) return;
    avoid.add(o.key); avoid.add("t:"+o.title);
    o.meal = meal;
    options.push(o);
    L = nonNeg({ kcal:L.kcal-o.total.kcal, protein:L.protein-o.total.protein, carbs:L.carbs-o.total.carbs, fat:L.fat-o.total.fat });
  });
  const sd = sideSnacks(L, avoid, ctx);
  options.push(...sd.snacks);
  const total = totalOf(options.map(o=>o.total));
  options.forEach(o=>coachShown.set(o.title, (coachShown.get(o.title)||0) + 1));
  return { ctx, meals:ms, options, total, side: sd.snacks.length };
}
window.fcCoach = { context: coachContext, suggest: coachSuggest, plan: coachPlan };

/* ---------- réponses ---------- */
const MEAL_LABEL = {breakfast:"petit-déjeuner", lunch:"déjeuner", snack:"collation", dinner:"dîner"};
const MEAL_TO = {breakfast:"au petit-déjeuner", lunch:"au déjeuner", snack:"à la collation", dinner:"au dîner"};
const MEAL_FOR = {breakfast:"pour ton petit-déjeuner", lunch:"pour ton déjeuner", snack:"pour ta collation", dinner:"pour ton dîner"};
function leftLine(L){
  const f = (v,u)=> v>=0 ? fmt(v)+" "+u : "+"+fmt(-v)+" "+u+" de trop";
  return "Il te reste "+f(L.kcal,"kcal")+", "+f(L.protein,"g de protéines")+", "+f(L.carbs,"g de glucides")+" et "+f(L.fat,"g de lipides")+".";
}
function parseIntent(q){
  const t = normTxt(q), en = LANG==="en";
  let meal = null, mode = null;
  if(/petit d|petit dej|matin|breakfast/.test(t)) meal = "breakfast";
  else if(/midi|dejeuner|dej\b|lunch/.test(t)) meal = "lunch";
  else if(/collation|gouter|snack|encas|en cas/.test(t)) meal = "snack";
  else if(/soir|diner|dinner|tonight|evening/.test(t)) meal = "dinner";
  if(en && !meal && /\bmorning\b/.test(t)) meal = "breakfast";
  if(/sucre|dessert|gourmand|\bsweet\b/.test(t)) mode = "sweet";
  else if(/seance|entrainement|entrain|muscu|training|avant la salle|apres la salle|pre ?work|post ?work/.test(t)) mode = "workout";
  else if(/proteine|prot\b|prot |protein/.test(t) && !/glucide|carb/.test(t)) mode = "protein";
  else if(en && /\bgym\b|workout|lifting/.test(t)) mode = "workout";
  let kind = "suggest";
  if(/reste|combien|bilan|ou j en|quota|objectif|left|remaining|how much|how many|where am i|status|goal/.test(t) && !/mange|manger|prendre|propose|idee|repas|plan|menu|\beat\b|idea|meal|suggest/.test(t)) kind = "status";
  const nm = t.match(/\b(\d|deux|trois|quatre|two|three|four)\s+(?:repas|meals?)/);
  const wanted = nm ? ({deux:2,trois:3,quatre:4,two:2,three:3,four:4}[nm[1]] || parseInt(nm[1])) : null;
  if(wanted || /plan|journee|finir ma|fin de journee|reste de la journee|atteindre|completer|boucler|menu|quota|objectif|macro|finish my day|rest of the day|my day|hit my/.test(t)){ if(kind!=="status" && !meal && !mode) kind = "plan"; }
  if(/resto|restaurant|dehors|fast ?food|mcdo|kebab|livraison|eating out|eat out|takeaway|takeout|delivery/.test(t)) kind = "resto";
  return { meal, mode, kind, wanted };
}
function localReply(q){
  const it = parseIntent(q);
  const tn = normTxt(q), saved = new Set();
  const said = /\bj ai\b|\bavec\b|\breste\b.*\b(du|des|de la)\b|\bil y a\b|\bi have\b|\bi ve got\b|\bi got\b|\bwith\b/.test(tn) ? fridgeFromText(q) : new Set();
  if(said.size) coachFridge = { fams: said, strict: true, said: true, pref: fridgePrefs(q) };
  else if(/frigo|placard|ce que j ai|mes courses|fridge|cupboard|what i have|groceries/.test(tn)) coachFridge = { fams: saved, strict: true, empty: !saved.size };
  else coachFridge = saved.size ? { fams: saved, strict: false } : null;
  if(coachFridge && coachFridge.empty) return { text: "Dis-moi ce que tu veux utiliser, par exemple « une recette avec du poulet et des courgettes » : je te propose une recette complète avec les kcal et les macros.", options: [] };
  if((said.size || /frigo|placard|ce que j ai|\bj ai\b|fridge|what i have|\bi have\b/.test(tn)) && it.kind==="status") it.kind = "suggest";
  const ctx = coachContext(), L = ctx.left;
  const hi = ctx.firstName ? ctx.firstName+", " : "";
  if(it.kind==="status"){
    let txt = leftLine(L);
    if(L.protein > 20 && L.kcal < L.protein*6) txt += " Les protéines sont prioritaires : vise des aliments maigres (skyr, blanc de poulet, whey, thon).";
    else if(L.kcal < 0) txt += " Tu as dépassé ton objectif aujourd'hui : reste léger pour la suite, ce n'est pas grave sur une journée.";
    return { text: txt, options: [] };
  }
  if(it.kind==="resto"){
    return { text: leftLine(L)+" Au resto : choisis une viande ou un poisson grillé avec un féculent ou des légumes, sauce à part, et évite l'entrée frite + dessert. Pour une pizza, compte environ 800 à 1 000 kcal la pizza entière ; des sushis, environ 40 à 60 kcal la pièce.", options: [] };
  }
  const frTxt = coachFridge && coachFridge.strict && coachFridge.fams.size ? " Je pars de ce que tu as cité ("+[...coachFridge.fams].slice(0,6).join(", ")+([...coachFridge.fams].length>6?"…":"")+")." : "";
  if(it.kind==="plan"){
    const pl = coachPlan(it.wanted);
    if(pl.reason==="done" || !pl.options.length) return { text: hi+"tu as quasiment atteint tes objectifs du jour ("+fmt(Math.max(0,L.kcal))+" kcal restantes)."+(L.protein>10?" Il manque "+fmt(L.protein)+" g de protéines : un skyr ou un shaker de whey suffit.":""), options: [] };
    const T = pl.total, n = pl.options.length;
    const d = v=>Math.round(v);
    const nMain = n - (pl.side||0);
    let txt = leftLine(L)+(LANG==="en"
      ? " Here's a plan with "+nMain+" meal"+(nMain>1?"s":"")+(pl.side ? " + "+pl.side+" side snack"+(pl.side>1?"s":"") : "")+" to finish your day (full meals capped at 800 kcal)"
      : " Voici un plan en "+nMain+" repas"+(pl.side ? " + "+pl.side+" collation"+(pl.side>1?"s":"")+" à côté" : "")+" pour finir ta journée (repas complet de 800 kcal maximum)")+(it.wanted && it.wanted!==nMain ? " (il ne reste que "+nMain+" moment"+(nMain>1?"s":"")+" de repas aujourd'hui)" : "")+
      ". Total du plan : "+fmt(T.kcal)+" kcal · P "+fmt(T.protein)+" · G "+fmt(T.carbs)+" · L "+fmt(T.fat)+
      " (écart : "+(d(T.kcal-L.kcal)>=0?"+":"")+fmt(d(T.kcal-L.kcal))+" kcal, "+(d(T.protein-L.protein)>=0?"+":"")+fmt(d(T.protein-L.protein))+" g de protéines).";
    return { text: txt+frTxt, options: pl.options, plan: true };
  }
  const r = coachSuggest(it.meal, it.mode);
  if(r.reason==="done" || !r.options.length){
    let txt = hi+"tu as presque atteint ton objectif de calories ("+fmt(Math.max(0,L.kcal))+" kcal restantes).";
    if(L.protein > 10) txt += " Il manque encore "+fmt(L.protein)+" g de protéines : un shaker de whey à l'eau (environ 25 g de protéines pour 120 kcal) ou un skyr nature sont les options les plus légères.";
    else txt += " Si tu as faim, mise sur des légumes ou une boisson chaude.";
    return { text: txt, options: [] };
  }
  const T = r.target;
  const lbl = it.mode==="sweet" ? "sucrées, façon collation" : it.mode==="workout" ? "autour de ta séance" : it.mode==="protein" ? "pour combler tes protéines" : MEAL_FOR[r.meal];
  const nIdeas = r.options.length - (r.side||0);
  let txt = leftLine(L)+" Voici "+(nIdeas>1?"des idées":"une idée")+" "+lbl+" (cible : environ "+fmt(T.kcal)+" kcal"+(T.protein>3?" et "+fmt(T.protein)+" g de protéines":"")+").";
  if(r.side) txt += " Le repas est plafonné à 800 kcal : "+(r.side>1?"ajoute les collations proposées":"ajoute la collation proposée")+" à côté pour atteindre ton objectif.";
  if(it.mode==="workout") txt += ctx.trainedToday ? " Après la séance : protéines + glucides rapides pour récupérer." : " Avant la séance (1 h 30 à 2 h avant) : glucides faciles à digérer + un peu de protéines.";
  return { text: txt+frTxt, options: r.options, meal: r.meal };
}
const MEAL_CAP = {breakfast:"Petit-déjeuner", lunch:"Déjeuner", snack:"Collation", dinner:"Dîner"};

/* ---------- interface ---------- */
let chatLog = [];  // {from:"me"|"coach", text, options, meal}
const QUICK_BASE = ["Plan pour finir ma journée","Une recette avec du poulet et du riz","Qu'est-ce que je mange maintenant ?","Il me manque des protéines","Une idée sucrée","Que manger ce soir ?","Où j'en suis ?","Repas autour de ma séance"];
let QUICK = QUICK_BASE;
function quickList(){ return userDiet()==="omni" ? QUICK_BASE : QUICK_BASE.map(q=>q==="Une recette avec du poulet et du riz" ? "Une recette avec du tofu et du riz" : q); }
function renderCoachCard(){
  QUICK = quickList();
  const L = coachContext().left;
  const pill = (v,u,l)=>'<span class="cc-pill'+(v<0?' over':'')+'"><b>'+(v<0?"+"+fmt(-v):fmt(v))+'</b> '+u+' '+l+'</span>';
  const html = pill(L.kcal,"kcal","")+pill(L.protein,"g","prot.")+pill(L.carbs,"g","gluc.")+pill(L.fat,"g","lip.");
  document.getElementById("chatLeft").innerHTML = '<div class="cc-pills">'+html+'</div>';
  document.getElementById("chatChips").innerHTML = QUICK.map(q=>'<button type="button" class="qchip" data-ask="'+escapeHtml(q)+'">'+escapeHtml(q)+'</button>').join("");
}
/* Précise toujours comment l'aliment se pèse et se prépare, de façon réaliste :
   viandes/poissons et féculents pesés cuits, avec le poids avant cuisson pour cuisiner ;
   charcuterie prête à manger ; œufs selon la préparation. Rapport poids cuit / poids cru (moyennes). */
const COOK_RATIO = [
  [/riz complet/, 2.6], [/riz/, 2.8], [/pates/, 2.3], [/quinoa/, 2.7], [/lentilles/, 2.5], [/pois chiches/, 2.2], [/haricots rouges/, 2.4],
  [/poulet|dinde/, 0.75], [/steak|boeuf|porc/, 0.75], [/saumon|cabillaud|poisson/, 0.8], [/crevettes/, 0.85]
];
function coachStateTag(name, grams){
  const n = normTxt(name);
  const ratio = (COOK_RATIO.find(([re])=>re.test(n))||[])[1];
  const before = g=>fmt(Math.round(g/5)*5);
  if(/tranches/.test(n)) return "prêt à manger · ≈ "+Math.max(1, Math.round(grams/20))+" tranches";
  if(/\bcuit|\bcuite/.test(n)){
    if(!ratio) return "pesé cuit";
    return ratio > 1
      ? "pesé cuit · ≈ "+before(grams/ratio)+" g secs avant cuisson"
      : "pesé cuit · ≈ "+before(grams/ratio)+" g à cuire (poids acheté)";
  }
  if(/\bcru|\bcrue/.test(n)) return "se mange cru";
  if(/boeuf hache/.test(n)) return "poids acheté (avant cuisson) · ≈ "+before(grams*0.75)+" g une fois cuit";
  if(/omelette/.test(n)) return "omelette de "+Math.max(2, Math.round(grams/55))+" œufs";
  if(/au plat/.test(n)) return Math.max(1, Math.round(grams/60))+" œuf(s) au plat";
  if(/brouilles/.test(n)) return Math.max(1, Math.round(grams/55))+" œufs brouillés";
  if(/oeufs durs/.test(n)) return Math.max(1, Math.round(grams/55))+" œuf(s) dur(s), à la coque ou poché(s)";
  if(/flocons|creme de riz/.test(n)) return "poids sec, avant cuisson";
  if(/muesli/.test(n)) return "poids sec";
  if(/whey/.test(n)) return "poudre · "+(grams>=30 ? String(Math.round(grams/30*10)/10).replace(".", ",")+" dose(s) de 30 g" : "1 petite dose");
  if(/blanc d oeuf/.test(n)) return "≈ "+Math.max(1, Math.round(grams/33))+" blancs, cuits en omelette ou au plat";
  if(/thon/.test(n)) return "égoutté";
  if(/banane/.test(n)) return Math.max(1, Math.round(grams/120))+" banane(s)";
  if(/pomme\b/.test(n)) return Math.max(1, Math.round(grams/150))+" pomme(s)";
  if(/tofu/.test(n)) return "tel quel ou poêlé";
  return "";
}
let coachFridgeShown = false;
function optionHtml(o, mi, oi, meal, plan){
  const t = o.total; meal = o.meal || meal;
  return '<div class="co-card">'+(plan||o.side?'<div class="co-meal">'+(o.side?"Collation à côté":MEAL_CAP[meal])+'</div>':'')+(o.title?'<div class="co-title"'+(o.ai?' data-notr':'')+'>'+escapeHtml(o.title)+'</div>':'')+(o.tip?'<div class="co-tip"'+(o.ai?' data-notr':'')+'>'+escapeHtml(o.tip)+'</div>':'')+
    (coachFridgeShown&&o.missing&&!o.missing.length?'<div class="co-ok">Avec ce que tu as cité</div>':'')+
    o.items.map(i=>{ const st = coachStateTag(i.name, i.grams); return '<div class="co-row"><span>'+escapeHtml(i.name)+(st?'<small class="co-st">'+escapeHtml(st)+'</small>':'')+'</span><b>'+fmt(i.grams)+' g</b></div>'; }).join("")+
    (o.extra?'<div class="co-extra">À prévoir aussi : '+escapeHtml(o.extra)+'</div>':'')+
    '<div class="co-tot">'+fmt(t.kcal)+' kcal · P '+fmt(t.protein)+' · G '+fmt(t.carbs)+' · L '+fmt(t.fat)+'</div>'+
    '<button type="button" class="btn btn-sm btn-white co-add" data-coadd="'+mi+':'+oi+'">Ajouter '+MEAL_TO[meal||guessMeal()]+'</button></div>';
}
function renderChat(){
  const box = document.getElementById("chatMsgs");
  if(!chatLog.length){
    box.innerHTML = '<div class="chat-empty">Pose une question ou touche une suggestion. Je calcule à partir de ce que tu as déjà mangé aujourd\'hui.</div>';
    return;
  }
  box.innerHTML = chatLog.map((m,mi)=>{ coachFridgeShown = !!m.fridge; return m.from==="me"
    ? '<div class="msg me" data-notr>'+escapeHtml(m.text)+'</div>'
    : '<div class="msg coach">'+(m.pending?'<span class="typing"><i></i><i></i><i></i></span>':(m.ai?'<span data-notr style="white-space:pre-line">'+escapeHtml(m.text)+'</span>':escapeHtml(m.text)))+
        (!m.pending&&m.ex&&m.ex.length?'<div class="co-list">'+m.ex.map(exFigCardHtml).join("")+'</div>':'')+(m.note&&!m.pending?'<div class="co-tip" style="margin-top:6px">'+escapeHtml(m.note)+'</div>':'')+
        (m.options&&m.options.length?'<div class="co-list">'+m.options.map((o,oi)=>optionHtml(o,mi,oi,m.meal,m.plan)).join("")+
          (m.plan&&m.options.length>1?'<button type="button" class="btn btn-primary btn-block co-addall" data-coaddall="'+mi+'">Ajouter tout le plan au journal</button>':'')+'</div>':'')+
        (m.fridgeCta?'<button type="button" class="btn btn-sm btn-white" data-openfridge="1" style="margin-top:10px">Remplir mon frigo</button>':'')+'</div>';
  }).join("");
  exFigStart(box);
  box.scrollTop = box.scrollHeight;
}

function coachFoodList(){
  const seen = new Set(), out = [];
  allFoods().forEach(f=>{ if(seen.has(f.name) || out.length>=650 || !dietOK(f)) return; seen.add(f.name); out.push(f.name+"|"+Math.round(f.k)+"|"+f.p+"|"+f.c+"|"+f.f); });
  return out.join("\n");
}
async function coachAI(q, local){
  const ctx = coachContext();
  const r0 = x=>Math.round(x);
  let fr = ""; try{ const fams = (coachFridge && coachFridge.fams && coachFridge.fams.size) ? coachFridge.fams : null; if(fams) fr = [...fams].slice(0,60).join(", "); }catch(e){}
  const prompt =
    "Tu es le coach repas de l'utilisateur. Réponds en "+(LANG==="en"?"anglais":"français, en tutoyant")+", de façon concrète et motivante.\n"+
    "PROFIL ET JOURNÉE (calculés par l'app, fiables) : phase "+ctx.phase+", heure "+ctx.time+", prochain repas "+ctx.nextMeal+(ctx.trainedToday?", entraîné aujourd'hui":"")+".\n"+
    (userDiet()==="vegan" ? "Régime : VEGAN. Ne propose jamais de viande, poisson, œufs, produits laitiers, miel ni whey (protéines : tofu, tempeh, seitan, légumineuses, protéine végétale).\n" :
     userDiet()==="vegetarien" ? "Régime : VÉGÉTARIEN. Ne propose jamais de viande ni de poisson (œufs et laitiers autorisés).\n" : "")+
    "Objectif du jour : "+r0(ctx.goal.kcal)+" kcal, P "+r0(ctx.goal.protein)+" g, G "+r0(ctx.goal.carbs)+" g, L "+r0(ctx.goal.fat)+" g.\n"+
    "Déjà mangé : "+r0(ctx.eaten.kcal)+" kcal, P "+r0(ctx.eaten.protein)+", G "+r0(ctx.eaten.carbs)+", L "+r0(ctx.eaten.fat)+", fibres "+r0(dayFiber(todayLog.entries, entryFiber).sum)+" g sur "+FIBER_GOAL+" g conseillés"+(ctx.eatenToday.length?" ("+ctx.eatenToday.map(e=>e.name+" "+e.grams+" g").join(", ").slice(0,600)+")":"")+".\n"+
    "Reste : "+r0(ctx.left.kcal)+" kcal, P "+r0(ctx.left.protein)+", G "+r0(ctx.left.carbs)+", L "+r0(ctx.left.fat)+".\n"+
    (fr ? "Aliments que l'utilisateur veut utiliser : "+fr+".\n" : "")+
    (local.options && local.options.length ? "Propositions déjà calculées par l'app : "+local.options.map(o=>(o.title||"")+" = "+o.items.map(i=>i.name+" "+Math.round(i.grams)+" g").join(" + ")+" ("+r0(o.total.kcal)+" kcal)").join(" ; ")+".\n" : "")+
    "BASE D'ALIMENTS DE L'APP (nom|kcal|prot|gluc|lip pour 100 g) :\n"+coachFoodList()+"\n\n"+
    "QUESTION : "+q+"\n\n"+
    "Réponds avec ce JSON : {\"text\": réponse courte (80 mots max, chiffres arrondis), "+
    "\"meals\": [0 à 4 plats réels à proposer : {\"title\": nom du plat, \"meal\": \"breakfast\"|\"lunch\"|\"snack\"|\"dinner\", \"tip\": recette complète en 2 à 3 phrases (cuisson, assaisonnement), "+
    "\"items\": [{\"name\": nom EXACT copié de la base, \"grams\": poids en grammes}]}], "+
    "\"foods\": [TOUS les aliments ou plats cités dans la question qui ne sont PAS dans la base (même formulés autrement), avec ton estimation : {\"name\": nom propre, \"asked\": les mots exacts de l'utilisateur, \"grams\": portion mangée, \"kcal100\", \"p100\", \"c100\", \"f100\"}]}.\n"+
    "Les plats proposés doivent coller au « reste » du prochain repas (ou de la journée si on te demande un plan) et privilégier les protéines. "+
    "Ne suppose jamais qu'il manque un aliment à l'utilisateur : donne la recette complète avec tous ses ingrédients. Un déjeuner ou un dîner est une recette complète (protéine + féculent + légumes + matière grasse) de 800 kcal maximum ; s'il reste plus à manger, ajoute une collation à côté (meal \"snack\") pour compléter. "+
    "Si la question porte sur les calories d'un plat, donne le total chiffré dans text (kcal et macros de la portion).";
  const data = await sampleFn.json(prompt, { modelTier:"quick", cache:false });
  await offReady([].concat(data && data.meals || [], data && data.foods || []).slice(0,8).flatMap(m=>m && Array.isArray(m.items) ? m.items : [m]).map(x=>String(x && x.name || "")).filter(Boolean).slice(0,20));
  const options = [];
  (Array.isArray(data && data.meals) ? data.meals : []).slice(0,4).forEach(m=>{
    const items = (Array.isArray(m.items)?m.items:[]).map(it=>{
      const g = Math.round(Number(it.grams)); if(!(g>0 && g<=1500)) return null;
      const f = findFood(String(it.name||"")) || bestFoodMatch(String(it.name||"")); return f ? itemOf(f, g) : null;
    }).filter(Boolean);
    if(!items.length) return;
    const meal = MEALS.some(x=>x.id===m.meal) ? m.meal : ctx.nextMeal;
    options.push({ title:String(m.title||"").slice(0,80), tip:String(m.tip||"").slice(0,360), items, total:totalOf(items), meal, ai:true });
  });
  (Array.isArray(data && data.foods) ? data.foods : []).slice(0,4).forEach(x=>{
    const v = [x.kcal100,x.p100,x.c100,x.f100].map(Number); const g = Math.round(Number(x.grams));
    if(!v.every(Number.isFinite) || v[0]<0 || v[0]>900 || !(g>0 && g<=2000)) return;
    const name = String(x.name||"").slice(0,80); if(!name) return;
    if(/ibuprof|parac[eé]tamol|doliprane|aspirine|m[eé]dicament|comprim[eé]|g[eé]lule|anti.?inflam/i.test(name)) return; // jamais de médicament dans le journal
    const known = findFood(name) || bestFoodMatch(name);
    const m = known ? {k:known.k,p:known.p,c:known.c,f:known.f} : fixMacros(v[0],v[1],v[2],v[3]);
    if(!known){ try{ saveCustomFood({ name, k:m.k, p:m.p, c:m.c, f:m.f, state:"cuit", aliases:[String(x.asked||"")] }); }catch(e){} }
    const it = itemOf({name: known?known.name:name, k:m.k, p:m.p, c:m.c, f:m.f}, g);
    options.push({ title:(known?"":"≈ ")+(known?known.name:name), tip: known ? "" : "Estimation IA, ajoutée à ta base", items:[it], total:totalOf([it]), meal:ctx.nextMeal, food:true });
  });
  return { text: String((data && data.text) || "").trim().slice(0,1200), options };
}
async function askCoach(q){
  q = String(q||"").trim(); if(!q) return;
  chatLog.push({from:"me", text:q});
  if(coachIsExQuestion(q)){
    const cands = exMentioned(q).filter(exHasFig);
    const em = { from:"coach", text:coachExLocal(cands), ex:cands.slice(0,1) };
    chatLog.push(em);
    if(sampleFn){
      em.pending = true; renderChat();
      try{ const ai = await coachExAI(q, cands); if(ai.text){ em.text = ai.text; em.ai = true; } const ex = ai.ex.filter(exHasFig); if(ex.length) em.ex = cands.length && !ex.includes(cands[0]) ? [cands[0]].concat(ex).slice(0,3) : ex; }
      catch(e){ em.note = aiErrMsg(e); }
      em.pending = false;
    }
    renderChat(); return;
  }
  const local = localReply(q);
  const msg = { from:"coach", text:local.text, options:local.options, meal:local.meal, plan:local.plan, fridge: !!(coachFridge && coachFridge.fams.size), fridgeCta: local.fridgeCta };
  chatLog.push(msg);
  if(!(window.fcLocalAI && typeof window.fcLocalAI.respond === "function") && sampleFn){
    msg.pending = true; renderChat();
    try{
      const ai = await coachAI(q, local);
      if(ai.text) msg.text = ai.text;
      if(ai.options.length){ msg.options = ai.options; const ms = ai.options.filter(o=>!o.food); msg.plan = ms.length>1 && new Set(ms.map(o=>o.meal)).size>1; }
      msg.ai = true;
    }catch(e){ msg.text = local.text; msg.note = aiErrMsg(e); }
    msg.pending = false;
  }
  else if(window.fcLocalAI && typeof window.fcLocalAI.respond === "function"){
    msg.pending = true; renderChat();
    try{
      const ai = await window.fcLocalAI.respond({ question:q, context:coachContext(), options:local.options.map(o=>({items:o.items.map(i=>({name:i.name, grams:i.grams})), total:o.total})), draft:local.text });
      if(ai && typeof ai === "string" && ai.trim()) msg.text = ai.trim();
    }catch(e){}
    msg.pending = false;
  }
  renderChat();
}
function openChat(q){
  renderCoachCard(); renderChat(); openSheet("sheetChat");
  if(q) askCoach(q);
}
document.getElementById("ccOpen").addEventListener("click", ()=>openChat());
document.addEventListener("click", e=>{
  const a = e.target.closest("[data-ask]");
  if(a){ if(document.getElementById("sheetChat").classList.contains("open")) askCoach(a.dataset.ask); else openChat(a.dataset.ask); return; }
  const b = e.target.closest("[data-coadd]");
  if(b){
    const [mi, oi] = b.dataset.coadd.split(":").map(Number);
    const m = chatLog[mi], o = m && m.options && m.options[oi]; if(!o) return;
    const meal = o.meal || m.meal || guessMeal(), time = nowTime();
    const added = o.items.map(i=>({ id:"e"+Date.now()+Math.random().toString(36).slice(2,7), name:i.name, time, meal, grams:Math.round(i.grams), kcal:i.kcal, protein:i.protein, carbs:i.carbs, fat:i.fat }));
    todayLog.entries.push(...added);
    renderToday(); saveTodayLog(); renderCoachCard();
    b.textContent = "Ajouté"; b.disabled = true;
    showUndoToast("Ajouté "+MEAL_TO[meal], ()=>{ const ids = new Set(added.map(x=>x.id)); todayLog.entries = todayLog.entries.filter(x=>!ids.has(x.id)); renderToday(); saveTodayLog(); renderCoachCard(); b.textContent = "Ajouter "+MEAL_TO[meal]; b.disabled = false; });
  }
});
document.addEventListener("click", e=>{
  const b = e.target.closest("[data-coaddall]"); if(!b) return;
  const m = chatLog[+b.dataset.coaddall]; if(!m || !m.options) return;
  const time = nowTime(), added = [];
  m.options.forEach(o=>o.items.forEach(i=>added.push({ id:"e"+Date.now()+Math.random().toString(36).slice(2,7), name:i.name, time, meal:o.meal||m.meal||guessMeal(), grams:Math.round(i.grams), kcal:i.kcal, protein:i.protein, carbs:i.carbs, fat:i.fat })));
  todayLog.entries.push(...added);
  renderToday(); saveTodayLog(); renderCoachCard();
  b.textContent = "Plan ajouté"; b.disabled = true;
  showUndoToast("Plan ajouté au journal", ()=>{ const ids = new Set(added.map(x=>x.id)); todayLog.entries = todayLog.entries.filter(x=>!ids.has(x.id)); renderToday(); saveTodayLog(); renderCoachCard(); b.textContent = "Ajouter tout le plan au journal"; b.disabled = false; });
});
/* ----- Scan code-barres (Open Food Facts) ----- */
let scanStream = null, scanReader = null, scanLoop = null, scanBusy = false, scanFor = "food"; // scanFor : "food" (repas) ou "supp" (complément)
function setScanMsg(t, err){ const m = document.getElementById("scanMsg"); m.textContent = t; m.className = "hint"+(err?" err":""); }
function loadScript(src, integrity){ return new Promise((res, rej)=>{ const sc = document.createElement("script"); if(integrity){ sc.integrity = integrity; sc.crossOrigin = "anonymous"; } sc.src = src; sc.onload = res; sc.onerror = ()=>rej(new Error("load")); document.head.appendChild(sc); }); }
function stopScan(){
  clearTimeout(scanLoop);
  if(scanReader){ try{ scanReader.reset(); }catch(e){} scanReader = null; }
  if(scanStream){ scanStream.getTracks().forEach(t=>t.stop()); scanStream = null; }
  const v = document.getElementById("scanVideo"); if(v) v.srcObject = null;
}
const SCAN_VIDEO = { facingMode:"environment", width:{ ideal:1280 }, height:{ ideal:720 } }; // assez fin pour les petits codes des flacons
async function openScan(target){
  scanFor = target==="supp" ? "supp" : "food";
  scanBusy = false;
  document.getElementById("scanCode").value = "";
  setScanMsg("Ouverture de la caméra…");
  openSheet("sheetScan");
  const video = document.getElementById("scanVideo");
  if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){ setScanMsg("Caméra indisponible ici : tape le code à la main.", true); return; }
  try{
    if("BarcodeDetector" in window && (await BarcodeDetector.getSupportedFormats()).includes("ean_13")){
      const ok = await BarcodeDetector.getSupportedFormats();
      const det = new BarcodeDetector({ formats:["ean_13","ean_8","upc_a","upc_e","code_128","code_39","data_matrix"].filter(f=>ok.includes(f)) });
      scanStream = await navigator.mediaDevices.getUserMedia({ video:SCAN_VIDEO, audio:false });
      video.srcObject = scanStream; await video.play();
      setScanMsg("Vise le code-barres du produit.");
      const tick = async ()=>{
        if(!scanStream) return;
        try{ const r = await det.detect(video); const c = (r||[]).map(x=>scannedCode(x.rawValue, x.format)).find(Boolean); if(c){ onScanCode(c); return; } }catch(e){}
        scanLoop = setTimeout(tick, 200);
      };
      tick();
    } else {
      if(!window.ZXing) await loadScript("https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js", "sha256-18yPad1wvc86wAya5XK/KsufQTK6N5xy34QuTbkYZS0=");
      if(!document.getElementById("sheetScan").classList.contains("open")) return;
      const hints = new Map();
      hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8, ZXing.BarcodeFormat.UPC_A, ZXing.BarcodeFormat.UPC_E, ZXing.BarcodeFormat.CODE_128, ZXing.BarcodeFormat.CODE_39, ZXing.BarcodeFormat.DATA_MATRIX]);
      scanReader = new ZXing.BrowserMultiFormatReader(hints, 250);
      setScanMsg("Vise le code-barres du produit.");
      await scanReader.decodeFromConstraints({ video:SCAN_VIDEO }, video, res=>{ const c = res && scannedCode(res.getText(), ZXing.BarcodeFormat[res.getBarcodeFormat()]); if(c) onScanCode(c); });
    }
  }catch(e){
    stopScan();
    setScanMsg(e && e.name==="NotAllowedError" ? "Accès à la caméra refusé : autorise-le dans les réglages du téléphone, ou tape le code." : "Caméra indisponible : tape le code à la main.", true);
  }
}
async function onScanCode(code){
  code = barcodeOf(code);
  if(scanBusy) return;
  if(code.length < 8){ setScanMsg("Code incomplet : il faut 8 à 13 chiffres.", true); return; }
  scanBusy = true; stopScan();
  try{ if(navigator.vibrate) navigator.vibrate(60); }catch(e){}
  setScanMsg("Code "+code+" : recherche du produit…");
  const forSupp = scanFor==="supp";
  const known = customFoods.find(f=>f.barcode===code) || baseFoods.find(f=>f.barcode===code);
  const use = f=>{ closeSheet("sheetScan"); if(forSupp) useScannedSupp(f); else useScannedFood(f); };
  // un complément a aussi besoin de la dose : sans elle, on relit la fiche du produit
  if(known && (!forSupp || known.serving || known.unit)){ use(known); return; }
  const still = ()=>scanBusy && document.getElementById("sheetScan").classList.contains("open"); // fenêtre fermée entre-temps : on n'ouvre rien
  try{
    const r = await withTimeout(fetch("https://world.openfoodfacts.org/api/v2/product/"+code+".json?product_type=all&fields=product_name,product_name_fr,product_name_en,abbreviated_product_name,generic_name_fr,generic_name,brands,quantity,nutriments,serving_quantity"), 9000);
    if(!r) throw new Error("timeout");
    const j = await r.json();
    if(!still()) return;
    const pr = j && j.product;
    const { miss, ...label } = offLabel(pr);
    if(known){ use(Object.assign({}, known, { serving:label.serving })); return; }
    const named = !!(pr && ["product_name_fr","product_name","product_name_en","abbreviated_product_name","generic_name_fr","generic_name"].some(x=>String(pr[x]||"").trim()));
    // un complément sans valeurs (créatine, vitamines) reste utile pour son nom et sa dose ;
    // pour un aliment sans kcal, l'IA peut les compléter si le produit a un nom et au moins une autre valeur
    const usable = pr && (!miss.includes("k") || (named && (forSupp || (sampleFn && miss.length < 4))));
    if(!usable){
      if(!barcodeOk(code)){ scanBusy = false; setScanMsg("Code "+code+" introuvable : vérifie les chiffres.", true); return; }
      scanBusy = true;
      setScanMsg("Absent d'Open Food Facts : recherche sur internet…");
      let hit = null;
      if(named) hit = { name:scanProductName(pr, code), brand:"" };   // fiche sans valeurs : son nom suffit
      else try{ hit = window.fcShared ? await withTimeout(window.fcShared.lookup(code), 9000) : null; }catch(e){}
      if(!still()) return;
      closeSheet("sheetScan");
      if(forSupp) newScannedSupp(code, hit); else newScannedFood(code, hit);
      return;
    }
    const food = Object.assign({ name:scanProductName(pr, code).slice(0,70) }, label, { barcode:code });
    if(miss.length) food.miss = miss;
    // fiche remplie par dose : on remet les valeurs pour 100 g avant de les partager
    const fixed = suppFromLabel(food, suppTypeOf(food.name));
    if(fixed.perDose){ const d = suppDose(fixed.per100, 100); Object.assign(food, d, { perDose:true }); }
    // étiquette complète et cohérente : enregistrée tout de suite, pour ce compte et pour tous ;
    // sinon elle l'est une fois corrigée par l'IA ou complétée par la personne (saveTypedScan)
    if(!macroIssue(food)) saveCustomFood(Object.assign({ source:"user" }, food));
    use(Object.assign({ custom:true, source:"user" }, food));
  }catch(e){
    if(!still()) return;
    if(known){ use(known); return; }
    scanBusy = false; setScanMsg("Impossible de joindre Open Food Facts (connexion ?). Réessaie ou saisis le produit à la main.", true);
  }
}
function scanProductName(pr, code){
  const clean = x=>String(x||"").replace(/\s+/g," ").trim();
  let base = clean(pr.product_name_fr) || clean(pr.product_name) || clean(pr.product_name_en) || clean(pr.abbreviated_product_name) || clean(pr.generic_name_fr) || clean(pr.generic_name);
  if(base && base === base.toUpperCase() && /[A-Z]/.test(base)) base = base.charAt(0) + base.slice(1).toLowerCase();
  if(!base) base = "Produit "+code;
  let brand = clean(String(pr.brands||"").split(",")[0]).replace(/(^|[^&\w])(SA\/NV|S\.?A\.?S?|N\.?V|SARL|SERVICES|GMBH|LTD|INC|S\.?P\.?A|B\.?V|AG|CO)\b\.?/gi, "$1").replace(/[\s,.\-–]+$/,"").trim();
  if(brand && brand === brand.toUpperCase() && brand.length > 4) brand = brand.toLowerCase().replace(/(^|[\s\-'])\S/g, m=>m.toUpperCase());
  let name = base;
  const bt = tokens(brand)[0] || normTxt(brand);
  if(brand && !normTxt(name).includes(normTxt(brand)) && !(bt && bt.length >= 3 && normTxt(name).includes(bt))) name += " – "+brand;
  const q = clean(pr.quantity);
  if(q && q.length <= 12 && !normTxt(name).includes(normTxt(q))) name += " ("+q+")";
  return name;
}
let scannedFood = null;
/* produit scanné dont l'étiquette était incomplète : enregistré avec les valeurs que la personne a complétées (pour 100 g) */
function saveTypedScan(food, name, vals, average){
  if(customFoods.some(x=>x.barcode===food.barcode) || baseFoods.some(x=>x.barcode===food.barcode)) return false;
  if(!MACRO_KEYS.every(x=>typeof vals[x]==="number" && isFinite(vals[x]) && vals[x]>=0)) return false;
  // nog : des valeurs moyennes ne sont pas celles de la marque, elles restent dans ce compte
  saveCustomFood({ name:String(name).slice(0,70), k:vals.k, p:vals.p, c:vals.c, f:vals.f, fb:food.fb, barcode:food.barcode, serving:food.serving, unit:food.unit, source:"user", typed:true, nog:average || undefined });
  return true;
}
/* chiffres impossibles : refusés une fois, puis gardés pour cette personne seulement si elle insiste */
let oddOnce = "";
function refuseOdd(name, vals, hintId){
  if(!macroIssue(Object.assign({ name }, vals))) return false;
  const sig = JSON.stringify([name, vals]);
  if(oddOnce===sig){ oddOnce = ""; return false; }
  oddOnce = sig;
  const h = document.getElementById(hintId); h.style.display = "";
  h.textContent = "⚠ Chiffres impossibles : les calories ne correspondent pas aux macros. Vérifie l'étiquette. Si tu enregistres quand même, ce produit restera visible par toi seul.";
  h.scrollIntoView({ block:"center" });
  return true;
}
/* « Valeurs fausses » : envoie un ticket à vérifier ; le produit reste visible, personne ne peut le retirer aux autres */
let reportFood = null;
function showReport(btnId, f){
  const b = document.getElementById(btnId);
  // dans la base commune, ou fiche Open Food Facts envoyée à l'instant (pas une saisie privée)
  const on = !!(f && f.barcode && window.fcShared && (baseFoods.some(x=>x.barcode===f.barcode) || (!f.typed && !f.nog && shareTried.has(f.barcode))));
  reportFood = on ? f : null; b.style.display = on ? "" : "none"; b.dataset.sure = ""; b.textContent = "Valeurs fausses ?";
}
/* readVals : valeurs affichées, pour 100 g (null si elles ne peuvent pas être lues) */
async function reportShared(btnId, hintId, readVals){
  const b = document.getElementById(btnId), f = reportFood, h = document.getElementById(hintId); if(!f) return;
  h.style.display = "";
  if(!b.dataset.sure){
    b.dataset.sure = "1"; b.textContent = "Envoyer le signalement";
    h.textContent = "Si tu as le paquet, corrige d'abord les chiffres ci-dessous, puis envoie.";
    return;
  }
  const v = readVals(), base = baseFoods.find(x=>x.barcode===f.barcode) || f;
  const changed = v && MACRO_KEYS.every(x=>isFinite(v[x])) && MACRO_KEYS.some(x=>Math.abs(v[x]-base[x]) > Math.max(0.5, base[x]*0.01));
  b.disabled = true; let r = null;
  try{ r = await window.fcShared.report(f.barcode, changed ? v : null); }catch(e){}
  b.disabled = false;
  h.textContent = !r ? "Signalement impossible pour le moment (connexion ?). Réessaie plus tard."
    : r.ok ? "Merci, c'est envoyé. Ce produit va être vérifié."
    : r.reason==="deja" ? "Tu as déjà signalé ce produit, il va être vérifié."
    : r.reason==="quota" ? "Trop de signalements aujourd'hui : réessaie demain." : "Ce produit n'est pas dans la base commune.";
  if(r) showReport(btnId, null);
}
function useScannedFood(f){
  closeSheet("sheetMeal");
  openSingleFoodSheet();
  document.getElementById("fName").value = f.name;
  const g = document.getElementById("fGrams"); g.value = !f.unit && f.serving || 100; g.dataset.touched = "1";
  applyFoodMatch(f);
  scannedFood = f;
  document.getElementById("fMatchHint").textContent = "✓ Produit scanné · valeurs pour 100 g (Open Food Facts)"+(f.serving && !f.unit ? " · portion indiquée sur le paquet : "+f.serving+" g" : "")+". Ajuste la quantité si besoin. Le nom est modifiable : il sera retenu pour ce code-barres.";
}
/* aliment sans fiche complète : son nom et les valeurs du paquet, saisis une fois ; partagés une fois confirmés par d'autres */
function newScannedFood(code, hit){
  closeSheet("sheetMeal");
  openSingleFoodSheet();
  scannedFood = { barcode:code, unknown:true, name:"" };
  if(hit) document.getElementById("fName").value = hit.brand && !normTxt(hit.name).includes(normTxt(hit.brand)) ? hit.name+" – "+hit.brand : hit.name;
  const h = document.getElementById("fMatchHint");
  h.style.display = "";
  h.textContent = (hit ? "Trouvé sur internet, sans ses macros. Vérifie le nom et recopie les valeurs pour 100 g du paquet."
    : "Introuvable, même sur internet. Écris son nom avec la marque et les valeurs pour 100 g du paquet.")+" Un complément se scanne depuis « Compléments ».";
}
document.addEventListener("click", e=>{ const b = e.target.closest("[data-openscan]"); if(b) openScan(b.dataset.openscan); });
document.getElementById("scanGo").addEventListener("click", ()=>{ scanBusy = false; onScanCode(document.getElementById("scanCode").value); });
document.getElementById("scanCode").addEventListener("keydown", e=>{ if(e.key==="Enter"){ e.preventDefault(); document.getElementById("scanGo").click(); } });

/* ----- Mon frigo ----- */
const FRIDGE_QUICK = ["Poulet","Dinde","Bœuf haché","Steak de bœuf","Saumon","Thon en boîte","Poisson blanc","Crevettes","Œufs","Jambon / blanc de volaille","Tofu",
  "Riz","Pâtes","Quinoa","Pommes de terre","Patate douce","Semoule","Lentilles","Flocons d'avoine","Crème de riz","Pain","Tortillas","Galettes de riz",
  "Skyr","Fromage blanc","Yaourt grec","Cottage cheese","Lait","Whey","Fromage râpé / emmental","Feta",
  "Brocoli","Haricots verts","Courgette","Épinards","Carottes","Tomates","Poivrons","Champignons","Salade","Avocat","Banane","Pomme","Fruits rouges","Amandes / noix","Beurre de cacahuète"];
function saveFridge(list){ profile.fridge = [...new Set(list)]; saveProfile(); renderFridge(); try{ renderCoachCard(); }catch(e){} }
function renderFridge(){
  const L = fridgeList();
  document.getElementById("frList").innerHTML = L.length ? L.map(x=>'<span class="fr-chip">'+escapeHtml(x)+'<button type="button" data-frdel="'+escapeHtml(x)+'" aria-label="Retirer">✕</button></span>').join("") : '<span class="fr-empty">Ton frigo est vide.</span>';
  document.getElementById("frQuick").innerHTML = FRIDGE_QUICK.map(x=>'<button type="button" data-fradd="'+escapeHtml(x)+'"'+(L.includes(x)?' class="on"':'')+'>+ '+escapeHtml(x)+'</button>').join("");
}
function openFridge(){ renderFridge(); document.getElementById("frIn").value = ""; document.getElementById("frSug").classList.remove("open"); openSheet("sheetFridge"); }
document.getElementById("frIn").addEventListener("input", ()=>{
  const box = document.getElementById("frSug"), q = normTxt(document.getElementById("frIn").value);
  if(q.length < 2){ box.classList.remove("open"); return; }
  const seen = new Set(), list = [];
  FRIDGE_QUICK.filter(x=>normTxt(x).includes(q)).forEach(x=>{ if(!seen.has(x)){ seen.add(x); list.push(x); } });
  allFoods().forEach(f=>{ const k = normTxt(f.name); if(k.includes(q)){ const lab = famOf(k); if(!seen.has(lab)){ seen.add(lab); list.push(lab); } } });
  if(!list.length){ box.classList.remove("open"); return; }
  box.innerHTML = list.slice(0,8).map(x=>'<button type="button" data-fradd="'+escapeHtml(x)+'">'+escapeHtml(x)+'</button>').join("");
  box.classList.add("open");
});
document.getElementById("frIn").addEventListener("keydown", e=>{ if(e.key==="Enter"){ e.preventDefault(); const b = document.querySelector("#frSug [data-fradd]"); if(b) b.click(); } });
document.addEventListener("click", e=>{
  const o = e.target.closest("[data-openfridge]"); if(o){ openFridge(); return; }
  const a = e.target.closest("[data-fradd]");
  if(a){ saveFridge(fridgeList().concat([a.dataset.fradd])); document.getElementById("frIn").value = ""; document.getElementById("frSug").classList.remove("open"); return; }
  const d = e.target.closest("[data-frdel]");
  if(d){ saveFridge(fridgeList().filter(x=>x!==d.dataset.frdel)); return; }
  if(!e.target.closest("#frSug") && e.target.id!=="frIn"){ const sg = document.getElementById("frSug"); if(sg) sg.classList.remove("open"); }
});
document.getElementById("frClear").addEventListener("click", ()=>saveFridge([]));
document.getElementById("frAsk").addEventListener("click", ()=>{ closeSheet("sheetFridge"); openChat("Que faire avec mon frigo ?"); });

document.getElementById("chatForm").addEventListener("submit", e=>{ e.preventDefault(); const i = document.getElementById("chatInput"); const q = i.value; i.value = ""; askCoach(q); });

/* ========== RENDER: TODAY ========== */
function renderToday(){
  try{ renderDayEditBar(); }catch(e){}
  const TG = goalsFor(LOGKEY);
  const DT = dayTotals(todayLog.entries), eaten = DT.kcal;
  const act = activityKcal(todayLog);
  const left = Math.max(0, TG.kcal + act.bonus - eaten);
  const pct = clamp(eaten/Math.max(1,TG.kcal),0,1);
  const C = 2*Math.PI*54;
  document.getElementById("ringFg").setAttribute("stroke-dasharray", C);
  document.getElementById("ringFg").setAttribute("stroke-dashoffset", C*(1-pct));
  document.getElementById("ringFg").style.stroke = eaten > TG.kcal + act.bonus ? "var(--amber)" : "";
  animateNum(document.getElementById("kcalLeft"), left);
  animateNum(document.getElementById("kcalEaten"), eaten);
  document.getElementById("kcalGoalTxt").textContent = fmt(TG.kcal);
  document.getElementById("kcalBurned").textContent = fmt(act.total)+(act.bonus>0?" (+"+fmt(act.bonus)+")":"");
  try{ renderActivity(); }catch(e){}
  try{ renderHero(eaten, act); }catch(e){}
  try{ renderCoachCard(); }catch(e){}

  const prot = DT.protein, carb = DT.carbs, fat = DT.fat;
  const macros = [
    {l:"Protéines", v:prot, g:profile.protGoal, cls:"p-fill"},
    {l:"Glucides", v:carb, g:TG.carb, cls:"c-fill"},
    {l:"Lipides", v:fat, g:profile.fatGoal, cls:"f-fill"}
  ];
  const FB = dayFiber(todayLog.entries, entryFiber);
  macros.push({l:"Fibres", v:FB.sum, g:FIBER_GOAL, cls:"fb-fill", more:FB.na>0}); // « + » : des aliments n'ont pas de donnée
  document.getElementById("macroBars").innerHTML = macros.map(m=>{
    const p = clamp(m.v/Math.max(1,m.g),0,1)*100;
    return '<div class="macro-row"><div class="lbl">'+m.l+'</div><div class="bar-track"><div class="bar-fill '+m.cls+'" style="width:'+p+'%"></div></div><div class="val"><b>'+fmt(m.v)+(m.more?'+':'')+'</b><small>sur '+fmt(m.g)+' g</small></div></div>';
  }).join("") + microHtml(todayLog.entries);

  const list = document.getElementById("mealList");
  const groups = MEALS.concat([{id:"supp", label:"Compléments", emoji:""}]);
  list.innerHTML = groups.map(m=>{
    const items = todayLog.entries.filter(e=>mealOf(e)===m.id);
    if(m.id==="supp" && !items.length) return "";
    const k = items.reduce((s,e)=>s+(e.kcal||0),0);
    const favs = m.id==="supp" ? [] : favsFor(m.id);
    const favHtml = favs.length && !items.length ? '<div class="mg-favs">'+favs.map(f=>'<button type="button" class="mg-fav" data-fav="'+f.id+'" data-favmeal="'+m.id+'">★ <b>'+escapeHtml(f.name)+'</b> <span>· '+fmt(mealKcal(f))+' kcal</span></button>').join("")+'</div>' : "";
    const real = items.filter(e=>!e.fromSupplement);
    const starred = m.id!=="supp" && real.length && favMatching(m.id, real);
    const star = m.id!=="supp" && real.length ? '<button type="button" class="mg-star'+(starred?' on':'')+'" data-star="'+m.id+'" aria-pressed="'+(starred?'true':'false')+'" aria-label="'+(starred?'Retirer des favoris':'Garder ce repas en favori')+'" title="'+(starred?'Retirer des favoris':'Garder en favori')+'"><svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg></button>' : '';
    return '<div class="meal-group"><div class="mg-head"><div class="mg-title"><i class="mdot mdot-'+m.id+'"></i>'+m.label+(items.length?'<span class="mg-k">'+fmt(k)+' kcal</span>':'')+'</div>'+star+
      (m.id!=="supp"?'<button class="mg-add" data-addmeal="'+m.id+'" aria-label="Ajouter : '+m.label+'"><svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M10 4v12M4 10h12"/></svg></button>':'')+'</div>'+
      (items.length ? items.map(e=>
        (e.fromSupplement
          ? '<div class="meal-item"><div><div class="mi-name" data-notr>'+escapeHtml(foodLabel(e.name))+'</div></div><div class="mi-right"><span class="mi-kc">'+fmt(e.kcal||0)+' <small>kcal</small></span><button class="mi-del" data-del="'+e.id+'" aria-label="Retirer">✕</button></div></div>'
          : '<button type="button" class="meal-item" data-edit="'+e.id+'"><span><span class="mi-name" data-notr>'+escapeHtml(foodLabel(e.name))+'</span><span class="mi-sub">'+fmt(e.grams||0)+' g</span></span><span class="mi-kc">'+fmt(e.kcal||0)+' <small>kcal</small></span></button>')
      ).join("") : favHtml)+'</div>';
  }).join("");
  list.querySelectorAll("[data-del]").forEach(btn=>btn.addEventListener("click", ev=>{ ev.stopPropagation(); deleteEntry(btn.dataset.del); }));
  list.querySelectorAll("[data-edit]").forEach(row=>row.addEventListener("click", ()=>openEditEntry(row.dataset.edit)));
  list.querySelectorAll("[data-addmeal]").forEach(btn=>btn.addEventListener("click", ()=>openMealSheet(btn.dataset.addmeal)));
  list.querySelectorAll("[data-fav]").forEach(btn=>btn.addEventListener("click", ()=>{
    const f = (profile.savedMeals||[]).find(x=>x.id===btn.dataset.fav); if(!f) return;
    addEntries(f.items.map(i=>Object.assign({}, i, { meal: btn.dataset.favmeal })), "« "+f.name+" »");
  }));
  list.querySelectorAll("[data-star]").forEach(btn=>btn.addEventListener("click", ()=>{
    const mid = btn.dataset.star;
    const its = todayLog.entries.filter(e=>!e.fromSupplement && mealOf(e)===mid);
    const old = (profile.savedMeals||[]).slice();
    const cur = favMatching(mid, its);
    if(cur){
      profile.savedMeals = old.filter(x=>x.id!==cur.id); saveProfile(); renderToday();
      showUndoToast("Retiré des favoris", ()=>{ profile.savedMeals = old; saveProfile(); renderToday(); });
      return;
    }
    // remplace l'ancien favori par défaut de ce repas (« Mon petit-déj habituel »), garde les autres
    const fav = { id:"m"+Date.now(), name:FAV_NAME[mid], meal:mid, items: its.map(e=>({name:e.name, grams:e.grams||0, kcal:e.kcal||0, protein:e.protein||0, carbs:e.carbs||0, fat:e.fat||0})) };
    profile.savedMeals = old.filter(x=>!(x.meal===mid && x.name===FAV_NAME[mid])).concat([fav]); saveProfile(); renderToday();
    showUndoToast("★ « "+fav.name+" » enregistré : demain, un clic suffit", ()=>{ profile.savedMeals = old; saveProfile(); renderToday(); });
  }));
  renderTodayReminders();
}

function remCfg(){ return Object.assign({ w:true, wt:"09:00", m:true, s:true, notif:false }, profile.reminders||{}); }
function dueReminders(){
  const R = remCfg(), now = nowTime(), out = [];
  if(R.w && !weights[DKEY] && now >= R.wt) out.push({ key:"w", title:"Pèse-toi à jeun", sub:"Pas encore de poids aujourd'hui", act:"weight", btn:"Noter" });
  if(R.m){
    const has = id=>todayLog.entries.some(e=>mealOf(e)===id);
    const any = todayLog.entries.some(e=>!e.fromSupplement);
    if(now >= "10:30" && now < "14:30" && !any) out.push({ key:"m-breakfast", title:"Petit-déjeuner pas encore noté", sub:"Ajoute-le pour garder des totaux justes", act:"meal:breakfast", btn:"+ Ajouter" });
    if(now >= "14:30" && !has("lunch")) out.push({ key:"m-lunch", title:"Déjeuner pas encore noté", sub:"Ajoute-le pour garder des totaux justes", act:"meal:lunch", btn:"+ Ajouter" });
    if(now >= "21:30" && !has("dinner")) out.push({ key:"m-dinner", title:"Dîner pas encore noté", sub:"Ajoute-le pour garder des totaux justes", act:"meal:dinner", btn:"+ Ajouter" });
  }
  return out;
}
function renderTodayReminders(){
  const rems = dueReminders();
  const card = document.getElementById("supplReminderCard");
  if(!rems.length){ card.style.display="none"; return; }
  card.style.display="";
  document.getElementById("reminderList").innerHTML = rems.map(r=>
    '<div class="supp-card"><span class="rem-ico">!</span><div class="supp-main"><div class="sn">'+escapeHtml(r.title)+'</div><div class="sd">'+escapeHtml(r.sub)+'</div></div><button type="button" class="btn btn-sm btn-ghost" data-remact="'+r.act+'">'+r.btn+'</button></div>'
  ).join("");
  document.getElementById("reminderList").querySelectorAll("[data-remact]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const a = btn.dataset.remact;
      if(a==="weight"){ const i = document.getElementById("wInput"); const c = i.closest(".card"); if(c) c.classList.remove("collapsed"); i.scrollIntoView({block:"center", behavior:"smooth"}); setTimeout(()=>i.focus(), 300); }
      else if(a.startsWith("meal:")) openMealSheet(a.slice(5));
    });
  });
}
/* notifications : envoyées quand l'app est ouverte ou en arrière-plan (une fois par rappel et par jour) */
function notifyDue(){
  try{
    if(!("Notification" in window) || Notification.permission!=="granted" || !remCfg().notif || remCfg().push) return;
    const list = dueReminders();
    if(remCfg().s) supplements.forEach(sp=>{
      const taken = suppTakenToday[sp.id]||[];
      const next = sp.times.find((t,i)=>i>=taken.length);
      if(next && next <= nowTime()) list.push({ key:"s-"+sp.id+"-"+next, title:"Complément : "+sp.name, sub:(sp.dose?sp.dose+" · ":"")+"prévu à "+next });
    });
    const k = "fc_notified_"+DKEY; let done = {};
    try{ done = JSON.parse(localStorage.getItem(k)||"{}"); }catch(e){}
    const fresh = list.filter(r=>!done[r.key]);
    if(!fresh.length) return;
    fresh.forEach(r=>{ done[r.key] = 1; });
    localStorage.setItem(k, JSON.stringify(done));
    const show = (reg)=>fresh.forEach(r=>{
      const opt = { body:tr(r.sub), tag:r.key, icon:"icon-192.png", badge:"icon-192.png" };
      if(reg) reg.showNotification(tr(r.title), opt); else { try{ new Notification(tr(r.title), opt); }catch(e){} }
    });
    if(navigator.serviceWorker && navigator.serviceWorker.getRegistration) navigator.serviceWorker.getRegistration().then(reg=>show(reg||null)).catch(()=>show(null));
    else show(null);
  }catch(e){}
}
setInterval(()=>{ try{ renderTodayReminders(); notifyDue(); }catch(e){} }, 60000);
document.addEventListener("visibilitychange", ()=>{ if(!document.hidden){ try{ renderTodayReminders(); notifyDue(); }catch(e){} } });


/* ========== DATES ========== */
function addDays(ds, n){ const d = new Date(ds+"T12:00:00"); d.setDate(d.getDate()+n); return ymdStr(d); }
function mondayOf(ds){ const d = new Date(ds+"T12:00:00"); const k = (d.getDay()+6)%7; d.setDate(d.getDate()-k); return ymdStr(d); }
function withTimeout(p, ms){ return Promise.race([p, new Promise(res=>setTimeout(()=>res(null), ms))]); }
function bodyWeight(){ const ks = Object.keys(weights).sort(); return ks.length ? weights[ks[ks.length-1]] : (profile.weight||72); }

/* ========== ACTIVITÉ : pas + cardio ========== */
/* kcal nettes = (MET − 1) × poids × durée(h). Pas ≈ 0,0005 kcal × kg par pas.
   Rien n'est rajouté au budget repas : toute l'activité creuse le déficit. */
/* Machines : formules métaboliques de l'ACSM (marche / course sur tapis, vélo, stepper) et de Concept2 (rameur).
   On garde la dépense nette (au-dessus du repos), comme pour le reste du cardio. */
const CARDIO_TYPES = [
  {id:"tread", label:"Tapis de course (vitesse + inclinaison)", p:["speed","grade"]},
  {id:"outrun", label:"Course / marche dehors (vitesse)", p:["speed"], old:true},
  {id:"bikew", label:"Vélo d'appart (watts)", p:["watts"]},
  {id:"roww", label:"Rameur (watts ou temps /500 m)", p:["row"]},
  {id:"stairw", label:"Escalier / StairMaster (marches/min)", p:["spm"]},
  {id:"walk", label:"Marche rapide", met:4.3, old:true},
  {id:"incline", label:"Tapis incliné", met:6, old:true},
  {id:"run8", label:"Course ~8 km/h", met:8.3, old:true},
  {id:"run10", label:"Course ~10 km/h", met:9.8, old:true},
  {id:"bike", label:"Vélo d'appart (estimation)", met:6.8},
  {id:"ellip", label:"Elliptique (estimation)", met:5},
  {id:"row", label:"Rameur (estimation)", met:7.3},
  {id:"stairs", label:"Escalier / StairMaster (estimation)", met:9.3},
  {id:"swim", label:"Natation", met:7, old:true},
  {id:"hiit", label:"HIIT / circuit", met:8, old:true},
  {id:"rope", label:"Corde à sauter", met:11, old:true},
  {id:"sport", label:"Sport collectif / foot", met:7, old:true}
];
const CARDIO_PARAMS = {
  speed: { label:"Vitesse moyenne (km/h)", ph:"ex : 10", mode:"decimal" },
  grade: { label:"Inclinaison (%)", ph:"ex : 5", mode:"decimal" },
  watts: { label:"Puissance moyenne (watts)", ph:"ex : 150", mode:"numeric" },
  row:   { label:"Watts ou temps /500 m", ph:"ex : 150 ou 2:05", mode:"text" },
  spm:   { label:"Marches / min", ph:"ex : 60 (1 étage ≈ 16)", mode:"numeric" }
};
const cardioParamVals = {};
function numIn(v){ const x = parseFloat(String(v||"").replace(",", ".")); return isFinite(x) ? x : null; }
function rowWatts(v){
  const t = String(v||"").trim();
  const m = t.match(/^(\d{1,2})[:'.,](\d{1,2}(?:[.,]\d)?)$/);
  if(m){ const sec = Number(m[1])*60 + Number(m[2].replace(",", ".")); return sec>=60 && sec<=300 ? 2.8 / Math.pow(sec/500, 3) : null; }
  const w = numIn(t); return w!=null && w>=20 && w<=800 ? w : null;
}
/* renvoie { met, desc } ou null si les valeurs manquent / sont hors limites */
function cardioMachineMet(t, v){
  const w = bodyWeight();
  if(t.id==="tread" || t.id==="outrun"){
    const kmh = numIn(v.speed); if(kmh==null || kmh<2 || kmh>25) return null;
    const g = t.id==="tread" ? Math.min(25, Math.max(0, numIn(v.grade)||0)) : 0;
    const S = kmh*1000/60, G = g/100, run = kmh >= 6.5;
    const vo2 = run ? 0.2*S + 0.9*S*G + 3.5 : 0.1*S + 1.8*S*G + 3.5;
    const num = x=>String(Math.round(x*10)/10).replace(".", ",");
    return { met: vo2/3.5, desc: num(kmh)+" km/h"+(t.id==="tread" ? " · "+num(g)+" %" : "") };
  }
  if(t.id==="bikew"){
    const W = numIn(v.watts); if(W==null || W<20 || W>600) return null;
    return { met: (10.8*W/w + 7)/3.5, desc: Math.round(W)+" W" };
  }
  if(t.id==="roww"){
    const W = rowWatts(v.row); if(W==null) return null;
    const netPerH = 4*0.8604*W; // Concept2 : kcal/h = 4 × 0,8604 × watts + 300 (le repos, retiré ici) ; 0,8604 = kcal/h par watt
    return { met: netPerH/w + 1, desc: Math.round(W)+" W" };
  }
  if(t.id==="stairw"){
    const f = numIn(v.spm); if(f==null || f<10 || f>160) return null;
    return { met: (0.2*f + 1.8*0.2*f + 3.5)/3.5, desc: Math.round(f)+" marches/min" };
  }
  return null;
}
function cardioCalc(t, min){
  if(t.p){ const r = cardioMachineMet(t, cardioParamVals[t.id]||{}); if(!r) return null;
    return { kcal: Math.round((r.met-1) * bodyWeight() * min/60), label: t.label.replace(/ \(.*\)$/, "")+" · "+r.desc, met: r.met }; }
  return { kcal: Math.round((t.met-1) * bodyWeight() * min/60), label: null, met: t.met };
}
function renderCardioParams(){
  const t = CARDIO_TYPES.find(x=>x.id===document.getElementById("aType").value) || CARDIO_TYPES[0];
  const box = document.getElementById("aParams");
  if(box.dataset.for !== t.id){
    box.dataset.for = t.id;
    const vals = cardioParamVals[t.id] || (cardioParamVals[t.id] = {});
    box.innerHTML = (t.p||[]).map(k=>{ const c = CARDIO_PARAMS[k];
      return '<div><label>'+escapeHtml(c.label)+'</label><input type="text" inputmode="'+c.mode+'" data-cp="'+k+'" placeholder="'+escapeHtml(c.ph)+'" value="'+escapeHtml(vals[k]||"")+'"></div>'; }).join("");
    box.querySelectorAll("[data-cp]").forEach(i=>i.addEventListener("input", ()=>{ vals[i.dataset.cp] = i.value; updateCardioEst(); }));
  }
  updateCardioEst();
}
function updateCardioEst(){
  const t = CARDIO_TYPES.find(x=>x.id===document.getElementById("aType").value) || CARDIO_TYPES[0];
  const min = parseInt(document.getElementById("aMin").value)||0;
  const el = document.getElementById("aEst");
  if(!t.p){ el.textContent = ""; return; }
  const r = cardioMachineMet(t, cardioParamVals[t.id]||{});
  if(!r){ el.textContent = "Rentre les valeurs affichées par la machine (moyenne de ta séance)."; return; }
  const perH = Math.round((r.met-1)*bodyWeight());
  el.textContent = min>0 ? "≈ "+fmt(Math.round(perH*min/60))+" kcal pour "+fmt(min)+" min ("+fmt(perH)+" kcal/h)" : "≈ "+fmt(perH)+" kcal par heure à ce rythme : ajoute la durée.";
}
const STEP_BASELINE = 7000;
function stepsKcal(steps, w){ return Math.round((steps||0) * (w||bodyWeight()) * 0.0005); }
function activityKcal(log){
  const w = bodyWeight();
  const st = (log && log.steps) || 0;
  const stepK = stepsKcal(st, w);
  const cardioK = ((log && log.cardio) || []).reduce((s,c)=>s+(c.kcal||0),0);
  // aucune dépense (pas, cardio, sport) n'est rajoutée au budget repas : elle creuse le déficit
  const bonus = 0;
  return { steps: st, stepK, cardioK, total: stepK+cardioK, bonus };
}
function renderActivity(){
  const sel = document.getElementById("aType");
  if(!sel.options.length){
    sel.innerHTML = '<optgroup label="Sur machine (plus précis)">'+CARDIO_TYPES.filter(c=>c.p && !c.old).map(c=>'<option value="'+c.id+'">'+escapeHtml(c.label)+'</option>').join("")+'</optgroup>'+
      '<optgroup label="Machine sans écran (estimation)">'+CARDIO_TYPES.filter(c=>!c.p && !c.old).map(c=>'<option value="'+c.id+'">'+escapeHtml(c.label)+'</option>').join("")+'</optgroup>';
    sel.addEventListener("change", renderCardioParams);
    document.getElementById("aMin").addEventListener("input", updateCardioEst);
  }
  renderCardioParams();
  const inp = document.getElementById("aSteps");
  if(document.activeElement!==inp) inp.value = todayLog.steps || "";
  const a = activityKcal(todayLog);
  document.getElementById("aStepsKcal").textContent = fmt(a.stepK)+" kcal";
  const list = document.getElementById("cardioList");
  list.innerHTML = (todayLog.cardio||[]).map(c=>{
    const t = CARDIO_TYPES.find(x=>x.id===c.type);
    return '<div class="cardio-item"><span>'+escapeHtml(c.label || (t?t.label:c.type))+' · '+c.min+' min</span><span style="display:flex;align-items:center;gap:6px"><b>'+fmt(c.kcal)+' kcal</b><button class="mi-del" data-cdel="'+c.id+'">✕</button></span></div>';
  }).join("");
  list.querySelectorAll("[data-cdel]").forEach(b=>b.addEventListener("click", ()=>{
    todayLog.cardio = (todayLog.cardio||[]).filter(c=>c.id!==b.dataset.cdel);
    saveTodayLog(); renderToday();
  }));
  document.getElementById("aHint").textContent = a.total>0
    ? "Total brûlé : "+fmt(a.total)+" kcal. Ces kcal ne sont pas rajoutées à tes repas : elles creusent ton déficit."
    : "Tes pas, le cardio et le sport ne sont pas rajoutés à tes repas : ils creusent ton déficit.";
}
document.getElementById("aSteps").addEventListener("change", e=>{
  todayLog.steps = Math.max(0, parseInt(e.target.value)||0);
  saveTodayLog(); renderToday();
});
document.getElementById("aAdd").addEventListener("click", ()=>{
  const min = parseInt(document.getElementById("aMin").value)||0;
  if(min<=0){ document.getElementById("aMin").focus(); return; }
  const t = CARDIO_TYPES.find(x=>x.id===document.getElementById("aType").value) || CARDIO_TYPES[0];
  const r = cardioCalc(t, min);
  if(!r){ const i = document.querySelector("#aParams input"); if(i) i.focus(); updateCardioEst(); return; }
  const item = {id:"c"+Date.now(), type:t.id, min, kcal:r.kcal};
  if(r.label){ item.label = r.label; item.params = Object.assign({}, cardioParamVals[t.id]); }
  todayLog.cardio = (todayLog.cardio||[]).concat([item]);
  document.getElementById("aMin").value = "";
  saveTodayLog(); renderToday();
});

/* ========== POIDS À JEUN + COACH ========== */
function avgWeight(from, to){
  const v = Object.keys(weights).filter(k=>k>=from && k<=to).map(k=>weights[k]);
  return { n:v.length, avg: v.length ? v.reduce((a,b)=>a+b,0)/v.length : null };
}
function fmtW(x){ const v = Math.round(x*10)/10; return (v===0?0:v).toLocaleString(LOCALE()); }
function saveWeights(){
  saveLocal();
  cloudTry(()=>db.doc("data/users/"+userId+"/lists/meta/weights").set({w: weights}));
}
function renderWeight(){
  const inp = document.getElementById("wInput");
  if(document.activeElement!==inp) inp.value = weights[DKEY] ? weights[DKEY] : "";
  document.getElementById("wHint").hidden = !!weights[DKEY];
}
document.getElementById("wSave").addEventListener("click", ()=>{
  const v = parseFloat(String(document.getElementById("wInput").value).replace(",","."));
  if(!(v>30 && v<300)){ document.getElementById("wInput").focus(); return; }
  weights = Object.assign({}, weights, {[DKEY]: Math.round(v*10)/10});
  profile.weight = Math.round(v*10)/10;
  saveWeights(); saveProfile();
  renderWeight(); renderCoach(); renderToday(); fillProfileForm();
  const b = document.getElementById("wSave"); b.textContent = "✓"; setTimeout(()=>b.textContent="Enregistrer", 1200);
});

/* Le coach compare ta moyenne de poids des 7 derniers jours à celle des 7 jours d'avant. */
let profileSynced = false;
function applyAdjust(delta, auto){
  profile.lastAdjust = { date:DKEY, delta, prevKcal:profile.kcalGoal, prevCarb:profile.carbGoal, auto:!!auto };
  profile.kcalGoal = profile.kcalGoal + delta;
  profile.carbGoal = Math.max(50, Math.round(profile.carbGoal + delta/4));
  profile.goalsAuto = false;
  profile.lastAdjustAt = DKEY;
  saveProfile(); fillProfileForm(); renderToday(); renderCoach();
}
function placeCoach(card){ // visible sur l'accueil seulement quand il y a un ajustement à valider ou à annuler
  card.style.display = card.querySelector("#coachApply,#coachUndo") ? "" : "none";
}
async function renderCoach(){
  const card = document.getElementById("coachCard");
  const cur = avgWeight(addDays(DKEY,-6), DKEY), prev = avgWeight(addDays(DKEY,-13), addDays(DKEY,-7));
  const phase = profile.phase || "cut";
  card.className = "card coach"+(isCollapsed("coachCard")?" collapsed":""); card.style.display = "";
  if(cur.n<3 || prev.n<3){
    card.innerHTML = '<h3>Coach calories</h3><p>Pèse-toi à jeun au moins <b>3 fois par semaine</b> pendant 2 semaines : je compare les moyennes et j\'ajuste tes calories.<br>Cette semaine : '+Math.min(cur.n,3)+'/3 · semaine d\'avant : '+Math.min(prev.n,3)+'/3</p>';
    placeCoach(card);
    return;
  }
  const change = cur.avg - prev.avg; // kg / semaine
  const pctBw = change/prev.avg*100;
  let delta = 0, msg = "", good = false;
  if(phase==="cut"){
    if(change > -0.1){ delta = -125; msg = "Ton poids ne baisse plus ("+(change>=0?"+":"")+fmtW(change)+" kg/sem)."; }
    else if(pctBw < -1){ delta = +100; msg = "Tu perds vite ("+fmtW(change)+" kg/sem) : risque de perdre du muscle."; }
    else { good = true; msg = "Rythme idéal : "+fmtW(change)+" kg/sem (entre −0,1 et −0,7). On ne touche à rien"; }
  } else if(phase==="bulk"){
    if(change < 0.1){ delta = +125; msg = "Ton poids ne monte pas ("+(change>=0?"+":"")+fmtW(change)+" kg/sem)."; }
    else if(change > 0.5){ delta = -100; msg = "Tu prends vite (+"+fmtW(change)+" kg/sem) : surtout du gras à ce rythme."; }
    else { good = true; msg = "Prise propre : +"+fmtW(change)+" kg/sem. On ne touche à rien"; }
  } else {
    if(change > 0.3){ delta = -100; msg = "Tu prends du poids (+"+fmtW(change)+" kg/sem)."; }
    else if(change < -0.3){ delta = +100; msg = "Tu perds du poids ("+fmtW(change)+" kg/sem)."; }
    else { good = true; msg = "Poids stable ("+(change>=0?"+":"")+fmtW(change)+" kg/sem). Parfait pour un maintien"; }
  }
  let html = '<h3>Coach calories</h3><p>Moyenne 7 j : <b>'+fmtW(cur.avg)+' kg</b> (avant : '+fmtW(prev.avg)+' kg)</p><p>'+escapeHtml(msg)+'</p>';
  if(delta!==0){
    // avant de baisser, on vérifie que l'objectif actuel est vraiment respecté
    let adherence = null;
    try{
      const logs = await withTimeout(getLogsRange(addDays(DKEY,-7), addDays(DKEY,-1)), 6000) || {};
      const days = Object.values(logs).filter(l=>l && (l.entries||[]).length);
      if(days.length) adherence = { n: days.length, avg: days.reduce((s,l)=>s+(l.entries||[]).reduce((a,e)=>a+(e.kcal||0),0),0)/days.length };
    }catch(e){}
    const recent = profile.lastAdjustAt && profile.lastAdjustAt > addDays(DKEY,-7);
    if(delta<0 && adherence && adherence.avg > profile.kcalGoal + 100){
      html += '<p>Mais tu as mangé en moyenne <b>'+fmt(adherence.avg)+' kcal</b> (objectif '+fmt(profile.kcalGoal)+') : respecte d\'abord l\'objectif actuel une semaine avant de baisser.</p>';
    } else if(delta<0 && adherence && adherence.n < 4){
      html += '<p>Seulement '+adherence.n+' jours suivis la semaine passée : note tous tes repas cette semaine pour que l\'ajustement soit fiable.</p>';
    } else if(recent){
      html += '<p>Dernier ajustement le '+new Date(profile.lastAdjustAt+"T12:00:00").toLocaleDateString(LOCALE(),{day:"numeric",month:"short"})+' : on attend une semaine pour voir l\'effet.</p>';
    } else if(delta<0 && profile.kcalGoal + delta < (profile.gender==="femme" ? 1300 : 1500)){
      html += '<p>Tu es déjà à '+fmt(profile.kcalGoal)+' kcal : je ne descends pas plus bas. Augmente plutôt l\'activité (pas, cardio léger) et vérifie que tout est bien noté.</p>';
    } else if(profile.autoAdjust !== false && (profileSynced || !db || !userId)){
      applyAdjust(delta, true);
      return;
    } else {
      const nk = profile.kcalGoal + delta;
      html += '<p>Je te propose <b>'+(delta>0?"+":"−")+Math.abs(delta)+' kcal/jour</b> → '+fmt(nk)+' kcal (ajustés sur les glucides, protéines inchangées).</p>'+
        '<button class="btn btn-primary btn-block" id="coachApply">Appliquer ('+fmt(nk)+' kcal)</button>';
    }
  }
  const la = profile.lastAdjust;
  if(la && la.auto && !la.undone && la.date > addDays(DKEY,-7)){
    html += '<p><b>Ajusté automatiquement</b> le '+new Date(la.date+"T12:00:00").toLocaleDateString(LOCALE(),{day:"numeric",month:"short"})+' : '+(la.delta>0?"+":"−")+Math.abs(la.delta)+' kcal/jour → '+fmt(profile.kcalGoal)+' kcal. <button type="button" class="coach-undo" id="coachUndo">Annuler</button></p>';
  }
  card.className = "card coach"+(good?" good":"")+(isCollapsed("coachCard")?" collapsed":"");
  card.innerHTML = html;
  placeCoach(card);
  const ub = document.getElementById("coachUndo");
  if(ub) ub.addEventListener("click", ()=>{
    profile.kcalGoal = la.prevKcal; profile.carbGoal = la.prevCarb;
    profile.lastAdjust = Object.assign({}, la, { undone:true });
    saveProfile(); fillProfileForm(); renderToday(); renderCoach();
  });
  const ab = document.getElementById("coachApply");
  if(ab) ab.addEventListener("click", ()=>applyAdjust(delta, false));
}

/* ========== JOURNAUX SUR UNE PÉRIODE (local + cloud) ========== */
async function getLogsRange(from, to){
  const out = {};
  try{
    const d = JSON.parse(localStorage.getItem(LS_KEY)||"{}");
    Object.keys(d.logs||{}).forEach(k=>{ if(k>=from && k<=to) out[k] = d.logs[k]; });
  }catch(e){}
  if(LOGKEY>=from && LOGKEY<=to) out[LOGKEY] = todayLog;
  if(db && userId){
    try{
      const qs = await withTimeout(db.collection("data/users/"+userId+"/lists/food-log").where("date",">=",from).where("date","<=",to).get(), 6000);
      if(qs) qs.docs.forEach(doc=>{ const x = JSON.parse(JSON.stringify(doc.data()||{})); if(x.date && x.date!==LOGKEY) out[x.date] = x; });
    }catch(e){}
  }
  return out;
}

/* ========== REPAS HABITUELS, RÉCENTS, COPIER D'HIER ========== */
function entryCopy(e){
  const o = { id:"e"+Date.now()+Math.random().toString(36).slice(2,7), name:e.name, time:nowTime(), grams:e.grams||0,
    kcal:e.kcal||0, protein:e.protein||0, carbs:e.carbs||0, fat:e.fat||0 };
  if(e.meal && e.meal!=="supp") o.meal = e.meal;
  return o;
}
const FAV_NAME = { breakfast:"Mon petit-déj habituel", lunch:"Mon déjeuner habituel", snack:"Ma collation habituelle", dinner:"Mon dîner habituel" };
function favsFor(mealId){ return (profile.savedMeals||[]).filter(m=>m.meal===mealId || (!m.meal && mealId!=="snack")).slice(0,3); }
/* favori correspondant exactement à ce qui est noté pour ce repas (mêmes aliments, mêmes grammes) */
function favMatching(mealId, its){
  const sig = arr=>arr.map(e=>normTxt(e.name)+"@"+Math.round(e.grams||0)).sort().join("|");
  const k = sig(its);
  return (profile.savedMeals||[]).find(f=>(f.meal===mealId || !f.meal) && sig(f.items||[])===k) || null;
}
function mealKcal(m){ return (m.items||[]).reduce((a,i)=>a+(i.kcal||0),0); }
function addEntries(items, label){
  const added = items.map(entryCopy);
  todayLog.entries = todayLog.entries.concat(added);
  saveTodayLog(); renderToday();
  const ids = added.map(x=>x.id);
  showUndoToast(label+" ajouté ("+fmt(added.reduce((s,e)=>s+e.kcal,0))+" kcal)", ()=>{
    todayLog.entries = todayLog.entries.filter(e=>!ids.includes(e.id));
    saveTodayLog(); renderToday();
  });
}
function recentFoods(){
  const seen = new Set(), out = [];
  const push = e=>{ if(!e || e.fromSupplement || !e.name || !e.grams) return; const k = e.name.toLowerCase(); if(seen.has(k)) return; seen.add(k); out.push(e); };
  todayLog.entries.slice().reverse().forEach(push);
  try{
    const d = JSON.parse(localStorage.getItem(LS_KEY)||"{}");
    Object.keys(d.logs||{}).sort().reverse().filter(k=>k!==DKEY).slice(0,14).forEach(k=>((d.logs[k]||{}).entries||[]).slice().reverse().forEach(push));
  }catch(e){}
  return out.slice(0,10);
}
let pickMode = null, pickItems = [];
function openPick(mode, items){
  pickMode = mode; pickItems = items;
  document.getElementById("pickTitle").textContent = mode==="save" ? "Enregistrer un repas habituel" : "Copier d'hier";
  document.getElementById("pickNameWrap").style.display = mode==="save" ? "" : "none";
  document.getElementById("pickName").value = "";
  document.getElementById("pickOk").textContent = mode==="save" ? "Enregistrer le repas" : "Ajouter à aujourd'hui";
  document.getElementById("pickList").innerHTML = items.length
    ? '<div class="hint" style="margin:8px 0 2px">Coche les aliments à prendre :</div>'+items.map((e,i)=>'<label class="pick-item"><input type="checkbox" data-pick="'+i+'" checked><span>'+escapeHtml(e.name)+' <span class="dm-sub">'+fmt(e.grams||0)+'g'+(e.time?' · '+escapeHtml(e.time):'')+'</span></span><span class="pk-k">'+fmt(e.kcal||0)+' kcal</span></label>').join("")
    : '<div class="empty">'+(mode==="save"?"Ajoute d'abord des aliments aujourd'hui.":"Rien d'enregistré hier.")+'</div>';
  openSheet("sheetPick");
}
document.getElementById("pickOk").addEventListener("click", ()=>{
  const chosen = [...document.querySelectorAll("#pickList [data-pick]")].filter(c=>c.checked).map(c=>pickItems[Number(c.dataset.pick)]);
  if(!chosen.length){ closeSheet("sheetPick"); return; }
  if(pickMode==="save"){
    const name = document.getElementById("pickName").value.trim() || "Repas habituel";
    const meal = { id:"m"+Date.now(), name, items: chosen.map(e=>({name:e.name, grams:e.grams||0, kcal:e.kcal||0, protein:e.protein||0, carbs:e.carbs||0, fat:e.fat||0})) };
    profile.savedMeals = (profile.savedMeals||[]).concat([meal]);
    saveProfile();
    closeSheet("sheetPick");
    showUndoToast("Repas « "+name+" » enregistré", ()=>{ profile.savedMeals = (profile.savedMeals||[]).filter(m=>m.id!==meal.id); saveProfile(); });
  } else {
    closeSheet("sheetPick");
    addEntries(chosen, "Repas d'hier");
  }
});
async function copyYesterday(){
  const y = addDays(LOGKEY,-1);
  const logs = await withTimeout(getLogsRange(y, y), 6000) || {};
  openPick("copy", ((logs[y]||{}).entries||[]).filter(e=>!e.fromSupplement));
}
function renderFoodQuick(){
  const box = document.getElementById("fQuick");
  const meals = profile.savedMeals || [];
  const recents = recentFoods();
  let html = "";
  html += '<div class="quick-label">Repas habituels</div><div class="quick-row">'+
    meals.map(m=>'<button type="button" class="qchip meal" data-meal="'+m.id+'">'+escapeHtml(m.name)+' · '+fmt(m.items.reduce((s,e)=>s+(e.kcal||0),0))+' kcal<span class="qx" data-mealdel="'+m.id+'">✕</span></button>').join("")+
    '<button type="button" class="qchip" id="qCopyY">Copier d\'hier</button></div>';
  if(!meals.length) html += '<div class="hint" style="margin-top:2px">Astuce : sur l\'écran Aujourd\'hui, « Enregistrer comme repas habituel » pour l\'ajouter ici en 1 clic.</div>';
  if(recents.length) html += '<div class="quick-label">Récents</div><div class="quick-row">'+recents.map((e,i)=>'<button type="button" class="qchip" data-recent="'+i+'">'+escapeHtml(e.name)+' · '+fmt(e.grams)+'g</button>').join("")+'</div>';
  box.innerHTML = html;
  box.querySelectorAll("[data-mealdel]").forEach(x=>x.addEventListener("click", ev=>{
    ev.stopPropagation();
    const id = x.dataset.mealdel; const old = profile.savedMeals||[];
    profile.savedMeals = old.filter(m=>m.id!==id); saveProfile(); renderFoodQuick();
    showUndoToast("Repas habituel supprimé", ()=>{ profile.savedMeals = old; saveProfile(); renderFoodQuick(); });
  }));
  box.querySelectorAll("[data-meal]").forEach(b=>b.addEventListener("click", ()=>{
    const m = (profile.savedMeals||[]).find(x=>x.id===b.dataset.meal); if(!m) return;
    closeSheet("sheetFood"); addEntries(m.items, "« "+m.name+" »");
  }));
  const cy = document.getElementById("qCopyY");
  if(cy) cy.addEventListener("click", ()=>{ closeSheet("sheetFood"); copyYesterday(); });
  box.querySelectorAll("[data-recent]").forEach(b=>b.addEventListener("click", ()=>{
    const e = recents[Number(b.dataset.recent)]; if(!e) return;
    const g = e.grams||100;
    document.getElementById("fName").value = e.name;
    document.getElementById("fGrams").value = g;
    document.getElementById("fGrams").dataset.touched = "1";
    document.getElementById("fKcal100").value = Math.round((e.kcal||0)/g*1000)/10;
    document.getElementById("fProt100").value = Math.round((e.protein||0)/g*1000)/10;
    document.getElementById("fCarb100").value = Math.round((e.carbs||0)/g*1000)/10;
    document.getElementById("fFat100").value = Math.round((e.fat||0)/g*1000)/10;
    document.getElementById("fSuggest").classList.remove("open");
    updateFoodPreview();
  }));
}

/* ========== BILAN DE LA SEMAINE ========== */
let weekOffset = 0, weekAiCache = {}, lastWeekStats = null;
async function renderWeek(){
  const mon = addDays(mondayOf(DKEY), -7*weekOffset), sun = addDays(mon, 6);
  const fmtD = ds=>new Date(ds+"T12:00:00").toLocaleDateString(LOCALE(),{day:"numeric",month:"short"});
  document.getElementById("wkTitle").textContent = (weekOffset===0?"Cette semaine":weekOffset===1?"Semaine dernière":"Semaine du "+fmtD(mon));
  document.getElementById("wkNext").disabled = weekOffset===0;
  const logs = await withTimeout(getLogsRange(mon, sun), 7000) || {};
  const days = Object.keys(logs).filter(k=>(logs[k].entries||[]).length);
  const kcals = days.map(k=>logs[k].entries.reduce((s,e)=>s+(e.kcal||0),0));
  const prots = days.map(k=>logs[k].entries.reduce((s,e)=>s+(e.protein||0),0));
  const goal = profile.kcalGoal;
  const hit = kcals.filter(k=>k<=goal*1.08 && k>=goal*0.80).length;
  const avgK = kcals.length ? kcals.reduce((a,b)=>a+b,0)/kcals.length : null;
  const avgP = prots.length ? prots.reduce((a,b)=>a+b,0)/prots.length : null;
  const seances = seanceHistory.filter(x=>{ const d=(x.startedAt||"").slice(0,10); return d>=mon && d<=sun; });
  const w = avgWeight(mon, sun), wp = avgWeight(addDays(mon,-7), addDays(mon,-1));
  const stepDays = Object.keys(logs).filter(k=>(logs[k].steps||0)>0);
  const avgSteps = stepDays.length ? stepDays.reduce((s,k)=>s+logs[k].steps,0)/stepDays.length : null;
  const cardioMin = Object.values(logs).reduce((s,l)=>s+((l.cardio||[]).reduce((a,c)=>a+(c.min||0),0)),0);
  const wChange = (w.avg!=null && wp.avg!=null) ? w.avg-wp.avg : null;
  lastWeekStats = { mon, sun, goal, phase: profile.phase||"cut", protGoal: profile.protGoal, daysLogged: days.length, hit, avgK, avgP,
    seances: seances.length, freq: profileFreq(), wAvg: w.avg, wPrev: wp.avg, wChange, wN: w.n, avgSteps, cardioMin, gender: profile.gender, trainingGoal: trainingGoal() };
  const row = (l,n,sub)=>'<div class="wk-row"><span>'+l+'</span><span class="wk-v"><b>'+n+'</b>'+(sub?'<small>'+sub+'</small>':'')+'</span></div>';
  document.getElementById("wkBody").innerHTML =
    row("Séances", seances.length, "sur "+profileFreq())+
    row("Calories par jour", avgK!=null ? fmt(avgK) : "—", "sur "+fmt(goal))+
    row("Protéines par jour", avgP!=null ? fmt(avgP)+" g" : "—", "sur "+fmt(profile.protGoal)+" g")+
    row("Poids moyen", w.avg!=null ? fmtW(w.avg)+" kg" : "—", wChange!=null ? (wChange>=0?"+":"−")+fmtW(Math.abs(wChange))+" kg" : "")+
    row("Pas par jour", avgSteps!=null ? fmt(avgSteps) : "—", cardioMin ? cardioMin+" min de cardio" : "");
}
document.getElementById("wkPrev").addEventListener("click", ()=>{ weekOffset++; renderWeek(); });
document.getElementById("wkNext").addEventListener("click", ()=>{ if(weekOffset>0){ weekOffset--; renderWeek(); } });

/* ========== CHARGE CONSEILLÉE + DÉCHARGE ========== */
function deloadActive(){ return !!(profile.deloadUntil && profile.deloadUntil >= DKEY); }
function roundLoad(w){ const step = w>=20 ? 2.5 : 1.25; return Math.max(step, Math.round(w/step)*step); }
/* conseil pour aujourd'hui à partir de la dernière fois (même logique que l'analyse de progression) */
function suggestLoad(ex, prev){
  if(!prev || !prev.sets.length) return null;
  const valid = prev.sets.filter(s=>s.weight>0 && s.reps>0);
  if(!valid.length) return null;
  const top = valid.reduce((m,s)=>s.weight>m.weight||(s.weight===m.weight&&s.reps>m.reps)?s:m, valid[0]);
  const m = String(ex.reps||"").match(/^(\d+)\s*-\s*(\d+)$/);
  const lowR = m ? +m[1] : null, highR = m ? +m[2] : null;
  if(deloadActive()) return { weight: roundLoad(top.weight*0.6), why:"semaine de décharge : ~60 % de ta charge, sans forcer" };
  if(!m) return { weight: top.weight, why:"même charge que la dernière fois" };
  const topSets = valid.filter(s=>s.weight===top.weight);
  const minReps = Math.min(...topSets.map(s=>s.reps));
  // fourchette très différente (ex. passage physique → force) : estimation via le 1RM (Epley)
  if(top.reps > highR+3 || top.reps < lowR-3){
    const e1rm = top.weight*(1+top.reps/30);
    const target = Math.round((lowR+highR)/2);
    return { weight: roundLoad(e1rm/(1+target/30)), why:"charge recalculée pour "+ex.reps+" reps (1RM estimé "+fmtKg(Math.round(e1rm))+" kg)" };
  }
  if(minReps >= highR) return { weight: roundLoad(top.weight + (top.weight>=20?2.5:1.25)), why:"tu as fait "+highR+" reps partout → on monte" };
  if(top.reps < lowR) return { weight: roundLoad(top.weight*0.95), why:"sous la fourchette la dernière fois → un peu plus léger" };
  return { weight: top.weight, why:"même charge, vise +1 rep par série" };
}
function stagnatingExercises(){
  const since = addDays(DKEY,-28);
  const names = new Set();
  seanceHistory.forEach(s=>{ if((s.startedAt||"").slice(0,10)>=since) (s.exercises||[]).forEach(e=>e && e.name && names.add(e.name)); });
  const targets = allTemplateTargets();
  const out = [];
  names.forEach(n=>{ const a = analyzeExercise(n, targets.get(n)); if(a && (a.trend==="down" || (a.trend==="flat" && /^Stagnation/.test(a.note)))) out.push(n); });
  return out;
}
function renderDeload(){
  const card = document.getElementById("deloadCard");
  if(deloadActive()){
    card.style.display = "";
    card.innerHTML = '<h3>Semaine de décharge en cours</h3><p>Jusqu\'au '+new Date(profile.deloadUntil+"T12:00:00").toLocaleDateString(LOCALE(),{weekday:"long",day:"numeric",month:"long"})+
      ' : 1 série de moins par exo et ~60 % de tes charges (déjà calculé dans tes séances). Tu repars ensuite plus fort.</p><button class="btn btn-ghost btn-sm" id="deloadStop">Arrêter la décharge</button>';
    document.getElementById("deloadStop").addEventListener("click", ()=>{ profile.deloadUntil = null; profile.lastDeloadAt = DKEY; saveProfile(); renderProgramGrid(); if(activeSeance) renderExercises(); });
    return;
  }
  const stag = stagnatingExercises();
  const snoozed = profile.deloadSnoozeUntil && profile.deloadSnoozeUntil >= DKEY;
  const recentDeload = profile.lastDeloadAt && profile.lastDeloadAt >= addDays(DKEY,-28);
  if(stag.length >= 3 && !snoozed && !recentDeload){
    card.style.display = "";
    card.innerHTML = '<h3>Semaine de décharge conseillée</h3><p>'+stag.length+' exos stagnent ou baissent ('+stag.slice(0,4).map(escapeHtml).join(", ")+(stag.length>4?"…":"")+
      '). Ta fatigue s\'accumule : 7 jours plus légers (1 série de moins, ~60 % des charges) te feront repartir plus fort.</p>'+
      '<div style="display:flex;gap:8px"><button class="btn btn-primary btn-sm" id="deloadGo">Lancer 7 jours</button><button class="btn btn-ghost btn-sm" id="deloadLater">Plus tard</button></div>';
    document.getElementById("deloadGo").addEventListener("click", ()=>{ profile.deloadUntil = addDays(DKEY,6); profile.lastDeloadAt = DKEY; saveProfile(); renderProgramGrid(); if(activeSeance) renderExercises(); });
    document.getElementById("deloadLater").addEventListener("click", ()=>{ profile.deloadSnoozeUntil = addDays(DKEY,6); saveProfile(); renderDeload(); });
  } else {
    card.style.display = "none";
  }
}


/* ========== AJOUTER UN REPAS ENTIER ========== */
let currentMeal = null, mItems = [];
/* meilleur aliment de la base (perso + standard) pour un texte libre (calcul dans recherche-aliments.js) */
function bestFoodMatch(text){ return bestMatchIn(allFoods(), text, LANG==="en" ? tr : null); }

/* ===== Unités ménagères → grammes, aliment par aliment =====
   Poids moyens pour une cuillère rase/bombée usuelle, une poignée, une tranche, un pot, etc. */
const UNIT_LABEL = { cas:"c. à s.", cac:"c. à c.", poignee:"poignée", bol:"bol", verre:"verre", tasse:"tasse", dose:"dose", boite:"boîte",
  pot:"pot", tranche:"tranche", carre:"carré", morceau:"morceau", portion:"portion", assiette:"assiette", pincee:"pincée", gourde:"gourde", noisette:"noisette" };
const UNIT_GENERIC = { cas:15, cac:5, poignee:30, bol:250, verre:200, tasse:200, dose:30, boite:140, pot:125, tranche:30, carre:5, morceau:10, assiette:250, pincee:1, gourde:90, noisette:5 };
const UNIT_W = [
  [/^huile|vinaigrette/, {cas:10, cac:4}],
  [/beurre de cacahuete|beurre d amande|puree d amande|pate a tartiner/, {cas:16, cac:6}],
  [/^beurre$/, {cas:12, cac:5, noisette:5, morceau:10}],
  [/miel|sirop|confiture/, {cas:20, cac:7}],
  [/^sucre/, {cas:12, cac:4, morceau:5}],
  [/creme fraiche/, {cas:15, cac:5}],
  [/mayonnaise|ketchup|moutarde|pesto|sauce soja/, {cas:15, cac:5}],
  [/sauce tomate/, {cas:15, cac:5, bol:250}],
  [/sauce blanche/, {cas:15, cac:5}],
  [/flocons d avoine/, {cas:6, cac:2, bol:60, poignee:30, verre:80}],
  [/muesli|granola|cereales/, {cas:8, bol:50, poignee:30}],
  [/creme de riz/, {cas:10, cac:3}],
  [/farine/, {cas:8, cac:3, verre:120}],
  [/whey|caseine|proteine vegetale/, {cas:10, cac:3, dose:30}],
  [/graines de chia|graines de lin/, {cas:12, cac:4}],
  [/fromage rape|rape|parmesan/, {cas:7, poignee:20}],
  [/chocolat/, {carre:5, cas:8}],
  [/amandes|noisettes|noix de cajou|pistaches|^noix$|cacahuete/, {poignee:30, cas:10}],
  [/raisins secs/, {poignee:30, cas:12}],
  [/abricots secs|pruneaux|dattes|figues seches/, {poignee:40}],
  [/riz.*cru|pates.*crues|quinoa.*cru|semoule.*crue|lentilles.*crues|pois chiches.*crus/, {cas:15, verre:170, bol:200}],
  [/riz.*cuit|pates.*cuites|semoule.*cuite|quinoa.*cuit|boulgour|lentilles.*cuites|pois chiches.*cuits|puree/, {cas:20, bol:200, assiette:250, portion:200}],
  [/^vin\b/, {verre:125}],
  [/lait|boisson|jus|soda|biere/, {verre:200, tasse:200, bol:250, cas:15}],
  [/skyr|fage|hipro|yopro/, {cas:20, pot:150, bol:200}],
  [/fromage blanc|yaourt|petit suisse|cottage|velouté|veloute/, {cas:20, pot:125, bol:200}],
  [/compote/, {pot:100, gourde:90, cas:20}],
  [/thon/, {boite:112}], [/sardines/, {boite:90}], [/mais doux/, {boite:140, cas:15}],
  [/haricots rouges|haricots blancs|pois chiches|lentilles/, {boite:250}],
  [/pain de mie|brioche/, {tranche:26}],
  [/pain/, {tranche:35}],
  [/tranches|blanc de poulet|blanc de dinde/, {tranche:20}],
  [/jambon cru/, {tranche:15}], [/jambon/, {tranche:40}],
  [/bacon|lardons/, {tranche:15}], [/saumon fume/, {tranche:25}],
  [/emmental|comte|leerdammer|raclette|cheddar/, {tranche:20, portion:30}],
  [/camembert|brie|chevre|feta|mozzarella|roquefort|caprice/, {portion:30, tranche:20}],
  [/salade|roquette|mache|epinards crus/, {poignee:20, bol:50, assiette:60}],
  [/tomates cerises/, {poignee:80, bol:150}],
  [/myrtilles|framboises|fraises|mures|cerises|raisin/, {poignee:60, bol:150}],
  [/brocoli|haricots verts|courgette|ratatouille|epinards|legumes|chou|carottes|champignons|petits pois/, {portion:150, bol:200, assiette:250}],
  [/soupe/, {bol:300, assiette:300}]
];
/* poids d'une pièce (« 10 amandes », « 3 dattes », « 2 carrés »…) : prioritaire sur FOOD_UNITS pour les comptes */
const FOOD_PIECE = { "Amandes":1.2, "Noisettes":1.4, "Noix":5, "Noix de cajou":1.6, "Pistaches":0.7, "Raisins secs":0.5,
  "Dattes séchées":8, "Abricots secs":8, "Pruneaux":10, "Figues sèches":20, "Chocolat noir 70%":5, "Chocolat au lait":5,
  "Fraises":12, "Cerises":8, "Tomates cerises":15, "Litchi":20, "Abricot":45, "Prune":40, "Myrtilles":0.5, "Framboises":4,
  "Champignons de Paris (crus)":20, "Crevettes (cuites)":10, "Crevettes (crues)":12, "Nuggets de poulet":20, "Merguez (cuite)":50,
  "Sushi (saumon avocat)":30, "Pancakes (maison)":50, "Cookie":30, "Biscuits secs":8, "Biscottes":9, "Galettes de riz":9,
  "Croissant":60, "Pain au chocolat":70, "Petit-suisse":60, "Yaourt nature":125, "Yaourt 0%":125, "Yaourt aux fruits":125,
  "Tortilla de blé":60, "Pain pita":70, "Baguette":250, "Sucre":5, "Miel":10, "Ail":5, "Oignon (cru)":100, "Avocat":150,
  "Pomme":150, "Poire":170, "Pêche":150, "Nectarine":150, "Kiwi":75, "Clémentine":70, "Orange":150, "Banane":120, "Mangue":300,
  "Citron":60, "Figue fraîche":50, "Tomate":120, "Carotte (crue)":80, "Courgette (crue)":200, "Poivron rouge (cru)":150, "Poivron vert (cru)":150,
  "Steak haché végétal":100, "Saucisse de Toulouse (cuite)":100, "Cordon bleu":100, "Poisson pané":60, "Surimi":17
};
function unitGrams(f, unit){
  if(f.piece && f.piece.g>0 && f.piece.u===unit) return f.piece.g; // poids donné par l'étiquette
  if(unit==="portion" && f.serving>0 && !f.unit) return f.serving;
  if(unit==="portion" || unit==="pot"){ const u = FOOD_PIECE[f.name] || FOOD_UNITS[f.name]; if(u && (unit==="pot" ? /yaourt|skyr|fromage blanc|hipro|yopro|compote|petit suisse|veloute/.test(normTxt(f.name)) : true)) return u; }
  const n = normTxt(f.name);
  for(const [re, w] of UNIT_W){ if(re.test(n) && w[unit]!=null) return w[unit]; }
  if(unit==="portion") return DEFAULT_PORTION[f.name] || 100;
  return UNIT_GENERIC[unit] || 100;
}
function fmtQty(n){ const t = String(Math.round(n*100)/100); return LANG==="en" ? t : t.replace(".", ","); }
/* poids d'une pièce : étiquette, puis poids connus de l'appli, puis table des pièces ; 0 = inconnu */
function pieceWeight(f){
  const n = normTxt(f.name);
  return (f.piece && f.piece.g>0 ? f.piece.g : 0) || pieceGrams(f.name) || FOOD_PIECE[f.name] || FOOD_UNITS[f.name] || (/pain de mie/.test(n) ? unitGrams(f, "tranche") : 0) || (f.serving>0 && !f.unit && f.serving<=150 ? f.serving : 0) ||
    (DEFAULT_PORTION[f.name] || 0);   // « une paella », « un poulet yassa » : une portion
}
function itemFromFood(f, parsed){
  let grams = parsed.grams, est = false, note = "", ask = false;
  if(parsed.unit){
    const w = unitGrams(f, parsed.unit);
    grams = w * parsed.n;
    note = fmtQty(parsed.n)+" "+UNIT_LABEL[parsed.unit]+(parsed.n>1 && !/s$/.test(UNIT_LABEL[parsed.unit]) && !/c\. à/.test(UNIT_LABEL[parsed.unit]) ? "s" : "")+" ≈ "+fmt(Math.round(grams))+" g";
  } else if(grams==null){
    const unit = pieceWeight(f);
    if(parsed.count!=null){
      grams = unit ? unit * parsed.count : 0;   // poids d'une pièce inconnu : demandé, jamais 100 g en silence
      ask = !unit;
      if(unit) note = fmtQty(parsed.count)+" × "+fmtQty(unit)+" g";
    }
    else grams = DEFAULT_PORTION[f.name] || portionGrams(f.name) || FOOD_UNITS[f.name] || unit || 100;
    est = parsed.count==null || !unit;
  }
  const num = x=>typeof x==="number" && isFinite(x) && x>=0 ? x : null, miss = f.miss||[];
  const it = { name: f.name, grams: ask ? 0 : Math.max(1, Math.round(grams)), k: miss.includes("k") ? null : num(f.k), p:num(f.p)||0, c:num(f.c)||0, f:num(f.f)||0, src: f.custom ? (f.source==="iafix" ? "iafix" : "perso") : f.ciq ? "ciqual" : f.off ? "off" : "base", est, note };
  if(ask){ it.ask = true; it.count = parsed.count; }
  if(f.fixedFrom) it.fixedFrom = f.fixedFrom;
  if(needsMacroFix(f)){ it.fixFood = f; it.doubt = macroIssue(f).type; }
  return it;
}
function mItemKcal(it){ return it.k!=null ? it.k*it.grams/100 : 0; }
function renderMealTypeRow(){
  document.getElementById("mealTypeRow").innerHTML = MEALS.map(m=>'<button type="button" class="chip'+(m.id===currentMeal?' active':'')+'" data-mt="'+m.id+'">'+m.label+'</button>').join("");
  document.querySelectorAll("#mealTypeRow [data-mt]").forEach(b=>b.addEventListener("click", ()=>{ currentMeal = b.dataset.mt; renderMealTypeRow(); renderMealQuick(); }));
}
function renderMealItems(){
  const box = document.getElementById("mItems");
  document.querySelector("#sheetMeal .sheet").classList.toggle("has-items", mItems.length>0);
  document.querySelector("#sheetMeal .sheet").classList.toggle("has-text", !!document.getElementById("mText").value.trim());
  box.innerHTML = mItems.map((it,i)=>{
    const unknown = it.k==null;
    // rien sur la source ni sur le calcul (demande d'Ilias) : seulement ce que la personne doit vérifier
    const warn = unknown ? "valeurs inconnues" : it.ask && !it.grams ? "combien de grammes ?" : tooMuch(it.name, it.grams, it.k) ? "quantité à vérifier" : it.doubt && !it.fixing && it.src!=="iafix" ? "valeurs à vérifier" : "";
    const src = warn ? '<span class="mi-src warn">'+warn+'</span>' : "";
    return '<div class="mi-row'+(unknown?' unknown':'')+'"><div class="mi-n">'+escapeHtml(it.name)+src+'</div>'+
      '<label class="mi-g"><input type="number" inputmode="decimal" value="'+(it.grams||"")+'" data-mig="'+i+'" aria-label="grammes"><small>g</small></label>'+
      '<div class="mi-kc"><span id="mik'+i+'">'+(unknown?"?":fmt(mItemKcal(it)))+'</span> <small>kcal</small></div>'+
      '<button class="mi-del" data-mid="'+i+'">✕</button></div>';
  }).join("");
  box.querySelectorAll("[data-mig]").forEach(inp=>inp.addEventListener("input", e=>{
    const i = +e.target.dataset.mig; mItems[i].grams = parseFloat(e.target.value)||0; mItems[i].est = false; mItems[i].note = ""; mItems[i].ask = false;
    const k = document.getElementById("mik"+i); if(k && mItems[i].k!=null) k.textContent = fmt(mItemKcal(mItems[i]));
    renderMealTotal();
  }));
  box.querySelectorAll("[data-mid]").forEach(b=>b.addEventListener("click", ()=>{ mItems.splice(+b.dataset.mid,1); renderMealItems(); }));
  renderMealTotal();
}
function renderMealTotal(){
  const known = mItems.filter(it=>it.k!=null);
  const t = known.reduce((a,it)=>({k:a.k+mItemKcal(it), p:a.p+it.p*it.grams/100, c:a.c+it.c*it.grams/100, f:a.f+it.f*it.grams/100}), {k:0,p:0,c:0,f:0});
  document.getElementById("mTotal").innerHTML = mItems.length
    ? '<div class="m-total"><b>'+fmt(t.k)+' kcal</b><span>P '+fmt(t.p)+' g · G '+fmt(t.c)+' g · L '+fmt(t.f)+' g</span></div>' : "";
  const btn = document.getElementById("mSave");
  const m = MEALS.find(x=>x.id===currentMeal);
  btn.disabled = !known.length;
  btn.textContent = known.length ? "Ajouter au "+(m?m.label.toLowerCase():"repas")+" ("+fmt(t.k)+" kcal)" : "Ajouter le repas";
}
function addItemsFromEntries(list){
  list.forEach(e=>{
    const g = e.grams||100;
    mItems.push({ name:e.name, grams:Math.round(g), k:(e.kcal||0)/g*100, p:(e.protein||0)/g*100, c:(e.carbs||0)/g*100, f:(e.fat||0)/g*100, src:"perso", est:false });
  });
  renderMealItems();
}
async function renderMealQuick(){
  const box = document.getElementById("mQuick");
  const saved = (profile.savedMeals||[]).filter(m=>!m.meal || m.meal===currentMeal).concat((profile.savedMeals||[]).filter(m=>m.meal && m.meal!==currentMeal));
  const recents = recentFoods().slice(0,8);
  let html = '<div class="quick-row">'+
    saved.map(m=>'<button type="button" class="qchip meal" data-qmeal="'+m.id+'">'+escapeHtml(m.name)+' · '+fmt(m.items.reduce((s,e)=>s+(e.kcal||0),0))+' kcal<span class="qx" data-qmealdel="'+m.id+'">✕</span></button>').join("")+
    '<button type="button" class="qchip" id="mCopyY">Même '+(MEALS.find(x=>x.id===currentMeal)||{label:"repas"}).label.toLowerCase()+' qu\'hier</button></div>';
  if(recents.length) html += '<div class="quick-label">Récents</div><div class="quick-row">'+recents.map((e,i)=>'<button type="button" class="qchip" data-qrec="'+i+'">'+escapeHtml(e.name)+' · '+fmt(e.grams)+'g</button>').join("")+'</div>';
  box.innerHTML = html;
  box.querySelectorAll("[data-qmealdel]").forEach(x=>x.addEventListener("click", ev=>{
    ev.stopPropagation();
    const old = profile.savedMeals||[]; profile.savedMeals = old.filter(m=>m.id!==x.dataset.qmealdel); saveProfile(); renderMealQuick();
    showUndoToast("Repas habituel supprimé", ()=>{ profile.savedMeals = old; saveProfile(); renderMealQuick(); });
  }));
  box.querySelectorAll("[data-qmeal]").forEach(b=>b.addEventListener("click", ()=>{
    const m = (profile.savedMeals||[]).find(x=>x.id===b.dataset.qmeal); if(m) addItemsFromEntries(m.items);
  }));
  box.querySelectorAll("[data-qrec]").forEach(b=>b.addEventListener("click", ()=>{ const e = recents[+b.dataset.qrec]; if(e) addItemsFromEntries([e]); }));
  document.getElementById("mCopyY").addEventListener("click", async ()=>{
    const y = addDays(LOGKEY,-1);
    const logs = await withTimeout(getLogsRange(y,y), 6000) || {};
    const list = ((logs[y]||{}).entries||[]).filter(e=>!e.fromSupplement && mealOf(e)===currentMeal);
    if(!list.length){ document.getElementById("mStatus").textContent = "Rien d'enregistré pour ce repas hier."; return; }
    addItemsFromEntries(list);
  });
}
function openMealSheet(meal){
  currentMeal = meal || guessMeal();
  mItems = [];
  document.getElementById("mText").value = ""; growText(document.getElementById("mText"));
  document.getElementById("mAddName").value = ""; document.getElementById("mAddGrams").value = "";
  document.getElementById("mRemember").checked = false;
  document.getElementById("mStatus").textContent = "Un aliment par virgule ou par ligne. Sans quantité, j'estime une portion normale.";
  renderMealTypeRow(); renderMealItems();
  try{ renderMealQuick(); }catch(e){}
  openSheet("sheetMeal");
}

/* ===== IA (Mistral via fonction serveur) : on lui donne la base de l'app comme référence, l'app recalcule tout ===== */
function aiRefsFor(text, n){
  const q = tokens(text); if(!q.length) return [];
  return allFoods().concat(ciqualFoods).map(f=>({f, sc:Math.max(matchScore(q, f.name), ...(FOOD_ALIASES[f.name]||[]).map(a=>matchScore(q,a)))}))
    .filter(x=>x.sc>0.3).sort((a,b)=>b.sc-a.sc).slice(0, n||4).map(x=>x.f);
}
function foodLine(f){ return f.name+" : "+Math.round(f.k)+" kcal, P "+f.p+", G "+f.c+", L "+f.f+" /100 g"+(FOOD_UNITS[f.name]?" (1 pièce ≈ "+FOOD_UNITS[f.name]+" g)":""); }
/* Correction par l'IA, une seule demande pour toute la liste. Résultat gardé dans le compte (aliments perso, synchronisés) :
   l'aliment n'est plus jamais redemandé. Un échec de lecture est retenu 7 jours pour ne pas gaspiller le quota IA. */
const MACROFIX_TRIED = "fc_macrofix_tried";
function macroFixTried(){ try{ return JSON.parse(localStorage.getItem(MACROFIX_TRIED)||"{}")||{}; }catch(e){ return {}; } }
function macroFixMark(names){ try{ const t = macroFixTried(), now = Date.now(); Object.keys(t).forEach(x=>{ if(now-t[x] > 7*864e5) delete t[x]; }); names.forEach(x=>{ t[normTxt(x)] = now; }); localStorage.setItem(MACROFIX_TRIED, JSON.stringify(t)); }catch(e){} }
const macroFixByName = new Map(); // une seule demande par aliment et par ouverture de l'appli (les demandes en cours sont partagées)
async function aiFixFoods(foods){
  const out = new Map();
  if(!sampleFn) return out;
  const tried = macroFixTried(), now = Date.now(), todo = [];
  foods.forEach(f=>{ const key = normTxt(f.name); if(!macroFixByName.has(key) && needsMacroFix(f) && !(tried[key] && now-tried[key] < 7*864e5) && todo.length < 8 && !todo.some(t=>normTxt(t.name)===key)) todo.push(f); });
  if(todo.length){
    const batch = sampleFn.json(macroFixPrompt(todo), { modelTier:"quick", cache:false }).then(data=>{
      const arr = data && Array.isArray(data.items) ? data.items : [], res = new Map(), bad = [];
      todo.forEach((f,i)=>{
        const fix = readMacroFix(f, arr[i]);
        if(!fix){ bad.push(f.name); return; }
        const from = {}; MACRO_KEYS.forEach(x=>{ from[x] = (f.miss||[]).includes(x) || typeof f[x]!=="number" ? null : f[x]; });
        const saved = Object.assign({ name:f.name, state:f.state, fb:f.fb, source:"iafix", fixedFrom:from }, fix);
        if(f.barcode){ saved.barcode = f.barcode; if(f.serving) saved.serving = f.serving; }
        try{ saveCustomFood(saved); }catch(e){}
        res.set(normTxt(f.name), Object.assign({ fixedFrom:from }, fix));
      });
      if(bad.length) macroFixMark(bad);
      return res;
    }, ()=>{ todo.forEach(f=>macroFixByName.delete(normTxt(f.name))); return new Map(); }); // quota, réseau : on réessaiera plus tard
    todo.forEach(f=>{ const key = normTxt(f.name); macroFixByName.set(key, batch.then(m=>m.get(key)||null)); });
  }
  await Promise.all(foods.map(async f=>{ const p = macroFixByName.get(normTxt(f.name)); const fix = p ? await p : null; if(fix) out.set(f.name, fix); }));
  return out;
}
function fixedFromTxt(from){
  if(!from) return "";
  const v = x=>from[x]==null ? "?" : fmt(from[x]);
  return "avant : "+v("k")+" kcal, P "+v("p")+" G "+v("c")+" L "+v("f");
}
/* repas en cours : les aliments douteux sont corrigés pendant que la personne vérifie sa liste */
let mFixPending = null;
function fixMealItems(items){
  const list = items.filter(it=>it.fixFood);
  if(!list.length || !sampleFn) return;
  list.forEach(it=>{ it.fixing = true; });
  renderMealItems();
  const run = aiFixFoods(list.map(it=>it.fixFood)).then(res=>{
    list.forEach(it=>{
      it.fixing = false;
      const fix = res.get(it.fixFood.name);
      if(fix){ Object.assign(it, { k:fix.k, p:fix.p, c:fix.c, f:fix.f, src:"iafix", fixedFrom:fix.fixedFrom }); }
      delete it.fixFood;
    });
    renderMealItems();
  }).finally(()=>{ if(mFixPending===run) mFixPending = null; });
  mFixPending = run;
}
function nearestFallback(list){
  list.forEach(u=>{ if(u.k!=null) return; const f = aiRefsFor(u.raw, 1)[0]; if(f){ const it = itemFromFood(f, {grams: u.est ? null : u.grams, count: u.count}); Object.assign(u, it, { name: it.name+" (≈ "+u.name+")" }); } });
}
function aiErrMsg(e){
  const c = e && (e.code || e.message);
  if(c==="not_configured" || c==="provider_setup") return "Le coach IA n'est pas encore activé sur ce site.";
  if(c==="quota") return "Limite du jour atteinte pour l'IA, réessaie demain.";
  if(c==="upstream_rate" || c==="rate_limited") return "Trop de demandes pour le moment, réessaie dans un instant.";
  return "L'IA n'a pas répondu : réessaie dans un instant.";
}

/* ===== Produits de marque : étiquette Open Food Facts (search.openfoodfacts.org) =====
   On ne garde un produit que si la marque correspond, que le type de produit correspond,
   que les kcal sont cohérentes avec les macros, et qu'elles restent proches de l'estimation (±30 %). */
async function offBrandLookup(brand, generics, raw, est){
  const nb = normTxt(brand||""); if(!nb) return null;
  const gt = new Set(generics.flatMap(g=>tokens(g||"")));
  const queries = [...new Set(generics.filter(Boolean).map(g=>brand+" "+g).concat([raw]))].slice(0,3);
  const seen = new Set(), cands = [];
  for(const q of queries){
    try{
      const ctl = new AbortController(); const t = setTimeout(()=>ctl.abort(), 7000);
      const r = await fetch("https://search.openfoodfacts.org/search?q="+encodeURIComponent(q)+"&page_size=15&fields=code,product_name,brands,nutriments", {signal:ctl.signal});
      clearTimeout(t);
      if(!r.ok) continue;
      const d = await r.json();
      (d.hits||[]).forEach(h=>{ if(h && h.code && !seen.has(h.code)){ seen.add(h.code); cands.push(h); } });
    }catch(e){}
  }
  const ok = cands.map(h=>{
    const n = h.nutriments||{}; const k = +n["energy-kcal_100g"], pr = +n.proteins_100g, c = +n.carbohydrates_100g, f = +n.fat_100g;
    if(![k,pr,c,f].every(Number.isFinite) || k<=0 || k>900) return null;
    const br = normTxt([].concat(h.brands||[]).join(" ").replace(/\bxx:/gi," "));
    if(br ? !br.split(" ").includes(nb.split(" ")[0]) && !br.includes(nb) : !normTxt(h.product_name||"").includes(nb)) return null;
    const nt = tokens(h.product_name||""); if(gt.size && !nt.some(w=>gt.has(w))) return null;
    const atw = 4*pr + 4*c + 9*f; if(Math.abs(k-atw)/Math.max(atw,1) > 0.2) return null;
    const dev = est && est.k ? Math.abs(k-est.k)/est.k : 0; if(dev > 0.3) return null;
    return { name:String(h.product_name||"").slice(0,60), brand:String(brand).slice(0,30), code:h.code, k:Math.round(k), p:Math.round(pr*10)/10, c:Math.round(c*10)/10, f:Math.round(f*10)/10, dev };
  }).filter(Boolean).sort((a,b)=>a.dev-b.dev);
  return ok[0] || null;
}
/* aliment introuvable dans la base de l'appli : on cherche dans Ciqual puis Open Food Facts (tous les mots doivent y être) */
const QTY_WORDS = /^(portion|part|tranche|morceau|piece|bol|verre|assiette|paquet|barquette|boite|pot|sachet|env|environ|gros|grosse|petit|petite)$/;
const dbQueryToks = text=>foodQueryToks(text).filter(t=>!/^\d/.test(t) && !QTY_WORDS.test(t));
/* la marque est-elle écrite ? son premier mot suffit, sauf s'il est banal (« Saint Jean » ≠ « saint-jacques ») */
const BRAND_WORD = /^(saint|st|grand|petit|ferme|maison|bon|la|le|les|mon|bio|pain|cafe|the|fruit)s?$/;
function brandIn(f, toks){
  const b = (f.brand||"").split(" "), w = t=>toks.some(x=>x.length>=3 && b[t] && b[t].startsWith(x));
  return !!b[0] && w(0) && !bestFoodMatch(b[0]) && (!BRAND_WORD.test(b[0]) || (b.length>1 && w(1)));
}
const sameHead = (a, b)=>{ const x = foodWords(a)[0], y = foodWords(b)[0]; return !!x && x===y; };
function dbFoodMatch(text){
  text = text.replace(/^noix de (?:saint|st)[ -]jacques/i, "coquille saint jacques noix");   // nom Ciqual
  const toks = dbQueryToks(text);
  if(!toks.length) return null;
  const q = toks.map(t=>t==="the" ? "thé" : t).join(" "), off = offHits(q, 3), ciq = ciqualHits(q, 20);
  // un café ou un thé se boit : pas la poudre ni les feuilles, sauf si c'est écrit
  if(/^(cafe|the|expresso)$/.test(toks[0]) && !toks.some(t=>/^(moulu|poudre|soluble|feuille|grain)/.test(t))){
    const drink = ciq.find(f=>/ (boire|infuse) /.test(f.hay+" ") && !/decafeine/.test(f.hay));
    if(drink) return drink;
  }
  // « café » seul est la boisson, pas la marque « Cafés Méo » : il faut la marque et un autre mot
  const inBrand = (f, t)=>f.brand.split(" ").some(b=>b.startsWith(t));
  const asked = off.find(f=>brandIn(f, toks) && toks.some(t=>!inBrand(f, t)));
  if(asked) return asked;
  const head = ciq.find(f=>sameHead(f.name, q));
  if(head) return head;
  const own = off.find(f=>f.brand && !BRAND_WORD.test(f.brand.split(" ")[0]) && toks.every(t=>inBrand(f, t)) && normTxt(f.name).startsWith(toks[0]));   // « coca », « nutella » : la marque est le produit
  if(own) return own;
  // pas de marque dans la phrase : jamais une marque au hasard, mais les valeurs du milieu des produits de ce nom
  const alike = offHits(q, 15).filter(f=>sameHead(f.name, q) && typeof f.k==="number").sort((a,b)=>a.k-b.k);
  if(alike.length){ const m = alike[alike.length>>1], t = text.trim(); return Object.assign({}, m, { name: t.charAt(0).toUpperCase()+t.slice(1), brand:"", piece:null, serving:0 }); }
  return ciq[0] || null;
}
/* mots de la saisie absents de l'aliment trouvé (hors simples précisions, MATCH_IGNORE) : souvent une marque ou une variante */
function extraWords(text, f){
  const have = tokens([f.name].concat(FOOD_ALIASES[f.name]||[], f.aliases||[]).join(" "));
  if(LANG==="en") have.push(...tokens(tr(f.name)));
  return tokens(text).filter(w=>w.length>=3 && !/^\d/.test(w) && !MATCH_IGNORE.has(w) && !have.some(h=>h===w || (w.length>=4 && (h.startsWith(w) || (h.length>=4 && w.startsWith(h))))));
}
/* aliment des bases qui correspond au texte, sans l'IA (null si aucun n'est sûr) */
function resolveFood(name){
  let f = bestFoodMatch(name);
  if(f && extraWords(name, f).length) f = null; // ex. une marque : « beurre de cacahuète Bulk » ≠ beurre de cacahuète générique
  if(!f || (f.custom && f.source==="ia")){ // Ciqual / Open Food Facts avant l'IA, mots entiers seulement (« mon plat » ≠ eau du Mont-Blanc plate)
    const d = dbFoodMatch(name), words = d ? d.hay.split(" ") : [];
    if(d && dbQueryToks(name).every(t=>words.some(w=>w===t || (w.startsWith(t) && /^(s|x|e|es)$/.test(w.slice(t.length)))))) f = d;
  }
  return f;
}
/* mots des aliments connus, pour corriger une faute de frappe ; un mot de marque (« Fleury ») n'est pas une faute */
let mealWordsSet = null;
function mealWords(){
  if(LANG==="en") return null;
  if(!mealWordsSet || mealWordsSet.n!==ciqualFoods.length) mealWordsSet = { n:ciqualFoods.length, v:mealVocab(FOOD_DB.map(f=>f.name).concat(Object.values(FOOD_ALIASES).flat(), ciqualFoods.map(f=>f.name))) };
  return { words:mealWordsSet.v, isBrand:w=>offFoods.some(f=>f.brand && f.brand.split(" ").includes(w)) };
}
/* le repas écrit, un texte par aliment ; les produits de marque utiles sont chargés d'abord */
async function readMealText(txt){
  const load = l=>offReady([...new Set(l.map(x=>dbQueryToks(parsePart(x).name).join(" ")).filter(Boolean))]);
  await load(mealParts(txt, null, mItems).concat(mealParts(txt, t=>!/\s/.test(t.trim()), mItems)));
  await load(mealParts(txt, resolveFood, mItems, mealWords()));
  return mealParts(txt, resolveFood, mItems, mealWords());
}
/* poids d'une pièce inconnu de l'appli : l'IA l'estime ; sans réponse plausible, la ligne le demande */
async function askPieceWeights(list){
  list = list.filter(it=>it.ask);
  if(!list.length || !sampleFn) return;
  try{
    const data = await sampleFn.json("Donne le poids moyen en grammes d'UNE pièce de chaque aliment, partie mangeable seule (sans coquille, os ni noyau).\n"+
      list.map((it,i)=>(i+1)+". "+it.name).join("\n")+"\nRéponds UNIQUEMENT avec un JSON {\"grams\":[nombre]} dans le même ordre, sans texte autour.", { modelTier:"quick", cache:false });
    const arr = data && Array.isArray(data.grams) && data.grams.length===list.length ? data.grams.map(Number) : [];
    list.forEach((it,i)=>{ const g = Math.round(arr[i]*it.count); if(it.ask && !it.grams && arr[i]>0 && arr[i]<=1000 && !tooMuch(it.name, g, it.k)){ it.grams = Math.max(1, g); it.ask = false; } });
  }catch(e){}
  renderMealItems();
}
async function analyzeMealText(){
  const txt = document.getElementById("mText").value.trim();
  if(!txt) { document.getElementById("mText").focus(); return; }
  const parts = await readMealText(txt);
  const status = document.getElementById("mStatus");
  const unknown = [], first = mItems.length;
  parts.forEach(part=>{
    const pr = parsePart(part);
    let f = resolveFood(pr.name);
    if(!f && !sampleFn) f = bestFoodMatch(pr.name); // sans IA : l'aliment le plus proche reste mieux que rien
    if(f) mItems.push(itemFromFood(f, pr));
    else { const it = { name: pr.name || part, grams: Math.round(pr.grams || (pr.unit ? (UNIT_GENERIC[pr.unit]||100)*pr.n : 100)), k:null, p:0, c:0, f:0, src:"?", est: pr.grams==null, raw: part, count: pr.count }; mItems.push(it); unknown.push(it); }
  });
  document.getElementById("mText").value = ""; growText(document.getElementById("mText"));
  renderMealItems();
  if(!unknown.length) status.textContent = "";
  fixMealItems(mItems.slice(first));
  askPieceWeights(mItems.slice(first));
  if(!unknown.length) return;
  if(!sampleFn){
    // sans IA : l'aliment le plus proche de la base, signalé comme approximation
    nearestFallback(unknown);
    renderMealItems();
    const left = unknown.filter(u=>u.k==null).length;
    status.textContent = left ? left+" aliment(s) inconnu(s) : utilise la saisie détaillée en bas pour les ajouter." : "Certains aliments sont approchés : vérifie et ajuste si besoin.";
    return;
  }
  status.textContent = "Calcul en cours…";
  const btn = document.getElementById("mAnalyze"); btn.disabled = true;
  try{
    const data = await sampleFn.json(
      "Pour chaque élément d'un repas ci-dessous, donne le nom propre de l'aliment en français (précise cru/cuit), le poids mangé en grammes "+
      "(utilise la quantité indiquée ; pour des pièces ou sans quantité, estime une portion standard), et les valeurs nutritionnelles moyennes pour 100 g dans cet état "+
      "(références CIQUAL/USDA, fiches des enseignes pour le fast-food). Donne TOUJOURS des chiffres : pour un plat composé (burger, sandwich, plat maison…), "+
      "décompose-le mentalement en ingrédients et portions typiques et additionne. Vérifie que kcal ≈ 4×protéines + 4×glucides + 9×lipides.\n"+
      "Éléments :\n"+unknown.map((u,i)=>{ const refs = aiRefsFor(u.raw, 4); return (i+1)+". "+u.raw+(refs.length?"\n   Aliments proches dans la base de l'app (pour te caler) : "+refs.map(foodLine).join(" | "):""); }).join("\n")+
      "\nSi un élément contient plusieurs aliments distincts (ex. « blanquette avec du boulgour »), renvoie une entrée par aliment, avec le même n et la quantité de chacun ; l'huile, le beurre ou la sauce ajoutés sont des aliments à part. Un plat composé connu (carbonara, sandwich, gratin…) reste une seule entrée. Ne renvoie jamais deux fois le même aliment.\n"+
      "Si une MARQUE est citée (ex. Bulk, Myprotein, Danone, Lidl…), donne les valeurs de l'étiquette de ce produit telles que tu les connais, et remplis brand.\n"+
      "Réponds UNIQUEMENT avec un JSON {\"items\":[{\"n\":numéro de l'élément,\"name\":texte,\"brand\":marque ou null,\"generic_fr\":nom générique court en français,\"generic_en\":nom générique court en anglais,\"grams\":nombre,\"state\":\"cru\"|\"cuit\",\"kcal\":nombre,\"protein\":nombre,\"carbs\":nombre,\"fat\":nombre}]} dans le même ordre, sans texte autour.",
      { modelTier:"quick", cache:false }
    );
    const arr = (data && Array.isArray(data.items)) ? data.items : [];
    // plusieurs aliments dans un même élément : une ligne pour chacun
    const byN = unknown.map((u,i)=>arr.filter(a=>a && Number(a.n)===i+1));
    const numbered = arr.length>0 && arr.every(a=>a && Number(a.n)>=1 && Number(a.n)<=unknown.length);
    const answers = unknown.map((u,i)=>numbered ? byN[i][0] : arr[i]);
    if(numbered) unknown.slice().forEach((u,i)=>byN[i].slice(1).forEach(a=>{
      const it = { name:String(a.name||""), grams:Math.round(Number(a.grams))||100, k:null, p:0, c:0, f:0, src:"?", est:true, raw:String(a.name||""), extra:true };
      mItems.splice(mItems.indexOf(u)+1, 0, it); unknown.push(it); answers.push(a);
      u.shared = true;
    }));
    unknown.forEach((u,i)=>{
      const a = answers[i]; if(!a) return;
      const k = Number(a.kcal), p = Number(a.protein), c = Number(a.carbs), f = Number(a.fat), g = Number(a.grams);
      if(![k,p,c,f].every(Number.isFinite) || k<0 || k>900) return;
      const asked = u.extra || u.shared ? String(a.name||u.name) : u.name;   // « asked » sert à retrouver l'aliment la prochaine fois
      u.name = String(a.name||u.name).slice(0,80);
      Object.assign(u, fixMacros(k,p,c,f));
      u.asked = asked;
      if(u.est && Number.isFinite(g) && g>0) u.grams = tooMuch(u.name, g, u.k) ? portionGrams(u.name) || 100 : Math.max(1, Math.round(g));
      u.src = "ia"; u.brand = a.brand && String(a.brand).trim() && String(a.brand).toLowerCase()!=="null" ? String(a.brand).trim() : ""; u.gen = [a.generic_en, a.generic_fr].map(x=>String(x||"").trim()).filter(Boolean); u.state = a.state==="cru"?"cru":"cuit";
    });
    // produits de marque : on va chercher l'étiquette
    const branded = unknown.filter(u=>u.k!=null && u.brand);
    if(branded.length){
      await Promise.all(branded.map(async u=>{
        const hit = await offBrandLookup(u.brand, u.gen, u.asked, {k:u.k});
        if(hit){ Object.assign(u, {k:hit.k, p:hit.p, c:hit.c, f:hit.f, src:"off"}); u.name = (u.gen[1]||hit.name)+" ("+hit.brand+")"; u.label = true; }
      }));
    }
    unknown.forEach(u=>{ if(u.k==null || !u.asked) return; try{ saveCustomFood({ name:u.name, k:u.k, p:u.p, c:u.c, f:u.f, state:u.state||"cuit", aliases:[u.asked], source: u.label?"off":"ia" }); }catch(e){} });
    const left = unknown.filter(u=>u.k==null).length;
    status.textContent = left ? left+" aliment(s) non reconnu(s) : retire-les ou utilise la saisie détaillée."
      : "";
  }catch(e){
    nearestFallback(unknown);
    status.textContent = aiErrMsg(e)+(unknown.some(u=>u.k!=null) ? " Certains aliments sont approchés : vérifie." : " Ou retire les aliments inconnus.");
  }
  btn.disabled = false;
  renderMealItems();
}
document.getElementById("mAnalyze").addEventListener("click", analyzeMealText);
document.getElementById("mText").addEventListener("keydown", e=>{ if(e.key==="Enter" && (e.metaKey||e.ctrlKey)) analyzeMealText(); });
/* ajout ligne par ligne avec suggestions de la base */
function addOneFromRow(f){
  const nameEl = document.getElementById("mAddName"), gEl = document.getElementById("mAddGrams");
  const name = nameEl.value.trim(); if(!name && !f) return;
  const grams = parseFloat(gEl.value)||null;
  const pr = parsePart(name), food = f || resolveFood(pr.name);   // « 2 gousses d'ail » : la quantité écrite compte aussi
  if(food){ const it = itemFromFood(food, f || grams ? {grams, count:null} : pr); mItems.push(it); setTimeout(()=>{ fixMealItems([it]); askPieceWeights([it]); }, 0); }
  else { document.getElementById("mText").value = (grams?grams+"g ":"")+name; nameEl.value=""; gEl.value=""; document.getElementById("mAddSuggest").classList.remove("open"); analyzeMealText(); return; }
  nameEl.value = ""; gEl.value = "";
  document.getElementById("mAddSuggest").classList.remove("open");
  renderMealItems();
}
document.getElementById("mAddBtn").addEventListener("click", ()=>addOneFromRow());
document.getElementById("mAddName").addEventListener("keydown", e=>{ if(e.key==="Enter"){ e.preventDefault(); addOneFromRow(); } });
document.getElementById("mAddName").addEventListener("input", e=>{
  const box = document.getElementById("mAddSuggest");
  const q = e.target.value.trim();
  const list = q.length>=2 ? searchFoods(q, 8) : [];
  if(!list.length){ box.classList.remove("open"); box.innerHTML = ""; return; }
  box.innerHTML = list.map((f,i)=>'<button type="button" data-msg="'+i+'"><span data-notr>'+escapeHtml(foodLabel(f))+'</span> <span style="color:var(--sub)">· '+fmt(f.k)+' kcal/100g</span></button>').join("")+
    foodSrcNote(list);
  box.classList.add("open");
  box.querySelectorAll("[data-msg]").forEach(b=>b.addEventListener("click", ()=>addOneFromRow(list[+b.dataset.msg])));
});
document.getElementById("mSave").addEventListener("click", async ()=>{
  if(mFixPending){ const b = document.getElementById("mSave"); b.disabled = true; try{ await mFixPending; }catch(e){} b.disabled = false; }
  // un aliment sans poids n'est jamais oublié en silence
  const noG = mItems.findIndex(it=>it.k!=null && !(it.grams>0));
  if(noG>=0){ document.getElementById("mStatus").textContent = "Indique le poids de « "+tr(mItems[noG].name)+" » ou retire-le."; document.querySelector('[data-mig="'+noG+'"]').focus(); return; }
  const known = mItems.filter(it=>it.k!=null && it.grams>0);
  if(!known.length) return;
  const t = nowTime();
  const added = known.map(it=>({ id:"e"+Date.now()+Math.random().toString(36).slice(2,7), name: it.name, time: t, meal: currentMeal, grams: it.grams,
    kcal: mItemKcal(it), protein: it.p*it.grams/100, carbs: it.c*it.grams/100, fat: it.f*it.grams/100 }));
  todayLog.entries = todayLog.entries.concat(added);
  if(document.getElementById("mRemember").checked){
    const m = MEALS.find(x=>x.id===currentMeal);
    profile.savedMeals = (profile.savedMeals||[]).concat([{ id:"m"+Date.now(), name:(m?m.label:"Repas")+" habituel", meal: currentMeal,
      items: added.map(e=>({name:e.name, grams:e.grams, kcal:e.kcal, protein:e.protein, carbs:e.carbs, fat:e.fat})) }]);
    saveProfile();
  }
  saveTodayLog(); renderToday();
  closeSheet("sheetMeal");
  const ids = added.map(e=>e.id);
  showUndoToast((MEALS.find(x=>x.id===currentMeal)||{label:"Repas"}).label+" ajouté · "+fmt(added.reduce((s,e)=>s+e.kcal,0))+" kcal", ()=>{
    todayLog.entries = todayLog.entries.filter(e=>!ids.includes(e.id)); saveTodayLog(); renderToday();
  });
});
document.getElementById("mManual").addEventListener("click", ()=>{ closeSheet("sheetMeal"); openSingleFoodSheet(); });
document.addEventListener("click", e=>{ if(!e.target.closest(".m-add-row")) document.getElementById("mAddSuggest").classList.remove("open"); });

/* ========== FOOD ========== */
function setStateToggle(state){
  document.getElementById("fStateCru").classList.toggle("active", state==="cru");
  document.getElementById("fStateCuit").classList.toggle("active", state!=="cru");
}
function getStateToggle(){
  return document.getElementById("fStateCru").classList.contains("active") ? "cru" : "cuit";
}
document.getElementById("fStateCru").addEventListener("click", ()=>setStateToggle("cru"));
document.getElementById("fStateCuit").addEventListener("click", ()=>setStateToggle("cuit"));

/* « 3 tranches de pain de mie Jacquet » dans le nom : la quantité remplit les grammes, les bases donnent les valeurs */
let fQty = null, fAuto = false, fAutoPending = null; // quantité écrite ; valeurs remplies par l'appli ; recherche en cours
/* live : la personne écrit encore, son texte n'est pas remplacé par le nom de l'aliment */
function applyFoodMatch(f, live){
  const val = x=>(f.miss||[]).includes(x) || typeof f[x]!=="number" || !isFinite(f[x]) ? "" : f[x];
  document.getElementById("fKcal100").value = val("k");
  document.getElementById("fProt100").value = val("p");
  document.getElementById("fCarb100").value = val("c");
  document.getElementById("fFat100").value = val("f");
  if(FOOD_UNITS[f.name] && !document.getElementById("fGrams").dataset.touched){
    document.getElementById("fGrams").value = FOOD_UNITS[f.name];
  } else if(f.serving && !f.unit && !document.getElementById("fGrams").dataset.touched) document.getElementById("fGrams").value = f.serving;
  const qty = fQty && !document.getElementById("fGrams").dataset.touched ? itemFromFood(f, fQty) : null;
  if(qty) document.getElementById("fGrams").value = qty.grams;
  document.getElementById("fMatchHint").style.display = "";
  document.getElementById("fMatchHint").textContent = (f.custom ? (f.source==="user" ? "✓ Déjà enregistré par toi — valeurs /100g réutilisées" : "✓ Déjà estimé précédemment ("+(f.state||"cuit")+") — réutilisé automatiquement") : f.shared && f.source!=="base" ? "✓ Trouvé dans la base commune (ajouté par un utilisateur, valeurs /100g)"+(f.estimated ? " · macros estimées par l'IA, vérifie le paquet" : "") : "✓ Trouvé dans la base alimentaire ("+(f.state||(guessState(f.name)))+", valeurs /100g remplies automatiquement)");
  if(live || (qty && qty.note)) document.getElementById("fMatchHint").textContent = "✓ "+foodLabel(f)+(qty && qty.note ? " · "+qty.note : "");
  fAuto = true;
  document.getElementById("btnAiEstimate").style.display = "none";
  document.getElementById("fStateRow").style.display = "none";
  showReport("fReport", live ? null : f);
  updateFoodPreview();
  if(!live && needsMacroFix(f)) setTimeout(()=>fixFoodSheet(f), 0);
}
/* feuille « un aliment » : macros manquantes ou incohérentes corrigées par l'IA (les champs restent modifiables) */
let fFixPending = null;
function fixFoodSheet(f){
  const hint = document.getElementById("fMatchHint"), issue = macroIssue(f);
  const what = issue && issue.type==="missing" ? "Valeurs manquantes" : "Valeurs incohérentes (les kcal ne collent pas avec les macros)";
  if(!sampleFn){ hint.style.display = ""; hint.textContent = "⚠ "+what+" dans cette source : vérifie sur le paquet."; return; }
  hint.style.display = ""; hint.textContent = "⚠ "+what+" : correction par l'IA…";
  const run = aiFixFoods([f]).then(res=>{
    if(document.getElementById("fName").value.trim()!==foodLabel(f) && document.getElementById("fName").value.trim()!==f.name) return; // la personne est passée à autre chose
    const fix = res.get(f.name);
    if(!fix){ hint.textContent = "⚠ "+what+" et l'IA n'a pas pu corriger : vérifie sur le paquet."; return; }
    document.getElementById("fKcal100").value = fix.k;
    document.getElementById("fProt100").value = fix.p;
    document.getElementById("fCarb100").value = fix.c;
    document.getElementById("fFat100").value = fix.f;
    hint.textContent = "Macros corrigées par l'IA ("+fixedFromTxt(fix.fixedFrom)+") — enregistrées dans ta base, vérifie si besoin.";
    if(scannedFood && scannedFood.name===f.name) Object.assign(scannedFood, { k:fix.k, p:fix.p, c:fix.c, f:fix.f, source:"iafix" });
    updateFoodPreview();
  }).finally(()=>{ if(fFixPending===run) fFixPending = null; });
  fFixPending = run;
}
function renderSuggest(matches){
  const box = document.getElementById("fSuggest");
  if(!matches.length){ box.classList.remove("open"); box.innerHTML=""; return; }
  box.innerHTML = matches.map((f,i)=>
    '<button type="button" data-sugg="'+i+'">'+escapeHtml(f.name)+'<span class="sg-k">'+f.k+' kcal/100g</span></button>'
  ).join("");
  box.classList.add("open");
  box.querySelectorAll("[data-sugg]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const f = matches[Number(btn.dataset.sugg)];
      document.getElementById("fName").value = foodLabel(f);
      box.classList.remove("open"); box.innerHTML="";
      applyFoodMatch(f);
    });
  });
}
function onFoodNameInput(e){
  const name = document.getElementById("fName").value, gEl = document.getElementById("fGrams");
  const pr = parsePart(name), hasQty = !scannedFood && (pr.grams!=null || pr.count!=null || !!pr.unit);
  const exact = findFood(name);
  if(e && e.type==="input"){
    if(hasQty && !exact){ fQty = pr; gEl.dataset.touched = ""; }
    else if(fQty){ fQty = null; if(!gEl.dataset.touched) gEl.value = 100; }
  }
  if(exact){
    renderSuggest([]);
    applyFoodMatch(exact);
    return;
  }
  document.getElementById("fMatchHint").style.display = "none"; showReport("fReport", null);
  renderSuggest(matchFoods(hasQty ? pr.name : name, 6));
  const auto = !scannedFood && pr.name.length>=3 ? resolveFood(pr.name) : null;
  if(fAuto && !scannedFood){ fAuto = false; ["fKcal100","fProt100","fCarb100","fFat100"].forEach(id=>{ document.getElementById(id).value = ""; }); updateFoodPreview(); }
  if(auto && hasQty && !document.getElementById("fKcal100").value){ applyFoodMatch(auto, true); }
  const showAi = name.trim().length>=2 && sampleFn && !auto; // l'IA seulement pour un aliment absent des bases
  document.getElementById("btnAiEstimate").style.display = showAi ? "" : "none";
  document.getElementById("fStateRow").style.display = showAi ? "" : "none";
  if(showAi) setStateToggle(guessState(name));
}
document.getElementById("fName").addEventListener("input", onFoodNameInput);
/* nom terminé : l'aliment trouvé dans les bases remplit tout ; sinon seulement, estimation par l'IA */
async function finishFoodName(){
  await offReady(dbQueryToks(parsePart(document.getElementById("fName").value).name).join(" "));   // pas d'estimation IA pour un produit qui est dans la base Open Food Facts
  const nameEl = document.getElementById("fName"), name = nameEl.value.trim();
  if(name.length<3 || scannedFood || findFood(name)) return;
  if(document.getElementById("fKcal100").value && !fAuto) return; // valeurs déjà saisies : on n'écrase pas
  const f = resolveFood(parsePart(name).name);
  if(f){ nameEl.value = foodLabel(f); applyFoodMatch(f); updateShareRow(); return; }
  if(!sampleFn || bestFoodMatch(name)) return;
  const b = document.getElementById("btnAiEstimate"); if(!b.disabled) b.click();
}
document.getElementById("fName").addEventListener("change", ()=>{ const run = finishFoodName().finally(()=>{ if(fAutoPending===run) fAutoPending = null; }); fAutoPending = run; });
// valeur corrigée à la main : elle n'est plus remplacée
["fKcal100","fProt100","fCarb100","fFat100"].forEach(id=>document.getElementById(id).addEventListener("input", ()=>{ fAuto = false; }));
document.getElementById("fName").addEventListener("focus", onFoodNameInput);
// champ quitté au clavier : la liste ne reste pas devant les autres champs
document.getElementById("fName").addEventListener("blur", e=>{ if(e.relatedTarget && !e.relatedTarget.closest("#fSuggest")) document.getElementById("fSuggest").classList.remove("open"); });
document.addEventListener("click", e=>{
  if(!e.target.closest("#fSuggest") && e.target.id!=="fName"){
    document.getElementById("fSuggest").classList.remove("open");
  }
});
document.getElementById("fGrams").addEventListener("input", ()=>{ document.getElementById("fGrams").dataset.touched = "1"; });

document.getElementById("btnAiEstimate").addEventListener("click", async ()=>{
  const name = document.getElementById("fName").value.trim();
  if(!name || !sampleFn) return;
  const state = getStateToggle(); // "cru" ou "cuit", choisi par l'utilisateur
  const btn = document.getElementById("btnAiEstimate");
  const oldLabel = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Calcul en cours...";
  document.getElementById("fMatchHint").style.display = "none";
  try{
    const data = await sampleFn.json(
      "Donne les valeurs nutritionnelles moyennes pour 100 g de cet aliment à l'état "+state+" (poids mesuré "+state+", pas l'inverse) : \""+name+"\". "+
      "Utilise des références nutritionnelles standards type tables CIQUAL/USDA (fiches des enseignes pour le fast-food) ; pour un plat composé, décompose en ingrédients et additionne. Donne toujours des chiffres. "+
      (aiRefsFor(name,4).length ? "Aliments proches dans la base de l'app : "+aiRefsFor(name,4).map(foodLine).join(" | ")+". " : "")+
      "Si une MARQUE est citée, donne les valeurs de l'étiquette de ce produit telles que tu les connais. "+
      "Réponds UNIQUEMENT avec un objet JSON de la forme {\"kcal\":nombre,\"protein\":nombre,\"carbs\":nombre,\"fat\":nombre,\"brand\":marque ou null,\"generic_fr\":texte,\"generic_en\":texte} (grammes pour protein/carbs/fat, pas de texte autour, pas d'unités).",
      { modelTier:"quick", cache:false }
    );
    let kcal = Number(data && data.kcal), protein = Number(data && data.protein), carbs = Number(data && data.carbs), fat = Number(data && data.fat);
    if(![kcal,protein,carbs,fat].every(Number.isFinite)) throw new Error("bad_shape");
    let fromLabel = null;
    const brand = data.brand && String(data.brand).toLowerCase()!=="null" ? String(data.brand).trim() : "";
    if(brand){
      btn.textContent = "Recherche de l'étiquette "+brand+"…";
      fromLabel = await offBrandLookup(brand, [data.generic_en, data.generic_fr].map(x=>String(x||"").trim()).filter(Boolean), name, {k:kcal});
      if(fromLabel){ kcal = fromLabel.k; protein = fromLabel.p; carbs = fromLabel.c; fat = fromLabel.f; }
    }
    ({k:kcal, p:protein, c:carbs, f:fat} = fixMacros(kcal, protein, carbs, fat));
    document.getElementById("fKcal100").value = Math.round(kcal);
    document.getElementById("fProt100").value = Math.round(protein*10)/10;
    document.getElementById("fCarb100").value = Math.round(carbs*10)/10;
    document.getElementById("fFat100").value = Math.round(fat*10)/10;
    document.getElementById("fMatchHint").style.display = "";
    document.getElementById("fMatchHint").textContent = fromLabel
      ? "Étiquette "+fromLabel.brand+" trouvée (Open Food Facts : "+fromLabel.name+") pour 100 g — enregistrée dans ta base."
      : "Estimation IA ("+state+") pour 100g"+(brand?" (pas d'étiquette "+brand+" fiable trouvée, vérifie sur le paquet)":"")+" — enregistrée dans ta base, vérifie si besoin.";
    updateFoodPreview();
    saveCustomFood({
      name: name,
      k: Math.round(kcal), p: Math.round(protein*10)/10, c: Math.round(carbs*10)/10, f: Math.round(fat*10)/10,
      state: state, source: fromLabel ? "off" : "ia"
    });
  }catch(e){
    const code = e && e.code;
    let msg = "L'estimation IA n'a pas abouti, entre les valeurs manuellement.";
    if(code==="not_granted") msg = "Active l'accès à l'IA (demandé une seule fois) pour estimer automatiquement.";
    if(code==="rate_limited") msg = "Trop de demandes pour le moment, réessaie dans un instant.";
    if(code==="not_configured" || code==="provider_setup" || code==="quota" || code==="upstream_rate") msg = aiErrMsg(e);
    document.getElementById("fMatchHint").style.display = "";
    document.getElementById("fMatchHint").textContent = msg;
  }finally{
    btn.disabled = false;
    btn.textContent = oldLabel;
  }
});
function renameScannedFood(old, name){
  name = String(name).trim().slice(0,70); if(!name || !old.barcode) return;
  const oldId = slugify(old.name);
  customFoods = customFoods.filter(x=>!(x.barcode===old.barcode && x.id!==slugify(name)));
  if(oldId !== slugify(name)) cloudTry(()=>db.doc("data/users/"+userId+"/lists/custom-foods/"+oldId).delete());
  saveCustomFood({ name, k:old.k, p:old.p, c:old.c, f:old.f, barcode:old.barcode, serving:old.serving, unit:old.unit, typed:old.typed, nog:old.nog, aliases:[old.name], source:"user" });
}
function saveCustomFood(f){
  const id = slugify(f.name);
  const prev = customFoods.find(x=>x.id===id);
  const aliases = [...new Set([].concat(prev && prev.aliases || [], f.aliases || []).map(a=>normTxt(String(a)).slice(0,80)).filter(a=>a && a!==normTxt(f.name)))].slice(0,20);
  const entry = { id, name:f.name, k:f.k, p:f.p, c:f.c, f:f.f, state:f.state, source:f.source||"ia", custom:true, savedAt: new Date().toISOString() };
  if(typeof f.fb==="number" && isFinite(f.fb)) entry.fb = f.fb;
  if(f.fixedFrom) entry.fixedFrom = f.fixedFrom;
  fibIdx = null; microIdx = null;
  if(aliases.length) entry.aliases = aliases;
  if(f.barcode){ entry.barcode = f.barcode; if(f.serving) entry.serving = f.serving; if(f.unit) entry.unit = f.unit; if(f.typed) entry.typed = true; if(f.nog) entry.nog = true; }
  customFoods = customFoods.filter(x=>x.id!==id);
  customFoods.unshift(entry);
  refreshFoodDatalist();
  try{
    const raw = localStorage.getItem(LS_KEY);
    const d = raw ? JSON.parse(raw) : {};
    d.customFoods = customFoods;
    localStorage.setItem(LS_KEY, JSON.stringify(d));
  }catch(e){}
  cloudTry(()=>db.doc("data/users/"+userId+"/lists/custom-foods/"+id).set(entry));
  // base commune : seuls les produits scannés la rejoignent ; un aliment saisi à la main ou estimé reste dans ce compte
  shareScan(entry, !!f.typed);
}

["fGrams","fKcal100","fProt100","fCarb100","fFat100"].forEach(id=>{
  document.getElementById(id).addEventListener("input", updateFoodPreview);
});
function foodCalc(){
  const grams = parseFloat(document.getElementById("fGrams").value)||0;
  const k100 = parseFloat(document.getElementById("fKcal100").value)||0;
  const p100 = parseFloat(document.getElementById("fProt100").value)||0;
  const c100 = parseFloat(document.getElementById("fCarb100").value)||0;
  const f100 = parseFloat(document.getElementById("fFat100").value)||0;
  const r = grams/100;
  return { grams, kcal:k100*r, protein:p100*r, carbs:c100*r, fat:f100*r };
}
function updateFoodPreview(){
  const r = foodCalc();
  document.getElementById("fPreview").textContent =
    fmt(r.kcal)+" kcal · P"+fmt(r.protein)+"g G"+fmt(r.carbs)+"g L"+fmt(r.fat)+"g pour "+fmt(r.grams)+" g";
}
function openSingleFoodSheet(){
  scannedFood = null; oddOnce = ""; fQty = null; fAuto = false; showReport("fReport", null);
  document.getElementById("fName").value = "";
  document.getElementById("fGrams").value = 100;
  document.getElementById("fGrams").dataset.touched = "";
  document.getElementById("fKcal100").value = "";
  document.getElementById("fProt100").value = "";
  document.getElementById("fCarb100").value = "";
  document.getElementById("fFat100").value = "";
  document.getElementById("fPreview").textContent = "";
  document.getElementById("fMatchHint").style.display = "none";
  document.getElementById("btnAiEstimate").style.display = "none";
  document.getElementById("fQuick").innerHTML = "";
  openSheet("sheetFood");
}
function updateShareRow(){
  const name = document.getElementById("fName").value.trim();
  const kc = parseFloat(document.getElementById("fKcal100").value);
  const unknown = name.length >= 2 && !fAuto && !findFood(name) && kc > 0;
  document.getElementById("fShareRow").style.display = unknown ? "" : "none";
  document.getElementById("fShareTxt").textContent = "Mémoriser cet aliment pour les prochaines fois (valeurs pour 100 g)";
}
["fName","fKcal100","fProt100","fCarb100","fFat100"].forEach(id=>document.getElementById(id).addEventListener("input", updateShareRow));
document.getElementById("btnSaveFood").addEventListener("click", async ()=>{
  if(fAutoPending) try{ await fAutoPending; }catch(e){}
  if(fFixPending){ const b = document.getElementById("btnSaveFood"); b.disabled = true; try{ await fFixPending; }catch(e){} b.disabled = false; }
  const name = document.getElementById("fName").value.trim();
  if(!name){ document.getElementById("fName").focus(); return; }
  const v100 = id=>parseFloat(document.getElementById(id).value);
  const vals = { k:v100("fKcal100"), p:v100("fProt100"), c:v100("fCarb100"), f:v100("fFat100") };
  if(scannedFood && scannedFood.unknown && refuseOdd(name, vals, "fMatchHint")) return;
  const r = foodCalc();
  if(document.getElementById("fShareRow").style.display !== "none" && document.getElementById("fShare").checked){
    const num = id=>Math.max(0, parseFloat(document.getElementById(id).value)||0);
    const k = num("fKcal100"), pp = num("fProt100"), cc = num("fCarb100"), ff = num("fFat100");
    if(k > 0 && k <= 950 && pp+cc+ff <= 100){
      const state = document.getElementById("fStateRow").style.display !== "none" ? (document.getElementById("fStateCru").classList.contains("active") ? "cru" : "cuit") : undefined;
      try{ saveCustomFood({ name, k, p:pp, c:cc, f:ff, state, source:"user" }); }catch(e){}
    }
  }
  // produit inconnu rempli avec un aliment générique ou une estimation : ce ne sont pas les valeurs de la marque, on ne les partage pas
  const like = scannedFood && scannedFood.unknown ? findFood(name) : null;
  const average = !!like && !like.off && !like.barcode && !(like.custom && like.source==="user");
  if(scannedFood && scannedFood.barcode && saveTypedScan(scannedFood, name, vals, average)){ /* enregistré */ }
  else if(scannedFood && scannedFood.barcode && name !== scannedFood.name && !macroIssue(scannedFood)){ try{ renameScannedFood(scannedFood, name); }catch(e){} }
  scannedFood = null;
  const entry = { id: "e"+Date.now()+Math.random().toString(36).slice(2,7), name, time: nowTime(), meal: currentMeal || guessMeal(), ...r };
  todayLog.entries.push(entry);
  closeSheet("sheetFood");
  renderToday();
  saveTodayLog();
});
function deleteEntry(id){
  const idx = todayLog.entries.findIndex(e=>e.id===id);
  if(idx<0) return;
  const removed = todayLog.entries[idx];
  todayLog.entries.splice(idx,1);
  renderToday();
  saveTodayLog();
  showUndoToast("Aliment supprimé", ()=>{
    todayLog.entries.splice(idx,0,removed);
    renderToday();
    saveTodayLog();
  });
}

/* ========== MODIFIER UN ALIMENT DU JOURNAL ========== */
let editId = null;
const r1 = v=>Math.round(v*10)/10;
function editVals(){
  const n = id=>Math.max(0, parseFloat(String(document.getElementById(id).value).replace(",", "."))||0);
  return { g:n("eGrams"), k:n("eK"), p:n("eP"), c:n("eC"), f:n("eF") };
}
function renderEditTotal(){
  const v = editVals(), x = v.g/100;
  document.getElementById("eTotal").innerHTML = '<span><b>'+fmt(Math.round(v.k*x))+'</b> kcal</span><small>P '+fmt(r1(v.p*x))+' · G '+fmt(r1(v.c*x))+' · L '+fmt(r1(v.f*x))+editFiberTxt(v.g)+'</small>';
}
function editFiberTxt(g){ const k = normTxt(document.getElementById("eName").value); let v = fiberIndex().get(k); if(v==null) v = offFibCache[k]; return typeof v==="number" ? " · Fib "+fmt(r1(v*g/100)) : ""; }
function setEditFood(f, keepHint){
  ["eK","eP","eC","eF"].forEach((id,i)=>{ document.getElementById(id).value = r1([f.k,f.p,f.c,f.f][i]); });
  if(!keepHint){
    const st = typeof coachStateTag==="function" ? coachStateTag(f.name, editVals().g) : "";
    document.getElementById("eHint").textContent = "Valeurs de la base : "+f.name+(st ? " · "+st : "");
  }
  renderEditTotal();
}
function openEditEntry(id){
  const e = todayLog.entries.find(x=>x.id===id); if(!e) return;
  editId = id;
  const g = e.grams || 100, per = v=>g ? (v||0)*100/g : 0;
  document.getElementById("eName").value = cleanName(e.name);
  document.getElementById("eGrams").value = Math.round(g);
  document.getElementById("eMeal").innerHTML = MEALS.map(m=>'<option value="'+m.id+'"'+(mealOf(e)===m.id?' selected':'')+'>'+m.label+'</option>').join("");
  ["eK","eP","eC","eF"].forEach((k,i)=>{ document.getElementById(k).value = r1(per([e.kcal,e.protein,e.carbs,e.fat][i])); });
  document.getElementById("eHint").textContent = "Change le produit, le grammage ou le repas. Les macros se recalculent.";
  document.getElementById("eSuggest").classList.remove("open");
  renderEditTotal();
  openSheet("sheetEdit");
}
function renderEditSuggest(){
  const box = document.getElementById("eSuggest");
  const q = document.getElementById("eName").value.trim();
  if(q.length < 2){ box.classList.remove("open"); return; }
  const nq = normTxt(q);
  const list = searchFoods(q, 8);
  if(!list.length){ box.classList.remove("open"); return; }
  box.innerHTML = list.map((f,i)=>'<button type="button" data-ei="'+i+'"><span data-notr>'+escapeHtml(foodLabel(f))+'</span><span class="sg-k">'+fmt(f.k)+' kcal</span></button>').join("")+
    foodSrcNote(list);
  box._list = list;
  box.classList.add("open");
}
document.getElementById("eName").addEventListener("input", renderEditSuggest);
document.getElementById("eName").addEventListener("change", async ()=>{
  await offReady(document.getElementById("eName").value);
  const f = findFood(document.getElementById("eName").value) || bestFoodMatch(document.getElementById("eName").value);
  if(f){ setEditFood(f); }
});
document.getElementById("eSuggest").addEventListener("click", ev=>{
  const b = ev.target.closest("[data-ei]"); if(!b) return;
  const f = ev.currentTarget._list[+b.dataset.ei];
  document.getElementById("eName").value = f.name;
  ev.currentTarget.classList.remove("open");
  setEditFood(f);
});
document.addEventListener("click", ev=>{ if(!ev.target.closest("#eSuggest") && ev.target.id!=="eName") document.getElementById("eSuggest").classList.remove("open"); });
["eGrams","eK","eP","eC","eF"].forEach(id=>document.getElementById(id).addEventListener("input", renderEditTotal));
document.querySelectorAll("[data-estep]").forEach(b=>b.addEventListener("click", ()=>{
  const inp = document.getElementById("eGrams");
  inp.value = Math.max(0, (parseFloat(inp.value)||0) + Number(b.dataset.estep));
  renderEditTotal();
}));
document.getElementById("eSave").addEventListener("click", ()=>{
  const e = todayLog.entries.find(x=>x.id===editId); if(!e) return closeSheet("sheetEdit");
  const v = editVals(), name = document.getElementById("eName").value.trim() || e.name;
  if(!v.g){ document.getElementById("eGrams").focus(); return; }
  const before = JSON.parse(JSON.stringify(e)), x = v.g/100;
  Object.assign(e, { name, grams: Math.round(v.g), kcal: Math.round(v.k*x), protein: r1(v.p*x), carbs: r1(v.c*x), fat: r1(v.f*x), meal: document.getElementById("eMeal").value });
  closeSheet("sheetEdit");
  renderToday();
  saveTodayLog();
  showUndoToast("Aliment modifié", ()=>{
    const i = todayLog.entries.findIndex(y=>y.id===before.id);
    if(i>=0) todayLog.entries[i] = before;
    renderToday();
    saveTodayLog();
  });
});
document.getElementById("eDelete").addEventListener("click", ()=>{ closeSheet("sheetEdit"); deleteEntry(editId); });

/* ========== SEANCES ========== */
/* 4 programmes fixes — machines par défaut (On Air), poids libres pour épaules/bras, abdos en fin de programme */
/* Bibliothèque de programmes : choisie selon le sexe et le nombre de séances/semaine (Profil).
   Mêmes noms d'exercices d'un programme à l'autre pour garder l'historique et la progression. */
const E = (name,sets,reps)=>({name,sets,reps});
const X = {
  bench:  n=>E("Développé couché (machine)",n||3,"8-10"),
  incl:   n=>E("Développé incliné (machine)",n||3,"8-10"),
  pecdeck:n=>E("Pec deck (écarté machine)",n||3,"10-12"),
  dips:   n=>E("Dips assistés (machine)",n||2,"8-12"),
  lat:    n=>E("Tirage vertical / lat pulldown (machine)",n||3,"8-10"),
  rowH:   n=>E("Tirage horizontal (machine)",n||3,"8-10"),
  row:    n=>E("Rowing assis (machine)",n||3,"10-12"),
  rear:   n=>E("Oiseau / deltoïde arrière (machine)",n||2,"12-15"),
  ohp:    n=>E("Développé épaules (haltères)",n||3,"8-10"),
  latr:   n=>E("Élévations latérales (haltères)",n||3,"12-15"),
  curl:   n=>E("Curl biceps (haltères)",n||3,"10-12"),
  hammer: n=>E("Curl marteau (haltères)",n||3,"10-12"),
  preach: n=>E("Curl pupitre (machine)",n||3,"10-12"),
  tri:    n=>E("Triceps poulie haute (corde)",n||3,"10-12"),
  triExt: n=>E("Extension triceps (haltère)",n||3,"10-12"),
  press:  n=>E("Presse à cuisses (machine)",n||4,"8-12"),
  legext: n=>E("Leg extension (machine)",n||3,"10-12"),
  legcurl:n=>E("Leg curl (machine)",n||3,"10-12"),
  hip:    n=>E("Hip thrust / fessier (machine)",n||3,"10-12"),
  calf:   n=>E("Mollets debout (machine)",n||3,"12-15"),
  abduct: n=>E("Abducteurs (machine)",n||3,"15-20"),
  kick:   n=>E("Kickback fessier (poulie)",n||3,"12-15"),
  rdl:    n=>E("Soulevé de terre roumain (haltères)",n||3,"10-12"),
  lunge:  n=>E("Fentes (haltères)",n||3,"10-12"),
  crunch: n=>E("Crunch (machine ou poids du corps)",n||3,"15-20"),
  legRaise:n=>E("Relevés de jambes",n||3,"12-15"),
  plank:  n=>E("Gainage (planche)",n||3,"30-45s")
};
const T = (id,title,sub,exercises)=>({id,title,sub,exercises});
/* type d'exo : c = polyarticulaire (lourd), i = isolation, a = abdos/gainage */
const KIND = {};
["bench","incl","dips","lat","rowH","row","ohp","press","hip","rdl","lunge"].forEach(k=>KIND[X[k]().name]="c");
["crunch","legRaise","plank"].forEach(k=>KIND[X[k]().name]="a");
/* Physique (esthétique) = hypertrophie : 8-15 reps, repos courts. Force = charges lourdes sur les gros exos : 4-6 reps, repos longs. */
const GOALS = {
  physique:{ label:"Physique", desc:"8 à 15 répétitions, charge modérée, repos courts." },
  force:{ label:"Force", desc:"4 à 6 répétitions sur les gros exercices, 3 minutes de repos." }
};
function trainingGoal(){ return profile.trainingGoal==="force" ? "force" : "physique"; }
const EX_GROUP_WORDS = { "Pecs":"pectoraux poitrine chest pec", "Dos":"dorsaux back lats", "Épaules":"deltoides shoulders epaule", "Biceps":"bras arms", "Triceps":"bras arms",
  "Avant-bras":"bras forearms grip", "Jambes":"quadriceps cuisses legs quads jambe", "Ischios & fessiers":"ischio fessier glutes hamstrings jambes legs", "Mollets":"calves jambes",
  "Abdos":"abdominaux core sangle abdo", "Polyarticulaires":"full body halterophilie crossfit compose" };
function exLabel(n){ return LANG==="en" ? (I18N_EN[n] || n) : n; }
const EX_INDEX = EX_DB.map(([n,g,k,r])=>({ n, g, k, r, key: normTxt(n), hay: normTxt(n+" "+(I18N_EN[n]||"")+" "+g+" "+(EX_GROUP_WORDS[g]||"")) }));
const EX_BY_KEY = new Map(EX_INDEX.map(e=>[e.key, e]));
EX_INDEX.forEach(e=>{ const en = I18N_EN[e.n]; if(en){ const k = normTxt(en); if(!EX_BY_KEY.has(k)) EX_BY_KEY.set(k, e); } });
/* ----- Dessins des exercices (bonhommes bâton faits main, data/exercise-figures.js) ----- */
const EXF_OK = typeof exFigureHas === "function" && typeof exFigureSVG === "function";
if(EXF_OK && typeof EX_FIG_CSS === "string"){
  const st = document.createElement("style");
  st.textContent = EX_FIG_CSS + ".exfig-card{background:var(--bg2);border:1px solid var(--line);border-radius:16px;padding:10px 10px 8px}"+
    ".exfig-t{font-weight:700;font-size:14px}.exfig-s{color:var(--sub);font-size:12px;margin:1px 0 4px}"+
    ".exfig-anim svg{width:100%;max-width:300px;height:auto;display:block;margin:0 auto}"+
    ".exfig-poses{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px}.exfig-poses figure{margin:0;text-align:center;color:var(--sub);font-size:11px}"+
    ".exfig-poses svg{width:100%;height:auto;display:block;background:var(--bg);border-radius:10px}.ex-fig-box{margin:8px 0 4px}";
  document.head.appendChild(st);
}
function exHasFig(n){ return EXF_OK && !!n && exFigureHas(n); }
function exFigCardHtml(n){
  if(!exHasFig(n)) return "";
  const e = EX_BY_KEY.get(normTxt(n)), r = e && e.r ? (/\d$/.test(e.r) ? e.r+" reps" : e.r) : "";
  return '<div class="exfig-card"><div class="exfig-t" data-notr>'+escapeHtml(exLabel(n))+'</div>'+(e?'<div class="exfig-s">'+escapeHtml(e.g)+(r?' · '+escapeHtml(r):'')+'</div>':'')+
    '<div class="exfig-anim" data-exanim="'+escapeHtml(n)+'">'+exFigureSVG(n,"a")+'</div>'+
    '<div class="exfig-poses"><figure>'+exFigureSVG(n,"a")+'Début</figure><figure>'+exFigureSVG(n,"b")+'Fin</figure></div></div>';
}
/* dessin recadré sur le bonhomme, pour rester lisible en petit */
const figThumbs = {};
let figRuler = null;
function figThumb(n){
  if(figThumbs[n]) return figThumbs[n];
  if(!figRuler){ figRuler = document.createElement("div"); figRuler.style.cssText = "position:fixed;left:0;top:0;width:200px;visibility:hidden;pointer-events:none"; figRuler.setAttribute("aria-hidden","true"); document.body.appendChild(figRuler); }
  figRuler.innerHTML = exFigureSVG(n,"b");
  let x0 = 200, y0 = 210, x1 = 0, y1 = 0;
  figRuler.querySelectorAll(".exf-body,.exf-head,.exf-plate").forEach(el=>{ const b = el.getBBox(); x0 = Math.min(x0,b.x); y0 = Math.min(y0,b.y); x1 = Math.max(x1,b.x+b.width); y1 = Math.max(y1,b.y+b.height); });
  const size = Math.max(60, x1-x0, y1-y0)+22, svg = figRuler.firstChild;
  if(x1>x0) svg.setAttribute("viewBox", [(x0+x1-size)/2, (y0+y1-size)/2, size, size].map(v=>Math.round(v)).join(" "));
  svg.removeAttribute("role"); svg.removeAttribute("aria-label"); svg.setAttribute("aria-hidden","true");
  figThumbs[n] = figRuler.innerHTML; figRuler.innerHTML = "";
  return figThumbs[n];
}
/* exercice dont on montre le mouvement : le même nom, ou le plus proche si le nom est écrit à la main (exos-proches.js) ; sinon rien */
const EX_NAMES = EX_DB.map(e=>e[0]), figNames = new Map();
function figNameOf(n){
  if(!EXF_OK || !n) return null;
  if(exFigureHas(n)) return n;
  if(!figNames.has(n)){ const e = EX_BY_KEY.get(normTxt(n)), near = e ? e.n : closestExercise(n, EX_NAMES); figNames.set(n, near && exFigureHas(near) ? near : null); }
  return figNames.get(n);
}
/* petite image de l'exercice : on la touche pour voir le mouvement */
function figBtnHtml(name){ const n = figNameOf(name); return n ? '<button type="button" class="fig-btn" data-fig="'+escapeHtml(n)+'" aria-label="Voir le mouvement">'+figThumb(n)+'</button>' : ""; }
document.addEventListener("click", e=>{
  const b = e.target.closest("[data-fig]"); if(!b) return;
  const box = document.getElementById("moveBody");
  box.innerHTML = exFigCardHtml(b.dataset.fig); exFigStart(box);
  openSheet("sheetMove");
});
/* ----- Changer l'ordre : on tire la poignée ≡ (ou flèches haut et bas au clavier) ----- */
function moveItem(list, from, to){ list.splice(to, 0, list.splice(from, 1)[0]); }
function moveHandleHtml(i){ return '<button type="button" class="move-h" data-move="'+i+'" aria-label="Déplacer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16M4 12h16M4 16h16"/></svg></button>'; }
function sortable(root, itemSel, scroller, onMove){
  root.addEventListener("keydown", e=>{
    const h = e.target.closest("[data-move]"), by = e.key==="ArrowUp" ? -1 : e.key==="ArrowDown" ? 1 : 0; if(!h || !by) return;
    e.preventDefault();
    const from = +h.dataset.move, to = from+by; if(to<0 || to>=root.querySelectorAll(itemSel).length) return;
    onMove(from, to);
    const n = root.querySelector('[data-move="'+to+'"]'); if(n) n.focus();
  });
  root.addEventListener("pointerdown", e=>{
    const h = e.target.closest("[data-move]"); if(!h || !e.isPrimary || e.button) return;
    e.preventDefault();
    const act = document.activeElement; if(act && act!==document.body){ act.blur(); if(act.classList.contains("se-rename")) return; }
    const item = h.closest(itemSel), list = item.parentNode, items = [...list.querySelectorAll(itemSel)], from = items.indexOf(item);
    let to = from, y = e.clientY, raf = 0;
    const off = y - item.getBoundingClientRect().top;
    list.classList.add("sorting"); item.classList.add("dragged"); // les cartes se réduisent à une ligne le temps du geste
    const top0 = list.getBoundingClientRect().top;
    const box = items.map(x=>{ const r = x.getBoundingClientRect(); return { top:r.top-top0, h:r.height }; });
    const me = box[from], grab = Math.min(off, me.h/2), gap = items.length>1 ? box[1].top-box[0].top-box[0].h : 0;
    scroller.scrollTop += top0 + me.top - (y - grab); // la ligne reste sous le doigt
    const last = box[box.length-1], maxTop = last.top+last.h-me.h;
    const draw = ()=>{
      const top = Math.max(box[0].top, Math.min(maxTop, y - grab - list.getBoundingClientRect().top));
      to = from;
      box.forEach((b,j)=>{ if(j>from && top+me.h > b.top+b.h/2) to = j; });
      for(let j=from-1; j>=0; j--) if(top < box[j].top+box[j].h/2) to = j;
      items.forEach((x,j)=>{ x.style.transform = j===from ? "translateY("+(top-me.top)+"px)" : j>from && j<=to ? "translateY("+(-me.h-gap)+"px)" : j<from && j>=to ? "translateY("+(me.h+gap)+"px)" : ""; });
    };
    const tick = ()=>{ // près d'un bord : la liste défile
      const v = y<120 ? -(120-y)/8 : y>innerHeight-130 ? (y-innerHeight+130)/8 : 0;
      if(v) scroller.scrollTop += v;
      draw(); raf = requestAnimationFrame(tick);
    };
    const move = ev=>{ if(ev.pointerId===e.pointerId) y = ev.clientY; };
    const end = ev=>{
      if(ev.pointerId!==e.pointerId) return;
      cancelAnimationFrame(raf);
      if(ev.type==="pointerup"){ y = ev.clientY; draw(); } else to = from;
      ["pointermove","pointerup","pointercancel"].forEach(t=>window.removeEventListener(t, t==="pointermove" ? move : end));
      items.forEach(x=>{ x.style.transform = ""; }); list.classList.remove("sorting"); item.classList.remove("dragged");
      if(to!==from) onMove(from, to);
      const n = root.querySelectorAll(itemSel)[to]; if(n) n.scrollIntoView({ block:"nearest" });
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
    tick();
  });
}
function exFigStart(root){
  if(!EXF_OK || !root) return;
  root.querySelectorAll("[data-exanim]").forEach(d=>{ const svg = d.querySelector("svg"); if(svg && !svg.dataset.exf){ svg.dataset.exf = "1"; exFigureAnimate(svg, d.dataset.exanim); } });
}
/* Exercices du répertoire cités dans une phrase (« comment faire un développé couché ? »). */
function exNorm(t){ return normTxt(t).split(" ").filter(Boolean).map(w=>w.length>3 && w.endsWith("s") ? w.slice(0,-1) : w).join(" "); }
const EX_ALIASES = EX_INDEX.map((e,i)=>{
  const names = [e.n].concat(I18N_EN[e.n] ? [I18N_EN[e.n]] : []);
  const al = [];
  names.forEach(n=>{ const par = exNorm((n.match(/\(([^)]*)\)/)||[])[1]||""); n.replace(/\([^)]*\)/g," ").split("/").forEach(b=>{ const k = exNorm(b); if(k.length>=4) al.push({ k, par }); }); });
  return { e, i, al };
});
function exMentioned(q){
  const qn = " "+exNorm(q)+" "; const hits = [];
  EX_ALIASES.forEach(x=>{
    let best = 0;
    x.al.forEach(a=>{ if(!qn.includes(" "+a.k+" ")) return;
      let sc = a.k.length; if(a.par && a.par.split(" ").every(w=>qn.includes(" "+w+" "))) sc += 50; if(sc>best) best = sc; });
    if(best) hits.push({ n:x.e.n, sc:best, i:x.i });
  });
  hits.sort((a,b)=>b.sc-a.sc || a.i-b.i);
  // on garde les meilleurs : même nom de base, l'exo le plus courant (ordre du répertoire) passe devant
  return hits.filter(h=>h.sc >= hits[0].sc - 0.5).concat(hits.filter(h=>h.sc < hits[0].sc - 0.5)).map(h=>h.n).filter((n,i,a)=>a.indexOf(n)===i);
}
const EX_ASK_RE = /\b(exo|exos|exercice|exercices|exercise|exercises|mouvement|technique|execution|posture)\b/;
const EX_HOW_RE = /\b(comment|how|faire|fait|montre|schema|dessin|position|placement|forme|bien)\b/;
function coachIsExQuestion(q){
  const qn = normTxt(q);
  if(/\b(kcal|calorie|calories|manger|repas|recette|proteine|proteines|macro|macros)\b/.test(qn) && !EX_ASK_RE.test(qn)) return false;
  if(EX_ASK_RE.test(qn)) return true;
  return exMentioned(q).length > 0 && (EX_HOW_RE.test(qn) || qn.split(" ").length <= 4);
}
function coachExList(){ return EX_DB.map(([n,g,k,r])=>n+"|"+g+"|"+r).join("\n"); }
async function coachExAI(q, cands){
  const prompt =
    "Tu es le coach sportif de l'utilisateur. Réponds en "+(LANG==="en"?"anglais":"français, en tutoyant")+".\n"+
    "RÉPERTOIRE D'EXERCICES DE L'APP (nom|groupe|reps) :\n"+coachExList()+"\n\n"+
    (cands.length ? "Exercices du répertoire reconnus dans la question : "+cands.slice(0,4).join(" ; ")+".\n" : "")+
    "QUESTION : "+q+"\n\n"+
    "Réponds avec ce JSON : {\"text\": réponse courte (120 mots max). Si on te demande comment faire un exercice : 3 à 5 étapes courtes, une par ligne "+
    "(placement, mouvement, respiration, erreur fréquente à éviter). \"exercises\": [1 à 3 noms EXACTS copiés du répertoire, celui dont tu parles en premier]}. "+
    "Ne cite jamais un exercice absent du répertoire. Pour une douleur ou une blessure, conseille de voir un professionnel de santé.";
  const data = await sampleFn.json(prompt, { modelTier:"quick", cache:false });
  const ex = (Array.isArray(data && data.exercises) ? data.exercises : []).map(x=>{ const e = EX_BY_KEY.get(normTxt(String(x||""))); return e ? e.n : null; })
    .filter((n,i,a)=>n && a.indexOf(n)===i).slice(0,3);
  return { text: String((data && data.text) || "").trim().slice(0,1400), ex };
}
function coachExLocal(cands){
  if(!cands.length) return "Dis-moi quel exercice tu veux voir, par exemple « comment faire le squat ? ».";
  const e = EX_BY_KEY.get(normTxt(cands[0]));
  return "Voici le mouvement : "+exLabel(cands[0])+". Le schéma montre le début, la fin et l'animation entre les deux."+(e && e.r ? " Objectif conseillé : "+e.r+(/\d$/.test(e.r)?" reps":"")+" par série." : "");
}
/* muscle tapé -> tous les exos qui le travaillent. [mots reconnus, libellé, groupes, motif sur le nom (optionnel)] */
const MUSCLES = [
  // { w: mots reconnus, l: libellé, g: groupes ciblés, re: autres exos ciblés, ex: exclus, sec: sollicité en plus }
  { w:["pec","pecs","pectoraux","pectoral","poitrine","torse","chest"], l:"Pectoraux", g:["Pecs"], re:/dips(?! abdos)|pompe(?!s? sur)|pompes sur banc|prise serree|jm press/, sec:/landmine press|muscle up|burpee|man maker|pull over a la poulie/ },
  { w:["haut des pecs","pecs hauts","pec haut","haut pec","upper chest"], l:"Haut des pectoraux", re:/developpe incline|ecarte incline|poulies basses|landmine press|developpe debout a la poulie/, sec:/elevations frontales|developpe militaire|developpe epaules|pompes declinees/ },
  { w:["dos","dorsaux","dorsal","grand dorsal","lats","back"], l:"Dos", g:["Dos"], re:/traction|rowing(?! menton)|tirage(?! traineau)|souleve de terre barre|trap bar|muscle up|pull over/, sec:/souleve de terre|good morning|swing|farmer|power clean|arrache|clean jerk|suspension|man maker|traineau|face pull/ },
  { w:["trapeze","trapezes","traps"], l:"Trapèzes", re:/shrug|rowing menton|face pull|rowing poulie haute|farmer|y raise/, sec:/souleve de terre|power clean|arrache|clean jerk|push press|rowing barre|rowing pendlay|rowing t bar|rowing haltere|developpe militaire|oiseau|high row|elevations laterales/ },
  { w:["lombaires","lombaire","bas du dos","lower back"], l:"Lombaires", re:/lombaire|superman|good morning|hyperextension/, sec:/souleve de terre|squat barre|front squat|rowing barre|rowing pendlay|rowing t bar|swing|power clean|arrache|clean jerk/ },
  { w:["epaule","epaules","deltoide","deltoides","delt","shoulders"], l:"Épaules", g:["Épaules"], re:/push press|landmine press/, sec:/developpe incline|developpe couche|dips(?! abdos)|pompe|thruster|clean press|arrache|clean jerk|man maker|turkish|wall ball|battle rope|kettlebell clean|face pull|rowing poulie haute|high row|slam ball/ },
  { w:["arriere d epaule","deltoide arriere","deltoides arriere","epaule arriere","arriere epaule","rear delt"], l:"Arrière d'épaule", re:/oiseau|face pull|y raise|rotations externes|rowing poulie haute|high row/, sec:/rowing(?! menton)|tirage horizontal/ },
  { w:["bras","arms"], l:"Bras", g:["Biceps","Triceps","Avant-bras"], sec:/dips(?! abdos)|traction|chin up|rowing barre yates|tirage vertical prise inversee/ },
  { w:["biceps","bicep"], l:"Biceps", g:["Biceps"], re:/curl inverse|zottman/, sec:/traction|chin up|tirage vertical|rowing(?! menton)|muscle up|rowing inverse|tirage horizontal/ },
  { w:["triceps","tricep"], l:"Triceps", g:["Triceps"], sec:/developpe(?! arnold)|dips(?! abdos)|pompe|push press|thruster|handstand|pike|landmine press|man maker/ },
  { w:["avant bras","avant-bras","poignet","poignets","grip","forearms"], l:"Avant-bras", g:["Avant-bras"], re:/zottman|curl marteau|curl inverse/, sec:/souleve de terre|traction|farmer|rowing(?! menton)|suspension|swing|kettlebell clean|shrug/ },
  { w:["jambe","jambes","legs","cuisse","cuisses"], l:"Jambes", g:["Jambes","Ischios & fessiers","Mollets"], sec:/thruster|wall ball|box jump|burpee|power clean|arrache|clean jerk|traineau|kettlebell clean|man maker|souleve de terre barre|trap bar/ },
  { w:["quadriceps","quadri","quadris","quads","quad"], l:"Quadriceps", g:["Jambes"], ex:/adduct|copenhagen/, sec:/souleve de terre(?! roumain| jambes)|thruster|wall ball|box jump|traineau|burpee|power clean|arrache|clean jerk/ },
  { w:["ischio","ischios","ischio jambiers","ischiojambiers","hamstrings"], l:"Ischios", re:/leg curl|nordic|roumain|jambes tendues|good morning|pull through/, sec:/souleve de terre(?! roumain| jambes)|swing|hip thrust|pont fessier|hyperextension|squat bulgare|fentes? (arriere|marchees)|step up|extension de hanche|traineau|squat barre/ },
  { w:["fessier","fessiers","fesses","glutes","glute","grand fessier","moyen fessier"], l:"Fessiers", re:/hip thrust|fessier|abduct|pont|pull through|extension de hanche|marche laterale|sumo/, sec:/^(?!.*sissy squat).*squat|fente|step up|presse a cuisses|roumain|jambes tendues|souleve de terre|good morning|swing|traineau|box jump/ },
  { w:["adducteur","adducteurs","interieur cuisse","adductors"], l:"Adducteurs", re:/adduct|sumo|copenhagen|fentes laterales/, sec:/squat barre|front squat|goblet|squat gobelet|belt squat|presse a cuisses(?! unilaterale)|souleve de terre barre/ },
  { w:["mollet","mollets","calves","calf","tibias"], l:"Mollets", g:["Mollets"], sec:/box jump|squat saute|fentes sautees|farmer|traineau|step up|burpee/ },
  { w:["abdo","abdos","abdominaux","sangle","core","ventre","gainage"], l:"Abdos", g:["Abdos"], re:/copenhagen|chaise contre/, sec:/turkish|farmer|front squat|suspension|burpee|landmine press|souleve de terre barre|trap bar|man maker|slam ball|battle rope|superman/ },
  { w:["obliques","oblique","taille"], l:"Obliques", re:/oblique|russian|woodchopper|rotation du buste|rotation medecine|gainage lateral|pallof|bicyclette/, sec:/turkish|farmer|landmine|v up|dead bug|copenhagen|mountain|\breleves? de (jambes|genoux)|toes to bar/ },
  { w:["full body","corps entier","polyarticulaire","polyarticulaires","halterophilie","crossfit","cardio muscu"], l:"Corps entier", g:["Polyarticulaires"], sec:/burpee|souleve de terre(?! roumain| jambes)|squat barre|front squat|swing|goblet|kettlebell clean|fentes marchees|rowing inverse/ }
];
function muscleMatch(q){
  const qn = normTxt(q); if(qn.length < 3) return null;
  let best = null;
  MUSCLES.forEach(m=>{
    m.w.forEach(w=>{ const wn = normTxt(w);
      // « pec », « pecto », « fessi »… : le début d'un mot-muscle suffit
      if(wn===qn || (wn.startsWith(qn) && qn.length>=3) || (qn.startsWith(wn) && qn.length - wn.length <= 2)){ const sc = wn===qn ? 3 : wn.startsWith(qn) ? 2 : 1; if(!best || sc > best.sc || (sc===best.sc && wn.length > best.len)) best = { m, sc, len: wn.length }; }
    });
  });
  return best ? best.m : null;
}
function exercisesForMuscle(m){
  const order = ["Pecs","Dos","Épaules","Biceps","Triceps","Avant-bras","Jambes","Ischios & fessiers","Mollets","Abdos","Polyarticulaires"];
  const sort = (a,b)=>order.indexOf(a.g)-order.indexOf(b.g) || (a.k===b.k ? 0 : a.k==="c" ? -1 : b.k==="c" ? 1 : 0) || a.n.localeCompare(b.n);
  const prim = EX_INDEX.filter(e=>((m.g && m.g.includes(e.g)) || (m.re && m.re.test(e.key))) && !(m.ex && m.ex.test(e.key)));
  const ids = new Set(prim.map(e=>e.key));
  const sec = m.sec ? EX_INDEX.filter(e=>!ids.has(e.key) && m.sec.test(e.key) && !(m.ex && m.ex.test(e.key))) : [];
  return prim.sort(sort).map(e=>({ n:e.n, g:e.g, k:e.k })).concat(sec.sort(sort).map(e=>({ n:e.n, g:e.g, k:e.k, sec:true })));
}
function searchExercises(q, max){
  const qn = normTxt(q); if(!qn) return [];
  const toks = qn.split(" ").filter(Boolean);
  const out = [];
  // tes propres exos déjà faits (noms perso) en premier s'ils correspondent
  const mine = new Set(); try{ seanceHistory.forEach(sx=>(sx.exercises||[]).forEach(e=>{ if(e && e.name) mine.add(e.name); })); }catch(e){}
  mine.forEach(n=>{ const k = normTxt(n); if(!EX_BY_KEY.has(k) && toks.every(t=>(" "+k).includes(" "+t))) out.push({ n, g:"Tes exos", sc: 3 + (k.startsWith(qn)?1:0) }); });
  EX_INDEX.forEach(e=>{
    if(!toks.every(t=>(" "+e.hay).includes(" "+t))) return;
    let sc = 0;
    const nk = LANG==="en" ? normTxt(exLabel(e.n)) : e.key;
    if(nk.startsWith(qn)) sc += 2;
    if(toks.every(t=>(" "+nk).includes(" "+t))) sc += 1;
    if(mine.has(e.n)) sc += 1.5;
    out.push({ n:e.n, g:e.g, sc });
  });
  return out.sort((a,b)=>b.sc-a.sc || exLabel(a.n).localeCompare(exLabel(b.n))).slice(0, max||8);
}
/* liste de suggestions sous un champ « nom d'exercice » */
let exAcBox = null, exAcInput = null, exAcIdx = -1, exAcItems = [];
function exAcHide(){ if(exAcBox){ exAcBox.style.display = "none"; exAcBox.innerHTML = ""; } exAcItems = []; exAcIdx = -1; }
function exAcPlace(){
  if(!exAcBox || !exAcInput || exAcBox.style.display==="none") return;
  const r = exAcInput.getBoundingClientRect();
  const below = window.innerHeight - r.bottom;
  exAcBox.style.left = Math.max(8, r.left)+"px";
  exAcBox.style.width = Math.max(240, r.width)+"px";
  if(below < 260 && r.top > below){ exAcBox.style.top = ""; exAcBox.style.bottom = (window.innerHeight - r.top + 4)+"px"; }
  else { exAcBox.style.bottom = ""; exAcBox.style.top = (r.bottom + 4)+"px"; }
}
function exAcShow(input, onPick){
  if(!exAcBox){
    exAcBox = document.createElement("div"); exAcBox.className = "ex-ac"; exAcBox.setAttribute("role","listbox"); exAcBox.style.display = "none";
    document.body.appendChild(exAcBox);
    window.addEventListener("resize", exAcPlace); window.addEventListener("scroll", exAcPlace, true);
  }
  exAcInput = input;
  const mus = muscleMatch(input.value);
  exAcIdx = -1;
  if(mus){
    // muscle reconnu : tous les exos qui le travaillent, gros exos d'abord, groupés
    exAcItems = exercisesForMuscle(mus);
    const nP = exAcItems.filter(x=>!x.sec).length, nS = exAcItems.length - nP;
    let lastG = null, secShown = false, html = '<div class="ex-ac-head">'+escapeHtml(mus.l)+' · '+nP+' ciblés'+(nS?' · '+nS+' en soutien':'')+'</div>';
    const multi = new Set(exAcItems.filter(x=>!x.sec).map(x=>x.g)).size > 1;
    exAcItems.forEach((it,i)=>{
      if(it.sec && !secShown){ html += '<div class="ex-ac-grp ex-ac-sec">Travaillent aussi ce muscle</div>'; secShown = true; lastG = null; }
      else if(!it.sec && multi && it.g!==lastG){ html += '<div class="ex-ac-grp">'+escapeHtml(it.g)+'</div>'; lastG = it.g; }
      html += '<button type="button" class="ex-ac-it" role="option" data-ac="'+i+'"><span data-notr>'+escapeHtml(exLabel(it.n))+'</span><small>'+(it.k==="c"?"Polyarticulaire":it.k==="a"?"Gainage / abdos":"Isolation")+'</small></button>';
    });
    // exos tapés par nom qui contiennent aussi le mot (ex. « curl ») restent proposés en dessous
    exAcBox.innerHTML = html;
  } else {
    exAcItems = searchExercises(input.value, 12);
    if(!exAcItems.length || exAcItems.length===1 && normTxt(exLabel(exAcItems[0].n))===normTxt(input.value)){ exAcHide(); return; }
    exAcBox.innerHTML = exAcItems.map((it,i)=>'<button type="button" class="ex-ac-it" role="option" data-ac="'+i+'"><span data-notr>'+escapeHtml(exLabel(it.n))+'</span><small>'+escapeHtml(it.g)+'</small></button>').join("");
  }
  exAcBox.scrollTop = 0;
  exAcBox.style.display = "";
  exAcPlace();
  exAcBox.querySelectorAll("[data-ac]").forEach(b=>{
    // mousedown : le choix passe avant la perte de focus du champ
    b.addEventListener("mousedown", e=>e.preventDefault());
    b.addEventListener("click", ()=>{ const it = exAcItems[+b.dataset.ac]; if(!it) return; input.value = exLabel(it.n); exAcHide(); onPick(it.n); });
  });
}
function attachExAutocomplete(input, onPick){
  if(!input || input.dataset.ac) return; input.dataset.ac = "1";
  input.setAttribute("autocomplete","off");
  input.addEventListener("input", ()=>exAcShow(input, onPick));
  input.addEventListener("focus", ()=>{ if(input.value && input.dataset.acOnFocus) exAcShow(input, onPick); });
  input.addEventListener("blur", ()=>setTimeout(()=>{ if(exAcInput===input) exAcHide(); }, 150));
  input.addEventListener("keydown", e=>{
    if(!exAcBox || exAcBox.style.display==="none" || !exAcItems.length) return;
    const btns = exAcBox.querySelectorAll("[data-ac]");
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){ e.preventDefault(); exAcIdx = (exAcIdx + (e.key==="ArrowDown"?1:-1) + btns.length) % btns.length; btns.forEach((b,i)=>b.classList.toggle("on", i===exAcIdx)); }
    else if(e.key==="Enter" && exAcIdx>=0){ e.preventDefault(); e.stopImmediatePropagation(); btns[exAcIdx].click(); }
    else if(e.key==="Escape"){ exAcHide(); }
  });
}
/* type et volume par défaut de n'importe quel exo, même tapé à la main (« Squat barre », « Curl incliné »…) */
const CATALOG_EX = (()=>{ const m = {}; Object.keys(X).forEach(k=>{ const e = X[k](); m[normTxt(e.name)] = e; }); return m; })();
function exInfo(name){
  const n = normTxt(name||"");
  const cat = CATALOG_EX[n];
  if(cat) return { kind: KIND[cat.name] || "i", sets: cat.sets, reps: cat.reps };
  const db = EX_BY_KEY.get(n);
  if(db) return { kind: db.k, sets: db.k==="c" && /4-6|5-8|3-5|6-8/.test(db.r) ? 4 : 3, reps: db.r };
  if(/gainage|planche|plank|chaise|hollow|superman/.test(n)) return { kind:"a", sets:3, reps:"30-45s" };
  if(/crunch|abdo|releve|relevé|russian|twist|oblique|mountain|roue|ab wheel|sit ?up|leg raise|toes to bar/.test(n)) return { kind:"a", sets:3, reps:"12-15" };
  const iso = /curl|extension|ecarte|ecartes|elevation|pec deck|butterfly|fly|oiseau|kickback|abduct|adduct|mollet|calf|shrug|haussement|face ?pull|pull ?over|pullover|leg ext|crossover|poulie basse|poulie haute|triceps|biceps/.test(n);
  const comp = /developpe|squat|souleve|deadlift|presse|press|rowing|row|tirage|traction|pull ?up|chin ?up|dips|hip thrust|thrust|fente|lunge|militaire|pompe|push ?up|bench|good morning|hack|step ?up|thruster|epaule|clean|arrache/.test(n);
  if(iso && !/developpe|press|presse|squat|rowing|tirage|traction|dips/.test(n)) return { kind:"i", sets:3, reps: /mollet|calf|elevation|oiseau|abduct|adduct|face ?pull/.test(n) ? "12-15" : "10-12" };
  if(comp) return { kind:"c", sets:3, reps: /squat|presse|fente|lunge|hip thrust|thrust|souleve|deadlift/.test(n) ? "8-12" : "8-10" };
  return { kind:"i", sets:3, reps:"10-12" };
}
function goalScheme(orig, base, goal, kind){
  const k = kind || KIND[orig] || "i";
  if((goal||trainingGoal())==="force"){
    if(k==="c") return { sets:Math.max(4, base.sets), reps:"4-6", rest:180, next:180 };
    if(k==="a") return { sets:base.sets, reps:base.reps, rest:60, next:90 };
    return { sets:base.sets, reps:"8-10", rest:90, next:120 };
  }
  if(k==="c") return { sets:base.sets, reps:base.reps, rest:90, next:120 };
  if(k==="a") return { sets:base.sets, reps:base.reps, rest:45, next:60 };
  return { sets:base.sets, reps:base.reps, rest:60, next:90 };
}
function fmtRest(sec){ if(!sec) return ""; if(sec<60) return sec+" s"; const m=Math.floor(sec/60), r=sec%60; return m+" min"+(r?" "+r:""); }
function libExFor(tplId, orig){
  const t = Object.values(PROGRAM_LIB).flat().find(x=>x.id===tplId);
  return t ? t.exercises.find(e=>e.name===orig) : null;
}
const PROGRAM_LIB = {
  homme_2:[ T("h2a","Full body A","Tout le corps · machines",[X.bench(),X.lat(),X.press(3),X.ohp(),X.curl(2),X.crunch()]),
            T("h2b","Full body B","Tout le corps · machines",[X.incl(),X.row(),X.legcurl(),X.legext(),X.latr(),X.tri(2),X.plank()]) ],
  homme_3:[ T("h3a","Poussée","Pecs, épaules, triceps",[X.bench(),X.incl(),X.pecdeck(),X.ohp(),X.latr(),X.tri()]),
            T("h3b","Tirage","Dos, biceps, abdos",[X.lat(),X.rowH(),X.row(),X.rear(),X.curl(),X.hammer(2),X.crunch()]),
            T("h3c","Jambes & gainage","Machines",[X.press(),X.legext(),X.legcurl(),X.hip(),X.calf(),X.plank()]) ],
  homme_4:[ T("t1","Pecs & Triceps","Poussée · machines",[X.bench(),X.pecdeck(),X.incl(),X.tri(),X.dips()]),
            T("t2","Dos & Biceps","Tirage · machines",[X.lat(),X.rowH(),X.row(),X.rear(),X.curl()]),
            T("t3","Jambes","Machines",[X.press(),X.legext(),X.legcurl(),X.hip(),X.calf()]),
            T("t4","Épaules, Bras & Abdos","Poids libres + gainage",[X.ohp(),X.latr(),E("Curl biceps alterné (haltères)",3,"10-12"),X.triExt(),X.crunch(),X.plank()]) ],
  homme_5:[ T("h5a","Pecs","Machines",[X.bench(4),X.incl(),X.pecdeck(),X.dips(3)]),
            T("h5b","Dos","Machines",[X.lat(4),X.rowH(),X.row(),X.rear(3)]),
            T("h5c","Jambes","Machines",[X.press(),X.legext(),X.legcurl(),X.hip(),X.calf()]),
            T("h5d","Épaules & Abdos","Poids libres + gainage",[X.ohp(4),X.latr(4),X.rear(),X.crunch(),X.legRaise(),X.plank()]),
            T("h5e","Bras","Haltères + poulie",[X.curl(),X.tri(),X.hammer(),X.triExt(),X.preach()]) ],
  femme_2:[ T("f2a","Full body A","Bas du corps dominant",[X.hip(4),X.press(3),X.lat(),X.ohp(),X.crunch()]),
            T("f2b","Full body B","Fessiers + haut du corps",[X.legcurl(),X.abduct(),X.lunge(),X.row(),X.latr(),X.plank()]) ],
  femme_3:[ T("f3a","Fessiers & ischios","Machines + haltères",[X.hip(4),X.legcurl(),X.abduct(),X.kick(),X.rdl()]),
            T("f3b","Haut du corps","Dos, épaules, bras",[X.lat(),X.row(),X.ohp(),X.latr(),X.tri(),X.curl()]),
            T("f3c","Quadriceps & abdos","Machines + gainage",[X.press(),X.legext(),X.lunge(),X.calf(),X.crunch(),X.plank()]) ],
  femme_4:[ T("f4a","Fessiers","Machines + poulie",[X.hip(4),X.kick(),X.abduct(),X.rdl()]),
            T("f4b","Haut du corps A","Dos & épaules",[X.lat(),X.row(),X.ohp(),X.latr(),X.rear()]),
            T("f4c","Jambes","Machines",[X.press(),X.legext(),X.legcurl(),X.lunge(),X.calf()]),
            T("f4d","Haut du corps B & abdos","Pecs, bras, gainage",[X.bench(),X.rowH(),X.tri(),X.curl(),X.crunch(),X.plank()]) ],
  femme_5:[ T("f5a","Fessiers A","Machines",[X.hip(4),X.abduct(),X.kick(),X.legcurl()]),
            T("f5b","Haut du corps · tirage","Dos & biceps",[X.lat(),X.row(),X.rear(),X.curl()]),
            T("f5c","Quadriceps","Machines",[X.press(),X.legext(),X.lunge(),X.calf()]),
            T("f5d","Haut du corps · poussée","Épaules, pecs, triceps",[X.ohp(),X.latr(),X.bench(),X.tri()]),
            T("f5e","Fessiers B & abdos","Haltères + gainage",[X.rdl(),X.hip(3),X.kick(),X.crunch(),X.plank()]) ]
};
function profileFreq(){ const f = parseInt(profile.freq)||4; return Math.min(5, Math.max(2, f)); }
/* programme actif = bibliothèque (sexe × fréquence) + modifications de l'utilisateur, conservées même si on change de programme */
/* opt.base : le programme de l'appli, sans les modifications ; opt.raw : sans la série retirée en semaine de décharge */
function getTemplates(opt){
  opt = opt || {};
  const key = (profile.gender==="femme"?"femme":"homme")+"_"+profileFreq();
  const edits = opt.base ? {} : profile.programEdits || {};
  const renames = opt.base ? {} : profile.exerciseRenames || {};
  const goal = trainingGoal();
  const hidden = profile.hiddenTpls || [], titles = opt.base ? {} : profile.tplTitles || {};
  const lib = (PROGRAM_LIB[key]||PROGRAM_LIB.homme_4).filter(t=>!hidden.includes(t.id));
  const custom = (profile.customTpls||[]).map(c=>({ id:c.id, title:c.title, sub:"Séance perso", custom:true,
    exercises:(c.exercises||[]).map(e=>({name:e.name, sets:e.sets||3, reps:e.reps||"10-12"})) }));
  const all = lib.concat(custom), days = assignDays(all.map(t=>t.id), trainDays(), profile.tplDays);
  return all.sort((a,b)=>(days[a.id]||9)-(days[b.id]||9)).map((t,i)=>{
    const base = edits[t.id] || t.exercises.map(e=>({orig:e.name, name:e.name, sets:t.custom?e.sets:null, reps:t.custom?e.reps:null}));
    return { id:t.id, num:i+1, day:days[t.id], title: titles[t.id] || t.title, sub: edits[t.id] ? "" : t.sub, custom: !!t.custom, edited: !!edits[t.id] || !!titles[t.id],
      exercises: base.map(e=>{
        const orig = e.orig||e.name;
        const name = (edits[t.id] ? e.name : (renames[orig] || e.name)) || orig;
        const libOrig = t.custom ? null : t.exercises.find(x=>x.name===orig);
        // exo d'origine conservé : profil du programme ; exo remplacé ou ajouté : profil du nouvel exo
        const replaced = !libOrig || normTxt(name)!==normTxt(orig);
        const info = exInfo(name);
        const ref = replaced ? {sets:info.sets, reps:info.reps} : {sets:libOrig.sets, reps:libOrig.reps};
        const sch = goalScheme(replaced ? name : orig, ref, goal, replaced ? info.kind : null);
        // valeur perso seulement si l'utilisateur l'a vraiment changée ; sinon on suit l'objectif (physique/force)
        const customSets = e.sets!=null && (t.custom || e.own || e.sets!==ref.sets);
        const customReps = e.reps!=null && (t.custom || e.own || e.reps!==ref.reps);
        return { orig, name,
          sets: customSets ? e.sets : sch.sets,
          reps: customReps ? e.reps : sch.reps,
          rest: sch.rest, next: sch.next };
      }).map(e=>{
        if(deloadActive() && !opt.raw) e.sets = Math.max(2, e.sets-1);
        return e;
      }) };
  });
}
function allTemplateTargets(){ // nom d'exo -> fourchette de reps, tous programmes confondus (pour l'analyse)
  const m = new Map();
  Object.values(PROGRAM_LIB).forEach(list=>list.forEach(t=>t.exercises.forEach(e=>m.set(e.name,e.reps))));
  getTemplates().forEach(t=>t.exercises.forEach(e=>m.set(e.name,e.reps)));
  return m;
}
function saveProgramEdit(tplId, exercises){
  const libT = Object.values(PROGRAM_LIB).flat().find(x=>x.id===tplId);
  profile.programEdits = Object.assign({}, profile.programEdits||{});
  profile.programEdits[tplId] = exercises.map(e=>{
    const orig = e.orig||e.name;
    const sets = Math.max(1,parseInt(e.sets)||3), reps = e.reps||"10-12";
    const lib = libExFor(tplId, orig);
    const name = e.name || orig;
    const replaced = !lib || normTxt(name)!==normTxt(orig);
    const info = exInfo(name);
    const ref = replaced ? {sets:info.sets, reps:info.reps} : {sets:lib.sets, reps:lib.reps};
    // si la valeur = celle proposée pour cet exo et l'objectif actuel, on ne la fige pas (elle suivra physique/force)
    const sch = goalScheme(replaced ? name : orig, ref, null, replaced ? info.kind : null);
    if(!lib && !libT) return {orig, name, sets, reps};
    return {orig, name, own:true, sets: sets===sch.sets ? null : sets, reps: reps===sch.reps ? null : reps}; // own : valeur choisie, même si c'est celle du mode physique
  });
  saveProfile();
}
function saveTplTitle(id, title){
  title = String(title||"").trim().slice(0,60);
  const ct = (profile.customTpls||[]).find(c=>c.id===id);
  if(ct){ if(title) ct.title = title; return; }
  const libT = Object.values(PROGRAM_LIB).flat().find(t=>t.id===id);
  profile.tplTitles = Object.assign({}, profile.tplTitles||{});
  if(!title || (libT && title===libT.title)) delete profile.tplTitles[id]; else profile.tplTitles[id] = title;
}
function libForProfile(){ return PROGRAM_LIB[(profile.gender==="femme"?"femme":"homme")+"_"+profileFreq()] || PROGRAM_LIB.homme_4; }
function progExtrasHtml(tpls){
  const hidden = libForProfile().filter(t=>(profile.hiddenTpls||[]).includes(t.id));
  const reco = profileFreq();
  let h = tpls.length===reco ? "" : '<div class="pg-reco" style="grid-column:1/-1">Recommandé pour ton profil : '+reco+' séance'+(reco>1?'s':'')+' par semaine'+(tpls.length!==reco ? ' · ton programme en compte '+tpls.length : '')+'.</div>';
  h += '<button type="button" class="linkbtn" id="btnNewTpl" style="grid-column:1/-1">Ajouter une séance à mon programme</button>';
  if(hidden.length) h += '<div class="pg-hidden" style="grid-column:1/-1">Séances recommandées masquées : '+hidden.map(t=>'<button class="chip" data-unhide="'+t.id+'">↺ '+escapeHtml(t.title)+'</button>').join("")+'</div>';
  return h;
}
function bindProgExtras(grid){
  const nb = document.getElementById("btnNewTpl");
  if(nb) nb.addEventListener("click", ()=>openSeanceEditor(null));
  grid.querySelectorAll("[data-hide-tpl]").forEach(b=>b.addEventListener("click", ()=>{
    const id = b.dataset.hideTpl, daysBefore = profile.tplDays;
    freezeDays();
    profile.hiddenTpls = [...new Set((profile.hiddenTpls||[]).concat([id]))];
    saveProfile(); expandedPrograms.delete(id);
    renderProgramGrid();
    showUndoToast("Séance masquée", ()=>{ profile.tplDays = daysBefore; profile.hiddenTpls = (profile.hiddenTpls||[]).filter(x=>x!==id); saveProfile(); renderProgramGrid(); });
  }));
  grid.querySelectorAll("[data-unhide]").forEach(b=>b.addEventListener("click", ()=>{
    profile.hiddenTpls = (profile.hiddenTpls||[]).filter(x=>x!==b.dataset.unhide); saveProfile(); renderProgramGrid();
  }));
  grid.querySelectorAll("[data-del-tpl]").forEach(b=>b.addEventListener("click", ()=>{
    const id = b.dataset.delTpl, ct = (profile.customTpls||[]).find(c=>c.id===id);
    askConfirm("Supprimer la séance « "+(ct?ct.title:"")+" » de ton programme ? Ton historique est conservé.", ()=>{
      freezeDays();
      const day = profile.tplDays[id], left = trainDays().filter(d=>d!==day);
      if(day && left.length) profile.trainDays = left; // le jour ajouté pour cette séance redevient un jour de repos
      delete profile.tplDays[id];
      profile.customTpls = (profile.customTpls||[]).filter(c=>c.id!==id);
      if(profile.programEdits){ profile.programEdits = Object.assign({}, profile.programEdits); delete profile.programEdits[id]; }
      saveProfile(); expandedPrograms.delete(id);
      renderProgramGrid(); renderToday();
    }, "Supprimer");
  }));
}
const expandedPrograms = new Set();
/* ---- minuteur de repos ---- */
let restEnd = 0, restInt = null;
function startRestTimer(sec){
  restEnd = Date.now() + sec*1000;
  const box = document.getElementById("restTimer");
  box.classList.add("show"); box.classList.remove("done");
  clearInterval(restInt);
  const tick = ()=>{
    const left = Math.max(0, Math.round((restEnd-Date.now())/1000));
    document.getElementById("restTxt").textContent = left>0 ? "Repos "+Math.floor(left/60)+":"+String(left%60).padStart(2,"0") : "C'est reparti";
    if(left<=0){ box.classList.add("done"); clearInterval(restInt); try{ navigator.vibrate && navigator.vibrate([200,100,200]); }catch(e){} setTimeout(()=>{ if(Date.now()>=restEnd) box.classList.remove("show"); }, 6000); }
  };
  tick(); restInt = setInterval(tick, 500);
}
document.getElementById("restAdd").addEventListener("click", ()=>{ restEnd = Math.max(restEnd, Date.now()) + 30000; document.getElementById("restTimer").classList.remove("done"); clearInterval(restInt); const r=Math.round((restEnd-Date.now())/1000); startRestTimer(r); });
document.getElementById("restStop").addEventListener("click", ()=>{ clearInterval(restInt); document.getElementById("restTimer").classList.remove("show"); });

/* ---- objectif physique / force ---- */
function setGoalToggle(g){
  document.querySelectorAll("[data-goal]").forEach(b=>b.classList.toggle("active", b.dataset.goal===g));
  document.getElementById("goalDesc").textContent = GOALS[g].desc;
}
function getGoalToggle(){ const b = document.querySelector("[data-goal].active"); return b ? b.dataset.goal : trainingGoal(); }
document.querySelectorAll("[data-goal]").forEach(b=>b.addEventListener("click", ()=>setGoalToggle(b.dataset.goal)));

let pgIndex = null; // séance affichée dans le carrousel
/* séances du programme déjà faites cette semaine (lundi → dimanche) */
function weekStart(){ const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate() - ((d.getDay()+6) % 7)); return d; }
function doneThisWeek(){
  const from = weekStart().getTime(), set = new Set();
  seanceHistory.forEach(s=>{ if(s.templateId && new Date(s.startedAt).getTime() >= from) set.add(s.templateId); });
  return set;
}
/* prochaine séance : celle qui suit la dernière faite, sans reprendre une séance déjà faite cette semaine */
/* zone musculaire principale d'un exo (base d'exos, sinon mots-clés) */
const EX_ZONE_OF_GROUP = {"Pecs":"pecs","Dos":"dos","Épaules":"epaules","Biceps":"bras","Triceps":"bras","Avant-bras":"bras","Jambes":"jambes","Ischios & fessiers":"jambes","Mollets":"jambes","Abdos":"abdos","Polyarticulaires":"full"};
function exZone(name){
  const n = normTxt(name||""); const db = EX_BY_KEY.get(n);
  if(db) return EX_ZONE_OF_GROUP[db.g] || null;
  if(/squat|presse a cuisses|fente|leg|mollet|hip thrust|ischio|fessier|adduct|abduct|souleve de terre roumain/.test(n)) return "jambes";
  if(/rowing(?! menton)|traction|tirage|souleve de terre|pull ?up|chin ?up|pull ?over|lombaire/.test(n)) return "dos";
  if(/militaire|epaule|elevation|oiseau|face ?pull|arnold|rowing menton/.test(n)) return "epaules";
  if(/curl|triceps|biceps|barre au front|kickback|poignet/.test(n)) return "bras";
  if(/developpe|pec|ecarte|dips|pompe|butterfly/.test(n)) return "pecs";
  if(/gainage|planche|crunch|abdo|releve|oblique/.test(n)) return "abdos";
  return null;
}
function templateZones(t){
  const z = {}; const ex = (t.exercises||[]); if(!ex.length) return z;
  ex.forEach(e=>{ const k = exZone(e.name); if(k) z[k] = (z[k]||0) + 1/ex.length; });
  return z;
}
/* après un sport intense : la séance proposée ne doit pas recharger les muscles déjà fatigués */
function templateClashesSport(t, tip){
  if(!tip) return false;
  const z = templateZones(t);
  if(tip==="grip") return (z.dos||0) >= 0.35;
  if(tip==="legs") return (z.jambes||0) >= 0.35;
  if(tip==="upper") return (z.epaules||0) >= 0.25 || (z.epaules||0) + (z.bras||0) >= 0.5;
  return false;
}
let lastSportSwap = null;
function nextTemplateId(tpls){
  lastSportSwap = null;
  if(!tpls.length) return null;
  const done = doneThisWeek();
  const last = seanceHistory.filter(s=>s.templateId && tpls.some(t=>t.id===s.templateId)).sort((a,b)=>String(b.startedAt||"").localeCompare(String(a.startedAt||"")))[0];
  const i0 = last ? tpls.findIndex(t=>t.id===last.templateId) + 1 : 0;
  const order = [];
  for(let k=0; k<tpls.length; k++){ const t = tpls[(i0+k) % tpls.length]; if(!done.has(t.id)) order.push(t); }
  if(!order.length) return null; // tout le programme est fait cette semaine
  const today = order.findIndex(t=>t.day===weekdayOf(DKEY));
  if(today>0) order.unshift(order.splice(today,1)[0]); // la séance prévue aujourd'hui passe devant
  let tip = null; try{ const r = recentSportTip(); tip = r && r.cat; }catch(e){}
  if(tip && templateClashesSport(order[0], tip)){
    const alt = order.find(t=>!templateClashesSport(t, tip));
    if(alt){ lastSportSwap = { from: order[0], to: alt }; return alt.id; }
  }
  return order[0].id;
}
function bindCarousel(tpls){
  const track = document.getElementById("pgTrack"); if(!track) return;
  const n = tpls.length;
  const paint = ()=>{
    document.querySelectorAll("#programGrid .pg-dot").forEach((d,i)=>d.classList.toggle("on", i===pgIndex));
    const c = document.getElementById("pgCount"); if(c) c.textContent = (pgIndex+1)+" / "+n;
    const a = document.querySelectorAll("#programGrid .pg-arrow");
    if(a.length===2){ a[0].disabled = pgIndex<=0; a[1].disabled = pgIndex>=n-1; }
  };
  const go = (i, smooth)=>{ pgIndex = Math.max(0, Math.min(n-1, i)); track.scrollTo({ left: pgIndex*track.clientWidth, behavior: smooth ? "smooth" : "auto" }); paint(); };
  // replace sans animation sur la séance affichée (après ouverture/fermeture du contenu, etc.)
  requestAnimationFrame(()=>go(pgIndex, false));
  let t = null;
  // bloc masqué puis réaffiché, rotation, redimensionnement : on se recale sur la séance affichée
  if(window.ResizeObserver){ let lastW = track.clientWidth; new ResizeObserver(()=>{ const w = track.clientWidth; if(w && w!==lastW){ lastW = w; track.scrollLeft = pgIndex*w; } }).observe(track); }
  track.addEventListener("scroll", ()=>{ if(!track.clientWidth) return; clearTimeout(t); t = setTimeout(()=>{ const w = track.clientWidth||1; const i = Math.round(track.scrollLeft / w); if(i!==pgIndex){ pgIndex = i; paint(); } }, 60); }, { passive:true });
  document.querySelectorAll("#programGrid [data-pg-dot]").forEach(b=>b.addEventListener("click", ()=>go(+b.dataset.pgDot, true)));
  document.querySelectorAll("#programGrid [data-pg-go]").forEach(b=>b.addEventListener("click", ()=>go(pgIndex + (+b.dataset.pgGo), true)));
  track.addEventListener("keydown", e=>{ if(e.key==="ArrowRight"){ go(pgIndex+1, true); e.preventDefault(); } else if(e.key==="ArrowLeft"){ go(pgIndex-1, true); e.preventDefault(); } });
  paint();
}
function renderProgramGrid(){
  try{ renderDeload(); }catch(e){}
  const tpls = getTemplates();
  document.getElementById("progHead").innerHTML = "";
  const nextId = nextTemplateId(tpls), doneWk = doneThisWeek();
  renderSportTip();
  if(pgIndex === null || pgIndex >= tpls.length){ const ni = tpls.findIndex(t=>t.id===nextId); pgIndex = ni >= 0 ? ni : 0; }
  const slides = tpls.map(t=>{
    const open = expandedPrograms.has(t.id);
    let details = "";
    if(open){
      details = '<div class="pg-details">'+t.exercises.map(e=>
        '<div class="pg-ex-row">'+figBtnHtml(e.name)+'<span class="pg-ex-name">'+escapeHtml(e.name)+'</span><span class="pg-ex-target">'+e.sets+'×'+escapeHtml(e.reps)+' · repos '+fmtRest(e.rest)+'</span></div>'
      ).join("")+'<div class="pg-ex-row" style="color:var(--sub);font-size:12px">Repos = entre deux séries · ~'+fmtRest(t.exercises[0]?t.exercises[0].next:120)+' avant l\'exo suivant</div>'+'<div class="pg-edit-actions">'+
        (t.custom ? '<button class="btn btn-ghost btn-sm" data-del-tpl="'+t.id+'">Supprimer</button>' : '<button class="btn btn-ghost btn-sm" data-hide-tpl="'+t.id+'">Masquer</button>')+'</div></div>';
    }
    return '<div class="pg-slide" data-pg-i="'+tpls.indexOf(t)+'"><div class="program-card '+(open?"pg-open":"")+(t.id===nextId?" pg-next":"")+'"><div class="pg-n">'+(t.day?'<span data-notr>'+dayName(t.day)+'</span>':'Séance '+t.num)+(t.edited||t.custom?'<span> · perso</span>':'')+(t.id===nextId?'<span class="pg-next-tag">À faire</span>':(doneWk.has(t.id)?'<span class="pg-done-tag">✓ Faite cette semaine</span>':''))+'</div><div class="pg-t"'+(t.custom||t.edited?' data-notr':'')+'>'+escapeHtml(t.title)+'</div>'+
    '<div class="pg-s">'+(t.sub&&!t.custom?escapeHtml(t.sub)+' · ':'')+t.exercises.length+(t.exercises.length>1?' exercices':' exercice')+(deloadActive()?' · décharge':'')+'</div>'+
    '<div class="pg-actions"><button class="btn btn-primary btn-block" data-start-tpl="'+t.id+'">Démarrer la séance</button>'+
    '<div class="pg-links"><button type="button" class="pg-more" data-toggle-tpl="'+t.id+'" aria-expanded="'+(open?"true":"false")+'">'+(open?"Fermer":"Voir les exercices")+'</button>'+
    '<button type="button" class="pg-more" data-custom-tpl="'+t.id+'"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg> Personnaliser</button></div></div>'+
    details+'</div></div>';
  }).join("");
  const nav = tpls.length > 1 ? '<div class="pg-nav"><button type="button" class="pg-arrow" data-pg-go="-1" aria-label="Séance précédente">‹</button><div class="pg-dots">'+tpls.map((t,i)=>'<button type="button" class="pg-dot" data-pg-dot="'+i+'" aria-label="Séance '+t.num+'"></button>').join("")+'</div><span class="pg-count" id="pgCount"></span><button type="button" class="pg-arrow" data-pg-go="1" aria-label="Séance suivante">›</button></div>' : '';
  const allDone = tpls.length && !nextId;
  document.getElementById("programGrid").innerHTML = '<div class="pg-block">'+(allDone?'<div class="pg-week-done">Tout ton programme est fait cette semaine 💪 Repos, ou refais une séance si tu veux.</div>':'')+'<div class="pg-track" id="pgTrack">'+slides+'</div>'+nav+'</div>'+progExtrasHtml(tpls);
  const grid = document.getElementById("programGrid");
  bindCarousel(tpls);
  bindProgExtras(grid);
  grid.querySelectorAll("[data-custom-tpl]").forEach(btn=>btn.addEventListener("click", ()=>openSeanceEditor(btn.dataset.customTpl)));
  grid.querySelectorAll("[data-start-tpl]").forEach(btn=>btn.addEventListener("click", ()=>startTemplate(btn.dataset.startTpl)));
  grid.querySelectorAll("[data-toggle-tpl]").forEach(btn=>btn.addEventListener("click", ()=>{
    const id = btn.dataset.toggleTpl;
    if(expandedPrograms.has(id)) expandedPrograms.delete(id);
    else expandedPrograms.add(id);
    renderProgramGrid();
  }));
}

/* ===== Composer sa séance : elle remplace celle du programme et revient chaque semaine ===== */
function dayName(d, short){ const n = (LANG==="en" ? WEEK_DAYS_EN : WEEK_DAYS)[d-1]; return short ? n.slice(0,3) : n; }
function currentDays(){ const m = {}; getTemplates().forEach(t=>{ m[t.id] = t.day; }); return m; }
function freezeDays(){ profile.tplDays = Object.assign({}, profile.tplDays, currentDays()); }
let seDraft = null; // { id (null = nouvelle), title, day, from, exercises, start }
const seSig = d=>JSON.stringify([d.title.trim(), d.day, d.exercises.map(e=>[e.name, +e.sets, e.reps])]);
const seExSig = list=>JSON.stringify(list.map(e=>[e.name, +e.sets, e.reps]));
const seSuggested = id=>getTemplates({ base:true, raw:true }).find(t=>t.id===id && !t.custom);
function openSeanceEditor(id){
  const t = id && getTemplates({ raw:true }).find(x=>x.id===id);
  if(id && !t) return;
  const day = t ? t.day : freeDay(currentDays(), trainDays());
  seDraft = { id: t ? id : null, title: t ? t.title : "", day, from: day, exercises: t ? t.exercises.map(e=>({orig:e.orig, name:e.name, sets:e.sets, reps:e.reps})) : [] };
  seDraft.start = seSig(seDraft);
  document.getElementById("seTitle").textContent = t ? "Ma séance" : "Nouvelle séance";
  document.getElementById("seName").value = seDraft.title;
  document.getElementById("seAdd").value = "";
  renderSeanceEditor();
  openSheet("sheetSeance");
  document.querySelector("#sheetSeance .sheet").scrollTop = 0;
}
function closeSeanceEditor(){
  exAcHide();
  if(seDraft && seSig(seDraft)!==seDraft.start) askConfirm("Quitter sans enregistrer ta séance ?", ()=>closeSheet("sheetSeance"), "Quitter");
  else closeSheet("sheetSeance");
}
function seExercise(name, orig){
  const info = exInfo(name), sch = goalScheme(name, {sets:info.sets, reps:info.reps}, null, info.kind);
  return { orig: orig||name, name, sets: sch.sets, reps: sch.reps };
}
function renderSeanceEditor(){
  const d = seDraft;
  document.getElementById("seDays").innerHTML = [1,2,3,4,5,6,7].map(x=>'<button type="button" class="chip'+(x===d.day?' active':'')+'" data-se-day="'+x+'" aria-pressed="'+(x===d.day)+'" aria-label="'+dayName(x)+'">'+dayName(x,true)+'</button>').join("");
  // jour déjà pris : les deux séances échangent leur jour, on le dit avant d'enregistrer
  const other = d.day!==d.from && getTemplates().find(t=>t.id!==d.id && t.day===d.day);
  document.getElementById("seSwap").textContent = !other ? "" : LANG==="en" ? other.title+" moves to "+(d.from ? dayName(d.from) : "no set day")+"." :
    "« "+other.title+" » passe "+(d.from ? "au "+dayName(d.from).toLowerCase() : "sans jour fixe")+".";
  document.getElementById("seList").innerHTML = d.exercises.map((e,i)=>
    '<div class="se-ex'+(figNameOf(e.name)?'':' no-fig')+'">'+figBtnHtml(e.name)+'<button type="button" class="se-name" data-se-name="'+i+'" title="Changer d\'exercice"><span data-notr>'+escapeHtml(exLabel(e.name))+'</span></button>'+
    '<button type="button" class="se-ic" data-se-del="'+i+'" aria-label="Retirer">✕</button>'+moveHandleHtml(i)+
    '<div class="se-vals"><input class="se-sets" inputmode="numeric" maxlength="2" value="'+e.sets+'" data-se-sets="'+i+'" aria-label="Séries"><span>séries</span>'+
    '<input class="se-reps" maxlength="8" value="'+escapeHtml(e.reps)+'" data-se-reps="'+i+'" aria-label="Répétitions"><span data-se-unit="'+i+'">'+seUnit(e.reps)+'</span></div></div>').join("");
  renderSeanceSum();
}
function seUnit(reps){ return /s\s*$/i.test(reps) ? "" : "reps"; } // « 30-45s » porte déjà son unité
function renderSeanceSum(){
  const n = seDraft.exercises.length, sets = seDraft.exercises.reduce((a,e)=>a+(+e.sets||0), 0), base = seDraft.id && seSuggested(seDraft.id);
  document.getElementById("seSum").innerHTML = '<span><b>'+n+'</b> <span>'+(n>1?'exercices':'exercice')+'</span></span><small><span>'+sets+'</span> <span>séries</span></small>';
  document.getElementById("seSave").disabled = !n;
  document.getElementById("seClear").hidden = !n;
  document.getElementById("seReset").hidden = !base || seExSig(base.exercises)===seExSig(seDraft.exercises);
}
function addSeanceExercise(name){
  name = String(name||"").trim(); if(!name) return;
  seDraft.exercises.push(seExercise(name));
  const inp = document.getElementById("seAdd");
  inp.value = ""; exAcHide(); renderSeanceEditor(); inp.scrollIntoView({ block:"center" });
}
function saveSeanceEditor(){
  const d = seDraft, exercises = d.exercises.map(e=>Object.assign({}, e, { sets: Math.max(1, parseInt(e.sets)||3), reps: String(e.reps||"").trim() || seExercise(e.name).reps }));
  if(!exercises.length) return;
  const days = currentDays(), id = d.id || "c"+Date.now();
  freezeDays();
  if(d.day && d.day!==days[id]){
    const m = moveToDay(days, trainDays(), id, d.day, d.from);
    profile.tplDays = Object.assign({}, profile.tplDays, m.days); profile.trainDays = m.trainDays;
  }
  if(!d.id) profile.customTpls = (profile.customTpls||[]).concat([{ id, title: d.title.trim() || "Ma séance", exercises: [] }]);
  else saveTplTitle(id, d.title);
  const ct = (profile.customTpls||[]).find(c=>c.id===id), edits = Object.assign({}, profile.programEdits);
  delete edits[id]; profile.programEdits = edits;
  if(ct) ct.exercises = exercises.map(e=>({ name:e.name, sets:e.sets, reps:e.reps }));
  else {
    const base = seSuggested(id);
    if(base && seExSig(base.exercises)===seExSig(exercises)){
      // identique à la séance proposée : on n'enregistre pas de version perso
      profile.exerciseRenames = Object.assign({}, profile.exerciseRenames); base.exercises.forEach(e=>delete profile.exerciseRenames[e.orig]);
    } else saveProgramEdit(id, exercises);
  }
  saveProfile();
  pgIndex = Math.max(0, getTemplates().findIndex(t=>t.id===id));
  closeSheet("sheetSeance");
  renderProgramGrid(); renderToday();
}
document.getElementById("seClose").addEventListener("click", closeSeanceEditor);
document.getElementById("seSave").addEventListener("click", saveSeanceEditor);
document.getElementById("seName").addEventListener("input", e=>{ seDraft.title = e.target.value; });
document.getElementById("seDays").addEventListener("click", e=>{ const b = e.target.closest("[data-se-day]"); if(b){ seDraft.day = +b.dataset.seDay; renderSeanceEditor(); } });
document.getElementById("seClear").addEventListener("click", ()=>{ seDraft.exercises = []; renderSeanceEditor(); });
document.getElementById("seReset").addEventListener("click", ()=>{
  const base = seSuggested(seDraft.id);
  seDraft.title = document.getElementById("seName").value = base.title;
  seDraft.exercises = base.exercises.map(e=>({orig:e.orig, name:e.name, sets:e.sets, reps:e.reps})); renderSeanceEditor();
});
sortable(document.getElementById("seList"), ".se-ex", document.querySelector("#sheetSeance .sheet"), (from, to)=>{ moveItem(seDraft.exercises, from, to); renderSeanceEditor(); });
attachExAutocomplete(document.getElementById("seAdd"), addSeanceExercise);
document.getElementById("seAdd").addEventListener("keydown", e=>{ if(e.key==="Enter"){ e.preventDefault(); addSeanceExercise(e.target.value); } });
document.getElementById("seList").addEventListener("input", e=>{
  const t = e.target;
  if(t.dataset.seSets) seDraft.exercises[+t.dataset.seSets].sets = parseInt(t.value)||0;
  else if(t.dataset.seReps){ seDraft.exercises[+t.dataset.seReps].reps = t.value; document.querySelector('[data-se-unit="'+t.dataset.seReps+'"]').textContent = seUnit(t.value); }
  else return;
  renderSeanceSum();
});
document.getElementById("seList").addEventListener("click", e=>{
  const b = e.target.closest("button"); if(!b) return;
  const ex = seDraft.exercises;
  if(b.dataset.seDel) ex.splice(+b.dataset.seDel, 1);
  else if(b.dataset.seName){
    // toucher le nom : le remplacer par un autre exercice, à la même place
    const i = +b.dataset.seName, inp = document.createElement("input");
    inp.type = "text"; inp.className = "se-rename"; inp.value = exLabel(ex[i].name); inp.setAttribute("aria-label", "Changer d'exercice");
    b.replaceWith(inp);
    let done = false;
    const commit = name=>{ if(done) return; done = true; exAcHide(); name = name.trim(); if(name && name!==exLabel(ex[i].name)) ex[i] = seExercise(name, ex[i].orig); renderSeanceEditor(); };
    attachExAutocomplete(inp, commit);
    inp.addEventListener("keydown", k=>{ if(k.key==="Enter"){ k.preventDefault(); commit(inp.value); } });
    inp.addEventListener("blur", ()=>setTimeout(()=>commit(inp.value), 160));
    inp.focus(); inp.select();
    return;
  } else return;
  renderSeanceEditor();
});

/* ===== Sports libres : MET du Compendium des activités physiques 2024 (pacompendium.com) =====
   Un MET compte aussi le repos (1 MET), déjà dans l'objectif du jour : on garde la dépense nette, comme pour le cardio sur machine.
   kcal = (MET − 1) × poids (kg) × durée (h). "est." = pas de ligne dédiée, valeur la plus proche.
   tests/sports.test.mjs compare chaque valeur au code du Compendium dont elle vient. */
const SPORT_TIPS = {
  grip: "Ta prise de main et ton dos ont beaucoup travaillé : évite le dos lourd (tractions, rowings, soulevé de terre) aujourd'hui ou demain, privilégie jambes ou pecs.",
  legs: "Tes jambes ont beaucoup travaillé : évite les jambes lourdes (squat, presse, fentes) aujourd'hui ou demain, privilégie le haut du corps.",
  upper: "Épaules et bras ont beaucoup travaillé : allège le développé épaules et les bras aujourd'hui ou demain, privilégie les jambes.",
  full: "Grosse séance globale : récupère, ou fais une séance de muscu plus légère (moins de séries) aujourd'hui ou demain."
};
const PLAYED = "Compte le temps réellement joué, sans les longues pauses ni l'échauffement.";
const SPORTS = [
  {id:"run", g:"Endurance", label:"Course à pied", tip:"legs", lv:[["Footing lent (~8 km/h)",8.5,"Tu peux parler en phrases complètes."],["Footing (~10 km/h)",9.3,"Tu peux parler, mais par phrases courtes."],["Soutenu (~12 km/h)",11.8,"Difficile de parler, respiration forte."],["Rapide / fractionné (~14 km/h)",12.5,"Impossible de parler, fractionné ou allure course."]]},
  {id:"walk", g:"Endurance", label:"Marche", lv:[["Normale (~5 km/h)",3.8,"Allure de promenade."],["Rapide (~6 km/h)",4.8,"Tu marches vite, légèrement essoufflé."],["Marche nordique",5.3,"Avec bâtons, allure soutenue (~6 km/h)."]]},
  {id:"velo", g:"Endurance", label:"Vélo route / VTT", tip:"legs", lv:[["Balade (< 16 km/h)",4.0,"Tranquille, sur le plat."],["Modéré (19–22 km/h)",8.0,"Effort régulier, tu peux encore parler."],["Soutenu (22–25 km/h)",10.0,"Effort fort, respiration marquée."],["VTT",8.5,"Terrain, montées, relances."]]},
  {id:"spin", g:"Endurance", label:"Spinning / RPM", tip:"legs", lv:[["HIIT sur vélo",8.8,"Sprints courts et récupérations."],["Cours complet",9.0,"Cours de 45–60 min en salle, rythme musical."]]},
  {id:"swim", g:"Sports d'eau", label:"Natation", tip:"upper", lv:[["Brasse tranquille",5.3,"Rythme loisir, pauses au bord."],["Crawl lent",5.8,"Plus de 2 min 30 aux 100 m."],["Crawl rythmé",8.0,"Environ 2 min aux 100 m."],["Crawl rapide / entraînement",9.8,"Moins de 1 min 45 aux 100 m, séries avec peu de repos."]]},
  {id:"aquagym", g:"Sports d'eau", label:"Aquagym", lv:[["Cours",5.5,"Cours collectif dans l'eau."]]},
  {id:"surf", g:"Sports d'eau", label:"Surf / bodyboard", tip:"upper", lv:[["Loisir",3.0,"Beaucoup d'attente au line-up."],["Compétition",5.0,"Rame quasi continue, nombreuses vagues."]]},
  {id:"jjb", g:"Sports de combat", label:"JJB / grappling", tip:"grip", lv:[["Technique / drills",5.3,"Répétitions à deux, sans opposition."],["Rolls (randori)",10.3,"Combats libres d'entraînement, quelques pauses."],["Rolls très intenses / compète (est.)",11.3,"Combats enchaînés à fond, presque sans pause."]]},
  {id:"mma", g:"Sports de combat", label:"MMA (est.)", tip:"full", lv:[["Technique",5.3,"Drills, pao, sans opposition."],["Entraînement",10.3,"Circuits, sac, lutte, sparring léger."],["Sparring complet",12.3,"Rounds de combat à fond."]]},
  {id:"boxe", g:"Sports de combat", label:"Boxe anglaise", tip:"upper", lv:[["Sac de frappe",5.8,"Travail au sac ou aux pattes d'ours, rythme modéré."],["Sparring",7.8,"Opposition contrôlée."],["Combat / rounds intenses",12.3,"Rounds à fond, peu de récupération."]]},
  {id:"kick", g:"Sports de combat", label:"Kickboxing / Muay thaï", tip:"full", lv:[["Technique",5.3,"Drills, enchaînements lents."],["Cours",7.3,"Cours complet : pao, sac, conditionnement."],["Entraînement intense",10.3,"Rounds à fond, sparring."]]},
  {id:"judo", g:"Sports de combat", label:"Judo / lutte", tip:"grip", lv:[["Technique",5.3,"Uchi-komi, chutes, répétitions."],["Randori",11.3,"Combats libres."]]},
  {id:"karate", g:"Sports de combat", label:"Karaté / taekwondo", tip:"legs", lv:[["Technique",5.3,"Katas, techniques de base."],["Entraînement",10.3,"Combat, enchaînements rapides."]]},
  {id:"foot", g:"Sports collectifs", label:"Football / futsal", tip:"legs", dur:PLAYED, lv:[["Loisir",7.0,"Five ou match entre amis, rythme variable."],["Match",9.5,"Match officiel ou très engagé."]]},
  {id:"basket", g:"Sports collectifs", label:"Basket", tip:"legs", dur:PLAYED, lv:[["Shoot",5.0,"Tirs au panier, sans jeu."],["Loisir",7.5,"Petits matchs entre amis."],["Match",8.0,"Match complet."]]},
  {id:"hand", g:"Sports collectifs", label:"Handball", tip:"legs", dur:PLAYED, lv:[["Match",8.0,"Match complet."]]},
  {id:"rugby", g:"Sports collectifs", label:"Rugby", tip:"full", dur:PLAYED, lv:[["Match / entraînement",8.3,"Contacts, courses, mêlées."]]},
  {id:"volley", g:"Sports collectifs", label:"Volley", tip:"legs", dur:PLAYED, lv:[["Loisir",4.0,"Échanges tranquilles."],["Compétition",6.0,"Match engagé, beaucoup de sauts."],["Beach-volley",8.0,"Dans le sable, plus exigeant."]]},
  {id:"tennis", g:"Raquettes", label:"Tennis", tip:"legs", dur:PLAYED, lv:[["Double",6.0,"Moins de déplacements."],["Simple",8.0,"Tu couvres tout le terrain."]]},
  {id:"padel", g:"Raquettes", label:"Padel (est.)", tip:"legs", dur:PLAYED, lv:[["Loisir",6.0,"Échanges tranquilles."],["Compétition",8.0,"Match engagé."]]},
  {id:"squash", g:"Raquettes", label:"Squash", tip:"legs", dur:PLAYED, lv:[["Loisir",7.3,"Échanges tranquilles."],["Match",12.0,"Match engagé."]]},
  {id:"badminton", g:"Raquettes", label:"Badminton", tip:"legs", dur:PLAYED, lv:[["Loisir",5.5,"Échanges tranquilles."],["Compétition",7.0,"Match engagé."]]},
  {id:"climb", g:"Autres", label:"Escalade", tip:"grip", lv:[["Voie",8.0,"Voies en moulinette ou en tête."],["Bloc",8.8,"Blocs courts et intenses."]]},
  {id:"circuit", g:"Autres", label:"CrossFit / HIIT / circuit", tip:"full", lv:[["Modéré",5.0,"Tu enchaînes, mais avec des pauses régulières."],["Intense",7.5,"Peu de repos, très essoufflé."],["HIIT à fond (burpees, Tabata)",11.0,"Efforts maximaux, récupérations très courtes."]]},
  {id:"dance", g:"Autres", label:"Danse / zumba", tip:"legs", lv:[["Modéré",4.8,"Cours tranquille, chorégraphies."],["Zumba",6.5,"Cours collectif de zumba."],["Intense",8.0,"Cours cardio à fond, avec des sauts."]]},
  {id:"yoga", g:"Autres", label:"Yoga", lv:[["Hatha",2.3,"Postures tenues, respiration, calme."],["Vinyasa",2.7,"Postures enchaînées au rythme de la respiration."],["Power yoga",4.0,"Version sportive et soutenue, tu transpires."]]},
  {id:"pilates", g:"Autres", label:"Pilates", lv:[["Tapis doux",1.8,"Mouvements lents, beaucoup de pauses."],["Cours classique",2.8,"Enchaînements continus, gainage qui brûle."],["Dynamique / reformer intense (est.)",3.8,"Rythme soutenu, tu transpires bien. Pas de valeur officielle : estimation."]]},
  {id:"rope", g:"Autres", label:"Corde à sauter", tip:"legs", lv:[["Modéré",11.0,"Rythme régulier avec pauses."],["Soutenu",12.3,"Rythme rapide, sans pause."]]},
  {id:"hike", g:"Autres", label:"Randonnée", tip:"legs", lv:[["Randonnée",6.0,"Terrain varié, sans gros sac."]]},
  {id:"ski", g:"Autres", label:"Ski alpin", tip:"legs", dur:"Compte le temps de descente, sans les remontées ni les files d'attente.", lv:[["Modéré",6.3,"Pistes tranquilles."],["Soutenu",8.0,"Pistes difficiles, enchaînements."]]}
];
const FEELS = [[1,"😫","Dur"],[2,"😕","Bof"],[3,"😐","Correct"],[4,"🙂","Bien"],[5,"🔥","Top"]];
function feelEmoji(v){ const f = FEELS.find(x=>x[0]===v); return f ? f[1] : ""; }
function sportKcal(met, min){ return Math.round((met-1) * bodyWeight() * (min/60)); }
function renderFeelRow(el, cur, onPick){
  el.innerHTML = FEELS.map(f=>'<button type="button" data-feel="'+f[0]+'"'+(cur===f[0]?' class="on"':'')+' aria-pressed="'+(cur===f[0])+'">'+f[2]+'</button>').join("");
  el.querySelectorAll("[data-feel]").forEach(b=>b.addEventListener("click", ()=>{ const v = +b.dataset.feel; onPick(cur===v ? null : v); }));
}
let spState = { sport:"jjb", lv:1, feel:null };
function renderSportForm(){
  const sel = document.getElementById("spSport");
  if(!sel.options.length){
    const groups = [...new Set(SPORTS.map(x=>x.g))];
    sel.innerHTML = groups.map(g=>'<optgroup label="'+escapeHtml(g)+'">'+SPORTS.filter(x=>x.g===g).map(x=>'<option value="'+x.id+'">'+escapeHtml(x.label)+'</option>').join("")+'</optgroup>').join("");
    sel.value = spState.sport;
    sel.addEventListener("change", ()=>{ spState.sport = sel.value; const sp = SPORTS.find(x=>x.id===sel.value); spState.lv = Math.min(1, sp.lv.length-1); renderSportForm(); });
    document.getElementById("spMin").addEventListener("input", updateSportEst);
    document.getElementById("spQuick").innerHTML = [30,45,60,90,120].map(m=>'<button type="button" class="chip" data-spmin="'+m+'">'+m+'</button>').join("");
    document.querySelectorAll("[data-spmin]").forEach(b=>b.addEventListener("click", ()=>{ document.getElementById("spMin").value = b.dataset.spmin; updateSportEst(); }));
    document.getElementById("spSave").addEventListener("click", saveSportSession);
  }
  const sp = SPORTS.find(x=>x.id===spState.sport) || SPORTS[0];
  if(spState.lv >= sp.lv.length) spState.lv = 0;
  const lvBox = document.getElementById("spLevels");
  lvBox.innerHTML = sp.lv.map((l,i)=>'<button type="button" class="f-opt'+(i===spState.lv?' active':'')+'" data-splv="'+i+'" aria-pressed="'+(i===spState.lv)+'"><b>'+escapeHtml(l[0])+'</b>'+(i===spState.lv && l[2] ? '<small>'+escapeHtml(l[2])+'</small>' : '')+'</button>').join("");
  lvBox.querySelectorAll("[data-splv]").forEach(b=>b.addEventListener("click", ()=>{ spState.lv = +b.dataset.splv; renderSportForm(); }));
  const dh = document.getElementById("spDurHint"); dh.textContent = sp.dur || ""; dh.style.display = sp.dur ? "" : "none";
  renderFeelRow(document.getElementById("spFeel"), spState.feel, v=>{ spState.feel = v; renderSportForm(); });
  updateSportEst();
}
function updateSportEst(){
  const sp = SPORTS.find(x=>x.id===spState.sport) || SPORTS[0];
  const met = sp.lv[spState.lv][1];
  const min = parseFloat(document.getElementById("spMin").value) || 0;
  document.getElementById("spEst").innerHTML = min>0
    ? '<span>≈ <b>'+fmt(sportKcal(met,min))+'</b> kcal</span><small>MET '+String(met).replace(".", LANG==="en"?".":",")+' · '+fmtW(bodyWeight())+' kg</small>'
    : '<small>Indique la durée</small>';
}
function recentSportTip(){
  const today = DKEY, yest = addDays(DKEY, -1);
  const s = seanceHistory.filter(x=>x && x.type==="sport").sort((a,b)=>String(b.startedAt||"").localeCompare(String(a.startedAt||"")))
    .find(x=>{ const d = dayKeyOf(x.startedAt); return d===today || d===yest; });
  if(!s) return null;
  const sp = SPORTS.find(x=>x.id===s.sport);
  if(!sp || !sp.tip || (s.met||0) < 6 || (s.min||0) < 30) return null;
  return { when: dayKeyOf(s.startedAt)===today ? "Aujourd'hui" : "Hier", title: s.title, text: SPORT_TIPS[sp.tip], cat: sp.tip };
}
function renderSportTip(){
  const head = document.getElementById("progHead"); if(!head) return;
  let el = document.getElementById("sportTip");
  if(!el){ el = document.createElement("div"); el.id = "sportTip"; el.className = "sport-tip"; head.insertAdjacentElement("afterend", el); }
  const t = recentSportTip();
  el.style.display = t ? "" : "none";
  if(t) el.innerHTML = '<b>'+escapeHtml(t.when)+' : '+escapeHtml(t.title)+'</b><br>'+escapeHtml(t.text)+
    (lastSportSwap ? '<br><span class="sport-swap">Séance proposée adaptée : <b>'+escapeHtml(lastSportSwap.to.title)+'</b> au lieu de '+escapeHtml(lastSportSwap.from.title)+'.</span>' : '');
}
function saveSportSession(){
  const sp = SPORTS.find(x=>x.id===spState.sport) || SPORTS[0];
  const lv = sp.lv[spState.lv];
  const minEl = document.getElementById("spMin");
  const min = Math.round(parseFloat(minEl.value)||0);
  if(!(min>0 && min<=600)){ minEl.focus(); document.getElementById("spEst").textContent = "Indique une durée entre 1 et 600 minutes."; return; }
  const kcal = sportKcal(lv[1], min);
  const id = "sp"+Date.now();
  const note = document.getElementById("spNote").value.trim().slice(0,1000);
  const ses = { id, type:"sport", sport:sp.id, title: sp.label.replace(" (est.)","")+" · "+lv[0], level: lv[0], met: lv[1], min, kcal,
    startedAt: new Date().toISOString(), feel: spState.feel, note, cardioId: id, exercises: [] };
  todayLog.cardio = (todayLog.cardio||[]).concat([{ id, type:"sp_"+sp.id, label: ses.title, min, kcal }]);
  saveTodayLog();
  seanceHistory.unshift(ses);
  try{ saveSeance(ses); }catch(e){}
  minEl.value = ""; document.getElementById("spNote").value = ""; growText(document.getElementById("spNote")); spState.feel = null;
  renderSportForm();
  try{ renderToday(); }catch(e){}
  renderSeanceHistory();
  try{ renderProgramGrid(); }catch(e){}
  showUndoToast(ses.title+" · "+fmt(kcal)+" kcal brûlées", ()=>deleteSeance(id, true));
}
/* dernière fois où cet exo a été fait : en priorité dans le même type de séance, sinon n'importe laquelle */
function prevPerformance(name, templateId){
  const valid = s=>{ const ex=(s.exercises||[]).find(e=>e.name===name); return ex && (ex.sets||[]).some(st=>st.weight>0||st.reps>0) ? ex : null; };
  const sorted = seanceHistory.slice().sort((a,b)=>String(b.startedAt||"").localeCompare(String(a.startedAt||"")));
  let hit = null, same = false;
  if(templateId){ for(const s of sorted){ if(s.templateId===templateId){ const ex=valid(s); if(ex){ hit={s,ex}; same=true; break; } } } }
  if(!hit){ for(const s of sorted){ const ex=valid(s); if(ex){ hit={s,ex}; break; } } }
  if(!hit) return null;
  const sets = (hit.ex.sets||[]).filter(st=>st.weight>0||st.reps>0);
  return { date: hit.s.startedAt, title: hit.s.title, sameType: same, sets };
}
function fmtKg(n){ return String(Math.round(n*100)/100).replace(".",","); }
function startTemplate(tplId, pastDay){
  const doStart = ()=>{
    const tpl = getTemplates().find(t=>t.id===tplId);
    try{ closeSheet("sheetDay"); }catch(e){}
    activeSeance = {
      id:"s"+Date.now(), title:"Séance "+tpl.num+" — "+tpl.title, templateId: tpl.id, startedAt: pastDay && pastDay < DKEY ? new Date(pastDay+"T18:00:00").toISOString() : new Date().toISOString(), pastDay: pastDay && pastDay < DKEY ? pastDay : undefined,
      goal: trainingGoal(),
      exercises: tpl.exercises.map(te=>({
        name: te.name, orig: te.orig, target: te.sets+"×"+te.reps, reps: te.reps, rest: te.rest, next: te.next, done:false,
        sets: Array.from({length:te.sets}, ()=>({weight:0, reps:0}))
      }))
    };
    activeSeance.progSig = seanceSig(activeSeance.exercises);
    expandedPrograms.clear();
    renderProgramGrid();
    renderSeance();
    showView("seances");
    window.scrollTo(0,0);
    requestAnimationFrame(()=>window.scrollTo(0,0));
  };
  if(activeSeance){ askConfirm("Une séance est en cours. L'abandonner et démarrer celle-ci ?", doStart, "Abandonner et démarrer"); }
  else { doStart(); }
}
function renderSeance(){
  const card = document.getElementById("activeSeanceCard");
  const wrap = document.getElementById("programsWrap");
  persistActive();
  document.body.classList.toggle("in-seance", !!activeSeance);
  if(!activeSeance){ card.innerHTML = ""; wrap.style.display = ""; document.getElementById("seancesTitle").style.display = ""; updateSessionPill(); return; }
  // pendant une séance : elle passe en haut, les programmes sont rangés
  wrap.style.display = "none";
  document.getElementById("seancesTitle").style.display = "none";
  card.innerHTML =
    '<div class="ses-bar">'+
      '<div class="ses-top"><input type="text" id="seanceTitle" value="'+escapeHtml(activeSeance.title)+'">'+
      '<button class="btn btn-primary btn-sm" id="btnEndSeance">Terminer</button></div>'+
      '<div class="ses-meta"><span id="sesCount"></span><span id="sesClock"></span></div>'+
      (activeSeance.editOf || activeSeance.pastDay ? '<div class="ses-past">'+(activeSeance.editOf?'Modification · ':'Séance oubliée · ')+escapeHtml(dayLabel(dayKeyOf(activeSeance.startedAt)))+'</div>' : '')+
      '<div class="ses-prog"><i id="sesProg"></i></div>'+
    '</div>'+
    '<div id="exerciseList"></div>'+
    '<button class="btn btn-ghost btn-block" id="btnAddExercise" style="margin-top:4px">+ Exercice</button>'+
    '<div class="card ses-feel-card"><h3>Ton ressenti</h3><div class="feel-row" id="sesFeel"></div><textarea id="sesNote" class="ses-note" maxlength="1000" placeholder="Une note sur ta séance ?" aria-label="Note" rows="1">'+escapeHtml(activeSeance.note||"")+'</textarea></div>'+
    '<div class="ses-other"><button class="btn btn-ghost btn-sm" id="btnAbandonSeance" style="flex:1">Abandonner</button><button class="btn btn-ghost btn-sm" id="btnShowPrograms" style="flex:1">Changer de séance</button></div>';
  document.getElementById("btnAbandonSeance").addEventListener("click", ()=>askConfirm("Abandonner la séance en cours ? Elle ne sera pas enregistrée.", closeActiveSeance, "Abandonner"));
  document.getElementById("btnShowPrograms").addEventListener("click", e=>{
    const open = wrap.style.display !== "none";
    wrap.style.display = open ? "none" : "";
    e.target.textContent = open ? "Changer de séance" : "Masquer les séances";
    if(!open) wrap.scrollIntoView({ behavior:"smooth", block:"start" });
  });
  document.getElementById("seanceTitle").addEventListener("change", e=>{ activeSeance.title = e.target.value; persistActive(); });
  document.getElementById("btnAddExercise").addEventListener("click", ()=>openSheet("sheetExercise"));
  document.getElementById("btnEndSeance").addEventListener("click", endSeance);
  const drawFeel = ()=>renderFeelRow(document.getElementById("sesFeel"), activeSeance.feel||null, v=>{ activeSeance.feel = v; persistActive(); drawFeel(); });
  drawFeel();
  growText(document.getElementById("sesNote"));
  document.getElementById("sesNote").addEventListener("input", e=>{ activeSeance.note = e.target.value.slice(0,1000); persistActiveSoon(); });
  renderExercises();
  updateSessionProgress();
}
/* ---- confort séance : progression, chrono, exo en cours, sauvegarde ---- */
function persistActive(){
  try{
    const raw = localStorage.getItem(LS_KEY);
    const d = raw ? JSON.parse(raw) : {};
    if(activeSeance) d.activeSeance = activeSeance; else delete d.activeSeance;
    localStorage.setItem(LS_KEY, JSON.stringify(d));
  }catch(e){}
}
let persistTimer = null;
function persistActiveSoon(){ clearTimeout(persistTimer); persistTimer = setTimeout(persistActive, 400); }
function exIsDone(ex){ return !!ex.done; }
function currentExIndex(){ return activeSeance ? activeSeance.exercises.findIndex(ex=>!exIsDone(ex)) : -1; }
function updateSessionProgress(){
  if(!activeSeance) return;
  const n = activeSeance.exercises.length, done = activeSeance.exercises.filter(exIsDone).length;
  const c = document.getElementById("sesCount"); if(!c) return;
  c.textContent = done+"/"+n+" exos faits"+(done===n && n>0 ? " · bravo, tu peux terminer" : "");
  document.getElementById("sesProg").style.width = (n ? done/n*100 : 0)+"%";
  const mins = Math.max(0, Math.floor((Date.now()-new Date(activeSeance.startedAt).getTime())/60000));
  document.getElementById("sesClock").textContent = (activeSeance.editOf || activeSeance.pastDay) ? "" : (mins>=60 ? Math.floor(mins/60)+" h "+String(mins%60).padStart(2,"0") : mins+" min");
  const cur = currentExIndex();
  document.querySelectorAll("#exerciseList .ex-card").forEach((el,i)=>el.classList.toggle("ex-current", i===cur));
  updateSessionPill();
}
function scrollToCurrentEx(){
  const cur = currentExIndex();
  const el = document.querySelectorAll("#exerciseList .ex-card")[cur];
  if(el) el.scrollIntoView({behavior:"smooth", block:"start"});
}
function updateSessionPill(){
  const pill = document.getElementById("sesPill");
  const onSeances = document.getElementById("view-seances").classList.contains("active");
  if(activeSeance && !onSeances){
    const n = activeSeance.exercises.length, done = activeSeance.exercises.filter(exIsDone).length;
    pill.textContent = "Séance "+done+"/"+n+" · Reprendre";
    pill.classList.add("show");
  } else pill.classList.remove("show");
  document.body.classList.toggle("pill-on", pill.classList.contains("show"));
}
document.getElementById("sesPill").addEventListener("click", ()=>{
  showView("seances");
  setTimeout(scrollToCurrentEx, 60);
});
setInterval(()=>{ try{ updateSessionProgress(); }catch(e){} }, 30000);
/* exercice terminé : la carte se replie sur une ligne (nom + séries faites) ; on la touche pour la rouvrir */
const exOpen = new WeakSet(); // exos terminés laissés ouverts : saisie en cours ou rouverts à la main
const exAuto = new WeakSet(); // tout juste remplis : à replier dès que la saisie s'arrête
let exFoldTimer = null;
function exSetsTxt(ex){
  const st = (ex.sets||[]).filter(x=>x.reps>0);
  if(!st.length) return "Fait";
  if(st.every(x=>!(x.weight>0))) return st.map(x=>x.reps).join(", ")+" reps";
  if(st.every(x=>x.weight===st[0].weight)) return fmtKg(st[0].weight)+" kg × "+st.map(x=>x.reps).join(", ");
  return st.map(x=>fmtKg(x.weight||0)+" kg × "+x.reps).join(" · ");
}
function exFolded(ex){ return exIsDone(ex) && !exOpen.has(ex); }
/* met à jour les cartes sans les redessiner (le clavier reste ouvert) et sans faire sauter la page */
function syncExFold(anchor){
  if(!activeSeance) return;
  const y = anchor && anchor.getBoundingClientRect().top;
  document.querySelectorAll("#exerciseList .ex-card").forEach((card,i)=>{
    const ex = activeSeance.exercises[i]; if(!ex) return;
    const f = exFolded(ex);
    card.classList.toggle("ex-done", exIsDone(ex)); card.classList.toggle("ex-fold", f);
    card.querySelector(".ex-sum").textContent = exSetsTxt(ex);
    card.querySelector("[data-exfold]").setAttribute("aria-expanded", String(!f));
  });
  if(anchor && anchor.isConnected) window.scrollBy(0, anchor.getBoundingClientRect().top - y);
}
function foldOthers(target){
  if(!activeSeance) return;
  const own = target.closest(".ex-card"), cards = [...document.querySelectorAll("#exerciseList .ex-card")];
  const list = activeSeance.exercises.filter((ex,i)=>exOpen.has(ex) && cards[i] && cards[i]!==own);
  if(!list.length) return;
  clearTimeout(exFoldTimer);
  list.forEach(ex=>{ exOpen.delete(ex); exAuto.delete(ex); });
  syncExFold(target);
}
document.getElementById("activeSeanceCard").addEventListener("focusin", e=>{ if(e.target.matches("input,textarea")) foldOthers(e.target); });
document.getElementById("activeSeanceCard").addEventListener("click", e=>{ if(e.target.isConnected) foldOthers(e.target); });
sortable(document.getElementById("activeSeanceCard"), ".ex-card", document.scrollingElement, (from, to)=>{
  moveItem(activeSeance.exercises, from, to);
  keepInProgram(); persistActive(); renderExercises();
});
function renderExercises(){
  const el = document.getElementById("exerciseList");
  if(!activeSeance.exercises.length){ el.innerHTML = '<div class="empty">Aucun exercice. Ajoute-en un.</div>'; return; }
  el.innerHTML = activeSeance.exercises.map((ex,xi)=>{
    const prev = prevPerformance(ex.name, activeSeance.templateId);
    const sug = suggestLoad(ex, prev);
    const sets = ex.sets.map((s,si)=>{
      const ps = prev && (prev.sets[si] || prev.sets[prev.sets.length-1]);
      const ph = sug ? fmtKg(sug.weight)+" kg ✓" : (ps&&ps.weight?fmtKg(ps.weight)+" kg":"kg");
      return '<div class="set-row"><div class="snum">'+(si+1)+'</div>'+
      '<input type="number" inputmode="decimal" placeholder="'+ph+'" value="'+(s.weight||"")+'" data-w="'+xi+':'+si+'">'+
      '<input type="number" inputmode="numeric" placeholder="'+(ps&&ps.reps?ps.reps+" reps":"reps")+'" value="'+(s.reps||"")+'" data-r="'+xi+':'+si+'">'+
      '<button class="set-del" data-sdel="'+xi+':'+si+'">✕</button></div>';
    }).join("");
    let prevHtml = "";
    if(prev){
      const d = new Date(prev.date); const ds = isNaN(d.getTime())?"":d.toLocaleDateString(LOCALE(),{day:"numeric",month:"short"});
      prevHtml = '<div class="ex-prev"><div>Dernière fois'+(ds?' ('+ds+(prev.sameType?'':' · autre séance')+')':'')+' : '+
        prev.sets.map(st=>fmtKg(st.weight||0)+'kg×'+(st.reps||0)).join(' · ')+
        (sug?'<div style="margin-top:4px">Conseillé aujourd\'hui : <span class="sugg">'+fmtKg(sug.weight)+' kg</span>'+(ex.reps?' × '+escapeHtml(ex.reps):'')+' <span class="dm-sub">('+escapeHtml(sug.why)+')</span></div>':'')+'</div>'+
        '<div style="display:flex;flex-direction:column;gap:4px">'+(sug?'<button class="btn btn-primary" data-sugg="'+xi+'">Mettre '+fmtKg(sug.weight)+' kg</button>':'')+'<button class="btn btn-ghost" data-reuse="'+xi+'">Refaire pareil</button></div></div>';
    } else {
      prevHtml = "";
    }
    return '<div class="ex-card'+(ex.done?" ex-done":"")+(exFolded(ex)?" ex-fold":"")+'">'+
      '<div class="ex-head"><div class="ex-head-l"><button class="ex-done-check '+(ex.done?"on":"")+'" data-exdone="'+xi+'">'+(ex.done?"✓":"")+'</button><b data-exname="'+xi+'" title="Toucher pour renommer" style="cursor:pointer">'+escapeHtml(ex.name)+' <span style="font-size:11px;color:var(--sub)"><svg class="ico" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></span></b><span class="ex-sum">'+exSetsTxt(ex)+'</span></div>'+
      '<button type="button" class="ex-chev" data-exfold="'+xi+'" aria-expanded="'+!exFolded(ex)+'" aria-label="Ouvrir ou replier cet exercice"></button>'+
      '<button class="set-del" data-exdel="'+xi+'" aria-label="Retirer cet exercice">✕</button>'+moveHandleHtml(xi)+'</div>'+
      '<div class="ex-tools"><span class="ex-target">'+escapeHtml(ex.target||"")+'</span>'+
      figBtnHtml(ex.name)+
      '<button class="rest-btn" data-rest="'+(ex.rest||90)+'"'+(ex.next?' title="'+fmtRest(ex.next)+' avant l\'exo suivant"':'')+' aria-label="Lancer le repos"><svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg> '+fmtRest(ex.rest||90)+'</button></div>'+
      prevHtml+sets+'<button class="add-set" data-addset="'+xi+'">+ Série</button></div>';
  }).join("");
  updateSessionProgress();
  el.querySelectorAll(".ex-card").forEach((card,xi)=>card.addEventListener("click", e=>{
    const ex = activeSeance.exercises[xi]; if(!ex || !exIsDone(ex) || e.target.closest("[data-exdone],[data-move]")) return;
    const chev = e.target.closest("[data-exfold]");
    if(!exFolded(ex) && !chev) return;
    e.stopPropagation(); clearTimeout(exFoldTimer);
    exAuto.delete(ex);
    if(exFolded(ex)) exOpen.add(ex); else exOpen.delete(ex);
    syncExFold(card);
  }, true));
  el.querySelectorAll("[data-w]").forEach(inp=>inp.addEventListener("input", e=>{
    const [xi,si] = e.target.dataset.w.split(":").map(Number);
    activeSeance.exercises[xi].sets[si].weight = parseFloat(e.target.value)||0;
    autoMarkDone(xi);
  }));
  el.querySelectorAll("[data-r]").forEach(inp=>inp.addEventListener("input", e=>{
    const [xi,si] = e.target.dataset.r.split(":").map(Number);
    activeSeance.exercises[xi].sets[si].reps = parseInt(e.target.value)||0;
    autoMarkDone(xi);
  }));
  el.querySelectorAll("[data-sugg]").forEach(btn=>btn.addEventListener("click", ()=>{
    const xi = Number(btn.dataset.sugg);
    const ex = activeSeance.exercises[xi];
    const sug = suggestLoad(ex, prevPerformance(ex.name, activeSeance.templateId));
    if(!sug) return;
    ex.sets.forEach(st=>{ st.weight = sug.weight; });
    renderExercises();
  }));
  el.querySelectorAll("[data-rest]").forEach(b=>b.addEventListener("click", ()=>startRestTimer(Number(b.dataset.rest))));
  el.querySelectorAll("[data-exname]").forEach(b=>b.addEventListener("click", ()=>{
    const xi = Number(b.dataset.exname);
    const inp = document.createElement("input");
    inp.type = "text"; inp.value = activeSeance.exercises[xi].name; inp.style.cssText = "padding:5px 8px;font-size:14px;font-weight:700";
    b.replaceWith(inp); inp.focus(); inp.select();
    let committed = false;
    const commit = ()=>{ if(committed) return; committed = true; exAcHide(); const v = inp.value.trim(); if(v && v!==activeSeance.exercises[xi].name){ activeSeance.exercises[xi].name = v; applyExScheme(activeSeance.exercises[xi]); keepInProgram(); persistActive(); } renderExercises(); };
    attachExAutocomplete(inp, ()=>commit());
    inp.addEventListener("blur", commit);
    inp.addEventListener("keydown", e=>{ if(e.key==="Enter") commit(); });
  }));
  el.querySelectorAll("[data-reuse]").forEach(btn=>btn.addEventListener("click", ()=>{
    const xi = Number(btn.dataset.reuse);
    const ex = activeSeance.exercises[xi];
    const prev = prevPerformance(ex.name, activeSeance.templateId);
    if(!prev) return;
    ex.sets = prev.sets.map(st=>({weight:st.weight||0, reps:st.reps||0}));
    ex.done = ex.sets.some(st=>st.weight>0 && st.reps>0);
    renderExercises();
  }));
  el.querySelectorAll("[data-exdone]").forEach(btn=>btn.addEventListener("click", e=>{
    const xi = Number(e.target.dataset.exdone);
    const ex = activeSeance.exercises[xi];
    ex.done = !exIsDone(ex); exOpen.delete(ex);
    renderExercises();
    persistActive();
    if(ex.done) setTimeout(scrollToCurrentEx, 120); // on enchaîne sur l'exo suivant
  }));
  el.querySelectorAll("[data-addset]").forEach(btn=>btn.addEventListener("click", e=>{
    const xi = Number(e.target.dataset.addset);
    const prev = activeSeance.exercises[xi].sets.slice(-1)[0];
    exOpen.add(activeSeance.exercises[xi]);
    activeSeance.exercises[xi].sets.push({weight: prev?prev.weight:0, reps: prev?prev.reps:0});
    renderExercises();
    persistActive();
  }));
  el.querySelectorAll("[data-sdel]").forEach(btn=>btn.addEventListener("click", e=>{
    const [xi,si] = e.target.dataset.sdel.split(":").map(Number);
    activeSeance.exercises[xi].sets.splice(si,1);
    renderExercises();
    persistActive();
  }));
  el.querySelectorAll("[data-exdel]").forEach(btn=>btn.addEventListener("click", e=>{
    activeSeance.exercises.splice(Number(e.target.dataset.exdel),1);
    keepInProgram();
    renderExercises();
    persistActive();
  }));
}
function autoMarkDone(xi){
  // pas de re-rendu complet pendant la saisie (sinon le clavier se ferme) : on met juste à jour la carte
  const ex = activeSeance.exercises[xi];
  const card = document.querySelectorAll("#exerciseList .ex-card")[xi];
  const wasCurrent = currentExIndex();
  // sans charge (gainage, abdos, tractions…) : les répétitions suffisent, si aucune charge n'a été notée la dernière fois
  const reps = ex.sets.length && ex.sets.every(s=>s.reps>0);
  const noLoad = ()=>{ if(ex.sets.some(s=>s.weight>0)) return false; const p = prevPerformance(ex.name, activeSeance.templateId); return !!p && !p.sets.some(s=>s.weight>0); };
  if(!ex.done && reps && (ex.sets.every(s=>s.weight>0) || noLoad())){
    ex.done = true; exAuto.add(ex); exOpen.add(ex);
    if(card){
      card.classList.add("ex-done");
      const chk = card.querySelector("[data-exdone]"); if(chk){ chk.classList.add("on"); chk.textContent = "✓"; }
    }
  }
  // tout est rempli : la carte se replie quand on arrête d'écrire, ou dès qu'on touche un autre exercice
  clearTimeout(exFoldTimer);
  if(exAuto.has(ex) && reps) exFoldTimer = setTimeout(()=>{
    exAuto.delete(ex);
    if(!activeSeance || !exOpen.has(ex)) return;
    if(card && card.contains(document.activeElement)) document.activeElement.blur();
    exOpen.delete(ex); syncExFold(); setTimeout(scrollToCurrentEx, 60);
  }, 2500);
  persistActiveSoon();
  updateSessionProgress();
  return wasCurrent;
}
document.getElementById("btnNewSeance").addEventListener("click", ()=>{
  const doStart = ()=>{
    activeSeance = { id:"s"+Date.now(), title:"Séance libre", startedAt: new Date().toISOString(), exercises:[] };
    renderSeance();
    window.scrollTo(0,0);
  };
  if(activeSeance){ askConfirm("Une séance est en cours. L'abandonner et en commencer une nouvelle ?", doStart, "Abandonner et continuer"); }
  else { doStart(); }
});
attachExAutocomplete(document.getElementById("exName"), ()=>{});
document.getElementById("btnSaveExercise").addEventListener("click", ()=>{
  const name = document.getElementById("exName").value.trim();
  if(!name) return;
  const nx = { name, done:false, sets:[{weight:0,reps:0}] };
  applyExScheme(nx); nx.sets = Array.from({length: nx.nSets||3}, ()=>({weight:0, reps:0})); delete nx.nSets;
  activeSeance.exercises.push(nx);
  keepInProgram();
  document.getElementById("exName").value = "";
  closeSheet("sheetExercise");
  renderExercises();
  document.querySelector("#exerciseList .ex-card:last-child").scrollIntoView({ block:"center" });
});
/* profil (séries, reps, repos) d'un exo d'après son nom et l'objectif physique/force */
function applyExScheme(ex){
  const info = exInfo(ex.name);
  const sch = goalScheme(ex.name, {sets:info.sets, reps:info.reps}, null, info.kind);
  ex.reps = sch.reps; ex.target = sch.sets+"×"+sch.reps; ex.rest = sch.rest; ex.next = sch.next; ex.nSets = sch.sets;
  if(!ex.orig) ex.orig = ex.name;
  return ex;
}
function closeActiveSeance(){
  // referme toujours la séance active à l'écran, quoi qu'il arrive ensuite
  activeSeance = null;
  expandedPrograms.clear();
  try{ renderSeance(); }catch(e){}
  try{ renderProgramGrid(); }catch(e){}
  try{ showView("seances"); }catch(e){}
}
/* exo remplacé, ajouté ou retiré, nombre de séries : gardé tout de suite dans le programme, donc aussi la semaine suivante.
   progSig = la séance telle qu'elle a démarré : sans changement, on ne touche pas au programme (il a pu être personnalisé entre-temps).
   Corriger une ancienne séance ne change jamais le programme : elle y ferait revenir des exos supprimés. */
const seanceSig = list=>(list||[]).map(e=>(e.orig||e.name)+"|"+e.name+"|"+Math.max(1,(e.sets||[]).length)).join(";");
function keepInProgram(){
  const s = activeSeance;
  if(!s || !s.templateId || s.editOf || !(s.exercises||[]).length) return;
  try{
    const now = getTemplates().find(t=>t.id===s.templateId), sig = seanceSig(s.exercises);
    if(!now) return;
    const before = s.progSig!=null ? s.progSig : now.exercises.map(e=>e.orig+"|"+e.name+"|"+e.sets).join(";");
    if(sig===before) return;
    const raw = getTemplates({ raw:true }).find(t=>t.id===s.templateId);
    saveProgramEdit(s.templateId, s.exercises.map(e=>{
      const orig = e.orig||e.name, n = Math.max(1,(e.sets||[]).length), k = now.exercises.findIndex(x=>x.orig===orig && x.name===e.name);
      // semaine de décharge : la série en moins ne dure que cette semaine
      return { orig, name:e.name, sets: k>=0 && now.exercises[k].sets===n ? raw.exercises[k].sets : n, reps:e.reps||"10-12" };
    }));
    s.progSig = sig; persistActive();
  }catch(e){}
}
function endSeance(){
  if(!activeSeance) return;
  const seance = activeSeance;
  const hasData = (seance.exercises||[]).some(e=> e.done || (e.sets||[]).some(s=>s.weight>0 && s.reps>0));
  if(!hasData){
    askConfirm("Aucun exercice coché ni série remplie. Abandonner cette séance ? (elle ne sera pas enregistrée)", closeActiveSeance, "Abandonner");
    return;
  }
  keepInProgram();
  const editOf = seance.editOf; delete seance.editOf; delete seance.pastDay; delete seance.progSig;
  if(editOf){ const i = seanceHistory.findIndex(x=>x.id===editOf); if(i>=0) seanceHistory[i] = seance; else seanceHistory.unshift(seance); }
  else seanceHistory.unshift(seance);
  try{ saveSeance(seance); }catch(e){}
  closeActiveSeance();
  try{ renderSeanceHistory(); }catch(e){}
  try{ renderProgressList(); }catch(e){}
  if(editOf || dayKeyOf(seance.startedAt)!==DKEY){ try{ const ds = dayKeyOf(seance.startedAt); showView("agenda"); const d = new Date(ds+"T12:00:00"); calYear = d.getFullYear(); calMonth = d.getMonth(); loadAgenda().then(()=>showDayDetail(ds)); }catch(e){} }
  try{ renderToday(); }catch(e){}
}
function persistDeletedSeanceIds(){
  try{
    const raw = localStorage.getItem(LS_KEY);
    const d = raw ? JSON.parse(raw) : {};
    d.deletedSeanceIds = deletedSeanceIds;
    localStorage.setItem(LS_KEY, JSON.stringify(d));
  }catch(e){}
}
function deleteSeance(id, silent){
  const idx = seanceHistory.findIndex(s=>s.id===id);
  if(idx<0) return;
  const removed = seanceHistory[idx];
  let removedCardio = null;
  if(removed.type==="sport" && dayKeyOf(removed.startedAt)===DKEY){
    removedCardio = (todayLog.cardio||[]).find(c=>c.id===removed.cardioId) || null;
    if(removedCardio){ todayLog.cardio = todayLog.cardio.filter(c=>c.id!==removed.cardioId); saveTodayLog(); try{ renderToday(); }catch(e){} }
  }
  // suppression immédiate (visible tout de suite), annulable quelques secondes
  seanceHistory.splice(idx,1);
  if(!deletedSeanceIds.includes(id)) deletedSeanceIds.push(id);
  try{ saveLocal(); }catch(e){}
  persistDeletedSeanceIds();
  cloudTry(()=>db.doc("data/users/"+userId+"/lists/seances/"+id).delete());
  renderSeanceHistory(); try{ renderProgramGrid(); }catch(e){}
  renderProgressList();
  if(silent) return;
  showUndoToast("Séance supprimée", ()=>{
    seanceHistory.splice(idx,0,removed);
    if(removedCardio){ todayLog.cardio = (todayLog.cardio||[]).concat([removedCardio]); saveTodayLog(); try{ renderToday(); }catch(e){} }
    deletedSeanceIds = deletedSeanceIds.filter(x=>x!==id);
    try{ saveLocal(); }catch(e){}
    persistDeletedSeanceIds();
    try{ saveSeance(removed); }catch(e){}
    renderSeanceHistory(); try{ renderProgramGrid(); }catch(e){}
    renderProgressList();
  });
}
let histNoteEdit = null, histFeelDraft = null, histAll = false;
const histOpen = new Set(), HIST_SHORT = 3;
function renderSeanceHistory(){
  try{ if(!document.getElementById("spSport").options.length) renderSportForm(); }catch(e){}
  const el = document.getElementById("seanceHistory");
  if(!seanceHistory.length){ el.innerHTML = '<div class="empty">Pas encore de séance enregistrée.</div>'; return; }
  try{
    const shown = histAll ? seanceHistory : seanceHistory.slice(0, HIST_SHORT);
    el.innerHTML = shown.map(s=>{
      const d = new Date(s.startedAt || Date.now());
      const dateStr = isNaN(d.getTime()) ? "" : d.toLocaleDateString(LOCALE(),{day:"2-digit",month:"short"});
      const exArr = s.exercises||[];
      const done = exArr.filter(ex=>ex.done || (ex.sets||[]).some(st=>st.weight>0&&st.reps>0)).length;
      const exLine = exArr.map(ex=>escapeHtml(ex.name||"?")+" ("+((ex.sets||[]).length)+")").join(", ") || "—";
      const isSport = s.type==="sport";
      const right = isSport ? fmt(s.min||0)+' min · '+fmt(s.kcal||0)+' kcal' : done+'/'+exArr.length+' exos faits';
      const editing = histNoteEdit===s.id;
      const noteHtml = editing
        ? '<div class="feel-row" data-hfeel="'+s.id+'"></div><textarea class="ses-note" data-hnote="'+s.id+'" maxlength="1000" placeholder="Une note sur ta séance ?" aria-label="Note" rows="1">'+escapeHtml(s.note||"")+'</textarea><div style="display:flex;gap:8px;margin-top:6px"><button class="btn btn-ghost btn-sm" data-hcancel="1">Annuler</button><button class="btn btn-primary btn-sm" data-hsave="'+s.id+'">Enregistrer</button></div>'
        : (s.note ? '<div class="hist-note" data-notr>'+escapeHtml(s.note)+'</div>' : '')+'<button class="hist-edit" data-hedit="'+s.id+'">'+(s.note||s.feel ? 'Modifier mon ressenti' : '+ Ajouter un commentaire')+'</button>';
      return '<details class="hist-item" data-hid="'+s.id+'"'+(histOpen.has(s.id)||editing?' open':'')+'><summary><span class="ht-title">'+escapeHtml(s.title||"Séance")+(s.feel?'<span class="hist-feel">'+feelEmoji(s.feel)+'</span>':'')+'</span><span class="ht-date">'+dateStr+'</span></summary>'+
        '<div class="hist-ex">'+right+'</div>'+(isSport?'':'<div class="hist-ex">'+exLine+'</div>')+noteHtml+'<button type="button" class="hist-edit" data-delhist="'+s.id+'">Supprimer</button></details>';
    }).join("") + (seanceHistory.length > HIST_SHORT ? '<button type="button" class="linkbtn" id="histMore">'+(histAll ? "Voir moins" : "Tout voir ("+seanceHistory.length+")")+'</button>' : "");
    const more = document.getElementById("histMore"); if(more) more.addEventListener("click", ()=>{ histAll = !histAll; renderSeanceHistory(); });
    el.querySelectorAll("details[data-hid]").forEach(x=>x.addEventListener("toggle", ()=>{ if(x.open) histOpen.add(x.dataset.hid); else histOpen.delete(x.dataset.hid); }));
    el.querySelectorAll("[data-hedit]").forEach(b=>b.addEventListener("click", ()=>{ histNoteEdit = b.dataset.hedit; const s = seanceHistory.find(x=>x.id===histNoteEdit); histFeelDraft = s ? (s.feel||null) : null; renderSeanceHistory(); }));
    el.querySelectorAll("[data-hcancel]").forEach(b=>b.addEventListener("click", ()=>{ histNoteEdit = null; renderSeanceHistory(); }));
    el.querySelectorAll("[data-hnote]").forEach(growText);
    el.querySelectorAll("[data-hfeel]").forEach(row=>{ const draw = ()=>renderFeelRow(row, histFeelDraft, v=>{ histFeelDraft = v; draw(); }); draw(); });
    el.querySelectorAll("[data-hsave]").forEach(b=>b.addEventListener("click", ()=>{
      const s = seanceHistory.find(x=>x.id===b.dataset.hsave); if(!s) return;
      const ta = el.querySelector('[data-hnote="'+s.id+'"]');
      s.note = (ta ? ta.value : "").trim().slice(0,1000); s.feel = histFeelDraft || null;
      histNoteEdit = null;
      try{ saveSeance(s); }catch(e){}
      renderSeanceHistory();
    }));
    el.querySelectorAll("[data-delhist]").forEach(btn=>btn.addEventListener("click", ()=>deleteSeance(btn.dataset.delhist)));
  }catch(err){
    el.innerHTML = '<div class="empty">Historique temporairement indisponible — réessaie plus tard.</div>';
  }
}

/* ---- Analyse de progression (règles : charge, reps, volume, tendance sur les dernières séances) ---- */
function exerciseHistory(name){
  // du plus récent au plus ancien ; pour chaque passage : meilleure série (poids max, reps associées) + volume total
  return seanceHistory
    .map(s=>({ date: s.startedAt, ex: (s.exercises||[]).find(e=>e.name===name) }))
    .filter(x=>x.ex && x.ex.sets && x.ex.sets.some(st=>st.weight>0 && st.reps>0))
    .map(x=>{
      const validSets = x.ex.sets.filter(st=>st.weight>0 && st.reps>0);
      const best = validSets.reduce((m,st)=> st.weight>m.weight || (st.weight===m.weight && st.reps>m.reps) ? st : m, validSets[0]);
      const volume = validSets.reduce((s,st)=>s+st.weight*st.reps,0);
      return { date:x.date, weight:best.weight, reps:best.reps, volume, setsCount:validSets.length };
    });
}
function analyzeExercise(name, target){
  const hist = exerciseHistory(name);
  if(hist.length===0) return null;
  const [last, prev] = hist;
  let trend = "new", note = "Première fois enregistrée — bonne base de départ.";
  let suggestion = "";
  const [lowR] = (target||"8-12").split("-").map(n=>parseInt(n)||0);
  if(prev){
    if(last.weight > prev.weight){
      trend="up"; note = "Charge en hausse : "+prev.weight+" → "+last.weight+" kg.";
    } else if(last.weight === prev.weight && last.reps > prev.reps){
      trend="up"; note = "Même charge, plus de reps ("+prev.reps+" → "+last.reps+").";
    } else if(last.weight === prev.weight && last.reps === prev.reps){
      const sameStreak = hist.filter((h,i)=>i>0 && h.weight===last.weight && h.reps===last.reps).length;
      if(sameStreak>=2){ trend="flat"; note = "Stagnation depuis "+(sameStreak+1)+" séances à "+last.weight+"kg×"+last.reps+"."; }
      else { trend="flat"; note = "Charge stable : "+last.weight+" kg × "+last.reps+"."; }
    } else {
      trend="down"; note = "Baisse par rapport à la dernière fois ("+prev.weight+"kg×"+prev.reps+" → "+last.weight+"kg×"+last.reps+"). Fatigue ou récupération à surveiller.";
    }
  } else {
    note = "Une seule séance enregistrée : "+last.weight+" kg × "+last.reps+".";
  }
  // suggestion pour la prochaine séance
  const highR = parseInt((target||"8-12").split("-")[1]) || (lowR+4);
  if(last.reps >= highR){
    suggestion = "Haut de la fourchette atteint → vise +"+(last.weight>=20?2.5:1.25)+" kg la prochaine fois.";
  } else if(trend==="flat"){
    suggestion = "Reste à "+last.weight+" kg, essaie +1 rep sur chaque série avant d'augmenter la charge.";
  } else if(trend==="down"){
    suggestion = "Reviens à "+prev.weight+" kg et stabilise les reps avant de progresser.";
  } else {
    suggestion = "Continue à "+last.weight+" kg, vise "+(last.reps+1)+" reps la prochaine fois.";
  }
  return { trend, note, suggestion, last };
}
function renderProgressList(){
  const el = document.getElementById("progressList");
  try{
    const targets = allTemplateTargets();
    const names = new Map(); // name -> target, uniquement les exos réellement faits
    seanceHistory.forEach(s=>(s.exercises||[]).forEach(e=>{ if(e && e.name && !names.has(e.name)) names.set(e.name, targets.get(e.name)||null); }));
    const rows = [];
    names.forEach((target, name)=>{
      const a = analyzeExercise(name, target);
      if(a) rows.push({name, target, ...a});
    });
    if(!rows.length){ el.innerHTML = '<div class="empty">Fais quelques séances pour voir ta progression ici.</div>'; return; }
    rows.sort((a,b)=> (a.trend==="down"?0:a.trend==="flat"?1:a.trend==="up"?2:3) - (b.trend==="down"?0:b.trend==="flat"?1:b.trend==="up"?2:3));
    const tagLabel = {up:"En progrès", flat:"Stable", down:"En baisse", new:"Nouveau"};
    el.innerHTML = rows.map(r=>
      '<div class="prog-item"><div class="pi-name">'+escapeHtml(r.name)+'</div>'+
      '<div class="pi-line">'+escapeHtml(r.note)+'</div>'+
      '<div class="pi-line" style="margin-top:3px">'+escapeHtml(r.suggestion)+'</div>'+
      '<span class="prog-tag '+r.trend+'">'+tagLabel[r.trend]+'</span></div>'
    ).join("");
  }catch(err){
    el.innerHTML = '<div class="empty">Analyse indisponible pour le moment.</div>';
  }
}

/* ========== SUPPLEMENTS ========== */
/* Valeurs moyennes du marché par dose (grandes marques confondues : Optimum Nutrition, Myprotein, Prozis, Eafit...).
   Ce ne sont pas des chiffres de marque exacts — à ajuster selon l'étiquette du produit si besoin. */
const SUPP_TYPES = [
  { id:"none",   label:"Pas de calories (créatine, BCAA...)", grams:5,   kcal:0,   p:0,  c:0,  f:0 },
  { id:"classic",label:"Whey classique (concentrate)",        grams:30,  kcal:120, p:24, c:3,  f:1.5 },
  { id:"isolate",label:"Whey isolate",                        grams:30,  kcal:110, p:25, c:1.5,f:0.5 },
  { id:"clear",  label:"Clear whey (Myprotein, PhD, ON Gold Standard...)", grams:25,  kcal:90,  p:20, c:2,  f:0.2 },
  { id:"gainer", label:"Gainer / mass gainer",                 grams:150, kcal:570, p:30, c:97, f:5 },
  { id:"custom", label:"Autre / personnalisé",                 grams:0,   kcal:0,   p:0,  c:0,  f:0 }
];
let suppTypeSelected = "none";
let suppScan = null;   // produit scanné affiché dans la fenêtre
let suppUnit = "g";    // "g" ou "gelule"
let suppAverage = false; // valeurs moyennes d'un type, pas celles de la marque
let suppMiss = [];     // valeurs absentes de la fiche du produit scanné
let suppPer100 = null; // valeurs pour 100 g du produit scanné : la dose recalcule calories et macros
function selectSuppType(typeId){
  suppPer100 = null; if(!(suppScan && suppScan.unknown)) suppScan = null; showReport("sReport", null);
  suppTypeSelected = typeId;
  const t = SUPP_TYPES.find(x=>x.id===typeId);
  if(t && t.id!=="custom"){
    document.getElementById("sGrams").value = t.grams;
    document.getElementById("sKcal").value = t.kcal;
    document.getElementById("sProt").value = t.p;
    document.getElementById("sCarb").value = t.c;
    document.getElementById("sFat").value = t.f;
  }
  const hint = document.getElementById("sTypeHint");
  hint.style.display = "";
  hint.textContent = "Type : "+(t?t.label:"—")+" (modifiable ci-dessous)"+suppAverageNote(t && t.kcal);
}
/* classe chaque type par pertinence par rapport à ce qui est tapé, pour un menu qui "s'adapte" en direct */
function suppTypeScore(t, name){
  const n = name.toLowerCase();
  if(t.id==="clear" && /clear/.test(n)) return 3;
  if(t.id==="isolate" && /isolate|iso\b/.test(n)) return 3;
  if(t.id==="gainer" && /gainer|mass/.test(n)) return 3;
  if(t.id==="none" && /créatine|creatine|bcaa|eaa|pre-?workout|vitamin|om[ée]ga|magn[ée]sium|zma|zinc|m[ée]latonine|probiotique|[ée]lectrolyte/.test(n)) return 3;
  if(t.id==="classic" && /whey|prot[ée]in/.test(n)) return 2;
  return 0;
}
function suppTypeMatches(name){
  return SUPP_TYPES.map(t=>({t, s:suppTypeScore(t, name)})).sort((a,b)=>b.s-a.s).map(x=>x.t);
}
/* famille reconnue d'après le nom, ou null */
function suppTypeOf(name){ const t = suppTypeMatches(name)[0]; return suppTypeScore(t, name) ? t : null; }
/* Produits du commerce : valeurs approximatives par dose d'après les étiquettes courantes (à vérifier sur ton pot). */
const SUPP_PRODUCTS = [
  {n:"Optimum Nutrition Gold Standard 100% Whey", k:"whey on gold standard optimum", t:"classic", g:30, kcal:120, p:24, c:3, f:1.5},
  {n:"Myprotein Impact Whey Protein", k:"whey myprotein impact", t:"classic", g:25, kcal:103, p:21, c:1, f:1.9},
  {n:"Myprotein Impact Whey Isolate", k:"whey myprotein impact isolate iso", t:"isolate", g:25, kcal:93, p:22, c:0.6, f:0.1},
  {n:"Myprotein Clear Whey Isolate", k:"whey clear myprotein isolate", t:"clear", g:25, kcal:84, p:20, c:0.9, f:0.1},
  {n:"Prozis 100% Real Whey Protein", k:"whey prozis real", t:"classic", g:30, kcal:118, p:23, c:2.4, f:1.7},
  {n:"Prozis Zero Whey Isolate", k:"whey prozis zero isolate iso", t:"isolate", g:30, kcal:110, p:26, c:0.5, f:0.3},
  {n:"Eafit Pure Whey", k:"whey eafit pure", t:"classic", g:30, kcal:116, p:23, c:2.3, f:1.6},
  {n:"Eafit Pure Isolate", k:"whey eafit isolate iso", t:"isolate", g:30, kcal:110, p:26, c:0.8, f:0.3},
  {n:"Nutrimuscle Whey Native", k:"whey nutrimuscle native", t:"classic", g:30, kcal:113, p:24, c:1.5, f:1.2},
  {n:"Nutrimuscle Whey Isolate Native", k:"whey nutrimuscle native isolate iso", t:"isolate", g:30, kcal:108, p:26, c:0.6, f:0.3},
  {n:"Dymatize ISO100", k:"whey dymatize iso100 isolate iso", t:"isolate", g:30, kcal:110, p:25, c:1, f:0.5},
  {n:"Scitec 100% Whey Protein Professional", k:"whey scitec professional", t:"classic", g:30, kcal:118, p:22, c:3, f:2},
  {n:"BioTech USA Iso Whey Zero", k:"whey biotech iso zero isolate", t:"isolate", g:25, kcal:89, p:21, c:0.3, f:0.2},
  {n:"Bulk Pure Whey Protein", k:"whey bulk pure", t:"classic", g:30, kcal:121, p:24, c:1.4, f:2},
  {n:"Foodspring Whey Protein", k:"whey foodspring", t:"classic", g:30, kcal:114, p:24, c:1.4, f:1.3},
  {n:"PhD Diet Whey", k:"whey phd diet", t:"classic", g:25, kcal:92, p:17, c:3, f:1.5},
  {n:"Applied Nutrition Clear Whey", k:"whey clear applied", t:"clear", g:35, kcal:126, p:30, c:1, f:0.2},
  {n:"Whey classique (moyenne)", k:"whey concentrate classique generique proteine", t:"classic", g:30, kcal:120, p:24, c:3, f:1.5},
  {n:"Whey isolate (moyenne)", k:"whey isolate iso generique proteine", t:"isolate", g:30, kcal:110, p:25, c:1.5, f:0.5},
  {n:"Clear whey (moyenne)", k:"whey clear generique proteine", t:"clear", g:25, kcal:90, p:20, c:2, f:0.2},
  {n:"Optimum Nutrition Gold Standard Casein", k:"caseine casein on optimum proteine", t:"classic", g:34, kcal:120, p:24, c:3, f:1},
  {n:"Myprotein Slow-Release Casein", k:"caseine casein myprotein proteine", t:"classic", g:30, kcal:108, p:24, c:1, f:0.5},
  {n:"Protéine végétale (pois/riz, moyenne)", k:"vegan vegetale pois riz proteine", t:"classic", g:30, kcal:115, p:22, c:2, f:2},
  {n:"Myprotein Weight Gainer Blend", k:"gainer mass myprotein prise", t:"gainer", g:100, kcal:388, p:31, c:50, f:6},
  {n:"Optimum Nutrition Serious Mass (demi-dose)", k:"gainer mass serious on optimum", t:"gainer", g:167, kcal:625, p:25, c:126, f:2.5},
  {n:"Crème de riz (moyenne, poudre)", k:"creme riz cream rice glucides ", t:"custom", g:50, kcal:181, p:3.5, c:40, f:0.5},
  {n:"Crème de riz Myprotein (nature)", k:"creme riz cream rice glucides myprotein", t:"custom", g:50, kcal:180, p:3.5, c:39.5, f:0.4},
  {n:"Crème de riz Myprotein (aromatisée)", k:"creme riz cream rice glucides myprotein", t:"custom", g:50, kcal:188, p:3.2, c:41, f:0.5},
  {n:"Crème de riz Prozis", k:"creme riz cream rice glucides prozis", t:"custom", g:50, kcal:186, p:3.5, c:41, f:0.5},
  {n:"Crème de riz Eafit", k:"creme riz cream rice glucides eafit", t:"custom", g:50, kcal:183, p:3.6, c:40, f:0.5},
  {n:"Crème de riz Nutrimuscle (bio)", k:"creme riz cream rice glucides nutrimuscle", t:"custom", g:50, kcal:178, p:3.8, c:39, f:0.5},
  {n:"Crème de riz Bulk", k:"creme riz cream rice glucides bulk", t:"custom", g:50, kcal:182, p:3.6, c:40, f:0.5},
  {n:"Crème de riz Eric Favre", k:"creme riz cream rice glucides eric favre", t:"custom", g:50, kcal:182, p:3.5, c:40, f:0.5},
  {n:"Crème de riz Foodspring", k:"creme riz cream rice glucides foodspring", t:"custom", g:50, kcal:184, p:3.5, c:40.5, f:0.5},
  {n:"Créatine monohydrate", k:"creatine monohydrate creapure", t:"none", g:5, kcal:0, p:0, c:0, f:0},
  {n:"BCAA", k:"bcaa acides amines", t:"none", g:5, kcal:0, p:0, c:0, f:0},
  {n:"EAA", k:"eaa acides amines essentiels", t:"none", g:10, kcal:0, p:0, c:0, f:0},
  {n:"Pre-workout", k:"pre workout preworkout booster", t:"none", g:10, kcal:5, p:0, c:1, f:0},
  {n:"Oméga-3", k:"omega 3 huile poisson", t:"none", g:2, kcal:18, p:0, c:0, f:2},
  {n:"Vitamine B12", k:"b12 vitamine cobalamine vegan", t:"none", g:0, kcal:0, p:0, c:0, f:0},
  {n:"Oméga-3 végétal (algues)", k:"omega 3 algues vegan dha epa vegetal", t:"none", g:1, kcal:9, p:0, c:0, f:1},
  {n:"Multivitamines", k:"vitamine multivitamine", t:"none", g:1, kcal:0, p:0, c:0, f:0},
  {n:"Magnésium / ZMA", k:"magnesium zma zinc", t:"none", g:1, kcal:0, p:0, c:0, f:0}
];
function suppProductMatches(name){
  const words = normTxt(name).split(/[\s,]+/).filter(Boolean);
  if(!words.length) return [];
  return SUPP_PRODUCTS.filter(pr=>{ const hay = normTxt(pr.n+" "+pr.k); return words.every(w=>hay.includes(w)); });
}
/* produits déjà scannés (par ce compte ou par un autre) qui sont des compléments */
function scannedSuppMatches(name){
  const words = normTxt(name).split(/[\s,]+/).filter(Boolean), seen = new Set();
  if(!words.length) return [];
  return allFoods().filter(f=>{
    if(!f.barcode || seen.has(f.barcode) || !suppTypeOf(f.name)) return false;
    const hay = normTxt(f.name);
    if(!words.every(w=>hay.includes(w))) return false;
    seen.add(f.barcode); return true;
  }).slice(0, 6);
}
/* compléments de toutes les marques (Open Food Facts, produits/complements/), lus par petits fichiers comme les aliments */
const suppDb = makeProduits(
  chemin=>fetch("produits/complements/"+chemin).then(r=>{ if(!r.ok) throw new Error("HTTP "+r.status); return r.json(); }),
  ()=>{}, ()=>Promise.reject(new Error("base des compléments absente")));
let suppDbT = 0;
function baseSuppMatches(name, already){
  if(!foodQueryToks(name).length) return [];
  if(!suppDb.pret(name)){
    clearTimeout(suppDbT);
    suppDbT = setTimeout(()=>suppDb.preparer(name).then(()=>{ if(suppDb.pret(name) && document.activeElement===document.getElementById("sName")) renderSuppTypeSuggest(); }), 200);
  }
  const have = new Set(already.map(f=>normTxt(f.name)));
  return listHits(suppDb.liste(name), name, 12, f=>f.name).filter(f=>!have.has(normTxt(f.name)));
}
function selectSuppProduct(pr){
  suppPer100 = null; if(!(suppScan && suppScan.unknown)) suppScan = null; showReport("sReport", null);
  suppTypeSelected = pr.t;
  document.getElementById("sName").value = pr.n;
  document.getElementById("sGrams").value = pr.g;
  document.getElementById("sKcal").value = pr.kcal;
  document.getElementById("sProt").value = pr.p;
  document.getElementById("sCarb").value = pr.c;
  document.getElementById("sFat").value = pr.f;
  const hint = document.getElementById("sTypeHint");
  hint.style.display = "";
  hint.textContent = pr.n+" : valeurs approximatives pour "+pr.g+" g, vérifie ton étiquette."+suppAverageNote(pr.kcal);
}
document.getElementById("sReport").addEventListener("click", ()=>{
  if(suppUnit!=="gelule") document.getElementById("sMacros").open = true;
  reportShared("sReport", "sTypeHint", ()=>{
    const v = id=>parseFloat(document.getElementById(id).value), g = v("sGrams");
    if(suppUnit==="gelule" || !(g>0)) return null;
    const per100 = id=>Math.round((v(id)||0)*1000/g)/10;
    return { k:per100("sKcal"), p:per100("sProt"), c:per100("sCarb"), f:per100("sFat") };
  });
});
document.getElementById("fReport").addEventListener("click", ()=>reportShared("fReport", "fMatchHint", ()=>{
  const v = id=>parseFloat(document.getElementById(id).value);
  return { k:v("fKcal100"), p:v("fProt100"), c:v("fCarb100"), f:v("fFat100") };
}));
/* gélules : pas de grammes ni de macros, la dose est un nombre de gélules */
function setSuppUnit(unit){
  suppUnit = unit==="gelule" ? "gelule" : "g";
  document.querySelectorAll("#sUnit [data-unit]").forEach(b=>{ const on = b.dataset.unit===suppUnit; b.classList.toggle("active", on); b.setAttribute("aria-pressed", on); });
  document.getElementById("sGramsU").textContent = suppUnit==="gelule" ? "gél." : "g";
  document.getElementById("sMacros").style.display = suppUnit==="gelule" ? "none" : "";
}
document.querySelectorAll("#sUnit [data-unit]").forEach(b=>b.addEventListener("click", ()=>{
  if(b.dataset.unit===suppUnit) return;
  document.getElementById("sGrams").value = ""; setSuppUnit(b.dataset.unit);
  if(suppPer100 && suppUnit==="g") fillSuppDose(suppMiss);
}));
/* produit inconnu : des valeurs moyennes ne sont pas celles de la marque, elles ne sont donc pas partagées */
function suppAverageNote(kcal){
  suppAverage = !!(suppScan && suppScan.unknown && kcal>0);
  return suppAverage ? " Ce sont des moyennes : recopie les macros de ton pot." : "";
}
/* complément absent des bases : saisi une fois ici, retrouvé par cette personne, puis par tous une fois confirmé */
function newScannedSupp(code, hit){
  suppPer100 = null; suppMiss = []; suppAverage = false; suppScan = { barcode:code, unknown:true };
  ["sGrams","sKcal","sProt","sCarb","sFat","sBrand"].forEach(id=>{ document.getElementById(id).value = ""; });
  document.getElementById("sBrandRow").style.display = "";
  const hint = document.getElementById("sTypeHint");
  hint.style.display = "";
  if(hit){ document.getElementById("sName").value = hit.name; document.getElementById("sBrand").value = hit.brand||""; }
  document.getElementById("sTypeSuggest").classList.remove("open");
  hint.textContent = (hit ? "Trouvé sur internet. Vérifie le nom et la marque, puis ajoute ta dose."
    : "Introuvable, même sur internet. Écris une fois son nom, sa marque et ta dose.");
  showReport("sReport", null);
}
function fillSuppDose(miss){
  const d = suppDose(suppPer100, parseFloat(document.getElementById("sGrams").value));
  [["sKcal","k"],["sProt","p"],["sCarb","c"],["sFat","f"]].forEach(([id,x])=>{ document.getElementById(id).value = (miss||[]).includes(x) ? "" : d[x]; });
}
function useScannedSupp(food, fromList){
  const type = suppTypeOf(food.name), s = suppFromLabel(food, type), pills = food.unit==="gelule";
  if(pills){ s.grams = food.serving||0; s.doseFrom = s.grams ? "label" : null; }
  suppTypeSelected = type ? type.id : "custom"; suppAverage = false;
  document.getElementById("sBrandRow").style.display = "none";
  showReport("sReport", food);
  setSuppUnit(food.unit);
  document.getElementById("sName").value = s.name;
  document.getElementById("sTypeSuggest").classList.remove("open");
  document.getElementById("sGrams").value = s.grams || "";
  suppPer100 = s.per100; suppScan = food.barcode ? food : null;
  suppMiss = s.miss;
  fillSuppDose(suppMiss);
  document.getElementById("sMacros").open = true;
  const msg = [s.miss.length===4 ? "✓ Produit trouvé, sans valeurs nutritionnelles sur Open Food Facts : recopie celles de ton pot s'il y en a."
    : (food.off ? "✓ Produit trouvé dans Open Food Facts." : fromList ? "✓ Produit déjà scanné." : "✓ Produit scanné.")+(pills ? "" : " Si tu changes la dose, les calories et macros suivent.")];
  if(s.doseFrom==="type") msg.push("Dose non indiquée : "+s.grams+" g par défaut, vérifie ton pot.");
  if(!s.doseFrom) msg.push("Dose non indiquée : regarde sur ton pot.");
  if(s.miss.length && s.miss.length<4) msg.push("Il manque des valeurs : complète avec ton pot.");
  if(food.perDose || s.perDose) msg.push("La fiche donnait les valeurs par dose au lieu de 100 g, j'ai corrigé : vérifie ton pot.");
  else if(!s.miss.length && macroIssue(Object.assign({ name:s.name }, s.per100))) msg.push("Les calories ne collent pas avec les macros : vérifie ton pot.");
  const hint = document.getElementById("sTypeHint");
  hint.style.display = "";
  hint.textContent = msg.join(" ");
}
document.getElementById("sGrams").addEventListener("input", ()=>{ if(suppPer100) fillSuppDose(suppMiss); });
// valeurs corrigées à la main : la dose ne les écrase plus
["sKcal","sProt","sCarb","sFat"].forEach(id=>document.getElementById(id).addEventListener("input", ()=>{ suppPer100 = null; suppAverage = false; }));
function renderSuppTypeSuggest(){
  const name = document.getElementById("sName").value;
  const box = document.getElementById("sTypeSuggest");
  if(!name.trim()){ box.innerHTML = ""; box.classList.remove("open"); return; }
  const prods = suppProductMatches(name), known = scannedSuppMatches(name), scans = known.concat(baseSuppMatches(name, known));
  if(prods.length || scans.length){
    // les fiches déjà connues, puis les produits types de l'appli, puis toutes les marques
    const row = (f,i)=>'<button type="button" data-suppscan="'+i+'">'+escapeHtml(f.name)+(f.miss && f.miss.length ? '' : '<span class="sg-k">'+fmt(f.k)+' kcal/100g</span>')+'</button>', rows = scans.map(row);
    box.innerHTML = rows.slice(0, known.length).join("")+prods.map((pr,i)=>'<button type="button" data-suppprod="'+i+'">'+escapeHtml(pr.n)+'<span class="sg-k">'+pr.g+' g · '+fmt(pr.kcal)+' kcal</span></button>').join("")+rows.slice(known.length).join("")+foodSrcNote(scans);
    box.classList.add("open");
    box.querySelectorAll("[data-suppscan]").forEach(btn=>btn.addEventListener("click", ()=>useScannedSupp(scans[Number(btn.dataset.suppscan)], true)));
    box.querySelectorAll("[data-suppprod]").forEach(btn=>btn.addEventListener("click", ()=>{ selectSuppProduct(prods[Number(btn.dataset.suppprod)]); box.classList.remove("open"); }));
    return;
  }
  const matches = suppTypeMatches(name);
  box.innerHTML = '<div class="sg-head">Aucun produit trouvé : choisis un type</div>'+
    matches.map((t,i)=>'<button type="button" data-suppsel="'+i+'">'+escapeHtml(t.label)+'</button>').join("");
  box.classList.add("open");
  box.querySelectorAll("[data-suppsel]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      selectSuppType(matches[Number(btn.dataset.suppsel)].id);
      box.classList.remove("open");
    });
  });
}
document.getElementById("sName").addEventListener("input", renderSuppTypeSuggest);
document.getElementById("sName").addEventListener("focus", renderSuppTypeSuggest);
document.addEventListener("click", e=>{
  if(!e.target.closest("#sTypeSuggest") && e.target.id!=="sName"){
    document.getElementById("sTypeSuggest").classList.remove("open");
  }
});
document.getElementById("btnAddSupp").addEventListener("click", ()=>{
  document.getElementById("sName").value = "";
  document.getElementById("sGrams").value = "";
  document.getElementById("sKcal").value = "";
  document.getElementById("sProt").value = "";
  document.getElementById("sCarb").value = "";
  document.getElementById("sFat").value = "";
  document.getElementById("sTime1").value = "08:00";
  document.getElementById("sTime2").value = "";
  document.getElementById("sTime3").value = "";
  document.getElementById("sTypeHint").style.display = "none";
  document.getElementById("sTypeSuggest").classList.remove("open");
  document.getElementById("sMacros").open = false;
  suppTypeSelected = "none"; suppPer100 = null; suppScan = null; suppAverage = false;
  document.getElementById("sBrandRow").style.display = "none"; oddOnce = ""; showReport("sReport", null);
  setSuppUnit("g");
  openSheet("sheetSupp");
  setTimeout(()=>document.getElementById("sName").focus(), 100);
});
document.getElementById("btnSaveSupp").addEventListener("click", ()=>{
  const val = id=>parseFloat(document.getElementById(id).value);
  let name = document.getElementById("sName").value.trim();
  if(!name) return;
  const brand = suppScan && suppScan.unknown ? document.getElementById("sBrand").value.trim() : "";
  if(brand && !normTxt(name).includes(normTxt(brand))) name += " – "+brand;
  const times = [document.getElementById("sTime1").value, document.getElementById("sTime2").value, document.getElementById("sTime3").value]
    .filter(Boolean).sort();
  const pills = suppUnit==="gelule", n = val("sGrams")>0 ? val("sGrams") : 0, macro = id=>pills ? 0 : val(id)||0;
  const supp = {
    id:"sup"+Date.now(), name,
    dose: !n ? "" : pills ? n+(n>1 ? " gélules" : " gélule") : n+" g",
    grams: pills ? 0 : n,
    kcal: macro("sKcal"), protein: macro("sProt"), carbs: macro("sCarb"), fat: macro("sFat"),
    times: times.length?times:["08:00"]
  };
  if(suppScan && suppScan.barcode){
    const empty = ["sKcal","sProt","sCarb","sFat"].every(id=>!(val(id)>0)), type = suppTypeOf(name);
    // gélules, créatine, vitamines : pas de calories, c'est normal ; ailleurs il faut les valeurs du pot
    const none = pills || (empty && type && type.id==="none");
    const per100 = id=>none ? 0 : Math.round(val(id)*1000/n)/10;
    const vals = { k:per100("sKcal"), p:per100("sProt"), c:per100("sCarb"), f:per100("sFat") };
    if(!none && n>0 && suppScan.unknown && refuseOdd(name, vals, "sTypeHint")) return;
    if(none || n>0) try{ saveTypedScan(Object.assign({}, suppScan, { serving:n || suppScan.serving, unit:pills ? "gelule" : undefined }), name, vals, suppAverage); }catch(e){}
  }
  suppScan = null;
  supplements.push(supp);
  saveSupplement(supp);
  closeSheet("sheetSupp");
  renderSupplements();
});
function renderB12Tip(){
  let tip = document.getElementById("b12Tip");
  const list = document.getElementById("suppListToday");
  const show = userDiet()==="vegan" && !supplements.some(x=>/b\s?12/i.test(x.name||""));
  if(!show){ if(tip) tip.remove(); return; }
  if(!tip){ tip = document.createElement("div"); tip.id = "b12Tip"; tip.className = "b12-tip"; list.insertAdjacentElement("beforebegin", tip); }
  tip.innerHTML = '<div>En vegan, la vitamine B12 se prend en complément. Ajoute-la ici pour avoir un rappel chaque matin.</div>'+
    '<button type="button" class="btn btn-sm btn-white" id="btnAddB12">+ Ajouter la B12</button>';
  document.getElementById("btnAddB12").addEventListener("click", ()=>{
    const supp = { id:"sup"+Date.now(), name:"Vitamine B12", dose:"1 prise", grams:0, kcal:0, protein:0, carbs:0, fat:0, times:["08:00"] };
    supplements.push(supp); saveSupplement(supp); renderSupplements();
  });
}
function renderSupplements(){
  try{ renderB12Tip(); }catch(e){}
  const el = document.getElementById("suppListToday");
  if(!supplements.length){ el.innerHTML = '<div class="empty">Aucun complément enregistré.</div>'; return; }
  el.innerHTML = supplements.map(s=>{
    const taken = suppTakenToday[s.id]||[];
    const allDone = taken.length >= s.times.length;
    const next = s.times[taken.length];
    const isDue = LOGKEY===DKEY && next && next <= nowTime();
    const when = allDone ? "pris" : s.times.length>1 ? taken.length+"/"+s.times.length+" · prévu "+next : "prévu "+next;
    return '<div class="supp-card"><button type="button" class="supp-check '+(allDone?"done":isDue?"due":"")+'" data-toggle="'+s.id+'" aria-pressed="'+allDone+'" aria-label="'+escapeHtml(s.name)+'">'+(allDone?"✓":"")+'</button>'+
      '<div class="supp-main"><div class="sn">'+escapeHtml(s.name)+'</div><div class="sd">'+[s.dose ? escapeHtml(s.dose) : "", s.kcal>0 ? Math.round(s.kcal)+" kcal" : "", when].filter(Boolean).join(" · ")+'</div></div>'+
      '<button type="button" class="mi-del" data-suppdel="'+s.id+'" aria-label="Supprimer">✕</button></div>';
  }).join("");
  el.querySelectorAll("[data-toggle]").forEach(btn=>btn.addEventListener("click", ()=>toggleSuppTaken(btn.dataset.toggle)));
  el.querySelectorAll("[data-suppdel]").forEach(btn=>btn.addEventListener("click", ()=>{
    const id = btn.dataset.suppdel;
    const idx = supplements.findIndex(s=>s.id===id);
    if(idx<0) return;
    const removed = supplements[idx];
    supplements.splice(idx,1);
    deleteSupplement(id);
    renderSupplements();
    renderTodayReminders();
    showUndoToast("Complément supprimé", ()=>{
      supplements.splice(idx,0,removed);
      saveSupplement(removed);
      renderSupplements();
      renderTodayReminders();
    });
  }));
  renderTodayReminders();
}
function toggleSuppTaken(id){
  const s = supplements.find(x=>x.id===id);
  if(!s) return;
  const taken = suppTakenToday[id]||[];
  if(taken.length < s.times.length){
    // on enregistre une prise
    taken.push(nowTime());
    suppTakenToday[id] = taken;
    saveSuppLog();
    if(s.kcal>0){
      const entry = {
        id:"e"+Date.now()+Math.random().toString(36).slice(2,7),
        name:s.name, time:nowTime(), grams:s.grams||0,
        kcal:s.kcal, protein:s.protein||0, carbs:s.carbs||0, fat:s.fat||0,
        fromSupplement:true, supplementId:s.id
      };
      todayLog.entries.push(entry);
      saveTodayLog();
      renderToday();
    }
  } else {
    // déjà complet pour aujourd'hui : un nouveau tap annule la dernière prise cochée par erreur
    taken.pop();
    suppTakenToday[id] = taken;
    saveSuppLog();
    if(s.kcal>0){
      const lastIdx = todayLog.entries.map(e=>e.supplementId).lastIndexOf(s.id);
      if(lastIdx>=0){
        todayLog.entries.splice(lastIdx,1);
        saveTodayLog();
        renderToday();
      }
    }
  }
  renderSupplements();
}

/* ========== PROFILE ========== */
/* Les objectifs se recalculent en direct (Mifflin-St Jeor) tant que l'utilisateur ne les a pas édités à la main. */
function setGenderToggle(g){
  document.getElementById("pGenderH").classList.toggle("active", g!=="femme");
  document.getElementById("pGenderF").classList.toggle("active", g==="femme");
}
function getGenderToggle(){ return document.getElementById("pGenderF").classList.contains("active") ? "femme" : "homme"; }
function setPhaseToggle(p){
  ["cut","maintien","bulk"].forEach(k=>{
    document.getElementById("pPhase_"+k).classList.toggle("active", k===(p||"cut"));
  });
}
function getPhaseToggle(){
  return ["cut","maintien","bulk"].find(k=>document.getElementById("pPhase_"+k).classList.contains("active")) || "cut";
}
function setFreqToggle(f){
  const v = Math.min(5, Math.max(2, parseInt(f)||4));
  document.querySelectorAll("#pFreqRow [data-freq]").forEach(b=>b.classList.toggle("active", Number(b.dataset.freq)===v));
}
function getFreqToggle(){ const b = document.querySelector("#pFreqRow [data-freq].active"); return b ? Number(b.dataset.freq) : 4; }
/* la fenêtre « Mes objectifs » ne change rien tant qu'on n'a pas enregistré */
let formAuto = true;
function setFormAuto(auto){
  formAuto = auto;
  document.getElementById("pBackAuto").hidden = auto;
  document.getElementById("pManual").open = !auto;
}
function renderGoalSum(){
  const v = id=>fmt(parseInt(document.getElementById(id).value)||0);
  document.getElementById("pSumK").textContent = v("pKcal");
  document.getElementById("pSumM").textContent = "P "+v("pProt")+" · G "+v("pCarb")+" · L "+v("pFat");
}
const DIET_HINT = {
  omni: "",
  vegetarien: "Le coach ne propose plus ni viande ni poisson. Le fer et les oméga-3 s'affichent sous tes macros du jour.",
  vegan: "Le coach ne propose que des repas végétaux, avec un peu plus de protéines (+10 %). Le fer et les oméga-3 s'affichent sous tes macros du jour, et la B12 peut s'ajouter dans tes compléments."
};
function setDietToggle(d){
  d = d==="vegan" || d==="vegetarien" ? d : "omni";
  ["omni","vegetarien","vegan"].forEach(k=>document.getElementById("pDiet_"+k).classList.toggle("active", k===d));
  const h = document.getElementById("dietHint"); h.textContent = DIET_HINT[d]; h.style.display = DIET_HINT[d] ? "" : "none";
}
function getDietToggle(){ return ["omni","vegetarien","vegan"].find(k=>document.getElementById("pDiet_"+k).classList.contains("active")) || "omni"; }
["omni","vegetarien","vegan"].forEach(k=>document.getElementById("pDiet_"+k).addEventListener("click", ()=>{ setDietToggle(k); refreshAutoGoals(); }));
function refreshAutoGoals(){
  if(!formAuto) return;
  const w = parseFloat(document.getElementById("pWeight").value)||profile.weight;
  const h = parseFloat(document.getElementById("pHeight").value)||profile.height;
  const a = parseFloat(document.getElementById("pAge").value)||profile.age;
  const g = computeGoals(w, h, a, getGenderToggle(), getPhaseToggle(), getFreqToggle(), getDietToggle());
  document.getElementById("pKcal").value = g.kcal;
  document.getElementById("pProt").value = g.prot;
  document.getElementById("pCarb").value = g.carb;
  document.getElementById("pFat").value = g.fat;
  renderGoalSum();
}
function fillProfileForm(){
  if(document.getElementById("sheetGoals").classList.contains("open")) return; // ne pas écraser une saisie en cours
  setGoalToggle(trainingGoal());
  setDietToggle(profile.diet);
  setGenderToggle(profile.gender);
  setPhaseToggle(profile.phase);
  setFreqToggle(profile.freq);
  document.getElementById("pWeight").value = profile.weight;
  document.getElementById("pHeight").value = profile.height;
  document.getElementById("pAge").value = profile.age;
  document.getElementById("pKcal").value = profile.kcalGoal;
  document.getElementById("pProt").value = profile.protGoal;
  document.getElementById("pCarb").value = profile.carbGoal;
  document.getElementById("pFat").value = profile.fatGoal;
  setFormAuto(profile.goalsAuto !== false);
  renderGoalSum();
}
["pWeight","pHeight","pAge"].forEach(id=>{
  document.getElementById(id).addEventListener("input", refreshAutoGoals);
});
document.getElementById("pGenderH").addEventListener("click", ()=>{ setGenderToggle("homme"); refreshAutoGoals(); });
document.getElementById("pGenderF").addEventListener("click", ()=>{ setGenderToggle("femme"); refreshAutoGoals(); });
document.querySelectorAll("#pFreqRow [data-freq]").forEach(b=>b.addEventListener("click", ()=>{ setFreqToggle(b.dataset.freq); refreshAutoGoals(); }));
["cut","maintien","bulk"].forEach(k=>{
  document.getElementById("pPhase_"+k).addEventListener("click", ()=>{ setPhaseToggle(k); refreshAutoGoals(); });
});
["pKcal","pProt","pCarb","pFat"].forEach(id=>{
  document.getElementById(id).addEventListener("input", ()=>{ setFormAuto(false); renderGoalSum(); });
});
document.getElementById("pBackAuto").addEventListener("click", ()=>{ setFormAuto(true); refreshAutoGoals(); });
document.getElementById("btnSaveProfile").addEventListener("click", ()=>{
  // sexe, fréquence et style changent le programme : on repart d'une liste propre
  if(profile.gender!==getGenderToggle() || profileFreq()!==getFreqToggle() || trainingGoal()!==getGoalToggle()){
    expandedPrograms.clear();
  }
  profile = Object.assign({}, profile, {
    gender: getGenderToggle(),
    phase: getPhaseToggle(),
    freq: getFreqToggle(),
    diet: getDietToggle(),
    trainingGoal: getGoalToggle(),
    theme: profile.theme,
    firstName: profile.firstName,
    programEdits: profile.programEdits || {},
    exerciseRenames: profile.exerciseRenames || {},
    goalsAuto: formAuto,
    weight: parseFloat(document.getElementById("pWeight").value)||profile.weight,
    height: parseFloat(document.getElementById("pHeight").value)||profile.height,
    age: parseInt(document.getElementById("pAge").value)||profile.age,
    kcalGoal: parseInt(document.getElementById("pKcal").value)||profile.kcalGoal,
    protGoal: parseInt(document.getElementById("pProt").value)||profile.protGoal,
    carbGoal: parseInt(document.getElementById("pCarb").value)||profile.carbGoal,
    fatGoal: parseInt(document.getElementById("pFat").value)||profile.fatGoal
  });
  saveProfile();
  closeSheet("sheetGoals");
  renderToday();
  renderProgramGrid();
  renderSupplements();
  renderProfileSummary();
});

/* ========== v99 : résumé du profil et fenêtres (objectifs, mesures, sport) ========== */
function renderProfileSummary(){
  const set = (id, v)=>{ const el = document.getElementById(id); if(el) el.textContent = v; };
  set("psKcal", fmt(profile.kcalGoal)); set("psP", fmt(profile.protGoal)+" g"); set("psC", fmt(profile.carbGoal)+" g"); set("psF", fmt(profile.fatGoal)+" g");
  set("psMode", profile.goalsAuto !== false ? "calculé pour toi" : "tes chiffres");
  set("psMeas", [profile.weight ? fmtW(profile.weight)+" kg" : "", profile.height ? profile.height+" cm" : "", profile.age ? profile.age+" ans" : ""].filter(Boolean).join(", "));
  set("psPhase", {cut:"Sèche", maintien:"Maintien", bulk:"Prise de masse"}[profile.phase||"cut"] || "");
  set("psTrain", (trainingGoal()==="force" ? "Force" : "Physique")+", "+profileFreq()+(profileFreq()>=5?"+":"")+" par semaine");
}
document.getElementById("btnOpenGoals").addEventListener("click", ()=>{ fillProfileForm(); openSheet("sheetGoals"); });
document.getElementById("btnSportOpen").addEventListener("click", ()=>openSheet("sheetSport"));
document.getElementById("spSave").addEventListener("click", ()=>{ setTimeout(()=>{ if(!document.getElementById("spMin").value) closeSheet("sheetSport"); }, 0); });
setTimeout(()=>{ try{ renderProfileSummary(); }catch(e){} }, 0);

/* ========== v100 : Paramètres en rubriques repliées ========== */
document.querySelectorAll("#sheetSettings .set-sec").forEach((sec,i)=>{
  const t = sec.querySelector(".set-title"); if(!t) return;
  const set = on=>{ sec.classList.toggle("closed", !on); t.setAttribute("aria-expanded", on ? "true" : "false"); };
  t.setAttribute("role","button"); t.tabIndex = 0; set(i===0);
  t.addEventListener("click", ()=>set(sec.classList.contains("closed")));
  t.addEventListener("keydown", e=>{ if(e.key==="Enter" || e.key===" "){ e.preventDefault(); t.click(); } });
});

/* ========== COURBES DE PROGRÈS ========== */
let pgTab = "w", pgEx = null, pgLogs = null, pgLogsAt = 0;
const PG = { W:320, H:150, L:34, R:10, T:12, B:22 };
const dshort = dk=>new Date(dk+"T12:00:00").toLocaleDateString(LOCALE(),{day:"numeric",month:"short"});
function pgAxis(min, max, fmtY){
  const { W, H, L, R, T, B } = PG; let out = "";
  for(let k=0;k<3;k++){
    const v = min + (max-min)*k/2, y = H-B - (H-B-T)*k/2;
    out += '<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y.toFixed(1)+'" y2="'+y.toFixed(1)+'" stroke="var(--line)" stroke-width="1"/>'+
      '<text x="'+(L-5)+'" y="'+(y+3).toFixed(1)+'" text-anchor="end">'+fmtY(v)+'</text>';
  }
  return out;
}
/* survol / appui : le point le plus proche s'affiche au-dessus du graphique */
function pgHover(svg, pts, read, def){
  const cross = svg.querySelector(".pg-cross"), mk = svg.querySelector(".pg-mk");
  const show = i=>{
    const p = pts[i]; if(!p) return;
    read.innerHTML = p.label;
    if(cross){ cross.setAttribute("x1", p.x); cross.setAttribute("x2", p.x); cross.style.opacity = 1; }
    if(mk){ mk.setAttribute("cx", p.x); mk.setAttribute("cy", p.y); mk.style.opacity = p.noMark ? 0 : 1; }
  };
  const move = ev=>{
    const b = svg.getBoundingClientRect(); const x = (ev.clientX - b.left) / b.width * PG.W;
    let best = 0; pts.forEach((p,i)=>{ if(Math.abs(p.x-x) < Math.abs(pts[best].x-x)) best = i; }); show(best);
  };
  svg.addEventListener("pointermove", move); svg.addEventListener("pointerdown", move);
  svg.addEventListener("pointerleave", ()=>{ read.innerHTML = def; if(cross) cross.style.opacity = 0; if(mk) mk.style.opacity = 0; });
  read.innerHTML = def;
}
async function renderProgress(){
  const body = document.getElementById("pgBody"); if(!body) return;
  document.querySelectorAll("#pgTabs [data-pg]").forEach(b=>b.classList.toggle("active", b.dataset.pg===pgTab));
  if(pgTab==="w") return pgWeight(body);
  if(pgTab==="l") return pgLifts(body);
  if(!pgLogs || Date.now()-pgLogsAt > 60000){
    body.innerHTML = '<div class="empty">Chargement…</div>';
    pgLogs = await withTimeout(getLogsRange(addDays(mondayOf(DKEY),-49), DKEY), 8000) || {}; pgLogsAt = Date.now();
  }
  pgWeekly(body, pgTab==="k" ? "kcal" : "protein");
}
document.getElementById("pgTabs").addEventListener("click", e=>{ const b = e.target.closest("[data-pg]"); if(b){ pgTab = b.dataset.pg; renderProgress(); } });
function pgWeight(body){
  const from90 = addDays(DKEY,-89);
  const keys = Object.keys(weights).filter(k=>k>=from90 && k<=DKEY).sort();
  const from = keys.length && keys[0] < addDays(DKEY,-13) ? keys[0] : addDays(DKEY,-13); // la courbe commence à la première pesée
  if(keys.length < 2){ body.innerHTML = '<div class="empty">Pèse-toi quelques matins : ta courbe des 3 derniers mois apparaîtra ici.</div>'; return; }
  const { W, H, L, R, T, B } = PG;
  const avg = keys.map(k=>{ const v = keys.filter(x=>x<=k && x>=addDays(k,-6)).map(x=>weights[x]); return v.reduce((a,b)=>a+b,0)/v.length; });
  const vals = keys.map(k=>weights[k]).concat(avg);
  let mn = Math.min(...vals), mx = Math.max(...vals); const padY = Math.max(0.3,(mx-mn)*0.12); mn -= padY; mx += padY;
  const t0 = new Date(from+"T12:00:00").getTime(), t1 = new Date(DKEY+"T12:00:00").getTime();
  const X = k=>L + (new Date(k+"T12:00:00").getTime()-t0)/(t1-t0)*(W-L-R), Y = v=>H-B - (v-mn)/(mx-mn)*(H-B-T);
  const pts = keys.map((k,i)=>({ x:+X(k).toFixed(1), y:+Y(avg[i]).toFixed(1), label:'<b>'+fmtW(weights[k])+' kg</b> · '+dshort(k)+' · moyenne 7 j '+fmtW(avg[i])+' kg' }));
  const first = avg[0], last = avg[avg.length-1], d30 = keys.filter(k=>k>=addDays(DKEY,-30));
  const ref30 = d30.length ? avg[keys.indexOf(d30[0])] : first;
  body.innerHTML = '<div class="pg-read" id="pgRead"></div>'+
    '<svg class="pg-svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Poids sur 3 mois">'+
    pgAxis(mn, mx, v=>fmtW(v))+
    '<text x="'+L+'" y="'+(H-6)+'">'+dshort(from)+'</text><text x="'+(W-R)+'" y="'+(H-6)+'" text-anchor="end">aujourd\'hui</text>'+
    keys.map(k=>'<circle cx="'+X(k).toFixed(1)+'" cy="'+Y(weights[k]).toFixed(1)+'" r="2.6" fill="var(--sub)" opacity=".45"/>').join("")+
    '<path d="'+pts.map((p,i)=>(i?"L":"M")+p.x+","+p.y).join("")+'" fill="none" stroke="var(--ember)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'+
    '<line class="pg-cross" y1="'+T+'" y2="'+(H-B)+'" stroke="var(--sub)" stroke-width="1" opacity="0"/>'+
    '<circle class="pg-mk" r="4.5" fill="var(--ember)" stroke="var(--bg2)" stroke-width="2" opacity="0"/>'+
    '<rect x="'+L+'" y="0" width="'+(W-L-R)+'" height="'+H+'" fill="transparent"/></svg>'+
    '<div class="pg-legend"><span><i class="dot"></i>pesées</span><span><i></i>moyenne sur 7 jours</span></div>'+
    '<div class="pg-sum">Sur 30 jours : <b>'+(last-ref30>=0?"+":"−")+fmtW(Math.abs(last-ref30))+' kg</b>'+(keys[0]<addDays(DKEY,-30) ? ' · depuis le '+dshort(keys[0])+' : <b>'+(last-first>=0?"+":"−")+fmtW(Math.abs(last-first))+' kg</b>' : '')+(profile.targetWeight?' · objectif '+fmtW(profile.targetWeight)+' kg':'')+'</div>';
  pgHover(body.querySelector("svg"), pts, document.getElementById("pgRead"), '<b>'+fmtW(last)+' kg</b> · moyenne 7 jours actuelle');
}
function pgWeekly(body, field){
  const { W, H, L, R, T, B } = PG;
  const goal = field==="kcal" ? profile.kcalGoal : profile.protGoal, unit = field==="kcal" ? " kcal" : " g";
  const m0 = mondayOf(DKEY), weeks = [];
  for(let i=7;i>=0;i--){
    const mon = addDays(m0,-7*i), sun = addDays(mon,6);
    const days = Object.keys(pgLogs).filter(k=>k>=mon && k<=sun && ((pgLogs[k]||{}).entries||[]).length);
    const v = days.length ? days.map(k=>pgLogs[k].entries.reduce((a,e)=>a+(e[field]||0),0)).reduce((a,b)=>a+b,0)/days.length : null;
    weeks.push({ mon, n:days.length, v, cur:i===0 });
  }
  if(!weeks.some(w=>w.v!=null)){ body.innerHTML = '<div class="empty">Note tes repas quelques jours : ta moyenne par semaine apparaîtra ici.</div>'; return; }
  const mx = Math.max(goal*1.15, ...weeks.map(w=>w.v||0)), mn = 0;
  const slot = (W-L-R)/weeks.length, bw = Math.min(22, slot-8);
  const Y = v=>H-B - (v-mn)/(mx-mn)*(H-B-T);
  const pts = [];
  let bars = "";
  weeks.forEach((w,i)=>{
    const cx = L + slot*i + slot/2;
    const lab = (w.cur?"Cette semaine":"Sem. du "+dshort(w.mon));
    if(w.v!=null){
      const y = Y(w.v), h = H-B-y, x = cx-bw/2, r = Math.min(4, h);
      bars += '<path d="M'+x.toFixed(1)+','+(H-B)+'V'+(y+r).toFixed(1)+'Q'+x.toFixed(1)+','+y.toFixed(1)+' '+(x+r).toFixed(1)+','+y.toFixed(1)+'H'+(x+bw-r).toFixed(1)+'Q'+(x+bw).toFixed(1)+','+y.toFixed(1)+' '+(x+bw).toFixed(1)+','+(y+r).toFixed(1)+'V'+(H-B)+'Z" fill="var(--ember)"'+(w.cur?' opacity=".55"':'')+'/>';
      pts.push({ x:+cx.toFixed(1), y:+y.toFixed(1), noMark:true, label:'<b>'+fmt(w.v)+unit+'/jour</b> · '+lab+' · '+w.n+' jour'+(w.n>1?'s':'')+' noté'+(w.n>1?'s':'')+' · objectif '+fmt(goal)+unit });
    } else pts.push({ x:+cx.toFixed(1), y:H-B, noMark:true, label:lab+' : rien de noté' });
    if(i%2===1 || w.cur) bars += '<text x="'+cx.toFixed(1)+'" y="'+(H-6)+'" text-anchor="middle">'+(w.cur?"cette sem.":dshort(w.mon))+'</text>';
  });
  const gy = Y(goal);
  const done = weeks.filter(w=>w.v!=null && !w.cur);
  const inTarget = done.filter(w=> field==="kcal" ? (w.v>=goal*0.9 && w.v<=goal*1.05) : w.v>=goal*0.9).length;
  body.innerHTML = '<div class="pg-read" id="pgRead"></div>'+
    '<svg class="pg-svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Moyenne par semaine">'+
    pgAxis(mn, mx, v=>field==="kcal" ? (v>=1000 ? (Math.round(v/100)/10).toLocaleString(LOCALE())+"k" : fmt(v)) : fmt(v))+bars+
    '<line x1="'+L+'" x2="'+(W-R)+'" y1="'+gy.toFixed(1)+'" y2="'+gy.toFixed(1)+'" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="4 4" opacity=".7"/>'+
    '<line class="pg-cross" y1="'+T+'" y2="'+(H-B)+'" stroke="var(--sub)" stroke-width="1" opacity="0"/>'+
    '<rect x="'+L+'" y="0" width="'+(W-L-R)+'" height="'+H+'" fill="transparent"/></svg>'+
    '<div class="pg-legend"><span><i class="bar"></i>moyenne par jour noté</span><span><i class="dash"></i>objectif ('+fmt(goal)+unit+')</span></div>'+
    '<div class="pg-sum">'+(done.length ? '<b>'+inTarget+' semaine'+(inTarget>1?'s':'')+' sur '+done.length+'</b> '+(field==="kcal" ? "dans l'objectif (−10 % à +5 %)." : "à au moins 90 % de l'objectif de protéines.") : "Première semaine en cours.")+'</div>';
  const cur = weeks[weeks.length-1];
  pgHover(body.querySelector("svg"), pts, document.getElementById("pgRead"), cur.v!=null ? '<b>'+fmt(cur.v)+unit+'/jour</b> · cette semaine ('+cur.n+' j)' : 'Touche une barre pour le détail');
}
function pgLifts(body){
  const count = {};
  seanceHistory.forEach(x=>(x.exercises||[]).forEach(e=>{ if(e && e.name && (e.sets||[]).some(st=>st.weight>0 && st.reps>0)) count[e.name] = (count[e.name]||0)+1; }));
  const top = Object.keys(count).sort((a,b)=>count[b]-count[a]).slice(0,6);
  if(!top.length){ body.innerHTML = '<div class="empty">Fais quelques séances avec les charges notées : la courbe de tes exercices principaux apparaîtra ici.</div>'; return; }
  if(!top.includes(pgEx)) pgEx = top[0];
  const hist = exerciseHistory(pgEx).slice().reverse().slice(-20);
  const { W, H, L, R, T, B } = PG;
  let chips = '<div class="pg-ex">'+top.map(n=>'<button type="button" class="chip'+(n===pgEx?' active':'')+'" data-pgex="'+escapeHtml(n)+'">'+escapeHtml(n)+'</button>').join("")+'</div>';
  if(hist.length < 2){
    body.innerHTML = chips+'<div class="empty">Une seule séance pour cet exercice : '+fmtW(hist[0].weight)+' kg × '+hist[0].reps+'. La courbe apparaît dès la deuxième.</div>';
  } else {
    let mn = Math.min(...hist.map(h=>h.weight)), mx = Math.max(...hist.map(h=>h.weight)); const pd = Math.max(2.5,(mx-mn)*0.15); mn = Math.max(0, mn-pd); mx += pd;
    const X = i=>L + i/(hist.length-1)*(W-L-R), Y = v=>H-B - (v-mn)/(mx-mn)*(H-B-T);
    const pts = hist.map((h,i)=>({ x:+X(i).toFixed(1), y:+Y(h.weight).toFixed(1), label:'<b>'+fmtW(h.weight)+' kg × '+h.reps+'</b> · '+dshort(String(h.date).slice(0,10))+' · '+h.setsCount+' série'+(h.setsCount>1?'s':'') }));
    const a = hist[0], z = hist[hist.length-1];
    body.innerHTML = chips+'<div class="pg-read" id="pgRead"></div>'+
      '<svg class="pg-svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Charge de '+escapeHtml(pgEx)+'">'+
      pgAxis(mn, mx, v=>fmtW(v))+
      '<text x="'+L+'" y="'+(H-6)+'">'+dshort(String(a.date).slice(0,10))+'</text><text x="'+(W-R)+'" y="'+(H-6)+'" text-anchor="end">'+dshort(String(z.date).slice(0,10))+'</text>'+
      '<path d="'+pts.map((p,i)=>(i?"L":"M")+p.x+","+p.y).join("")+'" fill="none" stroke="var(--ember)" stroke-width="2" stroke-linejoin="round"/>'+
      pts.map(p=>'<circle cx="'+p.x+'" cy="'+p.y+'" r="4" fill="var(--ember)" stroke="var(--bg2)" stroke-width="2"/>').join("")+
      '<line class="pg-cross" y1="'+T+'" y2="'+(H-B)+'" stroke="var(--sub)" stroke-width="1" opacity="0"/>'+
      '<circle class="pg-mk" r="6" fill="var(--ember)" stroke="var(--bg2)" stroke-width="2" opacity="0"/>'+
      '<rect x="'+L+'" y="0" width="'+(W-L-R)+'" height="'+H+'" fill="transparent"/></svg>'+
      '<div class="pg-sum">Meilleure série par séance (kg). Depuis le début : <b>'+(z.weight-a.weight>=0?"+":"−")+fmtW(Math.abs(z.weight-a.weight))+' kg</b> sur '+hist.length+' séances.</div>';
    pgHover(body.querySelector("svg"), pts, document.getElementById("pgRead"), '<b>'+fmtW(z.weight)+' kg × '+z.reps+'</b> · dernière séance');
  }
  body.querySelectorAll("[data-pgex]").forEach(b=>b.addEventListener("click", ()=>{ pgEx = b.dataset.pgex; pgLifts(body); }));
}

/* ========== AGENDA ========== */
let calYear, calMonth;
(function initCalDefaults(){ const t=new Date(); calYear=t.getFullYear(); calMonth=t.getMonth(); })();

function ymdStr(d){ return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }
function monthLabel(y,m){ return new Date(y,m,1).toLocaleDateString(LOCALE(),{month:"long",year:"numeric"}); }

let agendaStats = {}, agendaDetails = {}; // partagés entre loadAgenda/renderAgendaGrid/showDayDetail
async function loadAgenda(){
  try{ renderWeek(); }catch(e){}
  try{ renderProgress(); }catch(e){}
  document.getElementById("calTitle").textContent = monthLabel(calYear,calMonth);
  const first = new Date(calYear,calMonth,1);
  const last = new Date(calYear,calMonth+1,0);
  const firstStr = ymdStr(first), lastStr = ymdStr(last);
  const stats = {}, details = {};
  const dayOf = ds=>{ details[ds] = details[ds]||{entries:[], seances:[]}; return details[ds]; };
  try{
    const raw = localStorage.getItem(LS_KEY);
    if(raw){
      const d = JSON.parse(raw);
      if(d.logs) Object.keys(d.logs).forEach(ds=>{
        if(ds>=firstStr && ds<=lastStr){
          const entries = (d.logs[ds]&&d.logs[ds].entries)||[];
          stats[ds] = stats[ds]||{};
          stats[ds].kcal = entries.reduce((s,e)=>s+(e.kcal||0),0);
          stats[ds].hasLog = entries.length>0;
          dayOf(ds).entries = entries;
        }
      });
    }
  }catch(e){}
  seanceHistory.forEach(s=>{
    const ds = (s.startedAt||"").slice(0,10);
    if(ds>=firstStr && ds<=lastStr){
      stats[ds]=stats[ds]||{}; stats[ds].workout=true;
      dayOf(ds).seances.push(s);
    }
  });
  agendaStats = stats; agendaDetails = details;
  renderAgendaGrid();

  if(db && userId){
    try{
      const qs = await db.collection("data/users/"+userId+"/lists/food-log").where("date",">=",firstStr).where("date","<=",lastStr).get();
      qs.docs.forEach(doc=>{
        const data = doc.data() || {};
        const entries = data.entries||[];
        const ds = data.date;
        if(!ds) return;
        stats[ds] = stats[ds]||{};
        stats[ds].kcal = entries.reduce((s,e)=>s+(e.kcal||0),0);
        stats[ds].hasLog = entries.length>0;
        dayOf(ds).entries = entries; // le cloud prime sur le cache local
      });
      agendaStats = stats; agendaDetails = details;
      renderAgendaGrid();
      if(openDay && document.getElementById("sheetDay").classList.contains("open")) showDayDetail(openDay);
    }catch(e){}
  }
}

function renderAgendaGrid(){
  const stats = agendaStats;
  const todayStr = todayKey();
  const first = new Date(calYear,calMonth,1);
  const daysInMonth = new Date(calYear,calMonth+1,0).getDate();
  const leading = (first.getDay()+6)%7;
  const totalCells = Math.ceil((leading+daysInMonth)/7)*7;
  let html = "";
  let hitDays=0, loggedDays=0, workoutDays=0;
  for(let i=0;i<totalCells;i++){
    const dayNum = i - leading + 1;
    if(dayNum<1 || dayNum>daysInMonth){ html += '<div class="cal-cell cal-blank"></div>'; continue; }
    const ds = calYear+"-"+String(calMonth+1).padStart(2,"0")+"-"+String(dayNum).padStart(2,"0");
    const st = stats[ds] || {};
    const isFuture = ds > todayStr;
    let cls = "cal-cell";
    if(ds===todayStr) cls += " cal-today";
    if(isFuture){
      cls += " cal-future";
    } else if(st.hasLog){
      loggedDays++;
      const goal = goalsFor(ds).kcal;
      const within = st.kcal <= goal*1.08 && st.kcal >= goal*0.80;
      if(within){ cls += " cal-hit"; hitDays++; } else { cls += " cal-off"; }
    }
    if(st.workout) workoutDays++;
    html += '<div class="'+cls+'" data-day="'+ds+'">'+dayNum+(st.workout?'<span class="cal-dot"></span>':'')+'</div>';
  }
  document.getElementById("calGrid").innerHTML = html;
  document.getElementById("calHitDays").textContent = hitDays;
  document.getElementById("calOffDays").textContent = loggedDays - hitDays;
  document.getElementById("calWorkouts").textContent = workoutDays;
  document.getElementById("calGrid").querySelectorAll("[data-day]").forEach(cell=>{
    cell.addEventListener("click", ()=>showDayDetail(cell.dataset.day));
  });
}

let openDay = null;
function dayLabel(ds){ return new Date(ds+"T12:00:00").toLocaleDateString(LOCALE(),{weekday:"long",day:"numeric",month:"long"}); }
function renderDayEditBar(){
  const bar = document.getElementById("dayEditBar"); if(!bar) return;
  document.body.classList.toggle("day-edit", LOGKEY!==DKEY);
  // pas et cardio : dans Séances ; quand on corrige un jour passé, la carte suit sur l'écran de ce jour
  const act = document.getElementById("activityCard");
  if(LOGKEY!==DKEY) document.getElementById("supplReminderCard").after(act); else document.getElementById("sesHistCard").before(act);
  if(LOGKEY===DKEY){ bar.style.display = "none"; bar.innerHTML = ""; return; }
  bar.style.display = "";
  bar.innerHTML = '<span>Tu modifies le <b>'+escapeHtml(dayLabel(LOGKEY))+'</b> : ajoute, change ou supprime tes repas comme d\'habitude.</span><button type="button" class="btn btn-primary btn-sm" id="dayEditDone">Terminé</button>';
  document.getElementById("dayEditDone").addEventListener("click", exitDayEdit);
}
async function loadDayLog(ds){
  let log = null, supp = {};
  try{ const d = JSON.parse(localStorage.getItem(LS_KEY)||"{}"); if(d.logs && d.logs[ds]) log = d.logs[ds]; if(d.suppLog && d.suppLog[ds]) supp = d.suppLog[ds]; }catch(e){}
  if(db && userId){
    try{ const snap = await withTimeout(db.doc("data/users/"+userId+"/lists/food-log/"+ds).get(), 5000); if(snap && snap.exists) log = JSON.parse(JSON.stringify(snap.data())); }catch(e){}
    try{ const snap = await withTimeout(db.doc("data/users/"+userId+"/lists/supplement-log/"+ds).get(), 4000); if(snap && snap.exists && snap.data().taken) supp = JSON.parse(JSON.stringify(snap.data().taken)); }catch(e){}
  }
  return { log: Object.assign({ entries: [], steps: 0, cardio: [] }, log||{}), supp };
}
async function enterDayEdit(ds){
  if(!ds || ds > DKEY) return;
  if(ds===DKEY){ if(LOGKEY!==DKEY) await exitDayEdit(); closeSheet("sheetDay"); showView("today"); return; }
  saveLocal(); // le jour affiché est enregistré avant de changer
  const r = await loadDayLog(ds);
  LOGKEY = ds; todayLog = r.log; suppTakenToday = r.supp;
  closeSheet("sheetDay");
  showView("today");
  try{ renderToday(); renderCoachCard(); renderSupplements(); }catch(e){}
  window.scrollTo(0,0);
}
async function exitDayEdit(){
  if(LOGKEY===DKEY) return;
  saveLocal();
  const back = LOGKEY;
  const r = await loadDayLog(DKEY);
  LOGKEY = DKEY; todayLog = r.log; suppTakenToday = r.supp;
  try{ renderToday(); renderCoachCard(); renderSupplements(); }catch(e){}
  // retour à l'agenda, sur le jour modifié
  try{ showView("agenda"); const d = new Date(back+"T12:00:00"); calYear = d.getFullYear(); calMonth = d.getMonth(); await loadAgenda(); showDayDetail(back); }catch(e){}
}
/* modifier une séance déjà enregistrée : elle s'ouvre dans l'écran de séance, et « Terminer » remplace l'ancienne */
function editPastSeance(id){
  const old = seanceHistory.find(x=>x.id===id); if(!old) return;
  const go = ()=>{
    activeSeance = JSON.parse(JSON.stringify(old));
    activeSeance.editOf = old.id;
    (activeSeance.exercises||[]).forEach(e=>{ if(!Array.isArray(e.sets) || !e.sets.length) e.sets = [{weight:0, reps:0}]; });
    closeSheet("sheetDay");
    renderSeance(); showView("seances"); window.scrollTo(0,0);
  };
  if(activeSeance && !activeSeance.editOf) askConfirm("Une séance est en cours. L'abandonner pour modifier celle-ci ?", go, "Abandonner et modifier"); else go();
}
/* ajouter une séance oubliée sur un jour passé */
function addPastSeance(ds, tplId){
  startTemplate(tplId, ds);
}
function showDayDetail(ds){
  openDay = ds;
  const det = agendaDetails[ds] || {entries:[], seances:[]};
  const d = new Date(ds+"T00:00:00");
  document.getElementById("dayTitle").textContent = d.toLocaleDateString(LOCALE(),{weekday:"long",day:"numeric",month:"long"});
  const goal = goalsFor(ds).kcal;
  const entries = (det.entries||[]).slice().sort((a,b)=>String(a.time||"").localeCompare(String(b.time||"")));
  const T0 = dayTotals(entries), tot = { k:T0.kcal, p:T0.protein, c:T0.carbs, f:T0.fat };
  let html = "";
  if(entries.length){
    const diff = Math.round(tot.k - goal);
    const ok = tot.k <= goal*1.08 && tot.k >= goal*0.80;
    html += '<div class="card" style="margin:0 0 12px"><div style="display:flex;justify-content:space-between;align-items:baseline">'+
      '<span class="day-kcal">'+fmt(tot.k)+' <span style="font-size:13px;font-weight:500;color:var(--sub)">/ '+fmt(goal)+' kcal</span></span>'+
      '<span class="badge '+(ok?"ok":"")+'">'+(ok?"✓ objectif":(diff>0?"+"+fmt(diff):fmt(diff))+" kcal")+'</span></div>'+
      '<div class="day-bar"><i style="width:'+clamp(tot.k/goal*100,0,100)+'%"></i></div>'+
      '<div class="dm-sub">Protéines '+fmt(tot.p)+'g · Glucides '+fmt(tot.c)+'g · Lipides '+fmt(tot.f)+'g · Fibres '+fmt(dayFiber(entries, entryFiber).sum)+'/'+FIBER_GOAL+'g</div>'+
      (dayFiber(entries, entryFiber).na ? '<div class="fib-na" data-notr>'+fiberNaNote(dayFiber(entries, entryFiber).na)+'</div>' : '')+'</div>';
    let cum = 0;
    html += '<h3 style="font-size:14px;margin:4px 0 4px">Ce que j\'ai mangé</h3><div class="card" style="margin:0 0 12px;padding-top:4px;padding-bottom:4px">'+
      entries.map(e=>{
        cum += (e.kcal||0);
        return '<div class="day-meal"><div><div data-notr>'+escapeHtml(foodLabel(e.name||"?"))+(e.grams?' <span class="dm-sub">'+fmt(e.grams)+'g</span>':'')+'</div>'+
          '<div class="dm-sub">'+(function(){ const m = MEALS.find(x=>x.id===mealOf(e)); return m ? m.label+' · ' : (e.fromSupplement?'Complément · ':''); })()+(e.time?escapeHtml(e.time)+' · ':'')+'P '+fmt(e.protein||0)+' · G '+fmt(e.carbs||0)+' · L '+fmt(e.fat||0)+(e.fromSupplement?'':' · <span data-notr>'+fiberTxt(e)+'</span>')+'</div></div>'+
          '<div class="dm-k"><b>'+fmt(e.kcal||0)+' kcal</b><div class="dm-sub">cumul '+fmt(cum)+'</div></div></div>';
      }).join("")+'</div>';
  } else {
    html += '<div class="card" style="margin:0 0 12px"><div class="empty" style="padding:4px 0">Aucun repas enregistré ce jour-là.</div></div>';
  }
  html += '<h3 style="font-size:14px;margin:4px 0 4px">Séance</h3>';
  if(det.seances.length){
    html += det.seances.map(s=>{
      const exs = (s.exercises||[]);
      const extra = (s.type==="sport" ? '<div class="dm-sub">'+fmt(s.min||0)+' min · '+fmt(s.kcal||0)+' kcal</div>' : '')+(s.note ? '<div class="hist-note" data-notr>'+escapeHtml(s.note)+'</div>' : '');
      return '<div class="card" style="margin:0 0 12px;padding-top:8px;padding-bottom:4px"><div style="display:flex;align-items:center;gap:8px"><b style="flex:1">'+escapeHtml(s.title||"Séance")+'</b>'+(s.feel?' <span class="hist-feel">'+feelEmoji(s.feel)+'</span>':'')+(s.type!=="sport"?'<button type="button" class="btn btn-ghost btn-sm" data-day-edit-ses="'+escapeHtml(s.id)+'">Modifier</button>':'')+'</div>'+extra+
        exs.map(ex=>{
          const sets = (ex.sets||[]).filter(st=>st.weight>0||st.reps>0);
          const done = ex.done || sets.length>0;
          return '<div class="day-ex"><div><i class="dx '+(done?"on":"")+'"></i>'+escapeHtml(ex.name||"?")+'</div>'+
            '<div class="dm-sub">'+(sets.length ? sets.length+' série'+(sets.length>1?'s':'')+' · '+sets.map(st=>fmtKg(st.weight||0)+'kg×'+(st.reps||0)).join(' · ') : (done?'fait (pas de charge notée)':'non fait'))+'</div></div>';
        }).join("")+'</div>';
    }).join("");
  } else {
    html += '<div class="card" style="margin:0 0 12px"><div class="empty" style="padding:4px 0">Pas de séance ce jour-là.</div></div>';
  }
  if(ds <= DKEY){
    const tpls = getTemplates();
    const editBtn = '<div class="day-actions"><button type="button" class="btn btn-primary btn-sm" id="dayEditMeals">'+(entries.length?'Modifier les repas de ce jour':'Ajouter des repas à ce jour')+'</button></div>';
    html = editBtn + html;
    html += '<div class="day-actions"><button type="button" class="btn btn-ghost btn-sm" id="dayAddSeance">+ Ajouter une séance '+(ds===DKEY?'aujourd\'hui':'ce jour-là')+'</button></div><div class="day-tpl-row" id="dayTplRow" style="display:none">'+
      tpls.map(t=>'<button type="button" class="chip" data-day-tpl="'+t.id+'">Séance '+t.num+' · '+escapeHtml(t.title)+'</button>').join("")+'</div>';
  }
  document.getElementById("dayBody").innerHTML = html;
  const em = document.getElementById("dayEditMeals"); if(em) em.addEventListener("click", ()=>enterDayEdit(ds));
  const as = document.getElementById("dayAddSeance"); if(as) as.addEventListener("click", ()=>{ const r = document.getElementById("dayTplRow"); r.style.display = r.style.display==="none" ? "" : "none"; });
  document.querySelectorAll("#dayBody [data-day-tpl]").forEach(b=>b.addEventListener("click", ()=>addPastSeance(ds, b.dataset.dayTpl)));
  document.querySelectorAll("#dayBody [data-day-edit-ses]").forEach(b=>b.addEventListener("click", ()=>editPastSeance(b.dataset.dayEditSes)));
  openSheet("sheetDay");
}

document.getElementById("calPrev").addEventListener("click", ()=>{
  calMonth--; if(calMonth<0){ calMonth=11; calYear--; }
  openDay = null;
  loadAgenda();
});
document.getElementById("calNext").addEventListener("click", ()=>{
  calMonth++; if(calMonth>11){ calMonth=0; calYear++; }
  openDay = null;
  loadAgenda();
});

/* ========== DATE DISPLAY ========== */
document.getElementById("topDate").textContent = new Date().toLocaleDateString(LOCALE(),{weekday:"long",day:"numeric",month:"long"});
{ const dd = document.getElementById("dayDate"); if(dd){ const t = new Date().toLocaleDateString(LOCALE(),{weekday:"long",day:"numeric",month:"long"}); dd.textContent = t.charAt(0).toUpperCase()+t.slice(1); } }

/* ========== PERSISTENCE ========== */
const LS_KEY = "fitcalc_" + (window.__fcUid || "local");
let hadLocalProfile = false;
function needsOnboarding(){ return !hadLocalProfile && !profile.onboarded; }
function loadLocal(){
  try{
    const raw = localStorage.getItem(LS_KEY);
    if(!raw) return;
    const d = JSON.parse(raw);
    if(d.profile){ profile = Object.assign(profile, d.profile); hadLocalProfile = true; }
    if(d.logs && d.logs[DKEY]) todayLog = Object.assign({ entries: [], steps: 0, cardio: [] }, d.logs[DKEY]);
    if(d.supplements) supplements = d.supplements;
    if(d.suppLog && d.suppLog[DKEY]) suppTakenToday = d.suppLog[DKEY];
    if(d.seanceHistory) seanceHistory = d.seanceHistory;
    if(d.customFoods) customFoods = d.customFoods;
    if(d.deletedSeanceIds) deletedSeanceIds = d.deletedSeanceIds;
    if(d.deletedSuppIds) deletedSuppIds = d.deletedSuppIds;
    if(d.weights) weights = d.weights;
    if(d.activeSeance && d.activeSeance.startedAt && (Date.now()-new Date(d.activeSeance.startedAt).getTime()) < 12*3600*1000) activeSeance = d.activeSeance;
  }catch(e){}
}
function saveLocal(){
  try{
    const raw = localStorage.getItem(LS_KEY);
    const d = raw ? JSON.parse(raw) : {};
    d.profile = profile;
    d.logs = d.logs || {}; d.logs[LOGKEY] = todayLog;
    d.supplements = supplements;
    d.suppLog = d.suppLog || {}; d.suppLog[LOGKEY] = suppTakenToday;
    d.seanceHistory = seanceHistory;
    d.deletedSeanceIds = deletedSeanceIds;
    d.deletedSuppIds = deletedSuppIds;
    d.weights = weights;
    if(activeSeance) d.activeSeance = activeSeance; else delete d.activeSeance;
    localStorage.setItem(LS_KEY, JSON.stringify(d));
  }catch(e){}
}

function setSyncStatus(on, txt){
  const sd = document.getElementById("syncDot"), st = document.getElementById("syncTxt");
  if(sd) sd.className = "sync-dot " + (on?"on":"off");
  if(st) st.textContent = txt;
}

function saveProfile(){
  try{ renderProfileSummary(); }catch(e){}
  saveLocal();
  cloudTry(()=>db.doc("data/users/"+userId+"/lists/meta/profile").set(profile));
}
function saveTodayLog(){
  saveLocal();
  const k = LOGKEY; cloudTry(()=>db.doc("data/users/"+userId+"/lists/food-log/"+k).set({date:k, entries: todayLog.entries, steps: todayLog.steps||0, cardio: todayLog.cardio||[]}));
}
function saveSupplement(s){
  deletedSuppIds = deletedSuppIds.filter(x=>x!==s.id);
  saveLocal();
  cloudTry(()=>db.doc("data/users/"+userId+"/lists/supplements/"+s.id).set(s));
}
function deleteSupplement(id){
  if(!deletedSuppIds.includes(id)) deletedSuppIds.push(id);
  saveLocal();
  cloudTry(()=>db.doc("data/users/"+userId+"/lists/supplements/"+id).delete());
}
function saveSuppLog(){
  saveLocal();
  const k = LOGKEY; cloudTry(()=>db.doc("data/users/"+userId+"/lists/supplement-log/"+k).set({date:k, taken: suppTakenToday}));
}
function saveSeance(s){
  saveLocal();
  cloudTry(()=>db.doc("data/users/"+userId+"/lists/seances/"+s.id).set(s));
}

window.addEventListener("fc-sync", e=>{
  const d = e.detail || {};
  if(!userId) return;
  if(d.pending) setSyncStatus(false, (navigator.onLine ? "Synchronisation… " : "Hors ligne · ")+d.pending+" modif. en attente");
  else setSyncStatus(true, "Synchronisé avec ton compte");
});
window.addEventListener("offline", ()=>{ if(userId) setSyncStatus(false, "Hors ligne · tout reste enregistré sur l'appareil"); });
window.addEventListener("online", ()=>{ if(userId && !(window.fcSyncState && window.fcSyncState.pending)) setSyncStatus(true, "Synchronisé avec ton compte"); });
async function initCloud(){
  try{
    if(!window.claude || !window.claude.use){ setSyncStatus(false,"Sauvegarde locale uniquement (navigateur)"); if(needsOnboarding()) openOnboarding(); return; }
    user = await window.claude.use("user");
    db = await window.claude.use("db");
    sampleFn = await window.claude.use("sample");
    if(!user || !db){ setSyncStatus(false,"Sauvegarde locale uniquement (navigateur)"); if(needsOnboarding()) openOnboarding(); return; }
    const info = await user.id();
    userId = info;
    if(!userId){ setSyncStatus(false,"Connecte-toi pour synchroniser entre appareils"); if(needsOnboarding()) openOnboarding(); return; }
    setSyncStatus(true,"Synchronisé avec ton compte");
    db.doc("data/users/"+userId+"/lists/meta/avatar").get().then(snap=>{
      if(snap.exists){ const d = JSON.parse(JSON.stringify(snap.data()||{})); if(d.img !== undefined){ avatarData = d.img || null; try{ if(avatarData) localStorage.setItem(LS_KEY+"_avatar", avatarData); else localStorage.removeItem(LS_KEY+"_avatar"); }catch(e){} renderAvatar(); } }
      else if(avatarData) saveAvatar();
    }).catch(()=>{});

    const timeout = (p)=>new Promise(res=>{ let done=false; p.then(v=>{if(!done)res(v)}); setTimeout(()=>{if(!done){done=true;res(null)}},10000); });

    db.doc("data/users/"+userId+"/lists/meta/profile").get().then(snap=>{
      profileSynced = true;
      setTimeout(()=>{
        try{ if((profile.lang==="fr" || profile.lang==="en") && profile.lang!==LANG && !localStorage.getItem("fc_lang")){ localStorage.setItem("fc_lang", profile.lang); location.reload(); return; } }catch(e){}
        try{ if(window.fcPush && window.fcPush.supported() && remCfg().notif && remCfg().push && Notification.permission==="granted") window.fcPush.subscribe().catch(()=>{}); }catch(e){}
      }, 900);
      if(snap.exists){ profile = Object.assign(profile, JSON.parse(JSON.stringify(snap.data()))); try{ applyTheme(); renderSettings(); renderAvatar(); }catch(e){} renderToday(); fillProfileForm(); renderProgramGrid(); renderCoach(); }
      else { if(needsOnboarding()) openOnboarding(); renderCoach(); }
    }).catch(()=>{ profileSynced = true; if(needsOnboarding()) openOnboarding(); });

    db.doc("data/users/"+userId+"/lists/food-log/"+DKEY).get().then(snap=>{
      if(LOGKEY!==DKEY) return;
      if(snap.exists && snap.data().entries){
        const x = JSON.parse(JSON.stringify(snap.data()));
        todayLog.entries = x.entries || [];
        if(x.steps!=null) todayLog.steps = x.steps;
        if(Array.isArray(x.cardio)) todayLog.cardio = x.cardio;
        renderToday();
      }
    }).catch(()=>{});

    db.doc("data/users/"+userId+"/lists/meta/weights").get().then(snap=>{
      const cloud = snap.exists ? (JSON.parse(JSON.stringify(snap.data())).w || {}) : {};
      const merged = Object.assign({}, weights, cloud);
      if(weights[DKEY]) merged[DKEY] = weights[DKEY];
      const changed = Object.keys(merged).length !== Object.keys(cloud).length || Object.keys(merged).some(k=>merged[k]!==cloud[k]);
      weights = merged;
      saveLocal();
      if(changed) cloudTry(()=>db.doc("data/users/"+userId+"/lists/meta/weights").set({w: weights}));
      renderWeight(); renderCoach(); renderToday();
    }).catch(()=>{});

    db.doc("data/users/"+userId+"/lists/supplement-log/"+DKEY).get().then(snap=>{
      if(LOGKEY===DKEY && snap.exists && snap.data().taken){ suppTakenToday = JSON.parse(JSON.stringify(snap.data().taken)); renderSupplements(); }
    }).catch(()=>{});

    db.collection("data/users/"+userId+"/lists/supplements").get().then(qs=>{
      // fusion : cloud + local, sans les compléments supprimés ; ce qui n'existe qu'en local est envoyé au cloud
      const byId = {};
      supplements.forEach(x=>{ if(x && x.id) byId[x.id]=x; });
      const cloudIds = new Set();
      qs.docs.forEach(d=>{ const x = JSON.parse(JSON.stringify(d.data())); if(x.id){ cloudIds.add(x.id); byId[x.id]=x; } });
      Object.keys(byId).forEach(id=>{
        if(deletedSuppIds.includes(id)){ delete byId[id]; if(cloudIds.has(id)) cloudTry(()=>db.doc("data/users/"+userId+"/lists/supplements/"+id).delete()); }
        else if(!cloudIds.has(id)) cloudTry(()=>db.doc("data/users/"+userId+"/lists/supplements/"+id).set(byId[id]));
      });
      supplements = Object.values(byId).filter(x=>Array.isArray(x.times));
      saveLocal();
      renderSupplements();
    }).catch(()=>{});

    db.collection("data/users/"+userId+"/lists/seances").orderBy("startedAt","desc").limit(30).get().then(qs=>{
      const byId = {};
      seanceHistory.forEach(x=>{ if(x && x.id) byId[x.id]=x; });
      const cloudIds = new Set();
      qs.docs.forEach(d=>{ const x = JSON.parse(JSON.stringify(d.data())); if(x.id){ cloudIds.add(x.id); byId[x.id]=x; } });
      Object.keys(byId).forEach(id=>{
        if(deletedSeanceIds.includes(id)){ delete byId[id]; if(cloudIds.has(id)) cloudTry(()=>db.doc("data/users/"+userId+"/lists/seances/"+id).delete()); }
        else if(!cloudIds.has(id)) cloudTry(()=>db.doc("data/users/"+userId+"/lists/seances/"+id).set(byId[id]));
      });
      seanceHistory = Object.values(byId).sort((a,b)=>String(b.startedAt||"").localeCompare(String(a.startedAt||"")));
      saveLocal();
      renderSeanceHistory();
      renderProgressList();
      if(isAgendaActive()) loadAgenda();
    }).catch(()=>{});

    db.collection("data/users/"+userId+"/lists/custom-foods").get().then(qs=>{
      const cloud = qs.docs.map(d=>d.data());
      const byId = {};
      customFoods.forEach(f=>byId[f.id]=f);
      cloud.forEach(f=>byId[f.id]=f); // le cloud (autre appareil) prime sur le cache local
      customFoods = Object.values(byId).sort((a,b)=>(b.savedAt||"").localeCompare(a.savedAt||""));
      refreshFoodDatalist();
      shareMissingScans();
    }).catch(()=>{});

  }catch(e){
    setSyncStatus(false,"Sauvegarde locale uniquement (navigateur)");
  }
}


/* ========== QUESTIONNAIRE D'ACCUEIL ==========
   Affiché à la première connexion d'un compte sans profil. Remplit le profil, la première pesée
   et calcule les objectifs (mêmes formules que la page Profil : Mifflin-St Jeor). */
let onbStep = 0, onbData = {};
const ONB_STEPS = ["name","gender","body","phase","target","freq","result"];
function onbNum(id){ const v = parseFloat(String((document.getElementById(id)||{}).value||"").replace(",", ".")); return isFinite(v) ? v : null; }
function onbOpt(key, val, title, sub){
  return '<button type="button" class="onb-opt'+(onbData[key]===val?' active':'')+'" data-k="'+key+'" data-v="'+val+'"><b>'+title+'</b>'+(sub?'<span>'+sub+'</span>':'')+'</button>';
}
function onbField(id, label, unit, val, ph, mode){
  return '<div class="onb-field"><label for="'+id+'">'+label+'</label><div class="onb-in"><input id="'+id+'" type="text" inputmode="'+(mode||"decimal")+'" value="'+(val!=null?val:"")+'" placeholder="'+(ph||"")+'"><em>'+unit+'</em></div></div>';
}
function onbCalc(){
  const d = onbData, g = computeGoals(d.weight, d.height, d.age, d.gender, d.phase, d.freq, profile.diet);
  const e = energyOf(d.weight, d.height, d.age, d.gender, d.freq), bmr = Math.round(e.bmr), tdee = Math.round(e.tdee);
  const bmi = d.weight / Math.pow(d.height/100, 2);
  let eta = null;
  if(d.target && Math.abs(d.target - d.weight) >= 0.5){
    const diff = d.target - d.weight;
    // rythme réaliste : ~0,6 % du poids/semaine en sèche, ~0,25 %/semaine en prise de masse
    const rate = diff < 0 ? d.weight*0.006 : d.weight*0.0025;
    const weeks = Math.ceil(Math.abs(diff)/rate);
    const date = new Date(); date.setDate(date.getDate() + weeks*7);
    eta = { diff, weeks, rate, date, coherent: (diff<0 && d.phase==="cut") || (diff>0 && d.phase==="bulk") };
  }
  return { g, bmr, tdee, bmi, eta };
}
function renderOnb(){
  const step = ONB_STEPS[onbStep], d = onbData, body = document.getElementById("onbBody");
  document.getElementById("onbBar").style.width = Math.round((onbStep+1)/ONB_STEPS.length*100)+"%";
  document.getElementById("onbCount").textContent = (onbStep+1)+"/"+ONB_STEPS.length;
  document.getElementById("onbBack").disabled = onbStep===0;
  document.getElementById("onbErr").textContent = "";
  document.getElementById("onbNext").textContent = step==="result" ? "C'est parti" : step==="target" && !d.target ? "Passer" : "Continuer";
  let h = "";
  if(step==="name") h = '<h2>Bienvenue sur Fitcalculator</h2><p class="onb-sub">Quelques questions, moins d\'une minute, et ton profil est prêt avec tes objectifs calculés.</p>'+
    '<div class="onb-field"><label for="onbName">Ton prénom</label><div class="onb-in"><input id="onbName" type="text" maxlength="30" autocomplete="given-name" value="'+escapeHtml(d.firstName||"")+'" placeholder="Prénom"></div></div>';
  if(step==="gender") h = '<h2>Tu es…</h2><p class="onb-sub">Sert au calcul de ta dépense au repos et au choix du programme.</p><div class="onb-opts">'+
    onbOpt("gender","homme","Un homme")+onbOpt("gender","femme","Une femme")+'</div>';
  if(step==="body") h = '<h2>Tes mensurations</h2><p class="onb-sub">Ton poids du jour, idéalement le matin à jeun.</p>'+
    onbField("onbAge","Âge","ans",d.age,"23","numeric")+onbField("onbHeight","Taille","cm",d.height,"175","numeric")+onbField("onbWeight","Poids","kg",d.weight,LANG==="en"?"72.0":"72,0");
  if(step==="phase") h = '<h2>Ton objectif</h2><p class="onb-sub">Tu pourras le changer à tout moment dans Profil.</p><div class="onb-opts">'+
    onbOpt("phase","cut","Perdre du gras","Sèche : environ −18 % de calories, protéines hautes pour garder le muscle")+
    onbOpt("phase","maintien","Maintenir mon poids","Recomposition : calories à l\'équilibre")+
    onbOpt("phase","bulk","Prendre du muscle","Prise de masse propre : environ +10 % de calories")+'</div>';
  if(step==="target") h = '<h2>Un poids visé ?</h2><p class="onb-sub">Facultatif. On estime le temps qu\'il faut à un rythme réaliste.</p>'+
    onbField("onbTarget","Poids visé","kg",d.target,d.phase==="bulk" ? fmtW(d.weight+4) : fmtW(Math.max(40,d.weight-5)))+
    '<div class="onb-opts" style="margin-top:10px"><button type="button" class="onb-opt" id="onbNoTarget"><b>Je ne sais pas</b><span>Pas de souci : tu pourras l\'ajouter plus tard dans Profil.</span></button></div>';
  if(step==="freq") h = '<h2>Combien de séances par semaine ?</h2><p class="onb-sub">Musculation ou sport régulier. Sert à estimer ta dépense et à choisir ton programme.</p><div class="onb-grid">'+
    [2,3,4,5].map(n=>onbOpt("freq",n,n===5?"5+":String(n))).join("")+'</div>';
  if(step==="result"){
    const r = onbCalc(), phaseTxt = {cut:"sèche",maintien:"maintien",bulk:"prise de masse"}[d.phase];
    h = '<h2>'+(d.firstName ? escapeHtml(d.firstName)+', voici' : 'Voici')+' ton plan</h2><p class="onb-sub">Calculé à partir de tes réponses, objectif '+phaseTxt+'.</p><div class="onb-res">'+
      '<div class="onb-big"><small>Objectif quotidien</small><b>'+fmt(r.g.kcal)+'<em>kcal</em></b></div>'+
      '<div class="onb-macros"><div><small>Protéines</small><b>'+r.g.prot+' g</b></div><div><small>Glucides</small><b>'+r.g.carb+' g</b></div><div><small>Lipides</small><b>'+r.g.fat+' g</b></div></div>'+
      '<div class="onb-line"><small>Dépense au repos</small><b>'+fmt(r.bmr)+' kcal</b></div>'+
      '<div class="onb-line"><small>Dépense totale estimée</small><b>'+fmt(r.tdee)+' kcal</b></div>'+
      '<div class="onb-line"><small>IMC</small><b>'+fmtW(r.bmi)+'</b></div>'+
      (r.eta ? '<div class="onb-line"><small>'+fmtW(d.weight)+' → '+fmtW(d.target)+' kg</small><b>≈ '+r.eta.weeks+' sem. · '+r.eta.date.toLocaleDateString(LOCALE(),{month:"long",year:"numeric"})+'</b></div>'+
        '<div class="onb-note">Rythme visé : environ '+fmtW(r.eta.rate)+' kg par semaine.'+(r.eta.coherent ? '' : ' Attention : ce poids visé ne va pas dans le sens de l\'objectif choisi.')+'</div>' : '')+
      '<div class="onb-note">Ces valeurs sont des estimations. Après 2 à 3 semaines, le coach les ajuste selon l\'évolution réelle de ton poids. Tout reste modifiable dans Profil.</div>'+
      '</div>';
  }
  body.innerHTML = h;
  body.style.animation = "none"; void body.offsetWidth; body.style.animation = "";
  body.querySelectorAll(".onb-opt").forEach(b=>b.addEventListener("click", ()=>{
    const v = b.dataset.v; onbData[b.dataset.k] = isNaN(+v) ? v : +v;
    body.querySelectorAll('.onb-opt[data-k="'+b.dataset.k+'"]').forEach(x=>x.classList.toggle("active", x===b));
    setTimeout(()=>onbGo(1), 180);
  }));
  const first = body.querySelector("input"); if(first && window.innerWidth > 700) first.focus();
  body.querySelectorAll("input").forEach(i=>i.addEventListener("keydown", e=>{ if(e.key==="Enter"){ e.preventDefault(); onbGo(1); } }));
  const tg = document.getElementById("onbTarget");
  const nt = document.getElementById("onbNoTarget");
  if(nt) nt.addEventListener("click", ()=>{ if(tg) tg.value = ""; onbData.target = null; nt.classList.add("active"); setTimeout(()=>onbGo(1), 180); });
  if(tg) tg.addEventListener("input", ()=>{ document.getElementById("onbNext").textContent = tg.value.trim() ? "Continuer" : "Passer"; });
}
function onbValidate(){
  const step = ONB_STEPS[onbStep], d = onbData;
  if(step==="name"){ d.firstName = document.getElementById("onbName").value.trim().slice(0,30); return ""; }
  if(step==="gender" && !d.gender) return "Choisis une réponse.";
  if(step==="body"){
    const a = onbNum("onbAge"), h = onbNum("onbHeight"), w = onbNum("onbWeight");
    if(!a || a<14 || a>90) return "Indique un âge entre 14 et 90 ans.";
    if(!h || h<120 || h>230) return "Indique une taille entre 120 et 230 cm.";
    if(!w || w<35 || w>250) return "Indique un poids entre 35 et 250 kg.";
    d.age = Math.round(a); d.height = Math.round(h); d.weight = Math.round(w*10)/10; return "";
  }
  if(step==="phase" && !d.phase) return "Choisis un objectif.";
  if(step==="target"){
    const t = onbNum("onbTarget");
    if(t==null){ d.target = null; return ""; }
    if(t<35 || t>250) return "Indique un poids entre 35 et 250 kg, ou laisse vide.";
    d.target = Math.round(t*10)/10; return "";
  }
  if(step==="freq" && !d.freq) return "Choisis un nombre de séances.";
  return "";
}
function onbGo(dir){
  if(dir>0){
    const err = onbValidate();
    if(err){ document.getElementById("onbErr").textContent = err; return; }
    if(ONB_STEPS[onbStep]==="result") return finishOnb();
  }
  onbStep = Math.min(ONB_STEPS.length-1, Math.max(0, onbStep+dir));
  renderOnb();
}
function openOnboarding(){
  onbStep = 0;
  onbData = { firstName: profile.firstName || "", gender: null, phase: null, freq: null, target: null, age: null, height: null, weight: null };
  document.getElementById("onb").hidden = false;
  document.body.style.overflow = "hidden";
  renderOnb();
}
function finishOnb(){
  const d = onbData, g = computeGoals(d.weight, d.height, d.age, d.gender, d.phase, d.freq, profile.diet);
  Object.assign(profile, {
    firstName: d.firstName || profile.firstName || "", gender: d.gender, phase: d.phase, freq: d.freq,
    weight: d.weight, height: d.height, age: d.age, targetWeight: d.target || null,
    goalsAuto: true, kcalGoal: g.kcal, protGoal: g.prot, carbGoal: g.carb, fatGoal: g.fat, onboarded: true
  });
  weights[DKEY] = d.weight;
  saveProfile(); saveWeights();
  document.getElementById("onb").hidden = true;
  document.body.style.overflow = "";
  expandedPrograms.clear();
  try{ fillProfileForm(); renderSettings(); renderAvatar(); }catch(e){}
  renderToday(); renderWeight(); renderProgramGrid(); renderCoach();
  if(!profile.tourDone) setTimeout(startTour, 400);
}
document.getElementById("onbNext").addEventListener("click", ()=>onbGo(1));
document.getElementById("onbBack").addEventListener("click", ()=>onbGo(-1));
document.getElementById("btnRedoOnb").addEventListener("click", ()=>{ closeSheet("sheetSettings"); openOnboarding(); });
document.getElementById("btnTour").addEventListener("click", ()=>{ closeSheet("sheetSettings"); setTimeout(startTour, 250); });
if(/[?&]tuto=1\b/.test(location.search)) setTimeout(()=>{ if(!document.getElementById("onb") || document.getElementById("onb").hidden) startTour(); }, 1200);


/* ========== TUTO GUIDÉ (nouveaux utilisateurs, ou Paramètres → Revoir le tuto) ==========
   Cinq étapes : ce que chaque onglet permet de faire, en une ou deux phrases.
   Chaque étape : onglet, partie(s) à entourer (la première visible), titre, texte. */
const TOUR_STEPS = [
  ["today", [".label-card"], "Ce qu'il te reste", "Les calories que tu peux encore manger aujourd'hui, avec tes protéines, glucides et lipides."],
  ["today", ["#btnAddFoodMain"], "Note tes repas", "Cherche un aliment, écris ton repas ou scanne un code-barres. Le compteur se met à jour tout seul."],
  ["seances", ["#programGrid .program-card", "#activeSeanceCard", "#btnNewSeance"], "Fais ta séance", "Touche « Démarrer la séance », puis note tes charges et tes répétitions."],
  ["agenda", ["#progCard"], "Suis tes progrès", "Ton poids, tes calories et tes charges au fil des semaines. Pèse-toi le matin, à jeun."],
  ["profil", ["#btnOpenGoals"], "Règle tes objectifs", "Ton poids ou ton objectif change ? Modifie-le ici. Les chiffres sont des estimations, pas un avis médical."]
];
let tourI = 0, tourEl = null;
function startTour(){
  document.querySelectorAll(".sheet-overlay.open").forEach(o=>closeSheet(o.id));
  if(!tourEl){
    tourEl = document.createElement("div"); tourEl.id = "tour";
    tourEl.setAttribute("role","dialog"); tourEl.setAttribute("aria-modal","true"); tourEl.setAttribute("aria-labelledby","tourTitle"); tourEl.setAttribute("aria-describedby","tourText");
    tourEl.innerHTML = '<div class="tour-hole"></div><div class="tour-card"><div class="tour-count"></div><h3 id="tourTitle"></h3><p id="tourText"></p>'+
      '<div class="tour-nav"><button type="button" class="linkbtn tour-skip">Passer</button><button type="button" class="btn btn-primary tour-next"></button></div></div>';
    document.body.appendChild(tourEl);
    tourEl.querySelector(".tour-skip").addEventListener("click", endTour);
    tourEl.querySelector(".tour-next").addEventListener("click", ()=>tourGo(1));
    window.addEventListener("resize", ()=>{ if(!tourEl.hidden) placeTour(); });
  }
  tourEl.hidden = false; document.body.classList.add("touring");
  tourI = 0; showTourStep();
}
function tourTarget(){
  return TOUR_STEPS[tourI][1].map(s=>document.querySelector(s)).find(el=>el && el.getBoundingClientRect().height) || null;
}
function tourGo(d){
  if(tourI + d >= TOUR_STEPS.length) return endTour();
  tourI = Math.max(0, tourI + d); showTourStep();
}
function tourView(v){
  const b = document.querySelector('.tab-btn[data-view="'+v+'"]');
  if(b && !b.classList.contains("active")) b.click();
}
function showTourStep(){
  const [view, , title, text] = TOUR_STEPS[tourI], last = tourI===TOUR_STEPS.length-1;
  const q = s=>tourEl.querySelector(s);
  tourView(view);
  q(".tour-count").textContent = (tourI+1)+" / "+TOUR_STEPS.length;
  q("#tourTitle").textContent = title; q("#tourText").textContent = text;
  q(".tour-skip").style.visibility = last ? "hidden" : "";
  q(".tour-next").textContent = last ? "C'est parti" : "Suivant";
  q(".tour-next").focus({preventScroll:true});
  placeTour();
  setTimeout(()=>{ if(!tourEl.hidden) placeTour(); }, 80);   // une carte peut finir de se dessiner après le changement d'onglet
}
// la carte du tuto reste en bas, au-dessus des onglets ; la partie montrée se place dans l'espace libre au-dessus
function placeTour(){
  const el = tourTarget(), hole = tourEl.querySelector(".tour-hole"), pad = 8, gap = 12;
  hole.hidden = !el; tourEl.classList.toggle("dim", !el);
  window.scrollTo(0, 0);
  if(!el) return;
  const limit = tourEl.querySelector(".tour-card").getBoundingClientRect().top - gap;
  let r = el.getBoundingClientRect();
  if(r.bottom + pad > limit){ window.scrollTo(0, Math.min(r.bottom + pad - limit, r.top - pad - gap)); r = el.getBoundingClientRect(); }
  const top = Math.max(r.top - pad, 4), bottom = Math.min(r.bottom + pad, limit);
  Object.assign(hole.style, { left:(r.left-pad)+"px", top:top+"px", width:(r.width+pad*2)+"px", height:Math.max(bottom-top, 20)+"px" });
}
function endTour(){
  tourEl.hidden = true;
  document.body.classList.remove("touring");
  profile.tourDone = true; saveProfile();
  tourView("today"); window.scrollTo(0,0);
}
document.addEventListener("keydown", e=>{ if(tourEl && !tourEl.hidden){ if(e.key==="Escape") endTour(); else if(e.key==="ArrowRight") tourGo(1); else if(e.key==="ArrowLeft") tourGo(-1); } });

/* ========== INIT ========== */
loadLocal();
refreshFoodDatalist();
loadSharedFoods();
/* ========== PARAMÈTRES : photo de profil, prénom, compte ========== */
let avatarData = null;
try{ avatarData = localStorage.getItem(LS_KEY+"_avatar") || null; }catch(e){}
function renderAvatar(){
  const ini = (profile.firstName||"").trim().charAt(0).toUpperCase();
  [["avatarTop","avatarTopIni"],["avatarProf","avatarProfIni"],["avatarSet","avatarSetIni"]].forEach(([im,tx])=>{
    const img = document.getElementById(im), t = document.getElementById(tx);
    if(!img) return;
    if(avatarData){ img.src = avatarData; img.hidden = false; t.textContent = ""; t.classList.remove("icon"); }
    else { img.hidden = true; img.removeAttribute("src"); t.textContent = ini; t.classList.toggle("icon", !ini); }
  });
  document.getElementById("avatarRemove").hidden = !avatarData;
  const sn = document.getElementById("settingsName"); if(sn) sn.textContent = profile.firstName ? profile.firstName : "Paramètres";
}
function saveAvatar(){
  try{ if(avatarData) localStorage.setItem(LS_KEY+"_avatar", avatarData); else localStorage.removeItem(LS_KEY+"_avatar"); }catch(e){}
  if(db && userId) cloudTry(()=>db.doc("data/users/"+userId+"/lists/meta/avatar").set({img: avatarData||""}));
}
function loadAvatarFile(file){
  if(!file || !/^image\//.test(file.type)) return;
  const fr = new FileReader();
  fr.onload = ()=>{
    const im = new Image();
    im.onload = ()=>{
      const S = 256, c = document.createElement("canvas"); c.width = S; c.height = S;
      const side = Math.min(im.width, im.height);
      c.getContext("2d").drawImage(im, (im.width-side)/2, (im.height-side)/2, side, side, 0, 0, S, S);
      avatarData = c.toDataURL("image/jpeg", 0.82);
      saveAvatar(); renderAvatar();
    };
    im.src = fr.result;
  };
  fr.readAsDataURL(file);
}
function renderPrefs(){
  document.querySelectorAll("#swLang [data-lang]").forEach(b=>b.classList.toggle("active", b.dataset.lang===LANG));
  const R = remCfg();
  document.getElementById("setAutoAdj").checked = profile.autoAdjust !== false;
  document.getElementById("remW").checked = R.w; document.getElementById("remWT").value = R.wt;
  document.getElementById("remM").checked = R.m; document.getElementById("remS").checked = R.s;
  const nb = document.getElementById("btnNotif"), nm = document.getElementById("notifMsg");
  const perm = "Notification" in window ? Notification.permission : "none";
  nb.textContent = R.notif && perm==="granted" ? "Notifications activées ✓" : "Activer les notifications";
  nm.className = "hint";
  nm.textContent = perm==="none" ? "Sur iPhone, les notifications marchent quand l'app est ajoutée à l'écran d'accueil (Safari → Partager → Sur l'écran d'accueil) puis ouverte depuis l'icône." : perm==="denied" ? "Notifications bloquées : autorise-les dans les réglages du téléphone pour ce site." : "Les rappels s'affichent dans l'app et en notification quand l'app est ouverte ou en arrière-plan.";
  document.getElementById("delWrap").hidden = !(window.fcAccount && window.fcAccount.deleteAccount);
  if(window.fcPush && window.fcPush.supported()){
    const on = R.notif && R.push && perm==="granted";
    document.getElementById("btnNotifTest").hidden = !on;
    if(on) nm.textContent = "Activé sur cet appareil : les rappels arrivent même app fermée (vérification toutes les 15 min, jamais la nuit).";
    else if(perm!=="denied") nm.textContent = "Les rappels arriveront même app fermée."+(/iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone ? " Sur iPhone, ajoute d'abord l'app à l'écran d'accueil (Safari → Partager → Sur l'écran d'accueil) et ouvre-la depuis l'icône." : "");
  }
  // jours d'entraînement
  const td = trainDays(), c = cycleShift();
  document.getElementById("setCycle").checked = profile.carbCycle !== false;
  document.getElementById("trainDaysRow").innerHTML = (LANG==="en" ? ["M","T","W","T","F","S","S"] : ["L","M","M","J","V","S","D"]).map((l,i)=>'<button type="button" data-tday="'+(i+1)+'"'+(td.includes(i+1)?' class="on"':'')+'>'+l+'</button>').join("");
  document.getElementById("trainDaysRow").style.display = profile.carbCycle===false ? "none" : "";
  document.getElementById("cycleHint").textContent = profile.carbCycle===false ? "Même objectif tous les jours." :
    c.up ? "Jours de séance : +"+c.up+" g de glucides (+"+(c.up*4)+" kcal). Jours de repos : −"+c.down+" g (−"+(c.down*4)+" kcal). Même moyenne sur la semaine. Une séance faite un autre jour compte aussi." : "Choisis tes jours de séance.";
}
document.getElementById("setCycle").addEventListener("change", e=>{ profile.carbCycle = e.target.checked; saveProfile(); renderToday(); renderPrefs(); });
document.getElementById("trainDaysRow").addEventListener("click", e=>{
  const b = e.target.closest("[data-tday]"); if(!b) return;
  freezeDays(); // les autres séances gardent leur jour
  const d = Number(b.dataset.tday); let td = trainDays().slice();
  td = td.includes(d) ? td.filter(x=>x!==d) : td.concat([d]).sort();
  if(td.length >= 7){ return; }
  profile.trainDays = td; saveProfile(); renderToday(); renderPrefs(); renderProgramGrid();
});
document.getElementById("btnNotifTest").addEventListener("click", async e=>{
  const b = e.currentTarget, nm = document.getElementById("notifMsg");
  b.disabled = true;
  try{ const r = await window.fcPush.test(LANG); nm.className = "hint ok"; nm.textContent = r && r.sent ? "Envoyée ✓ (elle peut mettre quelques secondes)." : "Aucun appareil abonné : désactive puis réactive les notifications."; }
  catch(err){ nm.className = "hint err"; nm.textContent = "Échec de l'envoi : "+(err && err.message || err); }
  b.disabled = false;
});
function saveRem(patch){ profile.reminders = Object.assign(remCfg(), patch); saveProfile(); renderTodayReminders(); renderPrefs(); }
document.getElementById("setAutoAdj").addEventListener("change", e=>{ profile.autoAdjust = e.target.checked; saveProfile(); renderCoach(); });
document.getElementById("remW").addEventListener("change", e=>saveRem({ w:e.target.checked }));
document.getElementById("remWT").addEventListener("change", e=>{ if(e.target.value) saveRem({ wt:e.target.value }); });
document.getElementById("remM").addEventListener("change", e=>saveRem({ m:e.target.checked }));
document.getElementById("remS").addEventListener("change", e=>saveRem({ s:e.target.checked }));
document.getElementById("btnNotif").addEventListener("click", async ()=>{
  if(!("Notification" in window)){ renderPrefs(); return; }
  const nm = document.getElementById("notifMsg");
  if(remCfg().notif && Notification.permission==="granted"){
    if(window.fcPush) try{ await window.fcPush.unsubscribe(); }catch(e){}
    saveRem({ notif:false, push:false }); nm.textContent = "Notifications désactivées."; return;
  }
  let p = Notification.permission;
  try{ if(p==="default") p = await Notification.requestPermission(); }catch(e){}
  let push = false;
  if(p==="granted" && window.fcPush && window.fcPush.supported()){
    try{ await window.fcPush.subscribe(); push = true; }catch(e){ nm.className = "hint err"; nm.textContent = "Abonnement impossible : "+(e && e.message || e); }
  }
  saveRem({ notif: p==="granted", push });
  if(p==="granted"){ nm.className = "hint ok"; nm.textContent = push ? "Activé : les rappels arrivent même app fermée." : "Activé quand l'app est ouverte ou en arrière-plan."; notifyDue(); }
});
/* ----- Mes données ----- */
document.querySelectorAll("#swLang [data-lang]").forEach(b=>b.addEventListener("click", ()=>{
  const l = b.dataset.lang; if(l===LANG) return;
  try{ localStorage.setItem("fc_lang", l); }catch(e){}
  profile = Object.assign({}, profile, { lang: l }); saveProfile();
  document.querySelectorAll("#swLang [data-lang]").forEach(x=>x.classList.toggle("active", x===b));
  setTimeout(()=>location.reload(), 500);
}));
async function exportData(btn){
  const old = btn.textContent; btn.disabled = true; btn.textContent = "Préparation…";
  let local = {}; try{ local = JSON.parse(localStorage.getItem(LS_KEY)||"{}"); }catch(e){}
  const out = { app:"Fitcalculator", exportedAt:new Date().toISOString(), account: window.fcAccount ? window.fcAccount.email : null,
    profile, weights, supplements, seances: seanceHistory, customFoods, journalLocal: local.logs || {}, complementsLocal: local.suppLog || {} };
  if(window.fcAccount && window.fcAccount.exportAll){ try{ out.cloud = await window.fcAccount.exportAll(); }catch(e){ out.cloudError = String(e && e.message || e); } }
  const blob = new Blob([JSON.stringify(out, null, 2)], { type:"application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "fitcalculator-"+DKEY+".json";
  document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  btn.disabled = false; btn.textContent = "✓ Fichier créé"; setTimeout(()=>{ btn.textContent = old; }, 1800);
}
document.getElementById("btnExport").addEventListener("click", e=>exportData(e.currentTarget));
document.getElementById("btnDelExport").addEventListener("click", e=>exportData(e.currentTarget));
document.getElementById("btnPrivacy").addEventListener("click", ()=>openSheet("sheetPrivacy"));
document.getElementById("btnDelAcct").addEventListener("click", ()=>{ document.getElementById("delConfirm").value = ""; document.getElementById("btnDelGo").disabled = true; document.getElementById("delMsg").textContent = ""; closeSheet("sheetSettings"); openSheet("sheetDelete"); });
document.getElementById("delConfirm").addEventListener("input", e=>{ document.getElementById("btnDelGo").disabled = !["SUPPRIMER","DELETE"].includes(e.target.value.trim().toUpperCase()); });
document.getElementById("btnDelGo").addEventListener("click", async ()=>{
  const b = document.getElementById("btnDelGo"), m = document.getElementById("delMsg");
  if(!(window.fcAccount && window.fcAccount.deleteAccount)) return;
  if(!navigator.onLine){ m.className = "hint err"; m.textContent = "Il faut être connecté à internet pour supprimer le compte."; return; }
  b.disabled = true; b.textContent = "Suppression…";
  try{ await window.fcAccount.deleteAccount(); }
  catch(e){ m.className = "hint err"; m.textContent = "Échec : "+(e && e.message || e); b.disabled = false; b.textContent = "Supprimer définitivement"; }
});
function openSettings(){
  renderPrefs();
  document.getElementById("setFirstName").value = profile.firstName || "";
  const acc = window.fcAccount;
  document.getElementById("acctSection").hidden = !acc;
  if(acc){ document.getElementById("acctEmail").textContent = acc.email || ""; document.getElementById("acctEmailIn").value = acc.email || ""; }
  document.getElementById("mailMsg").textContent = "";
  document.getElementById("newPass").value = ""; document.getElementById("newPass2").value = ""; document.getElementById("passMsg").textContent = "";
  renderSettings(); renderAvatar();
  openSheet("sheetSettings");
}
document.getElementById("btnSettings").addEventListener("click", openSettings);
document.getElementById("btnOpenSettings").addEventListener("click", openSettings);
document.getElementById("avatarFile").addEventListener("change", e=>{ loadAvatarFile(e.target.files && e.target.files[0]); e.target.value = ""; });
document.getElementById("avatarRemove").addEventListener("click", ()=>{ avatarData = null; saveAvatar(); renderAvatar(); });
document.getElementById("setFirstName").addEventListener("change", e=>{
  profile.firstName = e.target.value.trim().slice(0,30);
  saveProfile(); renderAvatar(); try{ renderToday(); }catch(err){}
});
document.getElementById("btnChangePass").addEventListener("click", async ()=>{
  const acc = window.fcAccount, m = document.getElementById("passMsg");
  const a = document.getElementById("newPass").value, b = document.getElementById("newPass2").value;
  if(!acc) return;
  if(a.length < 6){ m.textContent = "6 caractères minimum."; return; }
  if(a !== b){ m.textContent = "Les deux mots de passe ne correspondent pas."; return; }
  const btn = document.getElementById("btnChangePass"); btn.disabled = true;
  try{ await acc.changePassword(a); acctMsg("passMsg", "Mot de passe modifié.", true); document.getElementById("newPass").value = ""; document.getElementById("newPass2").value = ""; }
  catch(err){ m.textContent = "Impossible de changer le mot de passe : "+(err && err.message || "erreur"); }
  btn.disabled = false;
});
document.getElementById("btnLogout").addEventListener("click", ()=>{ if(window.fcAccount) window.fcAccount.logout(); });
function acctMsg(id, txt, ok){ const m = document.getElementById(id); m.textContent = txt; m.classList.toggle("ok", !!ok); }
document.getElementById("btnChangeEmail").addEventListener("click", async ()=>{
  const acc = window.fcAccount; if(!acc || !acc.changeEmail) return;
  const v = document.getElementById("acctEmailIn").value.trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return acctMsg("mailMsg", "Adresse e-mail invalide.");
  if(v === String(acc.email||"").toLowerCase()) return acctMsg("mailMsg", "C'est déjà ton adresse actuelle.");
  const btn = document.getElementById("btnChangeEmail"); btn.disabled = true;
  try{ await acc.changeEmail(v); acctMsg("mailMsg", "Presque fini : clique sur le lien de confirmation envoyé à "+v+" (et à ton ancienne adresse si on te le demande). Le changement s'applique ensuite.", true); }
  catch(err){ acctMsg("mailMsg", "Impossible de modifier l'e-mail : "+(err && err.message || "erreur")); }
  btn.disabled = false;
});
document.getElementById("btnResetPass").addEventListener("click", async ()=>{
  const acc = window.fcAccount; if(!acc || !acc.sendReset) return;
  try{ await acc.sendReset(); acctMsg("passMsg", "Lien envoyé à "+acc.email+". Ouvre-le pour choisir un nouveau mot de passe.", true); }
  catch(err){ acctMsg("passMsg", "Envoi impossible : "+(err && err.message || "erreur")); }
});

try{ applyTheme(); renderSettings(); }catch(e){}
try{ renderAvatar(); }catch(e){}
try{ applyCollapsed(); }catch(e){}
fillProfileForm();
renderToday();
renderProgramGrid();
renderSeance();
renderSeanceHistory();
renderProgressList();
renderSupplements();
try{ renderWeight(); renderCoach(); }catch(e){}
function setTopbarVar(){ const tb = document.querySelector(".topbar"); if(tb) document.documentElement.style.setProperty("--tb", tb.offsetHeight+"px"); }
setTopbarVar(); window.addEventListener("resize", setTopbarVar);
setSyncStatus(false,"Vérification…");
initCloud();

const startHash = location.hash.slice(1);
if(["today","agenda","seances","complements","profil"].includes(startHash)) showView(startHash);

setInterval(()=>{ renderTodayReminders(); }, 60000);

})();
