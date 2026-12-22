// Grande base de marques : tri des fiches Open Food Facts (scripts/base-marques.mjs), découpage en petits fichiers,
// et lecture par l'app (produits.js) : une recherche doit donner les mêmes produits que si toute la base était chargée.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { decouper, dedoublonner, doseDe, estAberrant, estComplement, ficheSansMacros, portion, reperes, trierFiche } from "../scripts/base-marques.mjs";

const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const ctx = vm.createContext({});
vm.runInContext(read("../nutrition.js") + "\n" + read("../recherche-aliments.js") + "\n" + read("../produits.js") +
  "\n;globalThis.m = { makeProduits, produitsPlan, foodQueryToks, listHits, normTxt, PRODUITS_MAX };", ctx);
const M = ctx.m;

const fiche = (o) => ({ product_name: "Lasagnes bolognaise", brands: "Marie", countries_tags: "en:france", unique_scans_n: "3",
  "energy-kcal_100g": "142", "proteins_100g": "7", "carbohydrates_100g": "13", "fat_100g": "6.5", "fiber_100g": "1.2", ...o });

test("une fiche complète et cohérente est gardée telle quelle", () => {
  const x = trierFiche(fiche());
  assert.deepEqual([x.n, x.b, x.k, x.p, x.c, x.f, x.fb], ["Lasagnes bolognaise", "Marie", 142, 7, 13, 6.5, 1.2]);
});

test("fiches écartées : vides, impossibles, incohérentes, signalées, sans marque, vendues ailleurs", () => {
  const refus = (o) => trierFiche(fiche(o));
  assert.equal(refus({ "proteins_100g": "" }), "valeurs manquantes");
  assert.equal(refus({ "energy-kcal_100g": "0", "proteins_100g": "0", "carbohydrates_100g": "0", "fat_100g": "0", "fiber_100g": "" }), "fiche vide");
  assert.equal(refus({ "energy-kcal_100g": "420" }), "calories incohérentes");
  assert.equal(refus({ "carbohydrates_100g": "98", "energy-kcal_100g": "480" }), "valeur impossible");
  assert.equal(refus({ "sugars_100g": "40" }), "valeur impossible");
  assert.equal(refus({ data_quality_errors_tags: "en:nutrition-packaging-as-sold-100g-energy-value-in-kcal-does-not-match-value-in-kj" }), "erreur signalée par Open Food Facts");
  assert.equal(refus({ brands: "", unique_scans_n: "" }), "sans marque");
  assert.equal(refus({ countries_tags: "en:united-states" }), "autre pays");
  assert.equal(typeof refus({ countries_tags: "en:united-kingdom", brands: "Myprotein" }), "object", "les marques de sport sont gardées partout");
});

test("eau et boissons sans sucres à 0 kcal gardées ; kJ utilisés si les kcal manquent ou se trompent", () => {
  const zero = { "energy-kcal_100g": "0", "proteins_100g": "0", "carbohydrates_100g": "0", "fat_100g": "0", "fiber_100g": "" };
  assert.equal(trierFiche(fiche({ ...zero, product_name: "Coca-Cola zéro", brands: "Coca-Cola" })).k, 0);
  assert.equal(trierFiche(fiche({ "energy-kcal_100g": "", "energy-kj_100g": "594" })).k, 142);
  assert.equal(trierFiche(fiche({ "energy-kcal_100g": "594", "energy-kj_100g": "594" })).k, 142);
});

test("une étiquette remplie par portion est repérée par comparaison, pas une version allégée", () => {
  const f = (n, k, cat = "en:biscuits") => ({ n, b: "X", k, p: 6, c: 65, f: 18, fb: 3, x: "", vues: 1, date: 0, cat });
  const rep = reperes(Array.from({ length: 40 }, (_, i) => f("Biscuit " + i, 440 + i)));
  assert.equal(estAberrant(f("Biscuit raisins", 74), rep), true);
  assert.equal(estAberrant(f("Biscuit raisins", 430), rep), false);
  assert.equal(estAberrant(f("Biscuit allégé", 200), rep), false);
  assert.equal(estAberrant(f("Compote", 60, "en:compotes"), rep), false);
});

test("doublons : les fiches qui s'accordent l'emportent sur l'isolée", () => {
  const f = (k, vues) => ({ n: "Skyr nature", b: "Danone", k, p: 10, c: 4, f: 0, fb: null, x: "", vues, date: 0 });
  const r = dedoublonner([f(57, 5), f(58, 2), f(150, 1)]);
  assert.equal(r.length, 1);
  assert.equal(r[0].k, 57);
  assert.equal(r[0].vues, 8);
});

