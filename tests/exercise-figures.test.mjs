// Vérifie les bonhommes bâton (data/exercise-figures.js) : chaque exercice existe dans le
// répertoire, les articulations restent dans des amplitudes humaines, les appuis touchent
// le sol et rien ne sort du cadre pendant l'animation.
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

// Angles articulaires (degrés) dans le repère du corps, bonhomme tourné vers la droite.
function joints(j, s) {
  const tr = ang(j.hip, j.sho), ua = ang(j.sho, j["elb" + s]), fa = ang(j["elb" + s], j["hnd" + s]);
  const th = ang(j.hip, j["kne" + s]), sn = ang(j["kne" + s], j["ank" + s]), ft = ang(j["ank" + s], j["toe" + s]);
  return {
    coude: norm(ua - fa, -90),          // flexion du coude
    epaule: norm(tr + 180 - ua, -90),   // flexion de l'épaule (bras vers l'avant)
    hanche: norm(tr + 180 - th, -90),   // flexion de la hanche
    genou: norm(sn - th, -90),          // flexion du genou
    cheville: norm(ft - (sn + 180), -180), // angle pied / tibia (90 = debout)
  };
}
const RANGES = { coude: [-5, 150], epaule: [-65, 185], hanche: [-30, 145], genou: [-5, 150], cheville: [35, 165] };

const names = Object.keys(EX_FIGS);

test("10 exercices dessinés, tous présents dans le répertoire", () => {
  assert.ok(names.length >= 10);
  const db = new Set(EX_DB.map((e) => e[0]));
  for (const n of names) assert.ok(db.has(n), n + " n'est pas dans EX_DB");
});

for (const name of names) {
  const fig = EX_FIGS[name];
  test(name + " : amplitudes articulaires plausibles en début, milieu et fin", () => {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const j = exFigJoints(exFigFrame(fig, t));
      for (const s of ["N", "F"]) {
        const a = joints(j, s);
        for (const k in a) {
          if (k === "coude" && fig.noElbowCheck) continue;
          const [lo, hi] = RANGES[k];
          assert.ok(a[k] >= lo && a[k] <= hi, `${k} ${s} = ${a[k].toFixed(0)}° à t=${t} (attendu ${lo}..${hi})`);
        }
      }
    }
  });

  test(name + " : reste dans le cadre, rien sous le sol", () => {
    for (let t = 0; t <= 1.0001; t += 0.02) {
      const j = exFigJoints(exFigFrame(fig, t));
      for (const k in j) {
        const r = k === "head" ? 10 : 2.5;
        assert.ok(j[k][0] - r >= 0 && j[k][0] + r <= 200 && j[k][1] - r >= 0, `${k} hors cadre à t=${t.toFixed(2)}`);
        if (fig.ground !== false) assert.ok(j[k][1] <= G + 0.5, `${k} sous le sol à t=${t.toFixed(2)}`);
        else assert.ok(j[k][1] + r <= 210, `${k} hors cadre à t=${t.toFixed(2)}`);
      }
      for (const p of fig.props || []) if (p.on) {
        const bottom = j[p.on][1] + (p.dy || 0) + (p.t === "plate" ? 18 : 6);
        if (fig.ground !== false) assert.ok(bottom <= G + 0.5, `${p.t} sous le sol à t=${t.toFixed(2)}`);
      }
    }
  });

  test(name + " : produit un SVG pour les deux poses", () => {
    for (const w of ["a", "b"]) assert.match(exFigureSVG(name, w), /^<svg class="exf"[^]*<\/svg>$/);
  });
}

test("appuis : pieds au sol, mains posées pendant les pompes, menton au-dessus de la barre", () => {
  const near = (v, target, tol = 3) => Math.abs(v - target) <= tol;
  for (const name of names) {
    const fig = EX_FIGS[name];
    if (fig.ground === false) continue;
    for (const w of ["a", "b"]) {
      const j = exFigJoints(fig[w]);
      assert.ok(near(j.toeN[1], G - 2), `${name} ${w} : pied avant pas au sol (y=${j.toeN[1].toFixed(1)})`);
    }
  }
  for (let t = 0; t <= 1.0001; t += 0.1) {
    const j = exFigJoints(exFigFrame(EX_FIGS["Pompes"], t));
    assert.ok(near(j.hndN[1], G - 3), "Pompes : la main décolle à t=" + t.toFixed(1));
    assert.ok(near(j.toeN[1], G - 2), "Pompes : le pied décolle à t=" + t.toFixed(1));
  }
  const top = exFigJoints(EX_FIGS["Tractions (pronation)"].b);
  assert.ok(top.head[1] + 10 <= 30, "Tractions : le menton doit passer la barre");
  const dl = exFigJoints(EX_FIGS["Soulevé de terre (barre)"].a);
  assert.ok(near(dl.hndN[1] + 18, G, 1), "Soulevé de terre : la barre doit partir du sol");
});
