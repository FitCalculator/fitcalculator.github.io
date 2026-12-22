// Règle d'or : tout produit scanné rejoint la base commune (table foods), sans doublon ni valeur douteuse.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadNutrition } from "./load-nutrition.mjs";

const { sharedFoodRow, barcodeOf, barcodeOk, scannedCode } = loadNutrition();
const jacquet = { name: "Pain complet – Jacquet (825 g)", k: 264, p: 8.5, c: 42, f: 5.2, fb: 6.1, serving: 33, barcode: "3029330071280", source: "user" };

test("la ligne garde la marque, le code, les macros, les fibres et la portion", () => {
  assert.deepEqual(sharedFoodRow(jacquet), {
    name: "Pain complet – Jacquet (825 g)", name_key: "pain complet jacquet 825 g #3029330071280", barcode: "3029330071280", source: "scan",
    kcal: 264, protein: 8.5, carbs: 42, fat: 5.2, state: null, fiber: 6.1, serving: 33, unit: null, estimated: false,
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
  // premier chiffre oublié (imprimé à part) : retrouvé, code réel du magnésium d'Ilias
  assert.equal(barcodeOf("055950 625341"), "5055950625341");
  assert.equal(barcodeOf("96385074"), "96385074");
});

test("les colonnes envoyées et lues existent dans le schéma", () => {
  const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
  const sql = read("supabase/migrations/20261214190000_schema_snapshot.sql").match(/create table public\.foods \(([\s\S]*?)\n\);/)[1]
    + read("supabase/migrations/20261222100000_foods_scan_details.sql") + read("supabase/migrations/20261222110000_foods_unit.sql")
    + read("supabase/migrations/20261222130000_signalements.sql");
  const cols = [...Object.keys(sharedFoodRow(jacquet)), ...read("auth.js").match(/from\("foods"\)\.select\("([^"]+)"/)[1].split(",")];
  for (const c of cols) assert.match(sql, new RegExp("\\b" + c + " (text|numeric|uuid|boolean|timestamptz)"), c);
});

test("aucune écriture directe dans la base commune : fonction relue à la source, ou saisie comptée", () => {
  const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
  assert.doesNotMatch(read("auth.js"), /from\("foods"\)\s*\.(insert|upsert|update|delete)/);
  const sql = read("supabase/migrations/20261222120000_foods_confiance.sql");
  assert.match(sql, /revoke insert, update, delete on public\.foods from authenticated/);
  // un signalement est un ticket : il ne modifie et ne masque aucun produit
  const report = read("supabase/migrations/20261222130000_signalements.sql").match(/create function public\.food_report\([\s\S]*?end \$\$;/)[0];
  assert.match(report, /insert into public\.food_reports/);
  assert.doesNotMatch(report, /(update|delete from|insert into) public\.foods\b/);
  // les paramètres envoyés par l'app sont ceux de la fonction SQL
  const params = sql.match(/function public\.food_submit\(([\s\S]*?)\)\n/)[1].match(/p_\w+/g);
  const sent = read("auth.js").match(/rpc\("food_submit", \{([^}]*)\}/)[1].match(/p_\w+/g);
  assert.deepEqual([...sent].sort(), [...params].sort());
});

test("gélules sans calories : partagées avec leur nombre", () => {
  const r = sharedFoodRow({ name: "Magnésium bisglycinate – Solgar", k: 0, p: 0, c: 0, f: 0, barcode: "3401560000009", serving: 2, unit: "gelule" });
  assert.equal(r.kcal, 0); assert.equal(r.serving, 2); assert.equal(r.unit, "gelule");
});

test("chiffre de contrôle : un code mal tapé est refusé", () => {
  for (const ok of ["3029330071280", "3518681004691", "0705016357208", "96385074"]) assert.equal(barcodeOk(ok), true, ok);
  for (const ko of ["3029330071281", "3029330017280", "12345", ""]) assert.equal(barcodeOk(ko), false, ko);
});

test("caméra : codes de pharmacie acceptés, autres codes ignorés", () => {
  assert.equal(scannedCode("3029330071280", "ean_13"), "3029330071280");
  assert.equal(scannedCode("3029330071280", "CODE_128"), "3029330071280");
  assert.equal(scannedCode("0103029330071280172812311012AB", "data_matrix"), "3029330071280");
  assert.equal(scannedCode("]d2\u001d010302933007128017281231", "DATA_MATRIX"), "3029330071280");
  assert.equal(scannedCode("LOT12345678", "code_39"), "");
  assert.equal(scannedCode("3029330071281", "code_128"), "");
  assert.equal(scannedCode("055950625341", "code_128"), "");
  assert.equal(scannedCode("705016357208", "code_128"), "0705016357208");
});
