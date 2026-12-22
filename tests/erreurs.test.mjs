// Contexte des erreurs (erreurs.js) : écran et derniers gestes, sans jamais garder un texte ou une valeur.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ctx = vm.createContext({});
vm.runInContext(readFileSync(fileURLToPath(new URL("../erreurs.js", import.meta.url)), "utf8") + "\n;globalThis.m = { errTarget, makeErrTrace };", ctx);
const { errTarget, makeErrTrace } = ctx.m;

function el(tag, attrs = {}, extra = {}) {
  const dataset = {};
  for (const k of Object.keys(attrs)) if (k.startsWith("data-")) dataset[k.slice(5)] = attrs[k];
  const e = { tagName: tag.toUpperCase(), id: attrs.id || "", dataset, classList: (attrs.class || "").split(" ").filter(Boolean), getAttributeNames: () => Object.keys(attrs), ...extra };
  e.closest = () => e;
  return e;
}
const page = ({ auth = false, view = "view-today", sheets = [] } = {}) => ({
  getElementById: () => (auth ? {} : null),
  querySelector: () => (view ? { id: view } : null),
  querySelectorAll: () => sheets.map((id) => ({ id })),
});

test("un élément est nommé sans son texte ni ses valeurs", () => {
  assert.equal(errTarget(el("button", { id: "mSave" }, { textContent: "Poulet" })), "#mSave");
  assert.equal(errTarget(el("input", { id: "wInput" }, { value: "72.1" })), "#wInput");
  assert.equal(errTarget(el("button", { "data-edit": "Poulet curry" })), "data-edit");
  assert.equal(errTarget(el("span", { id: "mik12", class: "nom" })), "span.nom");
  assert.equal(errTarget(el("button", { "data-view": "agenda" })), "onglet Progrès");
  assert.equal(errTarget({ closest: () => null }), null);
});

test("écran, fenêtre ouverte et cinq derniers gestes, du plus récent au plus ancien", () => {
  let t = 0;
  const tr = makeErrTrace(page({ view: "view-profil", sheets: ["sheetGoals"] }), () => t);
  for (const id of ["a", "b", "c", "d", "e", "f", "f"]) { t += 1000; tr.note("touche", el("button", { id })); }
  t += 2000;
  assert.equal(tr.context(), "Écran : Profil, fenêtre sheetGoals\nDerniers gestes : touche #f (2 s avant) ; touche #e (4 s avant) ; touche #d (5 s avant) ; touche #c (6 s avant) ; touche #b (7 s avant)\nApp ouverte depuis 9 s");
});

test("avant la connexion et sans geste", () => {
  assert.match(makeErrTrace(page({ auth: true })).context(), /^Écran : Connexion\nDerniers gestes : aucun\n/);
});
