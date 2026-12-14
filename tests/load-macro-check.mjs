// Charge le contrôle des macros des aliments (macroIssue, needsMacroFix, macroFixPrompt, readMacroFix)
// directement depuis app.js, pour tester le vrai code sans le dupliquer.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const app = read("../app.js");

function slice(startMark, endMark) {
  const a = app.indexOf(startMark), b = app.indexOf(endMark, a);
  if (a < 0 || b < 0) throw new Error("Bloc introuvable dans app.js (" + startMark + ") : le test doit être mis à jour.");
  return app.slice(a, b);
}
const normTxt = app.slice(app.indexOf("function normTxt("), app.indexOf("\n", app.indexOf("function normTxt(")));
const fixMacros = slice("function fixMacros(", "\n}\n") + "\n}\n";
const block = slice("/* ===== Contrôle des macros", "/* ===== fin du contrôle des macros");

export function loadMacroCheck() {
  const ctx = vm.createContext({});
  vm.runInContext(normTxt + "\n" + fixMacros + block + "\n;globalThis.__m = { macroIssue, needsMacroFix, macroFixPrompt, readMacroFix };", ctx);
  const m = ctx.__m, plain = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
  return {
    macroIssue: (f) => plain(m.macroIssue(f)),
    needsMacroFix: (f) => m.needsMacroFix(f),
    macroFixPrompt: (l) => m.macroFixPrompt(l),
    readMacroFix: (f, a) => plain(m.readMacroFix(f, a)),
  };
}

export function loadFoodData() {
  const FOOD_DB = new Function(read("../data/foods.js") + ";return FOOD_DB")();
  const ciqual = JSON.parse(read("../ciqual.json")).map(([name, en, k, p, c, f, fb]) => ({ name, en, k, p, c, f, fb }));
  const off = JSON.parse(read("../off.json")).map(([n, b, k, p, c, f, fb]) => ({ name: b ? n + " – " + b : n, k, p, c, f, fb: fb == null ? undefined : fb }));
  return { FOOD_DB, ciqual, off };
}
