// Contrôle des macros des aliments : ce qui part en correction chez l'IA, et ce qu'on accepte de sa réponse.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMacroCheck, loadFoodData } from "./load-macro-check.mjs";

const { macroIssue, needsMacroFix, macroFixPrompt, readMacroFix } = loadMacroCheck();
const { FOOD_DB, ciqual, off } = loadFoodData();

test("aucune fausse alerte sur la base interne de l'app", () => {
  const bad = FOOD_DB.filter((f) => macroIssue(f)).map((f) => f.name);
  assert.deepEqual(bad, []);
});

test("aucune fausse alerte sur la table Ciqual (alcools, fibres et polyols compris)", () => {
  const bad = ciqual.filter((f) => macroIssue(f)).map((f) => f.name);
  assert.deepEqual(bad, []);
});

test("Open Food Facts (off.json, déjà filtré) : au plus quelques étiquettes signalées (moins de 0,5 %)", () => {
  const n = off.filter((f) => macroIssue(f)).length;
  assert.ok(n < off.length * 0.005, n + " produits signalés sur " + off.length);
});

test("valeurs manquantes : on dit lesquelles", () => {
  assert.deepEqual(macroIssue({ name: "Barre", k: 380, p: 20, c: 40 }), { type: "missing", miss: ["f"] });
  assert.deepEqual(macroIssue({ name: "Yaourt", k: 0, p: 4, c: 5, f: 1, miss: ["k"] }), { type: "missing", miss: ["k"] });
  assert.deepEqual(macroIssue({ name: "X", k: NaN, p: -1, c: 3, f: null }).miss, ["k", "p", "f"]);
});

test("kcal incohérentes avec les macros", () => {
  assert.equal(macroIssue({ name: "Beurre de cacahuète", k: 120, p: 25, c: 12, f: 50 }).type, "incoherent");
  assert.equal(macroIssue({ name: "Blanc de poulet", k: 450, p: 23, c: 0, f: 2 }).why, "kcal");
  assert.equal(macroIssue({ name: "Riz", k: 350, p: 7, c: 78, f: 30 }).why, "range");
  assert.equal(macroIssue({ name: "Huile", k: 1200, p: 0, c: 0, f: 100 }).why, "range");
});

test("valeurs justes : pas d'alerte, même avec les glucides comptés avec ou sans fibres", () => {
  assert.equal(macroIssue({ name: "Blanc de poulet", k: 120, p: 23, c: 0, f: 2 }), null);
  assert.equal(macroIssue({ name: "Framboises", k: 52, p: 1.2, c: 12, f: 0.7, fb: 6.7 }), null);
  assert.equal(macroIssue({ name: "Framboises", k: 43, p: 1.2, c: 4.4, f: 0.7, fb: 6.7 }), null);
  assert.equal(macroIssue({ name: "Eau", k: 0, p: 0, c: 0, f: 0 }), null);
});

test("alcool et produits sans sucres : pas de contrôle des kcal (7 kcal/g, polyols)", () => {
  assert.equal(macroIssue({ name: "Whisky", k: 250, p: 0, c: 0, f: 0 }), null);
  assert.equal(macroIssue({ name: "Bière blonde", k: 43, p: 0.4, c: 3.6, f: 0 }), null);
  assert.equal(macroIssue({ name: "Chewing-gum sans sucres", k: 206, p: 0.2, c: 76, f: 0.2 }), null);
  // mais une valeur manquante reste signalée
  assert.equal(macroIssue({ name: "Vin rouge", k: 85, p: 0.1, c: 2.6 }).type, "missing");
});

test("on ne corrige pas ce que l'IA a déjà donné ni ce que la personne a tapé", () => {
  const bad = { name: "Truc", k: 500, p: 10, c: 10, f: 1 };
  assert.equal(needsMacroFix(bad), true);
  assert.equal(needsMacroFix({ ...bad, custom: true, source: "user" }), false);
  assert.equal(needsMacroFix({ ...bad, custom: true, source: "ia" }), false);
  assert.equal(needsMacroFix({ ...bad, custom: true, source: "iafix" }), false);
  // un produit scanné garde les valeurs de l'étiquette : on le corrige
  assert.equal(needsMacroFix({ ...bad, custom: true, source: "user", barcode: "3017620422003" }), true);
  assert.equal(needsMacroFix({ name: "Poulet", k: 120, p: 23, c: 0, f: 2 }), false);
});

test("la demande à l'IA montre les valeurs connues et les manquantes", () => {
  const p = macroFixPrompt([{ name: "Barre protéinée – Marque", k: 380, p: 20, c: 40, miss: ["f"] }, { name: "Skyr", k: 0, p: 10, c: 4, f: 0.2, miss: ["k"], fb: 0 }]);
  assert.match(p, /1\. Barre protéinée – Marque : 380 kcal, protéines 20 g, glucides 40 g, lipides \? g/);
  assert.match(p, /2\. Skyr : \? kcal, protéines 10 g, glucides 4 g, lipides 0\.2 g, fibres 0 g/);
  assert.match(p, /"items"/);
});

test("réponse de l'IA : gardée seulement si complète et cohérente", () => {
  const f = { name: "Barre protéinée", k: 380, p: 20, c: 40 };
  assert.deepEqual(readMacroFix(f, { kcal: 375, protein: 20, carbs: 40, fat: 15 }), { k: 375, p: 20, c: 40, f: 15 });
  assert.deepEqual(readMacroFix(f, { kcal: "375", protein: "20,5", carbs: 40, fat: 15 }), { k: 375, p: 20.5, c: 40, f: 15 });
  assert.equal(readMacroFix(f, { kcal: 375, protein: 20, carbs: 40 }), null);           // lipides absents
  assert.equal(readMacroFix(f, { kcal: 900, protein: 20, carbs: 40, fat: 15 }), null);  // kcal incohérentes
  assert.equal(readMacroFix(f, { kcal: 375, protein: -2, carbs: 40, fat: 15 }), null);
  assert.equal(readMacroFix(f, null), null);
});
