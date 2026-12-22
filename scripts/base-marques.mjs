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
// marques de nutrition sportive vendues en ligne : gardées même si personne n'a coché « France »
const SPORT = /\b(myprotein|my protein|bulk|bulk powders|prozis|optimum nutrition|foodspring|decathlon|domyos|aptonia|nutripure|nutri co|nutrimuscle|eric favre|scitec|scitec nutrition|biotechusa|biotech usa|esn|more nutrition|the protein works|applied nutrition|grenade|barebells|quest|quest nutrition|qnt|hsn|weider|dymatize|mutant|bsn|isostar|overstims|naak|maurten|sis|science in sport|clif|yfood|huel|feed|big|superset nutrition|protein works|women s best|gymbeam|olimp|olimp sport nutrition|amix|kevin levrone|usn|per4m|nocco|vitafoods|inshape nutrition|all nutrition|allnutrition|impact whey)\b/;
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
  if (!PAYS.test(o.countries_tags || "") && !SPORT.test(toutes)) return "autre pays";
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
  let col = null, largeur = 0, lues = 0; const refus = {}, gardes = [];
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
    }
  })()]);
  const rep = reperes(gardes);
  const bons = gardes.filter((x) => !estAberrant(x, rep));
  refus["très loin des produits semblables"] = gardes.length - bons.length;
  const produits = dedoublonner(bons);
  const bilan = { date: new Date().toISOString().slice(0, 10), lues, gardes: bons.length, produits: produits.length, portions: produits.filter((x) => x.s).length, unites: produits.filter((x) => x.u).length, refus };
  console.log(JSON.stringify(bilan, null, 2));
  // garde-fou : une base anormalement petite ne remplace pas celle en ligne
  const avant = precedent ? JSON.parse(readFileSync(precedent, "utf8")).produits : 0;
  if (produits.length < 100000 || produits.length < avant * 0.9) throw new Error(`Base trop petite : ${produits.length} produits (avant : ${avant}). Rien n'est publié.`);
  const { index, fichiers } = decouper(produits);
  rmSync(sortie, { recursive: true, force: true }); mkdirSync(sortie, { recursive: true });
  for (const [nom, l] of fichiers) writeFileSync(sortie + "/" + nom + ".json", JSON.stringify(l));
  writeFileSync(sortie + "/index.json", JSON.stringify({ date: bilan.date, produits: produits.length, debuts: index }));
  writeFileSync(sortie + "/bilan.json", JSON.stringify(bilan));
  console.log(fichiers.size + " fichiers");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [sortie, source, precedent] = process.argv.slice(2);
  if (!sortie || !source) { console.error("Usage : node scripts/base-marques.mjs <dossier de sortie> <export.csv.gz> [bilan précédent]"); process.exit(1); }
  principal(sortie, source, precedent).catch((e) => { console.error(e); process.exit(1); });
}
