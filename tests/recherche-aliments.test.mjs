// Recherche d'aliments (recherche-aliments.js) : saisie libre découpée, aliment le plus proche, classement.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const ctx = vm.createContext({});
vm.runInContext(read("../data/foods.js") + "\n" + read("../nutrition.js") + "\n" + read("../recherche-aliments.js") +
  "\n;globalThis.__r = { FOOD_DB, FOOD_ALIASES, parsePart, bestMatchIn, foodQueryToks, listHits, normTxt };", ctx);
const R = ctx.__r;
const plain = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
const best = (q) => { const f = R.bestMatchIn(R.FOOD_DB, q, null); return f ? f.name : null; };

test("saisie libre : quantité, unité et aliment", () => {
  const p = (t) => { const o = plain(R.parsePart(t)); delete o.raw; return o; };
  assert.deepEqual(p("200g riz"), { name: "riz", grams: 200, count: null });
  assert.deepEqual(p("poulet 150 g"), { name: "poulet", grams: 150, count: null });
  assert.deepEqual(p("1,5 kg de pommes de terre"), { name: "pommes de terre", grams: 1500, count: null });
  assert.deepEqual(p("25cl de lait"), { name: "lait", grams: 250, count: null });
  assert.deepEqual(p("2 œufs"), { name: "œufs", grams: null, count: 2 });
  assert.deepEqual(p("1/2 avocat"), { name: "avocat", grams: null, count: 0.5 });
  assert.deepEqual(p("une omelette de 3 oeufs"), { name: "omelette", grams: 165, count: null });
  assert.deepEqual(p("1 c.à.s huile d'olive"), { name: "huile d'olive", grams: null, count: null, unit: "cas", n: 1 });
  assert.deepEqual(p("1 cuillère à soupe de miel"), { name: "miel", grams: null, count: null, unit: "cas", n: 1 });
  assert.deepEqual(p("2 tranches de pain de mie"), { name: "pain de mie", grams: null, count: null, unit: "tranche", n: 2 });
  assert.deepEqual(p("3 carrés de chocolat noir"), { name: "chocolat noir", grams: null, count: null, unit: "carre", n: 3 });
});

test("chaque aliment de la base se retrouve par son nom exact", () => {
  const bad = [...R.FOOD_DB].filter((f) => R.normTxt(best(f.name) || "") !== R.normTxt(f.name)).map((f) => f.name + " → " + best(f.name));
  assert.deepEqual(bad, []);
});

test("chaque formulation courante (alias) mène à son aliment", () => {
  const bad = [];
  for (const [name, aliases] of Object.entries(R.FOOD_ALIASES)) for (const a of aliases)
    if (best(a) !== name) bad.push(a + " → " + best(a) + " (attendu " + name + ")");
  assert.deepEqual(bad, []);
});

test("un mot seul donne l'aliment lui-même, pas un plat qui le contient", () => {
  assert.equal(best("thon"), "Thon (boîte, naturel)");          // pas « Brick au thon »
  assert.equal(best("porc"), "Porc (filet, cuit)");             // pas « Nems au porc »
  assert.equal(best("agneau"), "Agneau (gigot, cuit)");         // pas « Couscous agneau »
  assert.equal(best("veau"), "Veau (escalope, cuite)");         // pas « Blanquette de veau »
  assert.equal(best("burger"), "Burger (maison, simple)");      // pas « Sauce burger »
  assert.equal(best("céréales"), "Céréales (corn flakes)");     // pas « Pain aux céréales »
  assert.equal(best("boeuf"), "Steak de bœuf (cuit)");          // pas « Bœuf bourguignon »
  assert.equal(best("saucisse"), "Saucisse de Toulouse (cuite)");
  assert.equal(best("lait"), "Lait demi-écrémé");
  assert.equal(best("lait de soja"), "Boisson soja");
});

test("rien d'assez proche : pas de réponse (la recherche passe alors à Ciqual / Open Food Facts)", () => {
  assert.equal(best("café"), null);         // pas « Éclair (chocolat ou café) »
  assert.equal(best("cacahuètes"), null);   // pas « Beurre de cacahuète »
  assert.equal(best("xyzzy"), null);
});

test("formulations courantes", () => {
  assert.equal(best("riz"), "Riz blanc (cuit)");
  assert.equal(best("oeufs"), "Œufs durs / coque / pochés");
  assert.equal(best("steak haché"), "Bœuf haché 15% (cuit)");
  assert.equal(best("pâtes"), "Pâtes (cuites)");
  assert.equal(best("poulet"), "Poulet (blanc, cuit)");
  assert.equal(best("poulet rôti sans la peau"), "Poulet rôti sans la peau");
  assert.equal(best("beyond meat"), "Haché végétal (type Beyond / Like Meat)");
});

test("mots-clés d'une recherche : petits mots retirés, pluriels ramenés au singulier", () => {
  assert.deepEqual([...R.foodQueryToks("Pâtes de blé complètes")], ["pate", "ble", "complete"]);
  assert.deepEqual([...R.foodQueryToks("lait d'amande")], ["lait", "amande"]);
});

test("classement : tous les mots doivent y être, la marque, le début du nom et le nature passent devant", () => {
  const mk = (name, brand) => ({ name, brand: brand ? R.normTxt(brand) : undefined, hay: " " + R.normTxt(name + " " + (brand || "")) });
  const list = [mk("Yaourt à la grecque nature"), mk("Yaourt grec", "Fage"), mk("Fromage blanc nature"), mk("Grec yaourt aux fruits")];
  const names = (q) => [...R.listHits(list, q, 5, (f) => f.name)].map((f) => f.name);
  assert.deepEqual(names("fromage"), ["Fromage blanc nature"]);
  assert.deepEqual(names("yaourt fage"), ["Yaourt grec"]);
  assert.equal(names("yaourt")[0], "Yaourt à la grecque nature");   // le produit nature passe devant quand rien n'est précisé
  assert.equal(names("grec yaourt")[0], "Grec yaourt aux fruits");
});

test("quantité écrite après le nom : « pain de mie Jacquet 3 tranches »", () => {
  for (const q of ["3 tranches de pain de mie Jacquet", "pain de mie Jacquet 3 tranches", "trois tranches de pain de mie Jacquet"]) {
    const r = R.parsePart(q);
    assert.deepEqual([r.name, r.unit, r.n], ["pain de mie Jacquet", "tranche", 3], q);
  }
  assert.equal(R.parsePart("pizza 4 fromages").name, "pizza 4 fromages");
});

test("« yaourt grec nature » est le yaourt grec, sans passer par l'IA", () => {
  assert.equal(best("yaourt grec nature"), "Yaourt grec");
  assert.equal(best("yaourt nature"), "Yaourt nature");
});

test("« thé » est cherché, « the » anglais est ignoré", () => {
  assert.deepEqual([...R.foodQueryToks("thé vert")], ["the", "vert"]);
  assert.deepEqual([...R.foodQueryToks("the rice")], ["rice"]);
});

test("un produit de marque de la base commune ne sort que si sa marque est écrite", () => {
  const foods = [{ name: "Gousses d'ail – Regalo" }, ...R.FOOD_DB];
  assert.equal(R.bestMatchIn(foods, "gousses d'ail", null).name, "Ail");
  assert.equal(R.bestMatchIn(foods, "gousses d'ail regalo", null).name, "Gousses d'ail – Regalo");
});
