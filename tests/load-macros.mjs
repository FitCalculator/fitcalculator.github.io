// Charge les formules de calcul (PHASE_FACTOR, ACTIVITY_BY_FREQ, computeGoals)
// directement depuis index.html, pour tester le vrai code de l'app sans le dupliquer.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const html = readFileSync(fileURLToPath(new URL("../index.html", import.meta.url)), "utf8");

const start = html.indexOf("const PHASE_FACTOR");
const fnStart = html.indexOf("function computeGoals(", start);
const end = html.indexOf("\n}\n", fnStart);
if (start < 0 || fnStart < 0 || end < 0) {
  throw new Error("Bloc de calcul introuvable dans index.html (PHASE_FACTOR / computeGoals) : le test doit être mis à jour.");
}
const code = html.slice(start, end + 2);

export function loadMacros(profile = { diet: "omni" }) {
  const ctx = vm.createContext({ profile });
  vm.runInContext(code + "\n;globalThis.__m = { PHASE_FACTOR, ACTIVITY_BY_FREQ, computeGoals };", ctx);
  const m = ctx.__m;
  // Les objets créés dans le contexte vm ont un autre prototype : on les recopie en objets ordinaires.
  const plain = (o) => JSON.parse(JSON.stringify(o));
  return {
    PHASE_FACTOR: plain(m.PHASE_FACTOR),
    ACTIVITY_BY_FREQ: plain(m.ACTIVITY_BY_FREQ),
    computeGoals: (...args) => plain(m.computeGoals(...args)),
  };
}