test("recherche dans la base découpée : mêmes résultats qu'avec toute la base, en lisant peu de fichiers", async () => {
  const genres = ["Yaourt", "Lasagnes", "Pizza", "Biscuits", "Salade", "Poulet"], gouts = ["nature", "chocolat", "tomate", "citron", "fromage"];
  const marques = ["Marie", "Danone", "Carrefour", "Auchan", "Sodebo", "Fleury Michon", "Bjorg"];
  const base = [];
  for (let i = 0; i < 9000; i++) base.push({ n: `${genres[i % 6]} ${gouts[(i * 7) % 5]} ${i}`, b: marques[(i * 11) % 7], k: 100, p: 5, c: 10, f: 4, fb: 1, x: i % 7 ? "" : "Repere", vues: 9000 - i });
  const { index, fichiers } = decouper(base);
  const lus = [];
  const pool = [];
  const db = M.makeProduits(async (c) => {
    if (c === "index.json") return { date: "2026-12-22", debuts: index };
    const nom = c.split(".json")[0]; lus.push(nom);
    if (!fichiers.has(nom)) throw new Error("fichier absent : " + nom);
    return fichiers.get(nom);
  }, (l) => pool.push(...l), async () => { throw new Error("pas de secours attendu"); });
  const toute = decouper(base).fichiers && base.map((x) => ({ name: x.n + " – " + x.b, hay: " " + M.normTxt(x.n + " " + x.b + " " + x.x) }));
  for (const q of ["yaourts chocolat danone", "pizza sodebo", "lasagnes fleury michon", "poulet 137", "salade repere", "yaourt xyz", "bjo citron"]) {
    await db.preparer(q);
    assert.ok(db.pret(q), q);
    const toks = [...M.foodQueryToks(q)], ok = (f) => toks.every((t) => f.hay.includes(" " + t));
    assert.deepEqual([...db.liste(q)].filter(ok).map((f) => f.name).sort(), toute.filter(ok).map((f) => f.name).sort(), q);
  }
  assert.ok(new Set(lus).size === lus.length, "aucun fichier lu deux fois");
  lus.length = 0;
  await db.preparer("carrefour");
  assert.equal(db.liste("carrefour").length > 0, true);
  assert.ok(lus.length <= 1, "un seul mot : un seul fichier");
  assert.equal(new Set(pool.map((f) => f.name)).size, pool.length, "pas de doublon dans les produits chargés");
});

test("index introuvable : l'ancienne base sert de secours ; hors ligne, on réessaie plus tard", async () => {
  const db = M.makeProduits(async () => { throw new Error("404"); }, () => {}, async () => [["Nutella", "Ferrero", 539, 6.3, 57.5, 30.9, null]]);
  await db.preparer("nutella");
  assert.ok(db.pret("nutella"));
  assert.equal(db.liste("nutella")[0].name, "Nutella – Ferrero");
  let essais = 0;
  const off = M.makeProduits(async () => { essais++; throw new Error("hors ligne"); }, () => {}, async () => { throw new Error("hors ligne"); });
  await off.preparer("nutella"); await off.preparer("nutella");
  assert.equal(off.pret("nutella"), false);
  assert.equal(essais, 2);
});

test("poids d'une tranche ou d'une portion lu sur l'étiquette", () => {
  assert.deepEqual(portion("39.3 g (1 tranche, contient 14 portions)", "39.3"), { s: 39.3, u: "tranche", g: 39.3 });
  assert.deepEqual(portion("Une tranche (21,6 g)", "21.6"), { s: 21.6, u: "tranche", g: 21.6 });
  assert.deepEqual(portion("2 slices (50 g)", "50"), { s: 50, u: "tranche", g: 25 });
  assert.deepEqual(portion("4 petits biscuits 33 g", "33"), { s: 33, u: "piece", g: 8.3 });
  assert.deepEqual(portion("30 g", "30"), { s: 30 });
  assert.deepEqual(portion("100g", "100"), {});
  assert.deepEqual(portion("", ""), {});
});

test("compléments : gardés tous pays, même sans macros, avec leur dose, sans chiffres inventés", async () => {
  const mg = { product_name: "Magnésium bisglycinate", brands: "Solgar", countries_tags: "en:united-states", serving_size: "2 gélules (1,4 g)", serving_quantity: "1.4" };
  assert.equal(estComplement(mg), true);
  assert.equal(estComplement({ brands: "Inconnue", categories_tags: "en:dietary-supplements,en:magnesium-supplements" }), true);
  assert.equal(estComplement({ brands: "Bulk Barn", categories_tags: "en:biscuits" }), false, "marque voisine");
  assert.equal(estComplement({ brands: "Kellogg's", categories_tags: "en:breakfast-cereals-fortified-with-vitamins-and-chemical-elements" }), false);
  const x = ficheSansMacros(mg);
  assert.deepEqual([x.n, x.b, x.k, x.u, x.g], ["Magnésium bisglycinate", "Solgar", null, "gelule", 2]);
  assert.deepEqual(doseDe({ serving_size: "1 scoop (30 g)", serving_quantity: "30" }), { s: 30 });
  assert.deepEqual(doseDe({ serving_size: "3 capsules" }), { u: "gelule", g: 3 });
  assert.equal(ficheSansMacros({ product_name: "Zinc" }), null, "sans marque");
  const { index, fichiers } = decouper([x]);
  const db = M.makeProduits(async (c) => (c === "index.json" ? { date: "", debuts: index } : fichiers.get(c.split(".json")[0])), () => {}, async () => []);
  await db.preparer("magnesium solgar");
  const p = db.liste("magnesium solgar")[0];
  assert.deepEqual([p.name, p.unit, p.serving, [...p.miss].join("")], ["Magnésium bisglycinate – Solgar", "gelule", 2, "kpcf"]);
});
