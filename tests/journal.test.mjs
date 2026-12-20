// Journal du jour (journal.js) : totaux, fibres, fer et oméga-3.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const ctx = vm.createContext({});
vm.runInContext(read("../nutrition.js") + "\n" + read("../journal.js") +
  "\n;globalThis.__j = { FIBER_GOAL, dayTotals, nameIndex, dayFiber, dayMicro, decimalTxt };", ctx);
const J = ctx.__j;
const plain = (o) => JSON.parse(JSON.stringify(o));

test("objectif de fibres : 30 g", () => assert.equal(J.FIBER_GOAL, 30));

test("totaux du jour", () => {
  const t = J.dayTotals([
    { kcal: 250, protein: 20, carbs: 30, fat: 5 },
    { kcal: 100.5, protein: 2.5, carbs: 10, fat: 6 },
  ]);
  assert.deepEqual(plain(t), { kcal: 350.5, protein: 22.5, carbs: 40, fat: 11 });
});

test("totaux : une valeur absente ou abîmée compte 0, jamais NaN", () => {
  const t = J.dayTotals([{ kcal: 200 }, { kcal: "abc", protein: null, carbs: undefined, fat: 3 }, {}]);
  assert.deepEqual(plain(t), { kcal: 200, protein: 0, carbs: 0, fat: 3 });
  assert.deepEqual(plain(J.dayTotals(undefined)), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
});

test("index par nom : accents et majuscules ignorés, nom anglais aussi, la première liste gagne", () => {
  const perso = [{ name: "Pâtes maison", fb: 5 }];
  const base = [{ name: "PATES maison", fb: 3 }, { name: "Lentilles cuites", en: "Cooked lentils", fb: 8 }, { name: "Sans fibres connues" }];
  const m = J.nameIndex([perso, base], (f) => (typeof f.fb === "number" ? f.fb : undefined));
  assert.equal(m.get("pates maison"), 5);
  assert.equal(m.get("cooked lentils"), 8);
  assert.equal(m.has("sans fibres connues"), false);
});

test("fibres du jour : inconnu = N/A (pas 0), compléments ignorés", () => {
  const fib = { Pomme: 3, Riz: 0.6 };
  const r = J.dayFiber([
    { name: "Pomme" }, { name: "Riz" }, { name: "Plat inconnu" }, { name: "Whey", fromSupplement: true },
  ], (e) => fib[e.name] ?? null);
  assert.equal(Math.round(r.sum * 10) / 10, 3.6);
  assert.equal(r.na, 1);
});

test("fer et oméga-3 : calculés au prorata du poids", () => {
  const micro = { Lentilles: { fe: 3.3, o3: 0.1 }, Noix: { fe: 2.9, o3: 9 } };
  const r = plain(J.dayMicro([
    { name: "Lentilles", grams: 200 },   // fer 6,6 mg ; oméga-3 0,2 g
    { name: "Noix", grams: 30 },         // fer 0,87 mg ; oméga-3 2,7 g
    { name: "Inconnu", grams: 100 },
    { name: "Noix", grams: 0 },          // 0 g : pas de donnée
  ], (e) => micro[e.name]));
  assert.equal(Math.round(r.fe * 100) / 100, 7.47);
  assert.equal(Math.round(r.o3 * 100) / 100, 2.9);
  assert.equal(r.feNa, 2);
  assert.equal(r.o3Na, 2);
});

test("affichage des nombres : une décimale sous 10, virgule en français", () => {
  assert.equal(J.decimalTxt(3.44, "fr"), "3,4");
  assert.equal(J.decimalTxt(3.44, "en"), "3.4");
  assert.equal(J.decimalTxt(12.6, "fr"), "13");
});
