// Repas écrit en une phrase (repas-ecrit.js) : un texte par aliment, chacun une seule fois, avec sa quantité.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const app = read("../app.js");
const cut = (a, b) => { const i = app.indexOf(a); return app.slice(i, app.indexOf(b, i)); };   // recherche d'app.js, sans le DOM
const ctx = vm.createContext({});
vm.runInContext(["../data/foods.js", "../nutrition.js", "../recherche-aliments.js", "../repas-ecrit.js"].map(read).join("\n") + `
  let LANG = "fr", customFoods = [], baseFoods = FOOD_DB, offFoods = [], ciqualFoods = [];
  const allFoods = () => baseFoods, tr = (x) => x;
  const ciqualHits = (q, l) => listHits(ciqualFoods, q, l, (f) => f.name), offHits = (q, l) => listHits(offFoods, q, l, (f) => f.name);
  function bestFoodMatch(text){ return bestMatchIn(allFoods(), text, null); }
  ${cut("const QTY_WORDS", "/* mots des aliments connus, pour corriger")}
  ${cut("let mealWordsSet", "/* le repas écrit, un texte par aliment")}
  globalThis.__r = { FOOD_DB, parsePart, normTxt, mealParts, resolveFood, mealWords, bases(c, o){ ciqualFoods = c; offFoods = o; } };`, ctx);
const R = ctx.__r, n = R.normTxt;
const have = new Set([...R.FOOD_DB].map((f) => n(f.name)));
R.bases(JSON.parse(read("../ciqual.json")).filter((r) => !have.has(n(r[0]))).map(([name, en, k, p, c, f]) => ({ name, en, k, p, c, f, ciq: 1, hay: " " + n(name + " " + en) })),
  JSON.parse(read("../off.json")).map(([nm, b, k, p, c, f, fb, x]) => ({ name: b ? nm + " – " + b : nm, k, p, c, f, off: 1, brand: n(b), hay: " " + n(nm + " " + (b || "") + " " + (x || "")) })));
const plain = (o) => JSON.parse(JSON.stringify(o));

const parts = (t, already) => plain(R.mealParts(t, R.resolveFood, already || [], R.mealWords()));

test("repas écrit : un aliment redit pour sa cuisson n'est compté qu'une fois, l'huile est à part", () => {
  assert.deepEqual(parts("150g de blanc de poulet cuit de carrefour, 200g riz basmati, yaourt grec nature, blanc de poulet cuit avec 1 cas d'huile d'olive"),
    ["150g de blanc de poulet cuit de carrefour", "200g riz basmati", "yaourt grec nature", "1 cas d'huile d'olive"]);
  assert.deepEqual(parts("J'ai mangé du blanc de poulet cuit de carrefour et le blanc de poulet à été cuit avec 1 cas d'huile d'olive"),
    ["blanc de poulet cuit de carrefour", "1 cas d'huile d'olive"]);
  assert.deepEqual(parts("150g poulet, le tout cuit au beurre"), ["150g poulet", "1 cas de beurre"]);
  assert.deepEqual(parts("poulet carrefour, 150g de poulet cuit avec 1 cas d'huile"), ["150g de poulet carrefour", "1 cas d'huile"]);
  // écrit en deux fois : le poulet est déjà dans la liste
  assert.deepEqual(parts("blanc de poulet cuit avec 1 cas d'huile d'olive", [{ name: "Blanc de poulet cuit (Carrefour)", grams: 150 }]), ["1 cas d'huile d'olive"]);
});

test("repas écrit : deux vraies portions ou deux plats différents restent séparés", () => {
  assert.deepEqual(parts("150g de poulet, 200g de poulet cuit avec 1 cas d'huile"), ["150g de poulet", "200g de poulet cuit", "1 cas d'huile"]);
  assert.deepEqual(parts("100g pâtes au saumon, saumon avec 1 cas d'huile"), ["100g pâtes au saumon", "saumon", "1 cas d'huile"]);
  assert.deepEqual(parts("café au lait, café avec un sucre"), ["café au lait", "café", "un sucre"]);
});

