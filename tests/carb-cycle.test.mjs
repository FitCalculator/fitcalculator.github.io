// Glucides selon les jours de séance (nutrition.js : carbShift, dayGoals).
import test from "node:test";
import assert from "node:assert/strict";
import { loadNutrition } from "./load-nutrition.mjs";

const { carbShift, dayGoals } = loadNutrition();
const base = { kcal: 2260, prot: 168, carb: 250, fat: 72 };

test("4 séances : +50 g les jours de séance, −65 g les jours de repos", () => {
  // 20 % de 250 = 50 ; 50 × 4 / 3 = 66,7 → 65 (arrondi à 5 g)
  assert.deepEqual(carbShift(250, 4, true), { up: 50, down: 65 });
  assert.deepEqual(dayGoals(base, 4, true, true), { kcal: 2460, prot: 168, carb: 300, fat: 72, train: true, shift: 50 });
  assert.deepEqual(dayGoals(base, 4, true, false), { kcal: 2000, prot: 168, carb: 185, fat: 72, train: false, shift: -65 });
});

test("même moyenne sur la semaine, à l'arrondi de 5 g près", () => {
  for (const carb of [120, 180, 250, 320, 400]) {
    for (let n = 1; n <= 6; n++) {
      const { up, down } = carbShift(carb, n, true);
      assert.ok(Math.abs(n * up - (7 - n) * down) <= 5 * Math.max(n, 7 - n), `carb ${carb}, ${n} séances`);
    }
  }
});

test("protéines et lipides ne bougent jamais", () => {
  for (const train of [true, false]) {
    const g = dayGoals(base, 3, true, train);
    assert.equal(g.prot, base.prot);
    assert.equal(g.fat, base.fat);
  }
});

test("désactivé, 0 ou 7 jours de séance : même objectif tous les jours", () => {
  const same = { ...base, train: false, shift: 0 };
  assert.deepEqual(dayGoals(base, 4, false, true), same);
  assert.deepEqual(dayGoals(base, 0, true, true), same);
  assert.deepEqual(dayGoals(base, 7, true, true), same);
});

test("jamais moins de 50 g de glucides un jour de repos", () => {
  const low = { kcal: 1500, prot: 160, carb: 60, fat: 70 };
  // 20 % de 60 = 12 → 10 ; 10 × 5 / 2 = 25 → 25 ; 60 − 25 = 35 → borné à 50
  const g = dayGoals(low, 5, true, false);
  assert.equal(g.carb, 50);
  assert.equal(g.kcal, 1500 - 10 * 4);
});
