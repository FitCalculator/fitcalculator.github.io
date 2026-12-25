// Noms d'exercices écrits à la main : le bon mouvement, ou rien.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const ctx = vm.createContext({});
vm.runInContext(["nutrition.js", "data/exercises.js", "exos-proches.js"].map(read).join("\n") + "\n;globalThis.m = { EX_DB, closestExercise };", ctx);
const names = ctx.m.EX_DB.map((e) => e[0]);
const find = (t) => ctx.m.closestExercise(t, names);

test("chaque exercice du répertoire se retrouve lui-même", () => {
  for (const n of names) assert.equal(find(n), n);
});

const SAME = {
  "squat barre": "Squat (barre)", "Squat": "Squat (barre)", "sqaut": "Squat (barre)", "squat pause 3 sec": "Squat (barre)",
  "développé couché": "Développé couché (barre)", "dev couché haltères": "Développé couché (haltères)", "dc haltères": "Développé couché (haltères)",
  "bench press": "Développé couché (barre)", "développé militaire": "Développé militaire (barre)",
  "soulevé de terre": "Soulevé de terre (barre)", "soulever de terre": "Soulevé de terre (barre)", "sdt roumain": "Soulevé de terre roumain (barre)", "rdl haltères": "Soulevé de terre roumain (haltères)",
  "elevation laterale": "Élévations latérales (haltères)", "élévations lat poulie": "Élévations latérales (poulie)",
  "hip trust": "Hip thrust (barre)", "curl marteau": "Curl marteau (haltères)", "presse": "Presse à cuisses (machine)",
  "lat pulldown": "Tirage vertical / lat pulldown (machine)", "squat bulgare": "Squat bulgare (haltères)", "fentes marchées": "Fentes marchées (haltères)",
  "gainage": "Gainage (planche)", "planche": "Gainage (planche)", "pompes": "Pompes", "rowing barre": "Rowing barre (buste penché)", "leg curl": "Leg curl (machine)",
  "adducteur": "Adducteurs (machine)", "abducteur": "Abducteurs (machine)", "goblet squat": "Goblet squat (kettlebell)", "dips lestés": "Dips (barres parallèles)", "curl": "Curl biceps (haltères)",
};
for (const [typed, want] of Object.entries(SAME)) test("« " + typed + " »", () => assert.equal(find(typed), want));

test("inconnu, trop vague ou ambigu : rien", () => {
  for (const t of ["", "truc maison", "mon exo secret", "développé", "biceps", "triceps", "machine", "barre", "haltères", "curl nordique inversé bizarre", "squat patate", "yoga", "vélo", "cardio", "étirements", "jambes", "bras", "marche", "chaise", "tirage", "élévations"])
    assert.equal(find(t), null, t);
});