test("repas écrit : matière grasse et sauce deviennent une ligne à part", () => {
  assert.deepEqual(parts("150g de poulet cuit dans du beurre"), ["150g de poulet cuit", "1 cas de beurre"]);
  assert.deepEqual(parts("poulet cuit avec un filet d'huile d'olive et du sel"), ["poulet cuit", "1 cac d'huile d'olive"]);
  assert.deepEqual(parts("200g de pâtes avec sauce tomate"), ["200g de pâtes", "2 cas de sauce tomate"]);
  assert.deepEqual(parts("2 œufs cuits dans 10g de beurre"), ["2 œufs cuits", "10g de beurre"]);
  assert.deepEqual(parts("pommes de terre sautées à l'huile d'olive"), ["pommes de terre", "1 cas d'huile d'olive"]);
  assert.deepEqual(parts("blanc de poulet (cuit avec 1 cas d'huile d'olive)"), ["blanc de poulet cuit", "1 cas d'huile d'olive"]);
  assert.deepEqual(parts("café avec un sucre"), ["café", "un sucre"]);
});

test("repas écrit : noms contenant « à l'huile », « avec » et nombres à virgule intacts", () => {
  for (const t of ["thon à l'huile", "œuf au plat avec matière grasse", "poulet rôti entier avec peau", "1,5 kg de pommes de terre", "pain au chocolat", "sauce tomate", "crème de riz", "50 g de crème de riz"])
    assert.deepEqual(parts(t), [t]);
  assert.deepEqual(parts("1 c. à s. d'huile d'olive. 200 g de riz"), ["1 cas d'huile d'olive", "200 g de riz"]);
  assert.deepEqual(parts("200g riz,150g poulet"), ["200g riz", "150g poulet"]);
});

test("« riz avec poulet », « poulet et brocoli » : deux aliments, pas un plat tout prêt d'une marque non citée", () => {
  const dish = { name: "Poulet et brocoli – Fleury Michon", off: 1, brand: "fleury michon" };
  const f = (t) => (/ (et|avec) /.test(t) ? dish : R.resolveFood(t));
  assert.deepEqual(plain(R.mealParts("riz avec poulet", f, [])), ["riz", "poulet"]);
  assert.deepEqual(plain(R.mealParts("poulet et brocoli", f, [])), ["poulet", "brocoli"]);
  assert.deepEqual(plain(R.mealParts("poulet et brocoli Fleury Michon", f, [])), ["poulet et brocoli Fleury Michon"]);
});

/* phrases réalistes : tests/donnees/repas-*.txt, « phrase => aliment:quantité ; … » */
const singular = (t) => t.replace(/s\b/g, "");
function wellCut(line) {
  const [text, expected] = line.split(" => ");
  const got = parts(text).map((x) => { const p = R.parsePart(x); return { name: singular(n(p.name)), q: p.grams != null ? Math.round(p.grams) + "g" : p.unit ? p.n + p.unit : p.count != null ? String(p.count) : "-" }; });
  const want = expected.split(" ; ").map((x) => x.trim().split(":"));
  if (want.length !== got.length) return false;
  return want.every(([key, q = "*"]) => { const i = got.findIndex((g) => (key === "*" || g.name.includes(singular(key))) && (q === "*" || g.q === q)); if (i < 0) return false; got.splice(i, 1); return true; });
}
for (const file of ["repas-reglage", "repas-controle", "repas-controle-2"]) test("phrases réalistes bien découpées : " + file, () => {
  const lines = read("donnees/" + file + ".txt").split("\n").filter((l) => l && l[0] !== "#");
  assert.deepEqual(lines.filter((l) => !wellCut(l)).map((l) => l + " → " + JSON.stringify(parts(l.split(" => ")[0]))), []);
});

test("sans marque dans la phrase, l'aliment simple, pas une marque au hasard", () => {
  const name = (t) => { const f = R.resolveFood(R.parsePart(t).name); return f && f.name; };
  assert.equal(name("2 gousses d'ail"), "Ail");
  assert.equal(name("crevettes crues"), "Crevettes (crues)");
  assert.equal(name("spaghetti"), "Pâtes (cuites)");
  assert.equal(name("fruits rouges"), "Fruits rouges");
  assert.match(name("olives"), /^Olive/);
  assert.match(name("noix de saint-jacques"), /^Coquille Saint-Jacques/);
  assert.match(name("coca"), /Coca-Cola/);
});

test("pas de (?<=…) ni (?<!…) : l'app ne s'ouvrirait plus sur les iPhone d'avant iOS 16.4", () => {
  for (const f of ["nutrition.js", "recherche-aliments.js", "repas-ecrit.js", "portions.js", "coach-repas.js", "journal.js", "produits.js", "app.js"])
    assert.ok(!/\(\?<[=!][^…]/.test(read("../" + f)), f);
});
