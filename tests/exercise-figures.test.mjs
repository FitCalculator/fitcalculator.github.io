// Vérifie les bonhommes bâton (data/exercise-figures.js) : chaque dessin correspond à un
// exercice du répertoire, les articulations restent dans des amplitudes humaines (vue de
// profil), rien ne passe sous le sol ni hors du cadre pendant l'animation, quelqu'un ou
// quelque chose touche le sol, et les appuis déclarés ("touch") restent posés.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const ctx = vm.createContext({});
vm.runInContext(read("../data/exercises.js") + "\n" + read("../data/exercise-figures.js") +
  "\n;globalThis.__f = { EX_DB, EX_FIGS, EX_FIG_GROUND, exFigJoints, exFigFrame, exFigureSVG };", ctx);
const { EX_DB, EX_FIGS, EX_FIG_GROUND: G, exFigJoints, exFigFrame, exFigureSVG } = ctx.__f;

const norm = (a, lo) => ((a - lo) % 360 + 360) % 360 + lo;
const ang = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI;

// Angles articulaires (degrés) dans le repère du corps, bonhomme de profil tourné vers la droite.
function joints(j, s) {
  const tr = ang(j.hip, j.sho), ua = ang(j.sho, j["elb" + s]), fa = ang(j["elb" + s], j["hnd" + s]);
  const th = ang(j.hip, j["kne" + s]), sn = ang(j["kne" + s], j["ank" + s]), ft = ang(j["ank" + s], j["toe" + s]);
  return {
    coude: norm(ua - fa, -90),             // flexion du coude
    epaule: norm(tr + 180 - ua, -90),      // flexion de l'épaule (bras vers l'avant)
    hanche: norm(tr + 180 - th, -90),      // flexion de la hanche
    genou: norm(sn - th, -90),             // flexion du genou
    cheville: norm(ft - (sn + 180), -180), // angle pied / tibia (90 = debout)
  };
}
const RANGES = { coude: [-5, 155], epaule: [-65, 190], hanche: [-35, 150], genou: [-5, 155], cheville: [30, 170] };
const SIZE = { plate: 18, db: 6, kb: 17, ball: 10, disc: 11, wheel: 8 };
const names = Object.keys(EX_FIGS);
const steps = (n) => Array.from({ length: n + 1 }, (_, i) => i / n);

test("chaque dessin correspond à un exercice du répertoire", () => {
  const db = new Set(EX_DB.map((e) => e[0]));
  for (const n of names) assert.ok(db.has(n), n + " n'est pas dans EX_DB");
});

for (const name of names) {
  const fig = EX_FIGS[name];
  test(name, () => {
    if (fig.view !== "face") {
      for (const t of steps(4)) {
        const j = exFigJoints(fig, exFigFrame(fig, t));
        for (const s of ["N", "F"]) {
          const a = joints(j, s);
          for (const k in a) {
            if ((k === "coude" && fig.noElbowCheck) || (fig.skip && fig.skip.includes(k))) continue;
            const [lo, hi] = RANGES[k];
            assert.ok(a[k] >= lo && a[k] <= hi, `${k} ${s} = ${a[k].toFixed(0)}° à t=${t} (attendu ${lo}..${hi})`);
          }
        }
      }
    }
    for (const t of steps(25)) {
      const j = exFigJoints(fig, exFigFrame(fig, t));
      for (const k in j) {
        const r = k === "head" ? 10 : 2.5;
        const maxY = fig.ground === false ? 211 : G + 3;
        assert.ok(j[k][0] - r >= -1 && j[k][0] + r <= 201 && j[k][1] - r >= -1 && j[k][1] + r <= maxY, `${k} hors cadre à t=${t.toFixed(2)}`);
        if (fig.ground !== false) assert.ok(j[k][1] <= G + 0.5, `${k} sous le sol à t=${t.toFixed(2)}`);
      }
      if (fig.ground !== false) for (const p of fig.props || []) if (p.on && SIZE[p.t]) {
        const r = p.t === "plate" || p.t === "ball" || p.t === "disc" ? (p.r || SIZE[p.t]) : SIZE[p.t];
        assert.ok(j[p.on][1] + (p.dy || 0) + r <= G + 0.6, `${p.t} sous le sol à t=${t.toFixed(2)}`);
      }
    }
    if (fig.ground !== false && !fig.air && !fig.support) for (const t of [0, 1]) {
      const j = exFigJoints(fig, exFigFrame(fig, t));
      const low = Math.max(...Object.keys(j).map((k) => j[k][1] + (k === "head" ? 10 : 2.5)));
      assert.ok(low >= G - 3, `pose ${t ? "b" : "a"} : rien ne touche le sol`);
    }
    for (const k of fig.touch || []) for (const t of steps(10)) {
      const y = exFigJoints(fig, exFigFrame(fig, t))[k][1];
      assert.ok(Math.abs(y - (k.startsWith("toe") ? G - 2 : G - 3)) <= 3.5, `${k} décolle du sol à t=${t.toFixed(1)}`);
    }
    for (const w of ["a", "b"]) assert.match(exFigureSVG(name, w), /^<svg class="exf"[^]*<\/svg>$/);
  });
}

test("cas précis : menton au-dessus de la barre, barre du soulevé de terre au sol", () => {
  const top = exFigJoints(EX_FIGS["Tractions (pronation)"], EX_FIGS["Tractions (pronation)"].b);
  assert.ok(top.head[1] + 10 <= 30, "Tractions : le menton doit passer la barre");
  const dl = exFigJoints(EX_FIGS["Soulevé de terre (barre)"], EX_FIGS["Soulevé de terre (barre)"].a);
  assert.ok(Math.abs(dl.hndN[1] + 18 - G) <= 1, "Soulevé de terre : la barre doit partir du sol");
});

test("le coude bouge sans à-coup (profil) et les mains suivies restent sur leur ligne", () => {
  for (const n of names) {
    const fig = EX_FIGS[n];
    const ja = exFigJoints(fig, exFigFrame(fig, 0)), jb = exFigJoints(fig, exFigFrame(fig, 1));
    let prev = null;
    for (const t of steps(50)) {
      const j = exFigJoints(fig, exFigFrame(fig, t));
      if (fig.view !== "face") {
        const f = norm(ang(j.sho, j.elbN) - ang(j.elbN, j.hndN), -180);
        if (prev != null) assert.ok(Math.abs(norm(f - prev, -180)) <= 20, `${n} : saut du coude à t=${t}`);
        prev = f;
      }
      for (const k of Object.keys(fig.track || {})) {
        const x = ja[k][0] + (jb[k][0] - ja[k][0]) * t, y = ja[k][1] + (jb[k][1] - ja[k][1]) * t;
        assert.ok(Math.hypot(j[k][0] - x, j[k][1] - y) < 1.5, `${n} : ${k} quitte sa trajectoire à t=${t}`);
      }
    }
  }
});
