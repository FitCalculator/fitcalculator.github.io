/* Fitcalculator — bonhommes bâton des exercices (dessins maison, aucune image externe).
   Chaque exercice a deux poses (a = début, b = fin). Une pose = angles absolus des segments,
   en degrés, repère SVG (0 = vers la droite, 90 = vers le bas, -90 = vers le haut),
   bonhomme tourné vers la droite. N = membre côté spectateur, F = membre du fond
   (reprend N si absent). "at" place une articulation à un point précis du dessin.
   Segments : tr tronc (hanche→épaule), hd tête, ua bras, fa avant-bras, th cuisse,
   sn tibia, ft pied. Articulations : hip, sho, head, elbN, hndN, kneN, ankN, toeN (+F).
   Accessoires : plate (barre vue de bout), db (haltère), bench, pullbar (barre fixe vue de bout, fixée au mur à droite).
   viewBox 0 0 200 210, sol à y = 200. */
const EX_FIG_LEN = { tr:48, neck:7, head:10, ua:28, fa:26, th:40, sn:38, ft:12 };
const EX_FIG_GROUND = 200;

const EX_FIGS = {
  "Squat (barre)": {
    props:[{t:"plate", on:"sho", dx:-5, dy:3}],
    a:{ at:["ankN",95,197], tr:-90, ua:120, fa:-72, th:90, sn:90, ft:0 },
    b:{ at:["ankN",95,197], tr:-52, ua:152, fa:-40, th:12, sn:107, ft:0 },
    noElbowCheck:true // bras écartés en vrai : la vue de profil écrase le coude
  },
  "Pompes": {
    pin:["hndN","hndF"],
    a:{ at:["toeN",26,198], tr:-20, ua:103.4, fa:103.4, th:160, sn:160, ft:95 },
    b:{ at:["toeN",26,198], tr:-7, ua:176.7, fa:65.2, th:173, sn:173, ft:100 }
  },
  "Développé couché (barre)": {
    props:[{t:"bench", x:34, y:166, w:96}, {t:"plate", on:"hndN"}],
    a:{ at:["hip",118,160], tr:180, hd:180, ua:-90, fa:-90, th:-1, sn:93, ft:0 },
    b:{ at:["hip",118,160], tr:180, hd:180, ua:13, fa:-102, th:-1, sn:93, ft:0 }
  },
  "Tractions (pronation)": {
    ground:false,
    props:[{t:"pullbar", x:100, y:30}],
    a:{ at:["hndN",100,30], tr:-92, ua:-92, fa:-90, th:58, sn:122, ft:30 },
    b:{ at:["hndN",100,30], tr:-100, ua:57, fa:-88, th:48, sn:118, ft:30 }
  },
  "Rowing barre (buste penché)": {
    props:[{t:"plate", on:"hndN"}],
    a:{ at:["ankN",85,197], tr:-28, ua:88, fa:90, th:61, sn:93, ft:0 },
    b:{ at:["ankN",85,197], tr:-28, ua:167.9, fa:71.4, th:61, sn:93, ft:0 }
  },
  "Développé militaire (barre)": {
    props:[{t:"plate", on:"hndN"}],
    a:{ at:["ankN",92,197], tr:-90, ua:88, fa:-58, th:90, sn:90, ft:0 },
    b:{ at:["ankN",92,197], tr:-90, ua:-88, fa:-89, th:90, sn:90, ft:0 }
  },
  "Curl biceps (haltères)": {
    props:[{t:"db", on:"hndN"}, {t:"db", on:"hndF"}],
    a:{ at:["ankN",95,197], tr:-90, ua:88, fa:88, th:90, sn:90, ft:0 },
    b:{ at:["ankN",95,197], tr:-90, ua:84, fa:-56, th:90, sn:90, ft:0, uaF:88, faF:88 }
  },
  "Soulevé de terre (barre)": {
    props:[{t:"plate", on:"hndN"}],
    a:{ at:["ankN",94,197], tr:-14, ua:93, fa:93, th:29, sn:90.6, ft:0 },
    b:{ at:["ankN",94,197], tr:-90, ua:96, fa:92, th:90, sn:90, ft:0 }
  },
  "Fentes (haltères)": {
    pin:["ankF"],
    props:[{t:"db", on:"hndN"}],
    a:{ at:["ankN",130,197], tr:-90, ua:90, fa:90, th:54.5, sn:73.6, ft:0, thF:106.7, snF:148.8, ftF:90 },
    b:{ at:["ankN",130,197], tr:-88, ua:90, fa:90, th:10.3, sn:95.1, ft:0, thF:90, snF:189, ftF:90 }
  },
  "Crunch au sol": {
    a:{ at:["hip",118,189], tr:180, hd:180, ua:-6, fa:-6, th:-48, sn:82, ft:0 },
    b:{ at:["hip",118,189], tr:212, hd:218, ua:-16, fa:-16, th:-48, sn:82, ft:0 }
  }
};

