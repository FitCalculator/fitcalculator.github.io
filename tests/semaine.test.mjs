// Un jour de la semaine pour chaque séance du programme (semaine.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ctx = vm.createContext({});
vm.runInContext(readFileSync(new URL("../semaine.js", import.meta.url), "utf8") + "\n;globalThis.m = { assignDays, freeDay, moveToDay };", ctx);
const plain = (f) => (...a) => { const v = f(...a); return v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
const assignDays = plain(ctx.m.assignDays), freeDay = plain(ctx.m.freeDay), moveToDay = plain(ctx.m.moveToDay);
const ids = ["a", "b", "c", "d"], days = [1, 2, 4, 5];

test("sans choix, les séances suivent les jours d'entraînement dans l'ordre", () => {
  assert.deepEqual(assignDays(ids, days, undefined), { a: 1, b: 2, c: 4, d: 5 });
});
test("un jour choisi est gardé, les autres séances prennent les jours restants", () => {
  assert.deepEqual(assignDays(ids, days, { d: 1 }), { d: 1, a: 2, b: 4, c: 5 });
});
test("un jour qui n'est plus un jour d'entraînement est oublié ; une séance en trop n'a pas de jour", () => {
  assert.deepEqual(assignDays(["a", "b", "c"], [1, 3], { a: 7 }), { a: 1, b: 3, c: null });
});
test("nouvelle séance : d'abord un jour d'entraînement sans séance, sinon un jour libre", () => {
  assert.equal(freeDay({ a: 1, b: 2 }, [1, 2, 6]), 6);
  assert.equal(freeDay({ a: 1, b: 2 }, [1, 2]), 3);
});
test("jour libre : la séance change de jour et l'ancien redevient un jour de repos", () => {
  assert.deepEqual(moveToDay({ a: 1, b: 2 }, [1, 2], "a", 6, 1), { days: { a: 6, b: 2 }, trainDays: [2, 6] });
});
test("jour déjà pris : les deux séances échangent, les jours d'entraînement ne changent pas", () => {
  assert.deepEqual(moveToDay({ a: 1, b: 2 }, [1, 2], "a", 2, 1), { days: { a: 2, b: 1 }, trainDays: [1, 2] });
});
test("nouvelle séance sur un jour pris : l'autre passe au jour proposé", () => {
  assert.deepEqual(moveToDay({ a: 1, b: 2 }, [1, 2], "n", 1, 3), { days: { a: 3, b: 2, n: 1 }, trainDays: [1, 2, 3] });
});
