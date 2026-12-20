// Passe l'app à une nouvelle version : ?v=NN dans index.html et sw.js, et le nom du cache hors ligne.
//   npm run version        → version suivante
//   npm run version -- 120 → version 120
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const path = (p) => fileURLToPath(new URL("../" + p, import.meta.url));
const sw = readFileSync(path("sw.js"), "utf8");
const current = Number(sw.match(/const CACHE = "fitcalc-v(\d+)"/)[1]);
const next = process.argv[2] ? Number(process.argv[2]) : current + 1;
if (!Number.isInteger(next) || next <= current) {
  console.error(`Version invalide : ${process.argv[2]} (version actuelle v${current}).`);
  process.exit(1);
}
for (const f of ["index.html", "sw.js"]) {
  const src = readFileSync(path(f), "utf8");
  writeFileSync(path(f), src.replace(/\?v=\d+/g, "?v=" + next).replace(/fitcalc-v\d+/g, "fitcalc-v" + next));
}
console.log(`v${current} → v${next} (index.html, sw.js). Lance npm test pour vérifier.`);
