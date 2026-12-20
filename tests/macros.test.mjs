import test from "node:test";
import assert from "node:assert/strict";
import { loadNutrition } from "./load-nutrition.mjs";

const { PHASE_FACTOR, ACTIVITY_BY_FREQ, computeGoals, energyOf } = loadNutrition();

test("multiplicateurs d'activité selon les séances par semaine", () => {
  assert.deepEqual(ACTIVITY_BY_FREQ, { 2: 1.375, 3: 1.465, 4: 1.55, 5: 1.64 });
});

test("ajustement selon l'objectif : sèche −18 %, maintien 0 %, prise de masse +10 %", () => {
  assert.deepEqual(PHASE_FACTOR, { cut: 0.82, maintien: 1.0, bulk: 1.1 });
});

test("homme 80 kg, 180 cm, 30 ans, 4 séances, sèche", () => {
  // BMR = 10×80 + 6,25×180 − 5×30 + 5 = 1780 ; ×1,55 = 2759 ; ×0,82 = 2262 → 2260
  // protéines 2,1×80 = 168 ; lipides 0,9×80 = 72 ; glucides (2260 − 672 − 648)/4 = 235
  assert.deepEqual(computeGoals(80, 180, 30, "homme", "cut", 4, "omni"),
    { kcal: 2260, prot: 168, fat: 72, carb: 235 });
});

test("femme 60 kg, 165 cm, 25 ans, 3 séances, maintien (−161)", () => {
  // BMR = 600 + 1031,25 − 125 − 161 = 1345,25 ; ×1,465 = 1970,8 → 1970
  assert.deepEqual(computeGoals(60, 165, 25, "femme", "maintien", 3, "omni"),
    { kcal: 1970, prot: 126, fat: 54, carb: 245 });
});

test("prise de masse : +10 % et protéines à 1,8 g/kg", () => {
  // 1780 × 1,64 × 1,10 = 3211 → 3210 ; prot 1,8×80 = 144
  assert.deepEqual(computeGoals(80, 180, 30, "homme", "bulk", 5, "omni"),
    { kcal: 3210, prot: 144, fat: 72, carb: 497 });
});

test("végan : protéines +10 %", () => {
  assert.equal(computeGoals(80, 180, 30, "homme", "cut", 4, "vegan").prot, 185); // 168 × 1,1
});

test("régime non précisé : omnivore", () => {
  assert.equal(computeGoals(80, 180, 30, "homme", "cut", 4).prot, 168);
});

test("dépense au repos et dépense totale (écran de fin du tuto)", () => {
  // homme 80 kg, 180 cm, 30 ans : 1780 ; ×1,55 = 2759
  const e = energyOf(80, 180, 30, "homme", 4);
  assert.equal(e.bmr, 1780);
  assert.equal(Math.round(e.tdee), 2759);
  // femme 60 kg, 165 cm, 25 ans : 1345,25 ; ×1,465 = 1970,8
  const f = energyOf(60, 165, 25, "femme", 3);
  assert.equal(f.bmr, 1345.25);
  assert.equal(Math.round(f.tdee), 1971);
});

test("fréquence bornée entre 2 et 5 séances, 4 par défaut", () => {
  const at = (f) => computeGoals(80, 180, 30, "homme", "maintien", f, "omni").kcal;
  assert.equal(at(1), at(2));
  assert.equal(at(7), at(5));
  assert.equal(at("abc"), at(4));
  assert.equal(at(undefined), at(4));
  assert.equal(at("3"), at(3));
});

test("objectif inconnu : sèche par défaut", () => {
  assert.deepEqual(computeGoals(80, 180, 30, "homme", "???", 4, "omni"),
    computeGoals(80, 180, 30, "homme", "cut", 4, "omni"));
});

test("les glucides ne sont jamais négatifs", () => {
  const g = computeGoals(150, 150, 80, "femme", "cut", 2, "omni");
  assert.equal(g.carb, 0);
});

test("calories arrondies à la dizaine et cohérentes avec les macros", () => {
  for (const w of [50, 65, 72.4, 90, 120]) {
    for (const phase of ["cut", "maintien", "bulk"]) {
      const g = computeGoals(w, 175, 28, "homme", phase, 4, "omni");
      assert.equal(g.kcal % 10, 0);
      if (g.carb > 0) assert.ok(Math.abs(g.prot * 4 + g.fat * 9 + g.carb * 4 - g.kcal) <= 2);
    }
  }
});
