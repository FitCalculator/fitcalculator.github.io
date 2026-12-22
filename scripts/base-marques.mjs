// Construit la base de produits de marque servie par le site (dossier produits/), à partir de l'export complet
// d'Open Food Facts (licence ODbL, refait chaque jour). Lancé chaque semaine par .github/workflows/base-marques.yml.
//   node scripts/base-marques.mjs <dossier de sortie> <export.csv.gz> [bilan précédent.json]
// Export : https://openfoodfacts-ds.s3.eu-west-3.amazonaws.com/en.openfoodfacts.org.products.csv.gz (1,5 Go). Le tri des fiches (justesse) est dans trierFiche() et estAberrant(),
// le découpage en petits fichiers dans decouper(). Testé par tests/base-marques.test.mjs.
import { createReadStream, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createGunzip } from "node:zlib";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";

// Les mêmes fonctions que l'app : une fiche gardée ici ne sera jamais signalée comme douteuse à l'ajout.
const lire = (p) => readFileSync(fileURLToPath(new URL("../" + p, import.meta.url)), "utf8");
const app = vm.createContext({});
vm.runInContext(lire("nutrition.js") + "\n" + lire("produits.js") +
  "\n;globalThis.m = { normTxt, macroIssue, PRODUITS_MAX, PRODUITS_PROFONDEUR, PRODUITS_MORCEAUX };", app);
const { normTxt, macroIssue, PRODUITS_MAX: MAX, PRODUITS_PROFONDEUR: PROFONDEUR, PRODUITS_MORCEAUX: MORCEAUX } = app.m;

