// Compléments scannés : de la fiche Open Food Facts à la dose. Les fiches sont de vrais produits (relevées le 22/12/2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadNutrition } from "./load-nutrition.mjs";

const { offLabel, suppFromLabel, suppDose } = loadNutrition();
const WHEY = { id: "isolate", grams: 30 }, NONE = { id: "none", grams: 5 };
const pr = (k, p, c, f, serving) => ({ serving_quantity: serving, nutriments: { "energy-kcal_100g": k, proteins_100g: p, carbohydrates_100g: c, fat_100g: f } });
const supp = (name, product, type) => suppFromLabel({ name, ...offLabel(product) }, type);

test("whey : la dose de l'étiquette donne les macros de la marque", () => {
  const s = supp("Pure Isolate 100% Whey – Eafit (750 g)", pr(370, 83.3333333333333, 3.33333333333333, 5.33333333333333, "30"), WHEY);
  assert.equal(s.name, "Pure Isolate 100% Whey – Eafit");
  assert.equal(s.grams, 30);
  assert.deepEqual(suppDose(s.per100, 30), { k: 111, p: 25, c: 1, f: 1.6 });
  assert.deepEqual(suppDose(s.per100, 60), { k: 222, p: 50, c: 2, f: 3.2 });
});

test("fiche remplie par dose au lieu de 100 g : corrigée", () => {
  const s = supp("Pure whey 100% isolate chocolat – Decathlon", pr(115, 25, 2.3, 0.6, 30), WHEY);
  assert.equal(s.perDose, true);
  assert.deepEqual(suppDose(s.per100, 30), { k: 115, p: 25, c: 2.3, f: 0.6 });
});

test("fiche normale, boisson ou produit d'une autre famille : pas de correction par dose", () => {
  assert.equal(supp("Clear Whey Isolate Zero – IronMaxx", pr(338, 80, 2.1, 0.5, 30), WHEY).perDose, false);
  assert.equal(supp("Whey drink", pr(50, 8, 4, 0.2, 60), WHEY).perDose, false);
  assert.equal(supp("Truc", pr(115, 25, 2.3, 0.6, 30), null).perDose, false);
});

test("dose absente : dose habituelle pour une poudre protéinée, rien d'inventé pour le reste", () => {
  const w = supp("Whey Isolate Native Vanille – Nutri&Co", pr(371, 90, 4.5, 2), WHEY);
  assert.equal(w.grams, 30); assert.equal(w.doseFrom, "type");
  const o = supp("Omega-3 1000 – Mivolis", pr(753, 21, 4.5, 73), NONE);
  assert.equal(o.grams, 0); assert.equal(o.doseFrom, null);
  assert.deepEqual(suppDose(o.per100, 0), { k: 0, p: 0, c: 0, f: 0 });
});

test("poids du pot saisi comme dose : ignoré, sauf gainer", () => {
  assert.equal(supp("Creatina – Artfit", pr(0, 0, 0, 0, 200), NONE).grams, 0);
  assert.equal(supp("Mass gainer", pr(380, 20, 65, 4, 150), { id: "gainer", grams: 150 }).grams, 150);
});

test("valeurs manquantes : signalées ; les kcal seules se calculent", () => {
  assert.deepEqual(supp("Whey isolate", pr(366.7, 90, undefined, undefined, 30), WHEY).miss, ["c", "f"]);
  const none = supp("Creatine Monohydrate", { serving_quantity: 4.5, nutriments: {} }, NONE);
  assert.equal(none.miss.length, 4); assert.equal(none.grams, 4.5);
  const k = supp("Whey", pr(undefined, 80, 5, 5, 30), WHEY);
  assert.deepEqual(k.miss, []); assert.equal(Math.round(k.per100.k), 385);
});

test("kJ seuls et produit introuvable", () => {
  assert.equal(offLabel({ nutriments: { energy_100g: 1548 } }).k, 370);
  assert.deepEqual(offLabel(undefined).miss, ["k", "p", "c", "f"]);
});