function exFigJoints(p){
  const L = EX_FIG_LEN, r = Math.PI/180;
  const v = (o,a,l)=>[o[0]+l*Math.cos(a*r), o[1]+l*Math.sin(a*r)];
  const j = { hip:[0,0] };
  j.sho = v(j.hip, p.tr, L.tr);
  j.head = v(j.sho, p.hd!=null ? p.hd : p.tr, L.neck+L.head);
  ["N","F"].forEach(s=>{
    const g = k=> p[k+s]!=null ? p[k+s] : (p[k+"N"]!=null ? p[k+"N"] : p[k]);
    j["elb"+s] = v(j.sho, g("ua"), L.ua);
    j["hnd"+s] = v(j["elb"+s], g("fa"), L.fa);
    j["kne"+s] = v(j.hip, g("th"), L.th);
    j["ank"+s] = v(j["kne"+s], g("sn"), L.sn);
    j["toe"+s] = v(j["ank"+s], g("ft")||0, L.ft);
  });
  const an = p.at || ["hip",100,100], dx = an[1]-j[an[0]][0], dy = an[2]-j[an[0]][1];
  for(const k in j) j[k] = [j[k][0]+dx, j[k][1]+dy];
  return j;
}

/* Pose intermédiaire : interpolation des angles (pas des points), pour garder les membres
   à longueur constante pendant le mouvement. */
function exFigLerp(a, b, t){
  const out = { at:[a.at[0], a.at[1]+(b.at[1]-a.at[1])*t, a.at[2]+(b.at[2]-a.at[2])*t] };
  const keys = new Set(Object.keys(a).concat(Object.keys(b)));
  keys.forEach(k=>{
    if(k==="at") return;
    const base = k.replace(/[NF]$/,""), fb = o=> o[k]!=null ? o[k] : (o[base+"N"]!=null ? o[base+"N"] : (o[base]!=null ? o[base] : (base==="hd" ? o.tr : (base==="ft"?0:null))));
    const x = fb(a), y = fb(b); if(x==null || y==null) return;
    let d = ((y-x)%360+540)%360-180; out[k] = x + d*t;
  });
  return out;
}

/* Pose à l'instant t (0 = début, 1 = fin). "pin" garde une main ou une cheville sur sa
   trajectoire réelle (mains au sol pendant les pompes, pied arrière des fentes…) en
   recalculant le bras ou la jambe (cinématique inverse à deux segments). */
function exFigFrame(fig, t){
  const pose = exFigLerp(fig.a, fig.b, t);
  (fig.pin||[]).forEach(pin=>{
    const ja = exFigJoints(fig.a), jb = exFigJoints(fig.b), j = exFigJoints(pose);
    const s = pin.slice(-1), arm = pin.indexOf("hnd")===0;
    const root = arm ? j.sho : j.hip, mid = j[(arm?"elb":"kne")+s];
    const L1 = arm ? EX_FIG_LEN.ua : EX_FIG_LEN.th, L2 = arm ? EX_FIG_LEN.fa : EX_FIG_LEN.sn;
    const tg = [ja[pin][0]+(jb[pin][0]-ja[pin][0])*t, ja[pin][1]+(jb[pin][1]-ja[pin][1])*t];
    const dx = tg[0]-root[0], dy = tg[1]-root[1], d = Math.min(L1+L2-0.01, Math.max(Math.abs(L1-L2)+0.01, Math.hypot(dx,dy)));
    const side = Math.sign((mid[0]-root[0])*dy - (mid[1]-root[1])*dx) || 1;
    const base = Math.atan2(dy,dx), al = Math.acos((L1*L1+d*d-L2*L2)/(2*L1*d));
    const a1 = base - side*al, m = [root[0]+L1*Math.cos(a1), root[1]+L1*Math.sin(a1)];
    const a2 = Math.atan2(root[1]+dy*d/Math.hypot(dx,dy)-m[1], root[0]+dx*d/Math.hypot(dx,dy)-m[0]);
    pose[(arm?"ua":"th")+s] = a1*180/Math.PI; pose[(arm?"fa":"sn")+s] = a2*180/Math.PI;
  });
  return pose;
}

