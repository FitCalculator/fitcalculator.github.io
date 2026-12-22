// Recherche d'aliments (recherche-aliments.js) : saisie libre découpée, aliment le plus proche, classement.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const ctx = vm.createContext({});
vm.runInContext(read("../data/foods.js") + "\n" + read("../nutrition.js") + "\n" + read("../recherche-aliments.js") +
  "\n;globalThis.__r = { FOOD_DB, FOOD_ALIASES, parsePart, mealParts, bestMatchIn, foodQueryToks, listHits, normTxt };", ctx);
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

const find = (t) => R.bestMatchIn(R.FOOD_DB, t, null);
const parts = (t, already) => plain(R.mealParts(t, find, already || []));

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
  assert.deepEqual(parts("1 c. à s. d'huile d'olive. 200 g de riz"), ["1 c. à s. d'huile d'olive", "200 g de riz"]);
  assert.deepEqual(parts("200g riz,150g poulet"), ["200g riz", "150g poulet"]);
});

test("« yaourt grec nature » est le yaourt grec, sans passer par l'IA", () => {
  assert.equal(best("yaourt grec nature"), "Yaourt grec");
  assert.equal(best("yaourt nature"), "Yaourt nature");
});

test("« riz avec poulet », « poulet et brocoli » : deux aliments, pas un plat tout prêt d'une marque non citée", () => {
  const dish = { name: "Poulet et brocoli – Fleury Michon", off: 1, brand: "fleury michon" };
  const f = (t) => (/ (et|avec) /.test(t) ? dish : find(t));
  assert.deepEqual(plain(R.mealParts("riz avec poulet", f, [])), ["riz", "poulet"]);
  assert.deepEqual(plain(R.mealParts("poulet et brocoli", f, [])), ["poulet", "brocoli"]);
  assert.deepEqual(plain(R.mealParts("poulet et brocoli Fleury Michon", f, [])), ["poulet et brocoli Fleury Michon"]);
});

test("« thé » est cherché, « the » anglais est ignoré", () => {
  assert.deepEqual([...R.foodQueryToks("thé vert")], ["the", "vert"]);
  assert.deepEqual([...R.foodQueryToks("the rice")], ["rice"]);
});

test("pas de (?<=…) ni (?<!…) : l'app ne s'ouvrirait plus sur les iPhone d'avant iOS 16.4", () => {
  for (const f of ["nutrition.js", "recherche-aliments.js", "coach-repas.js", "journal.js", "produits.js", "app.js"])
    assert.ok(!/\(\?<[=!][^…]/.test(read("../" + f)), f);
});
