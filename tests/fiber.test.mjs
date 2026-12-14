// Fibres du journal (Fib N/A) : le vrai code de app.js (de FIBER_GOAL à dayFiber) est exécuté dans un bac à sable,
// avec une fausse base off.json et un faux localStorage.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const src = readFileSync(fileURLToPath(new URL("../app.js", import.meta.url)), "utf8");
const start = src.indexOf("const FIBER_GOAL");
const end = src.indexOf("function dayFiber(", start);
if (start < 0 || end < 0) throw new Error("Bloc des fibres introuvable dans app.js : le test doit être mis à jour.");
const code = src.slice(start, end);

function setup(stored = {}) {
  const store = { fc_off_fib: JSON.stringify(stored) };
  const ctx = vm.createContext({
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    setTimeout: (fn, ms) => { if (ms) ctx.__pending.push(fn); else fn(); return 1; },
    ensureOff: () => { ctx.__offCalls++; },
    clearTimeout: () => {},
    normTxt: (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim(),
    __offCalls: 0, __pending: [],
  });
  vm.runInContext(`var customFoods = [], baseFoods = [{ name:"Pomme", fb:2 }], ciqualFoods = [{ name:"Lentilles cuites", en:"Lentils", fb:8 }], offFoods = [], offLoaded = false;
    ${code}
    globalThis.api = { entryFiber, load(rows){ offFoods = rows; offLoaded = true; fibIdx = null; offFibIdx = null; } };`, ctx);
  const flush = () => { ctx.__pending.splice(0).forEach((f) => f()); };
  return { ctx, store, api: ctx.api, flush };
}

test("aliment de l'appli ou de Ciqual : fibres sans charger off.json", () => {
  const { ctx, api } = setup();
  assert.equal(api.entryFiber({ name: "Pomme", grams: 150 }), 3);
  assert.equal(api.entryFiber({ name: "Lentilles cuites", grams: 100 }), 8);
  assert.equal(ctx.__offCalls, 0);
});

test("produit OFF sans marque déjà dans le journal : off.json est chargé, puis les fibres sont mémorisées", () => {
  const { ctx, api, store, flush } = setup();
  const e = { name: "Galettes de riz complet", grams: 50 };
  assert.equal(api.entryFiber(e), null);
  assert.equal(ctx.__offCalls, 1, "le chargement de off.json doit être demandé");
  api.load([{ name: "Galettes de riz complet", fb: 4 }, { name: "Biscuit sans fibres", fb: null }]);
  assert.equal(api.entryFiber(e), 2);
  assert.equal(api.entryFiber({ name: "Biscuit sans fibres", grams: 30 }), null);
  assert.equal(api.entryFiber({ name: "Plat tapé à la main", grams: 30 }), null);
  flush();
  const saved = JSON.parse(store.fc_off_fib);
  assert.equal(saved["galettes de riz complet"], 4);
  assert.equal(saved["biscuit sans fibres"], null);
  assert.equal(saved["plat tape a la main"], null);
});

test("ouverture suivante : fibres lues sur l'appareil, off.json n'est pas rechargé", () => {
  const { ctx, api } = setup({ "galettes de riz complet": 4, "plat tape a la main": null });
  assert.equal(api.entryFiber({ name: "Galettes de riz complet", grams: 50 }), 2);
  assert.equal(api.entryFiber({ name: "Plat tapé à la main", grams: 30 }), null);
  assert.equal(ctx.__offCalls, 0);
});
