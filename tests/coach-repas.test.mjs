// Coach repas (coach-repas.js) : recettes types, portions ajustées, cible de chaque repas.
import test from "node:test";
import assert from "node:assert/strict";
import { loadCoach, loadNutrition, loadFoodData } from "./load-nutrition.mjs";

const C = loadCoach();
const { normTxt } = loadNutrition();
const { FOOD_DB } = loadFoodData();
const byKey = new Map(FOOD_DB.map((f) => [normTxt(f.name), f]));
const allTemplates = Object.entries(C.MEAL_TEMPLATES).flatMap(([list, ts]) => ts.map((t) => ({ list, t })));

test("chaque ingrédient des recettes existe dans la base de l'app (sinon la recette disparaît sans prévenir)", () => {
  const missing = [];
  for (const { list, t } of allTemplates) for (const sl of t.slots)
    for (const k of sl.key.split("|")) if (!byKey.has(k)) missing.push(list + " · " + t.title + " · " + k);
  assert.deepEqual(missing, []);
});

test("les recettes végétales ne contiennent ni viande ni poisson", () => {
  const bad = [];
  for (const { t } of allTemplates) if (t.vegOnly) for (const sl of t.slots)
    for (const k of sl.key.split("|")) if (C.dietOf(byKey.get(k)) === "omni") bad.push(t.title + " · " + k);
  assert.deepEqual(bad, []);
});

test("régime d'un aliment d'après son nom", () => {
  assert.equal(C.dietOf("Blanc de poulet (cuit)"), "omni");
  assert.equal(C.dietOf("Saumon"), "omni");
  assert.equal(C.dietOf("Skyr"), "vegetarien");
  assert.equal(C.dietOf("Œufs durs"), "vegetarien");
  assert.equal(C.dietOf("Tofu nature"), "vegan");
  assert.equal(C.dietOf("Lait d'amande"), "vegan");
  assert.equal(C.dietOf("Steak végétal"), "vegan");
});

// Aliments fictifs aux valeurs rondes : la bonne réponse se calcule à la main.
const PROT = { name: "Protéine test", k: 100, p: 25, c: 0, f: 0 };
const FEC = { name: "Féculent test", k: 350, p: 0, c: 87.5, f: 0 };
const GRAS = { name: "Huile test", k: 900, p: 0, c: 0, f: 100 };

test("portions : 200 g de protéine et 100 g de féculent pour 50 g de protéines et 87,5 g de glucides", () => {
  const slots = [
    { role: "P", g: 100, r: [50, 300, 5], f: PROT },
    { role: "C", g: 100, r: [0, 300, 5], f: FEC },
  ];
  const items = C.fitPortions(slots, { kcal: 550, protein: 50, carbs: 87.5, fat: 0 });
  assert.deepEqual(items.map((i) => [i.name, i.grams]), [["Protéine test", 200], ["Féculent test", 100]]);
});

test("portions : la matière grasse disparaît quand il ne reste plus de lipides", () => {
  const slots = [
    { role: "P", g: 100, r: [50, 300, 5], f: PROT },
    { role: "F", g: 10, r: [0, 15, 5], f: GRAS },
  ];
  const items = C.fitPortions(slots, { kcal: 200, protein: 50, carbs: 0, fat: 0 });
  assert.deepEqual(items.map((i) => i.name), ["Protéine test"]);
});

test("portions : toujours dans les limites de chaque ingrédient", () => {
  const targets = [
    { kcal: 300, protein: 20, carbs: 35, fat: 8 },
    { kcal: 700, protein: 45, carbs: 80, fat: 20 },
    { kcal: 800, protein: 70, carbs: 120, fat: 25 },
  ];
  const out = [];
  for (const { list, t } of allTemplates) {
    const slots = t.slots.map((sl) => ({ ...sl, f: byKey.get(sl.key.split("|")[0]) }));
    for (const T of targets) for (const it of C.fitPortions(slots, T)) {
      const sl = slots.find((s) => s.f.name === it.name);
      if (it.grams < sl.r[0] || it.grams > sl.r[1]) out.push(list + " · " + t.title + " · " + it.name + " " + it.grams + " g");
    }
  }
  assert.deepEqual(out, []);
});

test("un déjeuner de 700 kcal / 45 g de protéines trouve au moins 20 plats à ±10 % des calories et ±15 % des protéines", () => {
  const T = { kcal: 700, protein: 45, carbs: 80, fat: 20 };
  const good = C.MEAL_TEMPLATES.main.filter((t) => !t.vegOnly).filter((t) => {
    const slots = t.slots.map((sl) => ({ ...sl, f: byKey.get(sl.key.split("|")[0]) }));
    const tot = C.totalOf(C.fitPortions(slots, T));
    return Math.abs(tot.kcal - T.kcal) <= 70 && Math.abs(tot.protein - T.protein) <= 6.75;
  });
  assert.ok(good.length >= 20, good.length + " plats seulement");
});

test("famille du féculent", () => {
  assert.equal(C.starchOf([{ name: "Pâtes complètes (cuites)" }]), "pasta");
  assert.equal(C.starchOf([{ name: "Riz basmati (cuit)" }]), "rice");
  assert.equal(C.starchOf([{ name: "Purée de pommes de terre" }]), "potato");
  assert.equal(C.starchOf([{ name: "Quinoa (cuit)" }]), "grain");
  assert.equal(C.starchOf([{ name: "Blanc de poulet" }]), "");
});

const ctxAt = (time, mealsDone, left) => ({ time, mealsDone, left, goal: { kcal: 2200 }, trainedToday: false });

test("repas restants selon l'heure et ce qui est déjà noté", () => {
  assert.deepEqual(C.remainingMeals(ctxAt("08:00", [])), ["breakfast", "lunch", "snack", "dinner"]);
  assert.deepEqual(C.remainingMeals(ctxAt("12:00", ["breakfast"])), ["lunch", "snack", "dinner"]);
  assert.deepEqual(C.remainingMeals(ctxAt("16:00", ["breakfast", "lunch"])), ["snack", "dinner"]);
  assert.deepEqual(C.remainingMeals(ctxAt("21:00", [])), ["dinner"]);
  assert.deepEqual(C.remainingMeals(ctxAt("21:00", ["breakfast", "lunch", "snack", "dinner"])), ["snack"]);
  // 2 repas voulus : on garde le déjeuner et le dîner
  assert.deepEqual(C.remainingMeals(ctxAt("08:00", []), 2), ["lunch", "dinner"]);
});

test("cible d'un repas : un déjeuner ne dépasse jamais 800 kcal", () => {
  const T = C.mealTarget(ctxAt("12:00", ["breakfast"], { kcal: 2500, protein: 150, carbs: 300, fat: 70 }), "lunch");
  assert.ok(T.kcal <= C.MAIN_MAX);
  assert.ok(T.protein <= 70);
});

test("cible d'un repas : le dernier repas de la journée prend tout ce qui reste (sous le plafond)", () => {
  const left = { kcal: 600, protein: 40, carbs: 60, fat: 20 };
  const T = C.mealTarget(ctxAt("20:30", ["breakfast", "lunch", "snack"], left), "dinner");
  assert.deepEqual(T, left);
});

test("cible d'un repas : jamais négative quand la journée est dépassée", () => {
  const T = C.mealTarget(ctxAt("12:00", ["breakfast"], { kcal: -200, protein: 10, carbs: -5, fat: 3 }), "lunch");
  for (const v of Object.values(T)) assert.ok(v >= 0);
});
