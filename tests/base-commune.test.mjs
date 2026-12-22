// Règle d'or : tout produit scanné rejoint la base commune (table foods), sans doublon ni valeur douteuse.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadNutrition } from "./load-nutrition.mjs";

const { sharedFoodRow, barcodeOf } = loadNutrition();
const jacquet = { name: "Pain complet – Jacquet (825 g)", k: 264, p: 8.5, c: 42, f: 5.2, fb: 6.1, serving: 33, barcode: "3029330071280", source: "user" };

test("la ligne garde la marque, le code, les macros, les fibres et la portion", () => {
  assert.deepEqual(sharedFoodRow(jacquet), {
    name: "Pain complet – Jacquet (825 g)", name_key: "pain complet jacquet 825 g #3029330071280", barcode: "3029330071280", source: "scan",
    kcal: 264, protein: 8.5, carbs: 42, fat: 5.2, state: null, fiber: 6.1, serving: 33, estimated: false,
  });
});

test("valeurs manquantes, incohérentes ou sans code-barres : rien n'est partagé", () => {
  assert.equal(sharedFoodRow({ ...jacquet, miss: ["k"] }), null);
  assert.equal(sharedFoodRow({ ...jacquet, k: 900 }), null);
  assert.equal(sharedFoodRow({ ...jacquet, p: undefined }), null);
  assert.equal(sharedFoodRow({ ...jacquet, barcode: undefined }), null);
});

test("macros corrigées par l'IA : partagées, mais signalées", () => {
  assert.equal(sharedFoodRow({ ...jacquet, source: "iafix" }).estimated, true);
});

test("arrondis d'étiquette au-dessus de 100 g : ramenés à 100 g au plus (contrainte de la base)", () => {
  const r = sharedFoodRow({ name: "Sucre vanillé", k: 400, p: 0.4, c: 100, f: 0.4, barcode: "12345678" });
  assert.ok(r.protein + r.carbs + r.fat <= 100);
});

test("un même produit a un seul code : UPC à 12 chiffres = EAN-13 avec un 0", () => {
  assert.equal(barcodeOf("705016357208"), "0705016357208");
  assert.equal(barcodeOf("3029330071280"), "3029330071280");
  assert.equal(barcodeOf("96385074"), "96385074");
});

test("les colonnes envoyées et lues existent dans le schéma", () => {
  const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
  const sql = read("supabase/migrations/20261214190000_schema_snapshot.sql").match(/create table public\.foods \(([\s\S]*?)\n\);/)[1]
    + read("supabase/migrations/20261222100000_foods_scan_details.sql");
  const cols = [...Object.keys(sharedFoodRow(jacquet)), ...read("auth.js").match(/from\("foods"\)\.select\("([^"]+)"/)[1].split(",")];
  for (const c of cols) assert.match(sql, new RegExp("\\b" + c + " (text|numeric|uuid|boolean)"), c);
});

test("pas d'upsert sur le code-barres : l'index unique est partiel, la base le refuse", () => {
  const auth = readFileSync(new URL("../auth.js", import.meta.url), "utf8");
  assert.doesNotMatch(auth, /from\("foods"\)\s*\.upsert/);
});
