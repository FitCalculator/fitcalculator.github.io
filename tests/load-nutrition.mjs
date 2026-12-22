// Charge nutrition.js tel quel (le même fichier que l'app), sans découper le code :
// le module n'a aucune dépendance, il tourne donc dans un contexte vide.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const NAMES = ["normTxt", "PHASE_FACTOR", "ACTIVITY_BY_FREQ", "energyOf", "computeGoals", "carbShift", "dayGoals",
  "fixMacros", "macroIssue", "needsMacroFix", "macroFixPrompt", "readMacroFix", "offLabel", "suppFromLabel", "suppDose", "barcodeOf", "barcodeOk", "scannedCode", "sharedFoodRow"];

export function loadNutrition() {
  const ctx = vm.createContext({});
  vm.runInContext(read("../nutrition.js") + "\n;globalThis.__m = { " + NAMES.join(", ") + " };", ctx);
  // Les objets créés dans le contexte vm ont un autre prototype : on les recopie en objets ordinaires.
  const plain = (o) => (o == null || typeof o !== "object" ? o : JSON.parse(JSON.stringify(o)));
  const out = {};
  for (const n of NAMES) {
    const v = ctx.__m[n];
    out[n] = typeof v === "function" ? (...args) => plain(v(...args)) : plain(v);
  }
  return out;
}

export function loadFoodData() {
  const FOOD_DB = new Function(read("../data/foods.js") + ";return FOOD_DB")();
  const ciqual = JSON.parse(read("../ciqual.json")).map(([name, en, k, p, c, f, fb]) => ({ name, en, k, p, c, f, fb }));
  const off = JSON.parse(read("../off.json")).map(([n, b, k, p, c, f, fb]) => ({ name: b ? n + " – " + b : n, k, p, c, f, fb: fb == null ? undefined : fb }));
  return { FOOD_DB, ciqual, off };
}

// Coach repas (coach-repas.js) : chargé après nutrition.js, comme dans l'app.
const COACH = ["MEAL_TEMPLATES", "itemOf", "totalOf", "coachErr", "fitPortions", "starchOf", "dietOf",
  "MEAL_W", "MAIN_MAX", "SIDE_MAX", "capT", "nonNeg", "remainingMeals", "mealTarget"];
export function loadCoach() {
  const ctx = vm.createContext({});
  vm.runInContext(read("../nutrition.js") + "\n" + read("../coach-repas.js") + "\n;globalThis.__m = { " + COACH.join(", ") + " };", ctx);
  const plain = (o) => (o == null || typeof o !== "object" ? o : JSON.parse(JSON.stringify(o)));
  const out = {};
  for (const n of COACH) {
    const v = ctx.__m[n];
    out[n] = typeof v === "function" ? (...args) => plain(v(...args)) : plain(v);
  }
  return out;
}
