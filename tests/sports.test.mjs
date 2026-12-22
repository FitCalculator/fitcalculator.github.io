// Calories des sports hors salle : chaque MET de la fenêtre « Sport ou cardio » est comparé au code du
// Compendium 2024 dont il vient (pacompendium.com, relevé le 22/12/2026), et les kcal sont nettes (repos déduit).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const src = readFileSync(fileURLToPath(new URL("../app.js", import.meta.url)), "utf8");
function block(from, to) {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error("Bloc introuvable dans app.js, le test doit être mis à jour : " + from);
  return src.slice(a, b);
}
const ctx = vm.createContext({});
vm.runInContext(`var W = 75; function bodyWeight(){ return W; }
  ${block("const CARDIO_TYPES", "function renderCardioParams")}
  ${block("const PLAYED", "const FEELS")}
  ${block("function sportKcal", "function renderFeelRow")}
  globalThis.api = { SPORTS, CARDIO_TYPES, cardioParamVals, cardioCalc, sportKcal, setW(x){ W = x; } };`, ctx);
const { SPORTS, CARDIO_TYPES, cardioParamVals, cardioCalc, sportKcal, setW } = ctx.api;
const machine = (id) => CARDIO_TYPES.find((t) => t.id === id);

// sport → [code du Compendium, MET] pour chaque niveau, dans l'ordre ; "est" = sport absent du Compendium
const REF = {
  run: [[12030, 8.5], [12050, 9.3], [12080, 11.8], [12100, 12.5]],
  walk: [[17190, 3.8], [17200, 4.8], [17304, 5.3]],
  velo: [[1010, 4.0], [1030, 8.0], [1040, 10.0], [1009, 8.5]],
  spin: [[1305, 8.8], [1270, 9.0]],
  swim: [[18265, 5.3], [18240, 5.8], [18290, 8.0], [18230, 9.8]],
  aquagym: [[18355, 5.5]],
  surf: [[18220, 3.0], [18222, 5.0]],
  jjb: [[15425, 5.3], [15430, 10.3], ["est", 11.3]],
  mma: [["est", 5.3], ["est", 10.3], ["est", 12.3]],
  boxe: [[15110, 5.8], [15120, 7.8], [15100, 12.3]],
  kick: [[15425, 5.3], [15457, 7.3], [15430, 10.3]],
  judo: [[15425, 5.3], [15433, 11.3]],
  karate: [[15425, 5.3], [15430, 10.3]],
  foot: [[15610, 7.0], [15605, 9.5]],
  basket: [[15070, 5.0], [15055, 7.5], [15040, 8.0]],
  hand: [[15330, 8.0]], // 15320 (12.0) est le handball américain, joué contre un mur
  rugby: [[15560, 8.3]],
  volley: [[15710, 4.0], [15711, 6.0], [15725, 8.0]],
  tennis: [[15680, 6.0], [15690, 8.0]],
  padel: [["est", 6.0], ["est", 8.0]],
  squash: [[15652, 7.3], [15650, 12.0]],
  badminton: [[15030, 5.5], [15020, 7.0]],
  climb: [[15533, 8.0], [15534, 8.8]],
  circuit: [[2035, 5.0], [2040, 7.5], [2214, 11.0]],
  dance: [[2005, 4.8], [2310, 6.5], [2006, 8.0]],
  yoga: [[2150, 2.3], [2185, 2.7], [2160, 4.0]],
  pilates: [[2103, 1.8], [2105, 2.8], ["est", 3.8]],
  rope: [[2068, 11.0], [15550, 12.3]],
  hike: [[17080, 6.0]],
  ski: [[19160, 6.3], [19170, 8.0]],
};

test("chaque sport et chaque niveau a la valeur du Compendium 2024", () => {
  assert.deepEqual([...SPORTS].map((s) => s.id).sort(), Object.keys(REF).sort());
  for (const s of SPORTS) assert.deepEqual([...s.lv].map((l) => l[1]), REF[s.id].map((r) => r[1]), s.label);
});

test("un niveau sans valeur officielle est signalé « (est.) », et seulement lui", () => {
  for (const s of SPORTS) s.lv.forEach((l, i) =>
    assert.equal(/\(est\.\)/.test(s.label + l[0]), REF[s.id][i][0] === "est", s.label + " · " + l[0]));
});

test("les kcal sont nettes et suivent le poids et la durée", () => {
  setW(75);
  assert.equal(sportKcal(1, 60), 0); // au repos : rien de plus que l'objectif du jour
  assert.equal(sportKcal(8, 60), 525); // (8 − 1) × 75 kg × 1 h
  assert.equal(sportKcal(8, 30), 263);
  setW(100);
  assert.equal(sportKcal(8, 60), 700);
  setW(75);
});

test("même calcul net pour un sport et une machine", () => {
  const t = machine("ellip");
  assert.equal(cardioCalc(t, 60).kcal, sportKcal(t.met, 60));
});

test("machines sans écran : valeurs du Compendium 2024", () => {
  const met = Object.fromEntries(["bike", "ellip", "row", "stairs"].map((id) => [id, machine(id).met]));
  assert.deepEqual(met, { bike: 6.8, ellip: 5, row: 7.3, stairs: 9.3 }); // 01200, 02048, 02070, 02065
});

test("rameur : formule de Concept2, sans les 300 kcal/h de repos", () => {
  cardioParamVals.roww = { row: "150" };
  assert.equal(cardioCalc(machine("roww"), 60).kcal, 516); // 4 × 0,8604 × 150
});