/* ===== 1. Tri fiche par fiche ===== */
const PAYS = /en:(france|belgium|switzerland|luxembourg|monaco|guadeloupe|martinique|reunion|french-guiana|mayotte|new-caledonia|french-polynesia)\b/;
// Compléments (vitamines, minéraux, créatine, protéines…) : gardés quel que soit le pays, car ils s'achètent en ligne.
// Reconnus par leur catégorie, ou par une marque qui ne vend que ça (beaucoup de fiches n'ont pas de catégorie).
const CAT_COMPLEMENT = /(^|,)[a-z]{2}:([a-z0-9-]*supplements?|[a-z0-9-]*supplementen?|[a-z0-9-]*complements?-alimentaires?|nahrungserg[^,]*|integrator[^,]*|complementos?-aliment[^,]*|suplement[^,]*|protein-(powders?|bars|energy-bars|shakes)|proteine-eiwit-poeders|whey[^,]*|creatines?|collagen|vitamins|multivitamin(e?s)?|vitamin-mineral-combinations)(,|$)/i;
const MARQUES_COMPLEMENT = new Set(`myprotein|my protein|myvegan|bulk|bulk powders|prozis|optimum nutrition|foodspring|biotechusa|biotech usa|esn|barebells|body&fit|body & fit|
scitec|scitec nutrition|weider|xxl nutrition|nutrend|premier protein|quest|quest nutrition|ironmaxx|hsn|orgain|huel|yfood|nutrimuscle|juvamine|herbalife|powerbar|garden of life|nature made|+watt|
pure protein|nu3|muscletech|dymatize|aptonia|fulfil|mivolis|spring valley|sponser|bodylab|sportness|grenade|enervit|solgar|gymbeam|gnc|eric favre|the protein works|protein works|lucovitaal|nutricost|
vital proteins|doppelherz|nature's way|nutripure|transparent labs|jamieson|holland & barrett|more nutrition|star nutrition|nature's bounty|applied nutrition|allmax|now|now foods|clean simple eats|arkopharma|
eafit|purasana|isostar|multipower|olimp|olimp sport nutrition|davitamon|musashi|zumub|body attack|owyn|biosens|sunwarrior|multinorm|usn|women's best|centrum|ghost|1st phorm|alter nutrition|21st century|
amix|ancient nutrition|sportyfeel|bios line|nutrisport|phd|phd nutrition|allnutrition|all nutrition|isopure|eiyolab|nxt level|born winner|solution pharm|canadian protein|ryse|apurna|nature's truth|naturhouse|minavit|
ostrovit|fitness boutique|stc nutrition|quamtrax|sunday natural|vitarmonyl|revolution nutrition|vitafusion|maxi nutrition|vitavea|super diet|dietaroma|pbn|sports research|inshape nutrition|power system|nutramino|
organika|equilibra|legion|mary ruth's|abtei|gold nutrition|weightworld|solaray|protifast|pileje|a.vogel|all stars|namedsport|body fortress|black protein|qnt|nordic naturals|thorne|mutant|bsn|bpi sports|cellucor|
c4|evlution nutrition|rule 1|rule one|redcon1|gaspari nutrition|universal nutrition|animal|nutrabay|muscleblaze|life extension|swanson|doctor's best|jarrow formulas|natrol|nutri&co|nutri & co|novoma|nutrilife|
granions|nutergia|nhco|bion|bion3|berocca|supradyn|vitascorbol|forte pharma|fort epharma|santé verte|santarome|ladrôme|les 3 chênes|les 3 chenes|oenobiol|nutrixeal|dynveo|d.plantes|d plantes|copmed|lereca|therascience|
metagenics|ergyphilus|laboratoires lehning|lehning|boiron|bioptimum|vitall+|vitall|dplantes|cuure|epycure|aragan|nat & form|nat&form|biover|orthonat|ortis|fleurance nature|natesis|superset nutrition|harder|addict sport nutrition|
yam nutrition|ols|nutripure sport|hyperprotéine|overstims|overstim.s|naak|maurten|sis|science in sport|high5|nduranz|precision fuel & hydration|precision hydration|tailwind|gu energy|ta energy|mulebar|baouw|atlet|meltonic|
effinov|effinov sport|santé discount|kevin levrone|per4m|battery nutrition|trec nutrition|trec|activlab|7nutrition|swedish supplements|star labs|dy nutrition|dorian yates|nutrex|jnx sports|cobra labs|naughty boy|vitobest|
nutrytec|infisport|226ers|crown sport nutrition|victory endurance|mega plus|life pro|io.genix|big|myprotein vegan|peak|zec+|zec+ nutrition|rocka nutrition|got7|layenberger|frey nutrition|best body nutrition|mammut|bodybuilding warehouse|
kfd|kfd nutrition|sfd|now sports|orthomol|sanct bernhard|natural elements|vit4ever|nature love|feel natural|vitabiotics|seven seas|haliborange|bassetts vitamins|wellwoman|wellman`.replace(/\n/g, "").split("|").map(normTxt).filter((m) => m !== "big"));
export const estComplement = (o) => CAT_COMPLEMENT.test(o.categories_tags || "") || propre(o.brands).split(",").some((m) => MARQUES_COMPLEMENT.has(normTxt(m)));
const ERREUR_VALEURS = /^en:nutrition-(?!.*(salt|sodium|prepared|serving))|^en:nutrition-data-per-serving-missing|^en:nutrition-.*serving.*energy/;
const SANS_CALORIES = /water|\beaux?\b|tea|the\b|thes\b|infusion|cafe|coffee|tisane|zero|light|sans sucre|sugar free|soda|cola|drink|boisson|limonade|beverage|sel\b|salt|edulcorant|sweetener|stevia|vinaigre|vinegar|epice|bicarbonate|konjac|shirataki/;
const nombre = (s) => (s === "" || s == null ? null : Number.isFinite(Number(s)) ? Number(s) : null);
const r1 = (x) => Math.round(x * 10) / 10;
const propre = (s) => String(s || "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&(lt|gt);/g, " ")
  .replace(/[\u0000-\u001f\u200b-\u200f\ufeff<>]/g, " ").replace(/\s+/g, " ").trim();

const COLONNES = ["product_name", "brands", "categories_tags", "countries_tags", "main_category", "unique_scans_n", "last_modified_t", "data_quality_errors_tags",
  "energy-kcal_100g", "energy-kj_100g", "proteins_100g", "carbohydrates_100g", "fat_100g", "fiber_100g", "sugars_100g", "saturated-fat_100g", "alcohol_100g", "polyols_100g",
  "serving_size", "serving_quantity"];

/* Poids d'une portion, et d'une unité quand l'étiquette la nomme : « 2 tranches (50 g) » → { s:50, u:"tranche", g:25 }.
   Sert à compter « 3 tranches de pain de mie » sans IA. u : les unités de l'app (UNIT_LABEL), ou "piece" (biscuit, galette…). */
const UNITES = [["tranche", "tranches?|slices?"], ["carre", "carres?|squares?"], ["pot", "pots?|yaourts?"], ["verre", "verres?|glass(?:es)?"], ["gourde", "gourdes?|pouch(?:es)?"],
  ["dose", "scoops?|mesurettes?|doses?|dosettes?"], ["boite", "boites?|cans?|canettes?|conserves?"],
  ["piece", "pieces?|pcs|unites?|biscuits?|cookies?|barres?|bars?|galettes?|madeleines?|saucisses?|sausages?|steaks?|crepes?|bonbons?|tortillas?|wraps?|muffins?|crackers?|cubes?|boules?|oeufs?|eggs?|gaufres?|brioches?|croissants?|pains?|buns?|nuggets?|biscottes?|sachets?|sticks?|pizzas?|sandwich(?:es|s)?|burgers?"]]
  .map(([u, m]) => [u, new RegExp("(?:^|[^a-z0-9.])(?:(\\d+(?:[.,]\\d+)?|1/2|un|une|deux|two|one|demi|half)\\s*)?(?:\\w+\\s+)?(?:" + m + ")(?![a-z])")]);
const COMPTE = { un: 1, une: 1, one: 1, deux: 2, two: 2, demi: 0.5, half: 0.5, "1/2": 0.5 };
export function portion(texte, quantite) {
  const s = nombre(quantite) || 0;
  if (s < 1 || s > 1000) return {};
  const t = String(texte || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/œ/g, "oe");
  // « 39 g (1 tranche, contient 14 portions) » : on enlève les poids, puis on lit la première unité nommée
  const sansPoids = t.replace(/\d+(?:[.,]\d+)?\s*(?:kg|g|gr|grammes?|grams?|ml|cl|l|oz|onz|fl)\b\.?/g, " ; ");
  let mieux = null;
  for (const [u, re] of UNITES) { const m = re.exec(sansPoids); if (m && (!mieux || m.index < mieux.i)) mieux = { i: m.index, u, n: m[1] ? COMPTE[m[1]] || Number(m[1].replace(",", ".")) : 1 }; }
  if (mieux && mieux.n > 0 && mieux.n <= 60 && s / mieux.n >= 0.5) return { s: r1(s), u: mieux.u, g: r1(s / mieux.n) };
  return s === 100 ? {} : { s: r1(s) };   // 100 g sans unité : la référence du tableau, pas une portion
}

/* o : une ligne de l'export (colonne → texte). Renvoie le produit propre, ou la raison du refus (texte). */
export function trierFiche(o) {
  const nom = propre(o.product_name).slice(0, 80);
  const marques = propre(o.brands).split(",").map((x) => x.trim().replace(/^xx:/i, "")).filter(Boolean);
  const toutes = normTxt(marques.join(" "));
  if (!PAYS.test(o.countries_tags || "") && !estComplement(o)) return "autre pays";
  const n = normTxt(nom);
  if (n.replace(/[^a-z]/g, "").length < 3) return "sans nom";
  const vues = nombre(o.unique_scans_n) || 0;
  if (!marques.length && vues < 2) return "sans marque";
  const p = nombre(o["proteins_100g"]), c = nombre(o["carbohydrates_100g"]), f = nombre(o["fat_100g"]), fb = nombre(o["fiber_100g"]);
  let kc = nombre(o["energy-kcal_100g"]); const kj = nombre(o["energy-kj_100g"]);
  if (p == null || c == null || f == null || (kc == null && kj == null)) return "valeurs manquantes";
  if ([p, c, f, fb, kc, kj].some((x) => x != null && x < 0)) return "valeur impossible";
  if ((o.data_quality_errors_tags || "").split(",").some((e) => ERREUR_VALEURS.test(e))) return "erreur signalée par Open Food Facts";
  const alcool = nombre(o["alcohol_100g"]) || 0, polyols = nombre(o["polyols_100g"]) || 0;
  // kcal théoriques de l'étiquetage européen (les fibres sont parfois déjà comptées dans les glucides)
  const haut = 4 * p + 4 * c + 9 * f + 2 * (fb || 0) + 5.6 * alcool - 1.6 * Math.min(polyols, c);
  const bas = Math.max(4 * p + 9 * f, haut - 4 * (fb || 0));
  const ecart = (k) => (k < bas ? bas - k : k > haut ? k - haut : 0);
  if (kc == null) kc = kj / 4.184;
  else if (kj != null && kj > 0 && Math.abs(kc - kj / 4.184) > Math.max(5, kc * 0.08)) {
    // kcal et kJ se contredisent : celui qui colle aux macros est le bon, sinon on écarte
    if (ecart(kj / 4.184) < ecart(kc)) kc = kj / 4.184;
  }
  if (p + c + f + (fb || 0) > 105 || kc > 905 || (fb || 0) > 100) return "valeur impossible";
  const sucres = nombre(o["sugars_100g"]), satures = nombre(o["saturated-fat_100g"]);
  if ((sucres != null && sucres > c + 1) || (satures != null && satures > f + 1)) return "valeur impossible";
  const ligne = { n: nom, b: marques[0] ? marques[0].slice(0, 40) : "", k: Math.round(kc), p: r1(p), c: r1(c), f: r1(f), fb: fb == null ? null : r1(fb) };
  const texte = n + " " + toutes, cat = o.categories_tags || "";
  const sansMesure = /en:(alcoholic-beverages|sweeteners|sugar-free|chewing-gum|vinegars)/.test(cat) || alcool > 0;
  if (!sansMesure && ecart(kc) > Math.max(12, haut * 0.12)) return "calories incohérentes";
  if (macroIssue({ name: nom + " " + ligne.b, k: ligne.k, p: ligne.p, c: ligne.c, f: ligne.f, fb: ligne.fb })) return "calories incohérentes";
  if (ligne.k <= 1 && p + c + f < 0.5 && !SANS_CALORIES.test(texte + " " + normTxt(cat))) return "fiche vide";
  // nom déjà terminé par la marque : on ne la répète pas dans les mots de recherche
  const mots = new Set((n + " " + normTxt(ligne.b)).split(" "));
  ligne.x = [...new Set(toutes.split(" "))].filter((w) => w.length > 1 && !mots.has(w)).slice(0, 6).join(" ");
  ligne.vues = vues;
  ligne.date = nombre(o.last_modified_t) || 0;
  ligne.cat = o.main_category || "";
  Object.assign(ligne, portion(o.serving_size, o.serving_quantity));
  // textes recopiés : sinon chacun garde en mémoire la ligne entière de l'export dont il est extrait
  for (const t of ["n", "b", "x", "cat"]) ligne[t] = Buffer.from(ligne[t]).toString();
  return ligne;
}

/* Complément sans valeurs utilisables (magnésium, vitamines, créatine…) : gardé avec son nom, sa marque et sa dose, sans macros. */
export function ficheSansMacros(o) {
  const nom = propre(o.product_name).slice(0, 80), marque = (propre(o.brands).split(",")[0] || "").trim().slice(0, 40);
  if (!marque || normTxt(nom).replace(/[^a-z]/g, "").length < 3) return null;
  const x = { n: nom, b: marque, k: null, p: null, c: null, f: null, fb: null, x: "", vues: nombre(o.unique_scans_n) || 0, date: nombre(o.last_modified_t) || 0, ...doseDe(o) };
  for (const t of ["n", "b"]) x[t] = Buffer.from(x[t]).toString();
  return x;
}
/* dose en gélules (« 2 gélules (1,4 g) » → u:"gelule", g:2), sinon en grammes */
export function doseDe(o) {
  const t = normTxt(String(o.serving_size || "").replace(/(\d)[.,](\d)/g, "$1p$2"));
  const m = t.match(/(?:^| )(\d{1,2}|une?|deux|one|two)?\s*(?:\w+ )?(?:gelules?|capsules?|comprimes?|tablets?|tabletten?|kapseln?|softgels?|caps|pills?|gummies|gummy|gommes?|cachets?|capsulas?|comprimidos?|compresse|perles?)\b/);
  if (m) return { u: "gelule", g: m[1] ? COMPTE[m[1]] || Number(m[1]) : 1 };
  const s = nombre(o.serving_quantity) || 0;
  return s >= 0.5 && s <= 400 && s !== 100 ? { s: r1(s) } : {};
}

/* ===== 2. Comparaison avec les produits semblables =====
   Une fiche remplie « par portion » a des kcal cohérentes avec ses macros : le calcul ne la voit pas.
   On la repère parce qu'elle est très loin des produits de même catégorie, ou de même début de nom. */
const VIDES = new Set("de du des la le les au aux en et a l d un une the of".split(" "));
function familles(x) {
  const m = normTxt(x.n).split(" ").filter((w) => w.length > 1 && !VIDES.has(w)).map((w) => (w.length > 3 ? w.replace(/[sx]$/, "") : w));
  const out = [];
  if (x.cat) out.push("c:" + x.cat);
  if (m.length > 1) out.push("n:" + m[0] + " " + m[1]);
  if (m.length) out.push("n:" + m[0]);
  return out;
}
const mediane = (t) => { const s = [...t].sort((a, b) => a - b); return s[s.length >> 1]; };
export function reperes(produits) {
  const g = new Map();
  for (const x of produits) for (const k of familles(x)) { let a = g.get(k); if (!a) g.set(k, (a = [])); a.push(Math.log(x.k + 5)); }
  const out = new Map();
  for (const [k, a] of g) {
    if (a.length < 25) continue;
    const m = mediane(a); out.set(k, { m, d: mediane(a.map((v) => Math.abs(v - m))) });
  }
  return out;
}
/* Aberrant : 2 fois moins calorique que la médiane d'une famille homogène d'aliments denses (biscuit à 74 kcal : une portion),
   ou 3 fois plus (valeurs du paquet entier). La famille la plus précise décide ; une famille trop variée ne juge personne,
   et les versions allégées ne sont pas comparées aux normales. */
const ALLEGE = /\b(zero|light|allege|allegee|alleges|reduit|reduite|reduced|moins|sans sucres?|diet|minceur|konjac|no sugar|sugar free|0%|cuit|cuite|cuits|cuites)\b/;
export function estAberrant(x, rep) {
  for (const k of familles(x)) {
    const r = rep.get(k);
    if (!r || r.d > 0.22) continue;
    const ecart = Math.log(x.k + 5) - r.m, marge = 6 * r.d, median = Math.exp(r.m) - 5;
    if (ecart < 0) return median >= 200 && !ALLEGE.test(normTxt(x.n)) && -ecart > Math.max(Math.log(2), marge);
    return median >= 60 && ecart > Math.max(Math.log(3), marge);
  }
  return false;
}

/* ===== 3. Un seul exemplaire par nom et marque : le groupe de fiches qui s'accordent, le plus scanné ===== */
export function dedoublonner(produits) {
  const g = new Map();
  for (const x of produits) { const k = normTxt(x.n + " " + x.b); const a = g.get(k); if (a) a.push(x); else g.set(k, [x]); }
  const proche = (a, b) => Math.abs(a.k - b.k) <= Math.max(8, 0.08 * Math.max(a.k, b.k)) &&
    ["p", "c", "f"].every((m) => Math.abs(a[m] - b[m]) <= Math.max(1, 0.15 * Math.max(a[m], b[m])));
  const out = [];
  for (const a of g.values()) {
    if (a.length === 1) { out.push(a[0]); continue; }
    const t = a.length > 60 ? [...a].sort((x, y) => y.vues - x.vues).slice(0, 60) : a;
    let best = null, score = -1;
    for (const x of t) {
      let s = 0; for (const y of t) if (proche(x, y)) s += 1 + Math.min(y.vues, 50);
      s += Math.min(x.vues, 50) / 100 + (x.fb != null ? 0.3 : 0) + x.date / 1e11;
      if (s > score) { score = s; best = x; }
    }
    // portion absente de la fiche retenue : on la prend sur une fiche du même produit qui s'accorde avec elle
    const d = best.u ? best : t.find((x) => x.u && proche(x, best)) || (best.s ? best : t.find((x) => x.s && proche(x, best))) || {};
    out.push({ ...best, s: d.s, u: d.u, g: d.g, vues: t.reduce((s, x) => s + x.vues, 0) });
  }
  return out.sort((a, b) => b.vues - a.vues || a.n.length - b.n.length || (a.n < b.n ? -1 : a.n > b.n ? 1 : 0));
}

/* ===== 4. Découpage : un fichier par début de mot =====
   Chaque produit est rangé sous le début de chacun de ses mots. Un début trop fréquent est redécoupé avec une lettre
   de plus ; il garde ses MAX produits les plus scannés, et tous ses produits (en plusieurs morceaux) si c'est un mot entier.
   Renvoie { index: { début: [nombre de produits, nombre de morceaux] }, fichiers: Map(nom → lignes) }. */
export function decouper(produits) {
  // nom, marque, kcal, protéines, glucides, lipides, fibres, autres mots de recherche, portion (g), unité, poids de l'unité (g)
  const lignes = produits.map((x) => {
    const l = [x.n, x.b, x.k, x.p, x.c, x.f, x.fb, x.x || 0, x.s || 0, x.u || 0, x.g || 0];
    while (l.length > 7 && !l[l.length - 1]) l.pop();
    return l;
  });
  const index = {}, fichiers = new Map();
  const mots = produits.map((x) => [...new Set(normTxt(x.n + " " + x.b + " " + (x.x || "")).split(" "))].filter((w) => w.length > 1));
  // mots entiers fréquents, sous la forme où l'app les cherche (sans s ou x final)
  const entiers = new Map();
  for (const m of mots) for (const w of new Set(m.map((w) => (w.length > 3 ? w.replace(/[sx]$/, "") : w)))) entiers.set(w, (entiers.get(w) || 0) + 1);
  const poser = (debut, ids, tout) => {
    const n = tout ? Math.min(Math.ceil(ids.length / MAX), MORCEAUX) : 1;
    index[debut] = [ids.length, n];
    for (let i = 0; i < n; i++) fichiers.set(debut + "-" + i, ids.slice(i * MAX, (i + 1) * MAX).map((j) => lignes[j]));
  };
  const descendre = (debut, ids) => {
    const petit = ids.length <= MAX, fin = debut.length >= PROFONDEUR;
    poser(debut, ids, petit || fin || (entiers.get(debut) || 0) >= 200);
    if (petit || fin) return;
    const fils = new Map();
    for (const j of ids) for (const s of new Set(mots[j].filter((w) => w.length > debut.length && w.startsWith(debut)).map((w) => w.slice(0, debut.length + 1)))) {
      const a = fils.get(s); if (a) a.push(j); else fils.set(s, [j]);
    }
    for (const [s, a] of fils) descendre(s, a);
  };
  const racine = new Map();
  mots.forEach((m, j) => { for (const s of new Set(m.map((w) => w.slice(0, 2)))) { const a = racine.get(s); if (a) a.push(j); else racine.set(s, [j]); } });
  for (const [s, a] of [...racine].sort((x, y) => (x[0] < y[0] ? -1 : 1))) descendre(s, a);
  return { index, fichiers };
}

/* ===== Lancement ===== */
async function principal(sortie, source, precedent) {
  let col = null, largeur = 0, lues = 0; const refus = {}, gardes = [], sansMacros = [];
  const fichier = createReadStream(source), entree = source.endsWith(".gz") ? fichier.pipe(createGunzip()) : fichier;
  const lecteur = createInterface({ input: entree, crlfDelay: Infinity });
  // fichier absent ou coupé en route : le script s'arrête, il ne donne pas une petite base
  const coupure = new Promise((_, non) => { fichier.on("error", non); entree.on("error", non); });
  await Promise.race([coupure, (async () => {
    for await (const l of lecteur) {
      const v = l.split("\t");
      if (!col) {
        col = COLONNES.map((c) => [c, v.indexOf(c)]); largeur = v.length;
        const manque = col.filter(([, i]) => i < 0).map(([c]) => c);
        if (manque.length) throw new Error("Colonnes absentes de l'export : " + manque.join(", "));
        continue;
      }
      if (v.length !== largeur) continue;
      lues++;
      const o = {}; for (const [c, i] of col) if (v[i] !== "") o[c] = v[i];
      const x = trierFiche(o);
      if (typeof x === "string") refus[x] = (refus[x] || 0) + 1; else gardes.push(x);
      if (estComplement(o)) {
        const sans = ficheSansMacros(o);
        if (typeof x === "string") { if (sans) sansMacros.push(sans); }
        else { x.complement = true; x.sans = sans; x.dose = doseDe(o); }
      }
    }
  })()]);
  const rep = reperes(gardes);
  const bons = gardes.filter((x) => !estAberrant(x, rep));
  refus["très loin des produits semblables"] = gardes.length - bons.length;
  const produits = dedoublonner(bons);
  // compléments : liste à part, pour « Nouveau complément ». Une fiche aberrante y reste, mais sans ses chiffres.
  for (const x of gardes) if (x.sans && estAberrant(x, rep)) sansMacros.push(x.sans);
  const avec = dedoublonner(bons.filter((x) => x.complement).map((x) => ({ ...x, s: undefined, u: undefined, g: undefined, ...x.dose })));
  const connus = new Set(avec.map((x) => normTxt(x.n + " " + x.b)));
  const complements = avec.concat(dedoublonner(sansMacros.filter((x) => !connus.has(normTxt(x.n + " " + x.b))))).sort((a, b) => b.vues - a.vues);
  const bilan = { date: new Date().toISOString().slice(0, 10), lues, gardes: bons.length, produits: produits.length, complements: complements.length, complementsSansMacros: complements.length - avec.length, portions: produits.filter((x) => x.s).length, unites: produits.filter((x) => x.u).length, refus };
  console.log(JSON.stringify(bilan, null, 2));
  // garde-fou : une base anormalement petite ne remplace pas celle en ligne
  const avant = precedent ? JSON.parse(readFileSync(precedent, "utf8")).produits : 0;
  if (produits.length < 100000 || produits.length < avant * 0.9) throw new Error(`Base trop petite : ${produits.length} produits (avant : ${avant}). Rien n'est publié.`);
  rmSync(sortie, { recursive: true, force: true });
  let nFichiers = 0;
  for (const [dossier, liste] of [[sortie, produits], [sortie + "/complements", complements]]) {
    const { index, fichiers } = decouper(liste);
    mkdirSync(dossier, { recursive: true });
    for (const [nom, l] of fichiers) writeFileSync(dossier + "/" + nom + ".json", JSON.stringify(l));
    writeFileSync(dossier + "/index.json", JSON.stringify({ date: bilan.date, produits: liste.length, debuts: index }));
    nFichiers += fichiers.size;
  }
  writeFileSync(sortie + "/bilan.json", JSON.stringify(bilan));
  console.log(nFichiers + " fichiers");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [sortie, source, precedent] = process.argv.slice(2);
  if (!sortie || !source) { console.error("Usage : node scripts/base-marques.mjs <dossier de sortie> <export.csv.gz> [bilan précédent]"); process.exit(1); }
  principal(sortie, source, precedent).catch((e) => { console.error(e); process.exit(1); });
}