function exFigDraw(fig, pose){
  const j = exFigJoints(pose), f = n=> n.toFixed(1);
  const ln = (p,q)=>'<line x1="'+f(p[0])+'" y1="'+f(p[1])+'" x2="'+f(q[0])+'" y2="'+f(q[1])+'"/>';
  const limbs = s=> ln(j.sho,j["elb"+s])+ln(j["elb"+s],j["hnd"+s]);
  const legs = s=> ln(j.hip,j["kne"+s])+ln(j["kne"+s],j["ank"+s])+ln(j["ank"+s],j["toe"+s]);
  let back = "", front = "";
  (fig.props||[]).forEach(pr=>{
    if(pr.t==="bench") back += '<g class="exf-eq"><rect x="'+pr.x+'" y="'+pr.y+'" width="'+pr.w+'" height="7" rx="3"/><line x1="'+(pr.x+10)+'" y1="'+(pr.y+7)+'" x2="'+(pr.x+10)+'" y2="'+EX_FIG_GROUND+'"/><line x1="'+(pr.x+pr.w-10)+'" y1="'+(pr.y+7)+'" x2="'+(pr.x+pr.w-10)+'" y2="'+EX_FIG_GROUND+'"/></g>';
    else if(pr.t==="pullbar") back += '<g class="exf-eq"><line x1="'+pr.x+'" y1="'+pr.y+'" x2="'+(pr.x+70)+'" y2="'+pr.y+'"/><line x1="'+(pr.x+70)+'" y1="'+(pr.y-25)+'" x2="'+(pr.x+70)+'" y2="'+(pr.y+25)+'"/><circle cx="'+pr.x+'" cy="'+pr.y+'" r="4"/></g>';
    else {
      const c = j[pr.on], x = c[0]+(pr.dx||0), y = c[1]+(pr.dy||0);
      const el = pr.t==="plate" ? '<circle class="exf-plate" cx="'+f(x)+'" cy="'+f(y)+'" r="18"/><circle class="exf-hub" cx="'+f(x)+'" cy="'+f(y)+'" r="2.5"/>'
                                : '<circle class="exf-plate" cx="'+f(x)+'" cy="'+f(y)+'" r="6"/>';
      if(pr.t==="plate") back += el; else front += el; // disque derrière le corps, haltère devant la main
    }
  });
  return (fig.ground===false ? "" : '<line class="exf-ground" x1="8" y1="'+EX_FIG_GROUND+'" x2="192" y2="'+EX_FIG_GROUND+'"/>')
    + back
    + '<g class="exf-far">'+limbs("F")+legs("F")+'</g>'
    + '<g class="exf-body">'+ln(j.hip,j.sho)+legs("N")+'<circle cx="'+f(j.head[0])+'" cy="'+f(j.head[1])+'" r="'+EX_FIG_LEN.head+'"/>'+limbs("N")+'</g>'
    + front;
}

const EX_FIG_CSS = '.exf{color:var(--ink,#19160f)}.exf line{stroke-linecap:round}.exf-body,.exf-far{stroke:currentColor;stroke-width:5;fill:none}.exf-body circle{fill:var(--bg2,#fff);stroke-width:4.5}.exf-far{opacity:.32}.exf-eq{stroke:var(--sub,#6b6558);stroke-width:4;fill:var(--sub,#6b6558)}.exf-plate{fill:var(--ember,#ff6a39);stroke:none}.exf-hub{fill:var(--bg2,#fff)}.exf-ground{stroke:var(--line,#e3ddcf);stroke-width:3}';

function exFigureHas(name){ return !!EX_FIGS[name]; }

/* SVG fixe d'une pose ("a" ou "b"), ou d'un instant t entre 0 et 1. */
function exFigureSVG(name, which){
  const fig = EX_FIGS[name]; if(!fig) return "";
  const pose = typeof which==="number" ? exFigFrame(fig, which) : fig[which||"a"];
  return '<svg class="exf" viewBox="0 0 200 210" role="img" aria-label="'+name.replace(/"/g,"&quot;")+'">'+exFigDraw(fig, pose)+'</svg>';
}

/* Anime un <svg> créé par exFigureSVG : pause en haut, mouvement, pause en bas, retour. */
function exFigureAnimate(svg, name){
  const fig = EX_FIGS[name]; if(!fig || !svg) return ()=>{};
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const P = 2600, ease = t=> t<.5 ? 2*t*t : 1-Math.pow(-2*t+2,2)/2;
  let raf = 0, start = performance.now();
  const at = now=>{ const u = ((now-start)%P)/P;
    if(reduce) return u<.5 ? 0 : 1;
    if(u<.15) return 0; if(u<.5) return ease((u-.15)/.35); if(u<.65) return 1; return 1-ease((u-.65)/.35); };
  const tick = now=>{ if(!svg.isConnected){ return; } svg.innerHTML = exFigDraw(fig, exFigFrame(fig, at(now))); raf = requestAnimationFrame(tick); };
  raf = requestAnimationFrame(tick);
  return ()=> cancelAnimationFrame(raf);
}

