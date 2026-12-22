// Poids des pièces, portions par défaut, quantités invraisemblables (portions.js).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const ctx = vm.createContext({});
vm.runInContext(read("nutrition.js") + read("portions.js") + ";globalThis.P = { pieceGrams, portionGrams, tooMuch };", ctx);
const { pieceGrams, portionGrams, tooMuch } = ctx.P;

test("une pièce a un poids réaliste, chair seule pour les coquillages", () => {
  const want = { "Ail": 3, "Ail, cru": 3, "Gousses d'ail – Regalo": 3, "Clam, praire ou palourde, cru": 15, "Moules (cuites)": 5, "Huître creuse, crue": 14,
    "Crevettes (cuites)": 5, "Olive (aliment moyen)": 4, "Œufs durs / coque / pochés": 55, "Kiwi": 76, "Noix": 5 };
  for (const [name, g] of Object.entries(want)) assert.equal(pieceGrams(name), g, name);
});

test("un nom proche n'emprunte pas le poids d'un autre", () => {
  assert.equal(pieceGrams("Noix de coco (chair)"), null);
  assert.equal(pieceGrams("Pommes de terre (cuites)"), 135);
  assert.equal(pieceGrams("Ail séché, poudre"), null);
  assert.equal(pieceGrams("Paella"), null);
});

test("portion quand rien n'est dit", () => {
  assert.equal(portionGrams("Persil, frais"), 3);
  assert.equal(portionGrams("Cerises"), 125);
});

test("quantité invraisemblable repérée, quantité normale acceptée", () => {
  assert.ok(tooMuch("Ail", 200, 131));
  assert.ok(tooMuch("Huile d'olive", 150, 884));
  assert.ok(!tooMuch("Clam, praire ou palourde, cru", 75, 80));
  assert.ok(!tooMuch("Riz blanc (cuit)", 400, 130));
  assert.ok(!tooMuch("Lait demi-écrémé", 1000, 46));
});
