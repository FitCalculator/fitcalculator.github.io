// Les scripts de l'app sont des scripts classiques qui partagent la même portée globale :
// un même nom déclaré deux fois avec const/let/class fait planter l'app au chargement
// (« Identifier has already been declared ») ou une fonction en cache une autre sans prévenir. Les numéros de version ?v=NN doivent aussi
// être partout les mêmes, sinon le cache hors ligne (sw.js) garde d'anciens fichiers.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p) => readFileSync(fileURLToPath(new URL("../" + p, import.meta.url)), "utf8");
const html = read("index.html");
const appMain = JSON.parse(html.match(/<script type="application\/json" id="appMain">(.*?)<\/script>/)[1]);
const files = appMain.map((u) => u.split("?")[0]);

test("aucun nom déclaré deux fois au niveau global entre les scripts de l'app", () => {
  const seen = new Map();
  const clashes = [];
  for (const f of files) {
    const src = read(f);
    for (const m of src.matchAll(/^(const|let|class|function)\s+([A-Za-z_$][\w$]*)/gm)) {
      const [, kind, name] = m;
      const prev = seen.get(name);
      // const/let/class en double : plantage ; fonction en double dans un autre fichier : la seconde écrase la première en silence
      if (prev && (kind !== "function" || prev.kind !== "function" || prev.file !== f)) clashes.push(name + " (" + prev.file + " et " + f + ")");
      seen.set(name, { kind, file: f });
    }
  }
  assert.deepEqual(clashes, []);
});

test("nutrition.js est chargé avant app.js", () => {
  assert.ok(files.indexOf("nutrition.js") >= 0 && files.indexOf("nutrition.js") < files.indexOf("app.js"));
});

test("même version partout : index.html, sw.js (CACHE et fichiers gardés hors ligne)", () => {
  const sw = read("sw.js");
  const version = sw.match(/const CACHE = "fitcalc-v(\d+)"/)[1];
  const all = [...html.matchAll(/\?v=(\d+)/g), ...sw.matchAll(/\?v=(\d+)/g)].map((m) => m[1]);
  assert.ok(all.length > 0);
  assert.deepEqual([...new Set(all)], [version]);
  const pageScripts = [...html.matchAll(/<script src="([^"]+\?v=\d+)"/g)].map((m) => m[1]);   // sync.js, auth.js
  assert.ok(pageScripts.length >= 2);
  for (const u of [...appMain, ...pageScripts]) {
    assert.ok(sw.includes('"' + u + '"'), u + " manque dans la liste hors ligne de sw.js");
  }
});
