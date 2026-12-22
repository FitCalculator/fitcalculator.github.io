// Le tuto doit suivre l'interface : chaque étape vise un onglet et une partie qui existent, avec sa traduction.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const app = read("app.js"), html = read("index.html"), i18n = read("data/i18n-en.js");
const steps = vm.runInNewContext(app.match(/const TOUR_STEPS = (\[[\s\S]*?\n\]);/)[1]);

test("le tuto reste court", () => {
  assert.ok(steps.length <= 5);
  for (const [, , title, text] of steps) assert.ok(text.length <= 120, `Texte trop long : ${title}`);
});

test("chaque étape vise un onglet et une partie qui existent", () => {
  for (const [view, targets, title] of steps) {
    assert.ok(html.includes(`data-view="${view}"`), `Onglet absent : ${title}`);
    for (const target of targets) {
      const [, kind, name] = target.match(/^([#.])([\w-]+)/);
      const found = kind === "#" ? html.includes(`id="${name}"`) : new RegExp(`class="[^"]*\\b${name}\\b`).test(html);
      assert.ok(found, `Partie absente : ${target} (${title})`);
    }
  }
});

test("chaque texte du tuto a sa traduction anglaise", () => {
  for (const [, , title, text] of steps)
    for (const t of [title, text]) assert.ok(i18n.includes(JSON.stringify(t) + ":"), `Sans traduction : ${t}`);
});
