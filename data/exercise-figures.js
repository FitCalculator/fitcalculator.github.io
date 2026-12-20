/* Fitcalculator — bonhommes bâton des exercices (dessins maison, aucune image externe).
   Chaque exercice a deux poses (a = début, b = fin) et s'anime de l'une à l'autre.
   Repère SVG : viewBox 0 0 200 210, sol à y = 200 ; angles en degrés, absolus
   (0 = vers la droite, 90 = vers le bas, -90 = vers le haut).
   Vue de profil (par défaut) : bonhomme tourné vers la droite, N = membres côté spectateur,
   F = membres du fond (plus clairs ; reprennent N si absents).
   Vue de face (view:"face") : N = membres à droite de l'écran, F = à gauche ; F est par
   défaut le miroir de N.
   Une pose donne : shr hausse les épaules, sct raccourcit le tronc, scN / scF un bras, scfN / scfF un avant-bras, sc / scu raccourcissent bras entier / bras seul (membre vu de face), tr tronc (hanche→épaule), hd tête, ua bras, fa avant-bras, th cuisse,
   sn tibia, ft pied (+ suffixe N/F), et soit "at" [articulation, x, y], soit "hip" [x, y].
   "ik" place des mains / chevilles à des points précis (le coude ou le genou se plie dans
   le sens naturel). Articulations : hip, sho, head, elbN, hndN, fngN (bout de la main si wr), kneN, ankN, toeN (+ F).
   wr = angle de la main ; pdy décale les accessoires marqués move (ex. corde du rouleau de poignet).
   "pin" garde une main ou une cheville sur sa trajectoire pendant l'animation.
   Accessoires (props) : plate (barre vue de bout), db (haltère), kb (kettlebell), disc,
   ball, cable (poulie → main), strap (sangle ou élastique), lever (bras de machine),
   rail (Smith), barF (barre vue de face), bench, seat, pad, box, wall, pullbar, bars (barres de dips), wheel. */
const EX_FIG_LEN = { tr:48, neck:7, head:10, ua:28, fa:26, th:40, sn:38, ft:12 };
const EX_FIG_GROUND = 200;

function exFigGet(p, k, s, front){
  if(p[k+s]!=null) return p[k+s];
  const n = p[k+"N"]!=null ? p[k+"N"] : p[k];
  if(n==null) return k==="ft" ? (front && s==="F" ? 180 : 0) : null;
  return front && s==="F" ? 180-n : n;
}

/* Résout une pose en angles seuls (ik → angles), mise en cache. */
const exFigCache = new WeakMap();
function exFigResolve(fig, p){
  if(!p.ik) return p;
  if(exFigCache.has(p)) return exFigCache.get(p);
  const q = Object.assign({}, p); delete q.ik;
  Object.keys(p.ik).forEach(key=>{
    const j = exFigJoints(fig, q), s = key.slice(-1), arm = key.indexOf("hnd")===0;
    const front = fig.view==="face";
    const root = arm ? j["sho"+(front?s:"")] : j["hip"+(front?s:"")];
    const t = p.ik[key];
    q[(arm?"ua":"th")+s] = 0; q[(arm?"fa":"sn")+s] = 0;
    const r = exFigIK(root, t, arm ? EX_FIG_LEN.ua*(q.sc||1) : EX_FIG_LEN.th, arm ? EX_FIG_LEN.fa*(q.sc||1) : EX_FIG_LEN.sn,
      front ? (s==="N" ? 1 : -1) * (p.bend && p.bend[key] ? p.bend[key] : 1) * (arm ? -1 : 1) : (p.bend && p.bend[key] ? p.bend[key] : 1) * (arm ? 1 : -1), front);
    q[(arm?"ua":"th")+s] = r[0]; q[(arm?"fa":"sn")+s] = r[1];
  });
  exFigCache.set(p, q);
  return q;
}

/* Cinématique inverse à deux segments : renvoie [angle1, angle2] en degrés.
   side = +1 / -1 choisit le côté du coude (vue de profil) ; en vue de face, side > 0
   met le coude vers la droite de l'écran. */
function exFigIK(root, t, L1, L2, side, front){
  const dx = t[0]-root[0], dy = t[1]-root[1], D = Math.hypot(dx,dy) || 0.01;
  const d = Math.min(L1+L2-0.01, Math.max(Math.abs(L1-L2)+0.01, D));
  const base = Math.atan2(dy,dx), al = Math.acos((L1*L1+d*d-L2*L2)/(2*L1*d));
  let a1;
  if(front){
    const c1 = base+al, c2 = base-al;
    a1 = (Math.cos(c1) > Math.cos(c2)) === (side > 0) ? c1 : c2;
  } else a1 = base + side*al;
  const m = [root[0]+L1*Math.cos(a1), root[1]+L1*Math.sin(a1)];
  const e = [root[0]+dx*d/D, root[1]+dy*d/D];
  return [a1*180/Math.PI, Math.atan2(e[1]-m[1], e[0]-m[0])*180/Math.PI];
}

function exFigJoints(fig, p){
  const L = EX_FIG_LEN, r = Math.PI/180, front = fig.view==="face", sc = p.sc || 1;
  const v = (o,a,l)=>[o[0]+l*Math.cos(a*r), o[1]+l*Math.sin(a*r)];
  const j = { hip:[0,0] };
  const lt = L.tr*(p.sct||1); // sct : tronc raccourci (buste penché vers le spectateur)
  const neck = v(j.hip, p.tr, lt);
  j.head = v(neck, p.hd!=null ? p.hd : p.tr, L.neck+L.head);
  j.sho = v(j.hip, p.tr, lt + (p.shr||0)); // shr : haussement d'épaules

  ["N","F"].forEach(s=>{
    const g = k=> exFigGet(p, k, s, front);
    const sgn = s==="N" ? 1 : -1;
    const sho = front ? v(j.sho, p.tr+90, 13*sgn) : j.sho, hip = front ? v(j.hip, p.tr+90, 8*sgn) : j.hip;
    if(front){ j["sho"+s] = sho; j["hip"+s] = hip; }
    const sa = p["sc"+s]!=null ? p["sc"+s] : sc; // scN / scF : un seul bras raccourci (track)
    j["elb"+s] = v(sho, g("ua"), L.ua*(p["sc"+s]==null && p.scu!=null ? p.scu : sa));
    j["hnd"+s] = v(j["elb"+s], g("fa"), L.fa*(p["scf"+s]!=null ? p["scf"+s] : sa)); // scf : avant-bras seul (pointe vers le spectateur)
    j["fng"+s] = g("wr")!=null ? v(j["hnd"+s], g("wr"), 7) : j["hnd"+s]; // wr : main (poignet)
    j["kne"+s] = v(hip, g("th"), L.th);
    j["ank"+s] = v(j["kne"+s], g("sn"), L.sn);
    j["toe"+s] = v(j["ank"+s], g("ft"), front ? 6 : L.ft);
  });
  const an = p.hip ? ["hip",p.hip[0],p.hip[1]] : (p.at || ["hip",100,100]);
  const dx = an[1]-j[an[0]][0], dy = an[2]-j[an[0]][1];
  for(const k in j) j[k] = [j[k][0]+dx, j[k][1]+dy];
  return j;
}

/* Pose intermédiaire : interpolation des angles (les membres gardent leur longueur). */
function exFigLerp(fig, A, B, t){
  const front = fig.view==="face";
  const a = exFigResolve(fig, A), b = exFigResolve(fig, B);
  const pa = a.hip ? ["hip",a.hip[0],a.hip[1]] : a.at, pb = b.hip ? ["hip",b.hip[0],b.hip[1]] : b.at;
  const out = { at:[pa[0], pa[1]+(pb[1]-pa[1])*t, pa[2]+(pb[2]-pa[2])*t], sc:(a.sc||1)+((b.sc||1)-(a.sc||1))*t, shr:(a.shr||0)+((b.shr||0)-(a.shr||0))*t, sct:(a.sct||1)+((b.sct||1)-(a.sct||1))*t };
  if(a.scu!=null || b.scu!=null){ const x = a.scu!=null ? a.scu : (a.sc||1), y = b.scu!=null ? b.scu : (b.sc||1); out.scu = x+(y-x)*t; }
  ["tr","hd"].forEach(k=>{ const x = a[k]!=null ? a[k] : a.tr, y = b[k]!=null ? b[k] : b.tr; out[k] = x + (((y-x)%360+540)%360-180)*t; });
  out.pdy = (a.pdy||0)+((b.pdy||0)-(a.pdy||0))*t;
  ["scN","scF","scfN","scfF"].forEach(k=>{ if(a[k]!=null || b[k]!=null){ const x = a[k]!=null ? a[k] : (k.indexOf("scf")===0 ? 1 : out.sc), y = b[k]!=null ? b[k] : (k.indexOf("scf")===0 ? 1 : out.sc); out[k] = x+(y-x)*t; } });
  ["ua","fa","th","sn","ft","wr"].forEach(k=>["N","F"].forEach(s=>{
    const x = exFigGet(a,k,s,front), y = exFigGet(b,k,s,front); if(x==null || y==null) return;
    out[k+s] = x + (((y-x)%360+540)%360-180)*t;
  }));
  return out;
}

/* Pose à l'instant t (0 = début, 1 = fin), avec les appuis "pin" maintenus. */
function exFigFrame(fig, t){
  if(fig.track) return exFigTrack(fig, t<=0 ? Object.assign({}, exFigResolve(fig, fig.a)) : t>=1 ? Object.assign({}, exFigResolve(fig, fig.b)) : exFigPins(fig, t), Math.min(1, Math.max(0, t)));
  if(t<=0) return exFigResolve(fig, fig.a);
  if(t>=1) return exFigResolve(fig, fig.b);
  return exFigPins(fig, t);
}

/* "track" : la main suit la ligne droite entre ses positions de début et de fin, à chaque image,
   et le coude reste du côté choisi (side : out / in / down / up / fwd / back).
   reach : bras presque tendu, coude plié de reach degrés ; si la main est plus près de l'épaule,
   le bras se raccourcit (il pointe vers le spectateur) au lieu de se plier. */
function exFigTrack(fig, pose, t){
  const front = fig.view==="face", L = EX_FIG_LEN, r = Math.PI/180;
  const ja = exFigJoints(fig, exFigResolve(fig, fig.a)), jb = exFigJoints(fig, exFigResolve(fig, fig.b));
  Object.keys(fig.track).forEach(key=>{
    const o = fig.track[key], s = key.slice(-1), j = exFigJoints(fig, pose);
    const root = front ? j["sho"+s] : j.sho;
    const tg = [ja[key][0]+(jb[key][0]-ja[key][0])*t, ja[key][1]+(jb[key][1]-ja[key][1])*t];
    const dx = tg[0]-root[0], dy = tg[1]-root[1], D = Math.max(0.01, Math.hypot(dx,dy)), base = Math.atan2(dy,dx);
    const L1 = L.ua, L2 = L.fa, b = (o.reach||0)*r;
    const c = Math.sqrt(L1*L1+L2*L2+2*L1*L2*Math.cos(b));
    const cand = [1,-1].map(sg=>{
      let ua, fa, k = 1;
      if(o.reach!=null && D < c){ const a1 = Math.asin(L2*Math.sin(b)/c); k = D/c; ua = base+sg*a1; fa = ua-sg*b; }
      else { const d = Math.min(L1+L2-0.01, Math.max(Math.abs(L1-L2)+0.01, D)); const al = Math.acos((L1*L1+d*d-L2*L2)/(2*L1*d));
        ua = base+sg*al; const m = [root[0]+L1*Math.cos(ua), root[1]+L1*Math.sin(ua)], e = [root[0]+dx*d/D, root[1]+dy*d/D];
        fa = Math.atan2(e[1]-m[1], e[0]-m[0]); }
      return { ua, fa, k, mx: Math.cos(ua), my: Math.sin(ua) };
    });
    const side = o.side || "out", outX = front ? (s==="N" ? 1 : -1) : 1;
    const score = q=> side==="out" ? q.mx*outX : side==="in" ? -q.mx*outX : side==="down" ? q.my : side==="up" ? -q.my : side==="fwd" ? q.mx : -q.mx;
    const q = score(cand[0]) >= score(cand[1]) ? cand[0] : cand[1];
    pose["ua"+s] = q.ua/r; pose["fa"+s] = q.fa/r; pose["sc"+s] = q.k;
  });
  return pose;
}

function exFigPins(fig, t){
  const pose = exFigLerp(fig, fig.a, fig.b, t), front = fig.view==="face";
  (fig.pin||[]).forEach(pin=>{
    const ja = exFigJoints(fig, exFigResolve(fig, fig.a)), jb = exFigJoints(fig, exFigResolve(fig, fig.b)), j = exFigJoints(fig, pose);
    const s = pin.slice(-1), arm = pin.indexOf("hnd")===0;
    const root = j[(arm?"sho":"hip")+(front?s:"")], mid = j[(arm?"elb":"kne")+s];
    const tg = [ja[pin][0]+(jb[pin][0]-ja[pin][0])*t, ja[pin][1]+(jb[pin][1]-ja[pin][1])*t];
    const side = front ? (mid[0] > (root[0]+tg[0])/2 ? 1 : -1) : (Math.sign((mid[0]-root[0])*(tg[1]-root[1]) - (mid[1]-root[1])*(tg[0]-root[0])) || 1) * -1;
    const sc = pose.sc || 1;
    const res = exFigIK(root, tg, arm ? EX_FIG_LEN.ua*sc : EX_FIG_LEN.th, arm ? EX_FIG_LEN.fa*sc : EX_FIG_LEN.sn, side, front);
    pose[(arm?"ua":"th")+s] = res[0]; pose[(arm?"fa":"sn")+s] = res[1];
  });
  return pose;
}

/* Trajectoire du point qui bouge le plus (main, cheville ou tête), échantillonnée une fois par dessin. */
const exFigTrailCache = new WeakMap();
function exFigTrail(fig){
  if(exFigTrailCache.has(fig)) return exFigTrailCache.get(fig);
  const ja = exFigJoints(fig, exFigFrame(fig, 0)), jb = exFigJoints(fig, exFigFrame(fig, 1));
  const mv = k=> ja[k] && jb[k] ? Math.hypot(jb[k][0]-ja[k][0], jb[k][1]-ja[k][1]) : 0;
  // priorité à la charge (barre, haltère, kettlebell…), puis à la tête si tout le corps bouge, sinon main ou cheville
  const load = (fig.props||[]).find(pr=>/^(plate|db|kb|ball|disc|wheel)$/.test(pr.t) && pr.on && !pr.move && mv(pr.on) > 14);
  let key = load ? load.on : mv("head") > 20 ? "head" : null;
  const off = load ? [load.dx||0, (load.dy||0) + (load.t==="kb" ? 9 : 0)] : [0,0];
  if(!key){ let best = 14; ["hndN","ankN"].forEach(k=>{ const d = mv(k); if(d > best){ best = d; key = k; } }); }
  let d = "";
  if(key){ const pts = []; for(let i=0;i<=20;i++){ const q = exFigJoints(fig, exFigFrame(fig, i/20))[key]; pts.push((q[0]+off[0]).toFixed(1)+" "+(q[1]+off[1]).toFixed(1)); } d = "M"+pts.join(" L"); }
  const out = { key, d };
  exFigTrailCache.set(fig, out);
  return out;
}

function exFigDraw(fig, pose){
  const j = exFigJoints(fig, pose), f = n=> (+n).toFixed(1), front = fig.view==="face";
  const ln = (p,q)=>'<line x1="'+f(p[0])+'" y1="'+f(p[1])+'" x2="'+f(q[0])+'" y2="'+f(q[1])+'"/>';
  const P = (name, dx, dy)=>{ const c = Array.isArray(name) ? name : j[name]; return [c[0]+(dx||0), c[1]+(dy||0)]; };
  const arm = s=> ln(front ? j["sho"+s] : j.sho, j["elb"+s]) + ln(j["elb"+s], j["hnd"+s]) + (j["fng"+s]!==j["hnd"+s] ? ln(j["hnd"+s], j["fng"+s]) : "");
  const leg = s=> ln(front ? j["hip"+s] : j.hip, j["kne"+s]) + ln(j["kne"+s], j["ank"+s]) + ln(j["ank"+s], j["toe"+s]);
  let back = "", front_ = "";
  (fig.props||[]).forEach(pr=>{
    const c = pr.on ? P(pr.on, pr.dx, (pr.dy||0) + (pr.move ? (pose.pdy||0) : 0)) : null, cx = c ? f(c[0]) : 0, cy = c ? f(c[1]) : 0;
    const eq = s=> '<g class="exf-eq">'+s+'</g>';
    switch(pr.t){
      case "plate": if(pr.rope) back += '<line class="exf-cable" x1="'+f(j[pr.on][0])+'" y1="'+f(j[pr.on][1])+'" x2="'+cx+'" y2="'+cy+'"/>';
        back += '<circle class="exf-plate" cx="'+cx+'" cy="'+cy+'" r="'+(pr.r||18)+'"/><circle class="exf-ring" cx="'+cx+'" cy="'+cy+'" r="'+((pr.r||18)*0.62).toFixed(1)+'"/><circle class="exf-hub" cx="'+cx+'" cy="'+cy+'" r="2.5"/>'; break;
      case "disc": front_ += '<circle class="exf-plate" cx="'+cx+'" cy="'+cy+'" r="'+(pr.r||11)+'"/><circle class="exf-hub" cx="'+cx+'" cy="'+cy+'" r="2.5"/>'; break;
      case "db": front_ += pr.long ? '<line class="exf-dbl" x1="'+f(c[0]-9)+'" y1="'+cy+'" x2="'+f(c[0]+9)+'" y2="'+cy+'"/>' : '<circle class="exf-plate" cx="'+cx+'" cy="'+cy+'" r="6"/>'; break;
      case "kb": front_ += '<circle class="exf-plate" cx="'+cx+'" cy="'+f(c[1]+9)+'" r="8"/><circle class="exf-kbh" cx="'+cx+'" cy="'+f(c[1]+1)+'" r="4"/>'; break;
      case "ball": front_ += '<circle class="exf-plate" cx="'+cx+'" cy="'+cy+'" r="'+(pr.r||10)+'"/>'; break;
      case "wheel": front_ += '<circle class="exf-plate" cx="'+cx+'" cy="'+cy+'" r="8"/><circle class="exf-hub" cx="'+cx+'" cy="'+cy+'" r="2.5"/>'; break;
      case "cable": { const a = pr.from; back += '<line class="exf-cable" x1="'+a[0]+'" y1="'+a[1]+'" x2="'+cx+'" y2="'+cy+'"/>' + eq('<circle cx="'+a[0]+'" cy="'+a[1]+'" r="4"/>'); front_ += '<circle class="exf-grip" cx="'+cx+'" cy="'+cy+'" r="3.5"/>'; break; }
      case "strap": back += '<line class="exf-cable" x1="'+pr.from[0]+'" y1="'+pr.from[1]+'" x2="'+cx+'" y2="'+cy+'"/>'; break;
      case "lever": { const a = pr.pivot; back += eq('<line class="exf-lever" x1="'+a[0]+'" y1="'+a[1]+'" x2="'+cx+'" y2="'+cy+'"/><circle cx="'+a[0]+'" cy="'+a[1]+'" r="5"/>'); if(pr.plate) back += '<circle class="exf-plate" cx="'+f(+cx+(cx-a[0])*0.15)+'" cy="'+f(+cy+(cy-a[1])*0.15)+'" r="12"/>'; break; }
      case "rail": back += eq('<line class="exf-rail" x1="'+pr.x+'" y1="'+(pr.y1||12)+'" x2="'+pr.x+'" y2="'+EX_FIG_GROUND+'"/>'); break;
      case "bench": { const a = (pr.ang||0)*Math.PI/180, w = pr.w, x2 = pr.x+w*Math.cos(a), y2 = pr.y+w*Math.sin(a);
        back += eq('<line class="exf-pad" x1="'+pr.x+'" y1="'+pr.y+'" x2="'+f(x2)+'" y2="'+f(y2)+'"/>' + (pr.legs===false ? "" : (pr.legs||[0.12,0.88]).map(u=>{ const lx = pr.x+w*u*Math.cos(a), ly = pr.y+w*u*Math.sin(a); return '<line x1="'+f(lx)+'" y1="'+f(ly)+'" x2="'+f(lx)+'" y2="'+EX_FIG_GROUND+'"/>'; }).join(""))); break; }
      case "seat": back += eq('<line class="exf-pad" x1="'+pr.x+'" y1="'+pr.y+'" x2="'+(pr.x+pr.w)+'" y2="'+pr.y+'"/><line x1="'+(pr.x+pr.w/2)+'" y1="'+pr.y+'" x2="'+(pr.x+pr.w/2)+'" y2="'+EX_FIG_GROUND+'"/>' + (pr.back ? '<line class="exf-pad" x1="'+pr.back[0]+'" y1="'+pr.back[1]+'" x2="'+pr.back[2]+'" y2="'+pr.back[3]+'"/>' : "")); break;
      case "pad": back += eq('<line class="exf-pad" x1="'+pr.p[0]+'" y1="'+pr.p[1]+'" x2="'+pr.p[2]+'" y2="'+pr.p[3]+'"/>'); break;
      case "padOn": front_ += eq('<circle cx="'+cx+'" cy="'+cy+'" r="'+(pr.r||6)+'"/>'); break;
      case "box": back += eq('<rect x="'+pr.x+'" y="'+pr.y+'" width="'+pr.w+'" height="'+(EX_FIG_GROUND-pr.y)+'" rx="3" class="exf-box"/>'); break;
      case "wall": back += eq('<line class="exf-rail" x1="'+pr.x+'" y1="'+(pr.y1||10)+'" x2="'+pr.x+'" y2="'+EX_FIG_GROUND+'"/>'); break;
      case "pullbar": back += eq('<line x1="'+pr.x+'" y1="'+pr.y+'" x2="'+(pr.x+70)+'" y2="'+pr.y+'"/><line x1="'+(pr.x+70)+'" y1="'+(pr.y-25)+'" x2="'+(pr.x+70)+'" y2="'+(pr.y+25)+'"/><circle cx="'+pr.x+'" cy="'+pr.y+'" r="4"/>'); break;
      case "barF": { const a = j.hndF, b = j.hndN; back += '<line class="exf-dbl" x1="'+f(a[0]-22)+'" y1="'+f(a[1])+'" x2="'+f(b[0]+22)+'" y2="'+f(b[1])+'"/>' + [a[0]-22,b[0]+22].map((x,i)=>'<rect class="exf-plate" x="'+f(x-(i?0:5))+'" y="'+f((i?b:a)[1]-14)+'" width="5" height="28" rx="2"/>').join(""); break; }
      case "hbar": back += eq('<line x1="'+(pr.x1)+'" y1="'+pr.y+'" x2="'+(pr.x2)+'" y2="'+pr.y+'"/>'); break;
      case "bars": back += eq('<line class="exf-rail" x1="'+pr.x+'" y1="'+pr.y+'" x2="'+pr.x+'" y2="'+EX_FIG_GROUND+'"/><circle cx="'+pr.x+'" cy="'+pr.y+'" r="4.5"/>'); break;
    }
  });
  // Style pictogramme : tête pleine détachée du tronc, tronc plus épais, articulations arrondies.
  const pth = (cls, pts)=> '<path class="'+cls+'" d="M'+pts.map(q=>f(q[0])+' '+f(q[1])).join(' L')+'"/>';
  const armP = s=> pth("exf-arm", [front ? j["sho"+s] : j.sho, j["elb"+s], j["hnd"+s]].concat(j["fng"+s]!==j["hnd"+s] ? [j["fng"+s]] : []));
  const legP = s=> pth("exf-leg", [front ? j["hip"+s] : j.hip, j["kne"+s], j["ank"+s]]) + pth("exf-foot", [j["ank"+s], j["toe"+s]]);
  const head = '<circle class="exf-head" cx="'+f(j.head[0])+'" cy="'+f(j.head[1])+'" r="'+(EX_FIG_LEN.head+0.5)+'"/>';
  const torso = pth("exf-torso", [j.hip, j.sho]);
  let body;
  if(front){
    body = '<g class="exf-body">'+pth("exf-girdle", [j.shoF, j.shoN])+pth("exf-girdle", [j.hipF, j.hipN])+torso+legP("F")+legP("N")+head+armP("F")+armP("N")+'</g>';
  } else {
    body = '<g class="exf-far">'+armP("F")+legP("F")+'</g><g class="exf-body">'+torso+legP("N")+head+armP("N")+'</g>';
  }
  // Ombre douce sous les appuis au sol.
  let shadow = "";
  if(fig.ground!==false){
    const xs = Object.keys(j).filter(k=>j[k][1] >= EX_FIG_GROUND-6).map(k=>j[k][0]);
    if(xs.length){ const a = Math.min(...xs), b = Math.max(...xs); shadow = '<ellipse class="exf-shadow" cx="'+f((a+b)/2)+'" cy="'+(EX_FIG_GROUND+1)+'" rx="'+f((b-a)/2+12)+'" ry="3.5"/>'; }
  }
  const tr = exFigTrail(fig), trail = tr.d ? '<path class="exf-trail" d="'+tr.d+'"/>' : "";
  return (fig.ground===false ? "" : '<line class="exf-ground" x1="8" y1="'+EX_FIG_GROUND+'" x2="192" y2="'+EX_FIG_GROUND+'"/>') + shadow + trail + back + body + front_;
}

const EX_FIG_CSS = '.exf{color:var(--ink,#19160f)}.exf line,.exf path{stroke-linecap:round;stroke-linejoin:round;fill:none}.exf-body,.exf-far{stroke:currentColor}.exf-far{opacity:.38}.exf-torso{stroke-width:8.5}.exf-girdle{stroke-width:7}.exf-arm{stroke-width:5.5}.exf-leg{stroke-width:6.5}.exf-foot{stroke-width:5}.exf .exf-head{fill:currentColor;stroke:none}.exf-eq{stroke:var(--sub,#6b6558);stroke-width:4;fill:var(--sub,#6b6558)}.exf-pad{stroke-width:7}.exf-lever{stroke-width:4;opacity:.6}.exf-rail{stroke-width:3;opacity:.55}.exf-box{fill:none;stroke-width:3}.exf-cable{stroke:var(--sub,#6b6558);stroke-width:2;stroke-dasharray:4 3}.exf-grip{fill:var(--sub,#6b6558)}.exf-plate{fill:var(--ember,#ff6a39);stroke:none}.exf-ring{fill:none;stroke:rgba(0,0,0,.18);stroke-width:2}.exf-dbl{stroke:var(--ember,#ff6a39);stroke-width:7}.exf-kbh{fill:none;stroke:var(--ember,#ff6a39);stroke-width:3}.exf-hub{fill:var(--bg2,#fff)}.exf-ground{stroke:var(--line,#e3ddcf);stroke-width:2}.exf-shadow{fill:var(--line,#e3ddcf);opacity:.7}.exf .exf-trail{stroke:var(--ember,#ff6a39);stroke-width:2.2;stroke-dasharray:1 5;opacity:.85}';

function exFigureHas(name){ return !!EX_FIGS[name]; }

/* SVG fixe d'une pose ("a" ou "b"), ou d'un instant t entre 0 et 1. */
function exFigureSVG(name, which){
  const fig = EX_FIGS[name]; if(!fig) return "";
  const pose = exFigFrame(fig, typeof which==="number" ? which : (which==="b" ? 1 : 0));
  return '<svg class="exf" viewBox="0 0 200 210" role="img" aria-label="'+name.replace(/"/g,"&quot;")+'">'+exFigDraw(fig, pose)+'</svg>';
}

/* Anime un <svg> créé par exFigureSVG : pause au début, mouvement, pause à la fin, retour.
   Renvoie une fonction qui arrête l'animation. */
function exFigureAnimate(svg, name){
  const fig = EX_FIGS[name]; if(!fig || !svg) return ()=>{};
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const P = 2600, ease = t=> t<.5 ? 2*t*t : 1-Math.pow(-2*t+2,2)/2;
  let raf = 0; const start = performance.now();
  const at = now=>{ const u = ((now-start)%P)/P;
    if(reduce) return u<.5 ? 0 : 1;
    if(u<.15) return 0; if(u<.5) return ease((u-.15)/.35); if(u<.65) return 1; return 1-ease((u-.65)/.35); };
  const tick = now=>{ if(!svg.isConnected) return; svg.innerHTML = exFigDraw(fig, exFigFrame(fig, at(now))); raf = requestAnimationFrame(tick); };
  raf = requestAnimationFrame(tick);
  return ()=> cancelAnimationFrame(raf);
}

/* ===== Poses de base réutilisables ===== */
const EXF = {
  // Debout, pieds au sol (cheville à x, sol).
  stand: (o, x)=> Object.assign({ at:["ankN", x||95, 197], tr:-90, ua:90, fa:90, th:90, sn:90, ft:0 }, o),
  // Allongé sur le dos sur un banc plat, tête à gauche, pieds au sol.
  lieBench: o=> Object.assign({ hip:[118,160], tr:180, hd:180, ik:{ ankN:[156,197] } }, o),
  // Assis sur un siège (hanche à x,y), pieds au sol devant.
  seat: (o, x, y)=> Object.assign({ hip:[x||80, y||150], tr:-92, ik:{ ankN:[(x||80)+38, 197] } }, o),
  // Face au spectateur, debout.
  face: (o, x)=> Object.assign({ hip:[x||100, 122], tr:-90, ua:100, fa:95, th:92, sn:90 }, o),
  merge: (base, o)=> Object.assign({}, base, o, { props: o && o.props ? o.props : base.props })
};

/* ===== Dessins, par groupe musculaire ===== */
const EX_FIGS = {};

/* Essai validé le 14/12 (style approuvé par Ilias). */
Object.assign(EX_FIGS, {
  "Squat (barre)": {
    props:[{t:"plate", on:"sho", dx:-5, dy:3}],
    a:{ at:["ankN",95,197], tr:-90, ua:120, fa:-72, th:90, sn:90, ft:0 },
    b:{ at:["ankN",95,197], tr:-52, ua:152, fa:-40, th:12, sn:107, ft:0 },
    noElbowCheck:true // bras écartés en vrai : la vue de profil écrase le coude
  },
  "Pompes": {
    pin:["hndN","hndF"], touch:["hndN","toeN"],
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
});

/* ----- Pecs ----- */
(function(){
  const B = EX_FIGS["Développé couché (barre)"];
  const lie = EXF.lieBench;
  const flatA = lie({ ua:-90, fa:-90 }), flatB = lie({ ua:13, fa:-102 });
  const flatBench = { t:"bench", x:34, y:166, w:96 };
  // Banc incliné (~35°) : assis, dos sur le dossier.
  const inc = o=> Object.assign({ hip:[112,152], tr:-145, hd:-150, ik:{ ankN:[150,197] } }, o);
  const incA = inc({ ua:-90, fa:-90 }), incB = inc({ ik:{ ankN:[150,197], hndN:[89.6,114.4] } });
  const incBench = [{ t:"bench", x:108, y:158, ang:-145, w:66, legs:[0.08,0.7] }, { t:"seat", x:104, y:158, w:28 }];
  // Banc décliné : hanches plus hautes que la tête, pieds calés sous un boudin.
  const dec = o=> Object.assign({ hip:[125,140], tr:160, hd:162, th:-25, sn:95, ft:0 }, o);
  const decA = dec({ ua:-90, fa:-90 }), decB = dec({ ik:{ hndN:[96,142] } }); // barre sur le bas des pecs, avant-bras presque vertical
  const decBench = [{ t:"bench", x:128, y:147, ang:160, w:72, legs:[0.1,0.85] }, { t:"padOn", on:"ankN", dx:6, dy:-2 }, { t:"pad", p:[164,160,164,200] }];
  // Presse assise (machine) : dos au dossier, on pousse vers l'avant.
  const sit = o=> Object.assign({ hip:[70,159], tr:-98, ik:{ ankN:[112,197] } }, o);
  const seatPress = { t:"seat", x:52, y:165, w:34, back:[60,160,53,104] };
  const sitA = sit({ ik:{ ankN:[112,197], hndN:[74,128] } }), sitB = sit({ ik:{ ankN:[112,197], hndN:[114,124] } });
  // Presse inclinée assise (machine).
  const sitI = o=> Object.assign({ hip:[70,159], tr:-118, ik:{ ankN:[112,197] } }, o);
  const sitIA = sitI({ ik:{ ankN:[112,197], hndN:[62,110] } }), sitIB = sitI({ ik:{ ankN:[112,197], hndN:[90,72] } });
  const seatInc = { t:"seat", x:52, y:165, w:34, back:[62,162,38,118] };
  // Presse déclinée assise (machine).
  const sitDA = sit({ ik:{ ankN:[112,197], hndN:[72,134] } }), sitDB = sit({ ik:{ ankN:[112,197], hndN:[108,140] } });

  // Vue de face, allongé, vu du dessus (écartés couchés) : le banc passe sous le dos.
  const top = o=> Object.assign({ hip:[100,128], tr:-90, th:75, sn:100 }, o);
  const benchTop = { t:"pad", p:[100,50,100,150] };
  const flyA = top({ ik:{ hndN:[160,90] } }), flyB = top({ sc:0.55, ik:{ hndN:[106,78] } });
  // Écartés : coude légèrement plié et fixe, mains en ligne droite (le bras se raccourcit en montant vers le spectateur).
  const fly = (side)=> ({ hndN:{ reach:18, side }, hndF:{ reach:18, side } });
  // Debout de face (poulies).
  const fc = EXF.face;
  const pull = (hi)=> [{ t:"cable", on:"hndN", from:[188, hi] }, { t:"cable", on:"hndF", from:[12, hi] }];

  Object.assign(EX_FIGS, {
    "Développé couché (haltères)": { props:[flatBench, { t:"db", on:"hndN", long:true }], a:flatA, b:lie({ ua:20, fa:-96 }) },
    "Développé couché (machine)": { props:[seatPress, { t:"lever", on:"hndN", pivot:[78,40] }], a:sitA, b:sitB },
    "Développé couché (Smith)": { props:[{ t:"rail", x:84 }, flatBench, { t:"plate", on:"hndN" }], pin:["hndN"],
      a:lie({ ik:{ ankN:[156,197], hndN:[84,107] } }), b:lie({ ik:{ ankN:[156,197], hndN:[84,141] } }) },
    "Développé couché prise large (barre)": { props:B.props, a:flatA, b:lie({ ua:24, fa:-112 }) },
    "Développé incliné (barre)": { props:incBench.concat({ t:"plate", on:"hndN" }), a:incA, b:incB },
    "Développé incliné (haltères)": { props:incBench.concat({ t:"db", on:"hndN", long:true }), a:incA, b:incB },
    "Développé incliné (machine)": { props:[seatInc, { t:"lever", on:"hndN", pivot:[30,40] }], a:sitIA, b:sitIB },
    "Développé incliné (Smith)": { props:[{ t:"rail", x:80 }].concat(incBench, { t:"plate", on:"hndN" }), pin:["hndN"],
      a:inc({ ik:{ ankN:[150,197], hndN:[80,72] } }), b:inc({ ik:{ ankN:[150,197], hndN:[80,110] } }) },
    "Développé incliné (machine convergente)": { props:[seatInc, { t:"lever", on:"hndN", pivot:[40,40] }], a:sitIA, b:sitIB },
    "Développé décliné (barre)": { props:decBench.concat({ t:"plate", on:"hndN" }), support:true, track:{ hndN:{ side:"fwd" }, hndF:{ side:"fwd" } }, a:decA, b:decB },
    "Développé décliné (haltères)": { props:decBench.concat({ t:"db", on:"hndN", long:true }), support:true, track:{ hndN:{ side:"fwd" }, hndF:{ side:"fwd" } }, a:decA, b:decB },
    "Chest press (machine convergente)": { props:[seatPress, { t:"lever", on:"hndN", pivot:[60,30] }], a:sitA, b:sitB },
    "Pompes déclinées (pieds surélevés)": { props:[{ t:"box", x:8, y:160, w:42 }], pin:["hndN","hndF"], support:true,
      a:{ at:["toeN",30,160], tr:-2, th:178, sn:178, ft:95, ik:{ hndN:[140,197] } },
      b:{ at:["toeN",30,160], tr:9, th:189, sn:189, ft:95, ik:{ hndN:[140,197] } } },
    "Pompes lestées": { props:[{ t:"disc", on:"sho", dx:-21, dy:-6, r:12 }], pin:["hndN","hndF"], touch:["hndN"],
      a:EX_FIGS["Pompes"].a, b:EX_FIGS["Pompes"].b },
    "Dips pecs (buste penché)": { ground:false, props:[{ t:"bars", x:100, y:110 }], pin:["hndN"],
      a:{ at:["hndN",100,110], tr:-62, hd:-70, ua:90, fa:90, th:108, sn:160, ft:100 },
      b:{ at:["hndN",100,110], tr:-50, hd:-60, ua:178, fa:70, th:118, sn:170, ft:100 } },
    "Dips assistés (machine)": { props:[{ t:"bars", x:100, y:100 }, { t:"padOn", on:"kneN", dy:6, r:7 }], pin:["hndN"], support:true,
      a:{ at:["hndN",100,100], tr:-80, ua:90, fa:90, th:95, sn:180, ft:150 },
      b:{ at:["hndN",100,100], tr:-72, ua:172, fa:70, th:100, sn:185, ft:155 } },
    "Pec deck (écarté machine)": { view:"face", props:[{ t:"seat", x:72, y:132, w:56 }], support:true,
      a:fc({ hip:[100,126], th:60, sn:95, ua:0, fa:-90 }),
      b:fc({ hip:[100,126], th:60, sn:95, scu:-0.35, ua:0, fa:-90 }) },
    "Écarté couché (haltères)": { view:"face", ground:false, track:fly("down"), props:[benchTop, { t:"db", on:"hndN" }, { t:"db", on:"hndF" }], a:flyA, b:flyB },
    "Écarté incliné (haltères)": { view:"face", ground:false, track:fly("down"), props:[benchTop, { t:"db", on:"hndN" }, { t:"db", on:"hndF" }],
      a:top({ ik:{ hndN:[158,80] } }), b:top({ sc:0.55, ik:{ hndN:[106,70] } }) },
    "Écarté poulie vis-à-vis (poulies hautes)": { view:"face", track:fly("down"), props:pull(22), a:fc({ ik:{ hndN:[166,62] } }), b:fc({ sc:0.85, ik:{ hndN:[106,118] } }) },
    "Écarté poulie vis-à-vis (poulies basses)": { view:"face", track:fly("down"), props:pull(192), a:fc({ ik:{ hndN:[158,140] } }), b:fc({ sc:0.8, ik:{ hndN:[106,72] } }) },
    "Écarté poulie vis-à-vis (mi-hauteur)": { view:"face", track:fly("down"), props:pull(88), a:fc({ ik:{ hndN:[164,86] } }), b:fc({ sc:0.7, ik:{ hndN:[106,92] } }) },
    "Crossover à la poulie": { view:"face", track:fly("down"), props:pull(22), a:fc({ ik:{ hndN:[166,62] } }), b:fc({ sc:0.95, ik:{ hndN:[104,134] } }) },
    "Écarté unilatéral à la poulie": { view:"face", track:{ hndN:{ reach:18, side:"down" } }, props:[{ t:"cable", on:"hndN", from:[188,88] }],
      a:fc({ uaF:95, faF:92, ik:{ hndN:[164,86] } }), b:fc({ uaF:95, faF:92, sc:0.75, ik:{ hndN:[96,92] } }) },
    "Écarté incliné entre deux poulies (banc)": { view:"face", ground:false, track:fly("down"), props:[benchTop, { t:"cable", on:"hndN", from:[192,150] }, { t:"cable", on:"hndF", from:[8,150] }],
      a:top({ ik:{ hndN:[158,92] } }), b:top({ sc:0.55, ik:{ hndN:[106,74] } }) },
    "Écarté couché (machine)": { view:"face", ground:false, track:fly("down"), props:[benchTop, { t:"padOn", on:"hndN", r:4 }, { t:"padOn", on:"hndF", r:4 }], a:flyA, b:flyB },
    "Pull-over (haltère)": { props:[flatBench, { t:"db", on:"hndN", long:true }], a:lie({ ua:-88, fa:-84 }), b:lie({ ua:-176, fa:-172 }) },
    "Squeeze press (haltères)": { props:[flatBench, { t:"db", on:"hndN", long:true }], a:flatA, b:lie({ ua:16, fa:-100 }) },
    "Développé couché à la poulie (banc)": { props:[flatBench, { t:"cable", on:"hndN", from:[60,196] }], a:flatA, b:flatB },
    "Développé debout à la poulie (unilatéral)": { props:[{ t:"cable", on:"hndN", from:[14,82] }],
      a:{ hip:[92,122], tr:-86, uaF:95, faF:90, ik:{ ankN:[118,197], ankF:[64,187], hndN:[104,98] }, ftF:70 },
      b:{ hip:[95,122], tr:-82, uaF:95, faF:90, ik:{ ankN:[118,197], ankF:[64,187], hndN:[152,82] }, ftF:70 } },
    "Développé couché assis (machine guidée)": { props:[seatPress, { t:"lever", on:"hndN", pivot:[78,40] }], a:sitA, b:sitB },
    "Développé décliné (machine)": { props:[seatPress, { t:"lever", on:"hndN", pivot:[66,36] }], a:sitDA, b:sitDB },
    "Développé incliné iso-latéral (machine à disques)": { props:[seatInc, { t:"lever", on:"hndN", pivot:[34,186], plate:true }], a:sitIA, b:sitIB },
    "Développé couché iso-latéral (machine à disques)": { props:[flatBench, { t:"lever", on:"hndN", pivot:[150,40], plate:true }], a:flatA, b:flatB },
    "Pompes (sangles / TRX)": { props:[{ t:"strap", on:"hndN", from:[186,4] }], pin:["hndN","hndF"],
      a:{ at:["toeN",60,198], tr:-50, th:130, sn:130, ft:80, ik:{ hndN:[157,140] } },
      b:{ at:["toeN",60,198], tr:-38, th:142, sn:142, ft:80, ik:{ hndN:[157,140] } } },
    "Pompes sur banc (mains surélevées)": { props:[{ t:"box", x:104, y:160, w:44 }], pin:["hndN","hndF"],
      a:{ at:["toeN",24,198], tr:-38, th:142, sn:142, ft:80, ik:{ hndN:[118,160] } },
      b:{ at:["toeN",24,198], tr:-26, th:154, sn:154, ft:80, ik:{ hndN:[118,160] } } }
  });
})();

/* ----- Dos ----- */
(function(){
  const T = EX_FIGS["Tractions (pronation)"], R = EX_FIGS["Rowing barre (buste penché)"];
  // Tirage vertical assis : cuisses calées sous le boudin.
  const pd = o=> Object.assign({ hip:[90,159], tr:-96, th:0, sn:90, ft:0 }, o);
  const pdA = pd({ ik:{ hndN:[91,58] } }), pdB = pd({ tr:-102, ik:{ hndN:[99,104] } });
  const pdProps = (eq)=> [{ t:"seat", x:72, y:165, w:34 }, { t:"padOn", on:"kneN", dx:-6, dy:-8, r:6 }].concat(eq);
  const pdCable = pdProps({ t:"cable", on:"hndN", from:[92,6] });
  const pdOne = o=> Object.assign({ uaF:95, faF:40 }, o);
  // À genoux au sol.
  const kn = o=> Object.assign({ hip:[96,157], tr:-88, th:90, sn:180, ft:165 }, o);
  // Rowing assis à la poulie basse : assis sur un banc bas, pieds sur la plateforme.
  const sr = o=> Object.assign({ hip:[62,165], ft:-70, ik:{ ankN:[128,186] } }, o);
  const srA = sr({ tr:-80, ik:{ ankN:[128,186], hndN:[122,126] } }), srB = sr({ tr:-95, ik:{ ankN:[128,186], hndN:[78,142] } });
  const srSupport = true;
  const srProps = [{ t:"seat", x:38, y:171, w:44 }, { t:"pad", p:[142,166,142,200] }, { t:"cable", on:"hndN", from:[154,176] }];
  // Rowing machine, buste appuyé sur le coussin.
  const mr = o=> Object.assign({ hip:[66,159], tr:-84, th:2, sn:90, ft:0 }, o);
  const mrA = mr({ ik:{ hndN:[124,126] } }), mrB = mr({ ik:{ hndN:[84,138] } });
  const mrProps = (plate)=> [{ t:"seat", x:48, y:165, w:36 }, { t:"pad", p:[88,104,94,150] }, { t:"lever", on:"hndN", pivot:[150,196], plate }];
  // Pull-over à la poulie, bras tendus.
  const po = { props:[{ t:"cable", on:"hndN", from:[178,18] }],
    a:EXF.stand({ tr:-76, th:84, sn:96, ua:-38, fa:-38 }), b:EXF.stand({ tr:-76, th:84, sn:96, ua:78, fa:80 }) };
  // Face pull (debout, poulie à hauteur du visage).
  const fp = (from)=> ({ props:[{ t:"cable", on:"hndN", from }], skip:["coude","epaule"],
    a:EXF.stand({ ik:{ hndN:[148,64] } }), b:EXF.stand({ ua:180, fa:-38 }) });
  // Haussements d'épaules, vue de face.
  const fc = EXF.face, shA = fc({ ua:96, fa:92 }), shB = fc({ ua:96, fa:92, shr:8 });
  // Rowing haltère / kettlebell, genou et main sur le banc.
  const ob = o=> Object.assign({ hip:[70,128], tr:-6, hd:4, thF:90, snF:180, ftF:165, ik:{ ankN:[102,197], hndF:[116,166] } }, o);
  const obA = ob({ ua:90, fa:90 }), obB = ob({ ik:{ ankN:[102,197], hndF:[116,166], hndN:[98,142] } });
  const obBench = { t:"bench", x:20, y:172, w:110 };
  // Rowing inversé (allongé sous la barre, tête à gauche, talons au sol).
  const ir = { a:{ at:["ankN",170,196], tr:-164, hd:-164, th:16, sn:16, ft:-74, ik:{ hndN:[49,107] } },
               b:{ at:["ankN",170,196], tr:-142, hd:-150, th:38, sn:38, ft:-52, ik:{ hndN:[49,107] } }, pin:["hndN","hndF"] };
  // T-bar / landmine.
  const tb = o=> Object.assign({ at:["ankN",95,197], tr:-20, hd:-10, th:50, sn:95, ft:0 }, o);
  const tbA = tb({ ua:90, fa:90 }), tbB = tb({ ik:{ hndN:[107,133] } });
  // Extension lombaire (banc à 45°), bras croisés sur la poitrine.
  const ex = (tr, hd)=> ({ hip:[100,128], tr, hd, ua:tr+140, fa:tr-10, th:135, sn:135, ft:45 });
  const exProps = [{ t:"padOn", on:"hip", dx:6, dy:6, r:7 }, { t:"padOn", on:"ankN", dx:-5, dy:-6, r:5 }, { t:"pad", p:[30,200,58,172] }];
  const exm = (tr)=> ({ hip:[80,159], tr, ua:tr+140, fa:tr-10, th:0, sn:90, ft:0 });

  Object.assign(EX_FIGS, {
    "Tractions (supination / chin-up)": { ground:false, props:T.props, a:T.a, b:T.b },
    "Tractions assistées (machine)": { ground:false, props:[{ t:"pullbar", x:100, y:30 }, { t:"padOn", on:"kneN", dy:6, r:7 }],
      a:Object.assign({}, T.a, { th:92, sn:178, ft:150 }), b:Object.assign({}, T.b, { th:85, sn:172, ft:150 }) },
    "Tractions lestées": { ground:false, props:[{ t:"pullbar", x:100, y:30 }, { t:"disc", on:"hip", dx:6, dy:16, r:11 }], a:T.a, b:T.b },
    "Tirage vertical / lat pulldown (machine)": { props:pdProps({ t:"lever", on:"hndN", pivot:[40,24] }), a:pdA, b:pdB },
    "Tirage vertical prise serrée (poulie)": { props:pdCable, a:pdA, b:pdB },
    "Tirage vertical prise inversée (poulie)": { props:pdCable, a:pdA, b:pdB },
    "Tirage vertical unilatéral (poulie)": { props:pdCable, a:pdOne(pdA), b:pdOne(pdB) },
    "Tirage vertical prise large (poulie)": { props:pdCable, a:pdA, b:pdB },
    "Tirage vertical prise neutre (poulie)": { props:pdCable, a:pdA, b:pdB },
    "Tirage vertical à genoux unilatéral (poulie)": { props:[{ t:"cable", on:"hndN", from:[104,6] }],
      a:kn({ uaF:95, faF:40, ik:{ hndN:[102,54] } }), b:kn({ uaF:95, faF:40, tr:-94, ik:{ hndN:[108,100] } }) },
    "Tirage vertical (machine à disques)": { props:pdProps({ t:"lever", on:"hndN", pivot:[40,24], plate:true }), a:pdA, b:pdB },
    "Tirage vertical unilatéral (machine à disques)": { props:pdProps({ t:"lever", on:"hndN", pivot:[40,24], plate:true }), a:pdOne(pdA), b:pdOne(pdB) },
    "Tirage horizontal (machine)": { props:mrProps(false), a:mrA, b:mrB },
    "Tirage horizontal unilatéral (poulie)": { support:true, props:srProps, a:Object.assign({ uaF:92, faF:60 }, srA), b:Object.assign({ uaF:92, faF:60 }, srB) },
    "Rowing assis (machine)": { props:mrProps(false), a:mrA, b:mrB },
    "Rowing assis poulie basse (prise serrée)": { support:true, props:srProps, a:srA, b:srB },
    "Rowing poulie basse prise large": { support:true, props:srProps, a:srA, b:srB },
    "Rowing unilatéral à la poulie": { support:true, props:srProps, a:Object.assign({ uaF:92, faF:60 }, srA), b:Object.assign({ uaF:92, faF:60 }, srB) },
    "Rowing barre Yates (supination)": { props:R.props, a:EXF.stand({ at:["ankN",85,197], tr:-45, th:61, sn:93, ua:92, fa:92 }),
      b:EXF.stand({ at:["ankN",85,197], tr:-45, th:61, sn:93, ik:{ hndN:[91,124] } }) },
    "Rowing haltère unilatéral": { props:[obBench, { t:"db", on:"hndN" }], a:obA, b:obB },
    "Rowing (kettlebell)": { props:[obBench, { t:"kb", on:"hndN" }], a:obA, b:obB },
    "Rowing T-bar": { props:[{ t:"lever", on:"hndN", pivot:[14,196], plate:true }], a:tbA, b:tbB },
    "Rowing Meadows (landmine)": { props:[{ t:"lever", on:"hndN", pivot:[186,196], plate:true }],
      a:tb({ uaF:100, faF:40, ua:90, fa:90 }), b:tb({ uaF:100, faF:40, ik:{ hndN:[107,133] } }) },
    "Rowing Pendlay (barre)": { props:R.props, a:{ at:["ankN",85,197], tr:-8, hd:0, th:35, sn:100, ft:0, ik:{ hndN:[106,182] } },
      b:{ at:["ankN",85,197], tr:-8, hd:0, th:35, sn:100, ft:0, ik:{ hndN:[95,150] } } },
    "Rowing poitrine appuyée (haltères)": { props:[{ t:"bench", x:74, y:155, ang:-40, w:62, legs:[0.2] }, { t:"db", on:"hndN" }],
      a:{ hip:[70,150], tr:-40, hd:-30, ua:90, fa:90, ft:80, ik:{ ankN:[26,188] } },
      b:{ hip:[70,150], tr:-40, hd:-30, ft:80, ik:{ ankN:[26,188], hndN:[104,142] } } },
    "Rowing Seal (banc)": { support:true, props:[{ t:"bench", x:20, y:129, w:122 }, { t:"plate", on:"hndN" }],
      a:{ hip:[95,118], tr:0, hd:10, ua:90, fa:90, th:180, sn:180, ft:90 },
      b:{ hip:[95,118], tr:0, hd:10, th:180, sn:180, ft:90, ik:{ hndN:[128,150] } } },
    "Rowing machine (Hammer Strength)": { props:mrProps(true), a:mrA, b:mrB },
    "Rowing iso-latéral (machine à disques)": { props:mrProps(true), a:mrA, b:mrB },
    "Rowing unilatéral (machine)": { props:mrProps(false), a:Object.assign({ uaF:92, faF:60 }, mrA), b:Object.assign({ uaF:92, faF:60 }, mrB) },
    "Rowing haut / high row (machine)": { props:[{ t:"seat", x:48, y:165, w:36 }, { t:"pad", p:[88,104,94,150] }, { t:"lever", on:"hndN", pivot:[160,20] }],
      a:mr({ ik:{ hndN:[118,72] } }), b:mr({ ik:{ hndN:[84,112] } }) },
    "Pull-over à la poulie (bras tendus)": po,
    "Pull-over (machine)": { props:[{ t:"seat", x:52, y:165, w:34, back:[60,160,53,96] }, { t:"lever", on:"hndN", pivot:[62,110] }],
      a:{ hip:[70,159], tr:-98, ua:-106, fa:-102, ik:{ ankN:[112,197] } }, b:{ hip:[70,159], tr:-98, ua:48, fa:52, ik:{ ankN:[112,197] } } },
    "Tirage bras tendus à la corde (poulie)": po,
    "Face pull (poulie)": fp([186,62]),
    "Rowing poulie haute (vers le visage)": fp([186,40]),
    "Shrug (barre)": { view:"face", props:[{ t:"barF" }], a:shA, b:shB },
    "Shrug (haltères)": { view:"face", props:[{ t:"db", on:"hndN" }, { t:"db", on:"hndF" }], a:shA, b:shB },
    "Shrug à la poulie": { view:"face", props:[{ t:"cable", on:"hndN", from:[176,196] }, { t:"cable", on:"hndF", from:[24,196] }], a:shA, b:shB },
    "Shrug (machine)": { view:"face", props:[{ t:"padOn", on:"hndN", r:4 }, { t:"padOn", on:"hndF", r:4 }, { t:"padOn", on:"shoN", dy:-5, r:5 }, { t:"padOn", on:"shoF", dy:-5, r:5 }], a:shA, b:shB },
    "Extension lombaire (banc à 45°)": { support:true, props:exProps, a:ex(60,70), b:ex(-45,-45) },
    "Extension lombaire (machine)": { props:[{ t:"seat", x:62, y:165, w:36 }, { t:"padOn", on:"sho", dx:-9, dy:4, r:7 }], a:exm(-40), b:exm(-100) },
    "Superman (lombaires)": { support:true, a:{ hip:[92,190], tr:0, hd:4, ua:-10, fa:-10, th:180, sn:180, ft:135 },
      b:{ hip:[92,190], tr:-9, hd:-14, ua:-16, fa:-16, th:189, sn:189, ft:144 } },
    "Rowing inversé (sangles / TRX)": Object.assign({ props:[{ t:"strap", on:"hndN", from:[49,4] }] }, ir),
    "Rowing inversé (barre basse)": Object.assign({ props:[{ t:"bars", x:49, y:107 }] }, ir),
    "Rowing (élastique)": { props:[{ t:"strap", on:"hndN", from:[136,184] }],
      a:{ hip:[55,196], tr:-80, th:0, sn:0, ft:-80, ik:{ hndN:[110,152] } }, b:{ hip:[55,196], tr:-94, th:0, sn:0, ft:-80, ik:{ hndN:[68,168] } } },
    "Tirage horizontal (élastique)": { props:[{ t:"strap", on:"hndN", from:[192,96] }],
      a:EXF.stand({ ik:{ hndN:[146,92] } }), b:EXF.stand({ ik:{ hndN:[106,108] } }) }
  });
})();

/* ----- Épaules ----- */
(function(){
  const M = EX_FIGS["Développé militaire (barre)"];
  const fc = EXF.face;
  // Assis de face sur un banc (développés, élévations assises).
  const fs = o=> fc(Object.assign({ hip:[100,126], th:60, sn:95 }, o));
  const fseat = { t:"seat", x:72, y:132, w:56 };
  const pressA = { ua:0, fa:-90 }, pressB = { ua:-72, fa:-96 };
  const latA = { ua:96, fa:92 }, latB = { ua:-4, fa:4 };
  const db2 = [{ t:"db", on:"hndN" }, { t:"db", on:"hndF" }];
  // Machine assise de profil.
  const sp = o=> Object.assign({ hip:[80,159], tr:-92, th:0, sn:90, ft:0 }, o);
  const spSeat = { t:"seat", x:62, y:165, w:36, back:[72,160,70,100] };
  // À genoux au sol.
  const kn = o=> Object.assign({ hip:[96,157], tr:-88, th:90, sn:180, ft:165 }, o);

  // Rowing menton : bras tendus au départ, coudes hauts et écartés à l'arrivée (mains sous le menton).
  const rmA = fc({ ua:98, fa:98 }), rmB = fc({ ua:-20, fa:172, scu:0.8 });
  Object.assign(EX_FIGS, {
    "Développé militaire (Smith)": { props:[{ t:"rail", x:105 }, { t:"plate", on:"hndN" }], pin:["hndN"],
      a:EXF.stand({ ik:{ hndN:[106,70] } }, 92), b:EXF.stand({ ik:{ hndN:[105,18] } }, 92) },
    "Développé épaules (haltères)": { view:"face", support:true, props:[fseat].concat(db2), a:fs(pressA), b:fs(pressB) },
    "Développé épaules unilatéral (haltère)": { view:"face", support:true, props:[fseat, { t:"db", on:"hndN" }],
      a:fs({ ua:0, fa:-90, uaF:96, faF:92 }), b:fs({ ua:-72, fa:-96, uaF:96, faF:92 }) },
    "Développé épaules (machine)": { support:true, props:[spSeat, { t:"lever", on:"hndN", pivot:[150,190] }],
      a:sp({ ik:{ hndN:[96,108] } }), b:sp({ ik:{ hndN:[90,58] } }) },
    "Développé Arnold (haltères)": { view:"face", support:true, props:[fseat].concat(db2), a:fs({ scu:-0.35, ua:0, fa:-90 }), b:fs(pressB) },
    "Landmine press": { props:[{ t:"lever", on:"hndN", pivot:[14,196], plate:true }],
      a:{ hip:[92,122], tr:-82, uaF:95, faF:90, ik:{ ankN:[118,197], ankF:[64,187], hndN:[112,86] }, ftF:70 },
      b:{ hip:[95,122], tr:-78, uaF:95, faF:90, ik:{ ankN:[118,197], ankF:[64,187], hndN:[140,38] }, ftF:70 } },
    "Pike push-up": { pin:["hndN","hndF","ankN","ankF"], touch:["hndN","toeN"],
      a:{ hip:[56,111], tr:50, hd:60, ft:70, ik:{ ankN:[36,186.7], hndN:[110,197] } },
      b:{ hip:[57,112], tr:62, hd:82, ft:70, ik:{ ankN:[36,186.7], hndN:[110,197] } } },
    "Handstand push-up": { props:[{ t:"wall", x:110 }], pin:["hndN","hndF"], touch:["hndN"],
      a:{ hip:[100,95], tr:90, hd:90, ua:90, fa:90, th:-90, sn:-90, ft:-180 },
      b:{ hip:[100,124], tr:90, hd:90, th:-90, sn:-90, ft:-180, ik:{ hndN:[100,197] } } },
    "Élévations latérales (haltères)": { view:"face", props:db2, a:fc(latA), b:fc(latB) },
    "Élévations latérales assis (haltères)": { view:"face", support:true, props:[fseat].concat(db2), a:fs(latA), b:fs(latB) },
    "Élévations latérales (poulie)": { view:"face", props:[{ t:"cable", on:"hndN", from:[24,196] }],
      a:fc({ ua:100, fa:110, uaF:96, faF:92 }), b:fc({ ua:-4, fa:4, uaF:96, faF:92 }) },
    "Élévations latérales (machine)": { view:"face", support:true, props:[fseat, { t:"padOn", on:"elbN", r:5 }, { t:"padOn", on:"elbF", r:5 }],
      a:fs({ ua:96, fa:60 }), b:fs({ ua:-2, fa:-60 }) },
    "Élévations frontales (haltères)": { props:[{ t:"db", on:"hndN" }], a:EXF.stand({ ua:88, fa:88 }), b:EXF.stand({ ua:-4, fa:-6 }) },
    "Élévations frontales (poulie)": { props:[{ t:"cable", on:"hndN", from:[60,196] }], a:EXF.stand({ ua:88, fa:88 }), b:EXF.stand({ ua:-4, fa:-6 }) },
    "Élévations frontales (disque)": { props:[{ t:"disc", on:"hndN", r:12 }], a:EXF.stand({ ua:86, fa:86 }), b:EXF.stand({ ua:-6, fa:-8 }) },
    "Oiseau / deltoïde arrière (machine)": { view:"face", support:true, props:[fseat, { t:"padOn", on:"hndN", r:4 }, { t:"padOn", on:"hndF", r:4 }],
      a:fs({ sc:-0.3, ua:0, fa:0 }), b:fs({ ua:0, fa:0 }) },
    "Oiseau (haltères, buste penché)": { view:"face", props:db2,
      a:fc({ hip:[100,118], sct:0.5, hd:90, ua:92, fa:90, th:96, sn:84 }), b:fc({ hip:[100,118], sct:0.5, hd:90, ua:6, fa:2, th:96, sn:84 }) },
    "Oiseau à la poulie (croisé)": { view:"face", props:[{ t:"cable", on:"hndN", from:[12,64] }, { t:"cable", on:"hndF", from:[188,64] }],
      a:fc({ sc:-0.3, ua:0, fa:0 }), b:fc({ ua:-2, fa:-2 }) },
    "Y-raise (haltères, banc incliné)": { props:[{ t:"bench", x:74, y:155, ang:-40, w:62, legs:[0.2] }, { t:"db", on:"hndN" }],
      a:{ hip:[70,150], tr:-40, hd:-30, ua:90, fa:90, ft:80, ik:{ ankN:[26,188] } },
      b:{ hip:[70,150], tr:-40, hd:-36, ua:-34, fa:-34, ft:80, ik:{ ankN:[26,188] } } },
    "Rowing menton (barre)": { view:"face", props:[{ t:"barF" }], a:rmA, b:rmB },
    "Rowing menton (poulie)": { view:"face", props:[{ t:"cable", on:"hndN", from:[103,196] }, { t:"cable", on:"hndF", from:[97,196] }],
      a:rmA, b:rmB },
    "Rotations externes (poulie)": { view:"face", props:[{ t:"cable", on:"hndN", from:[12,102] }],
      a:fc({ ua:90, fa:0, scfN:-0.85, uaF:96, faF:92 }), b:fc({ ua:90, fa:0, scfN:0.85, uaF:96, faF:92 }) },
    "Rotations internes (poulie)": { view:"face", props:[{ t:"cable", on:"hndN", from:[190,102] }],
      a:fc({ ua:90, fa:0, scfN:0.85, uaF:96, faF:92 }), b:fc({ ua:90, fa:0, scfN:-0.85, uaF:96, faF:92 }) },
    "Élévation latérale derrière le dos (poulie)": { view:"face", props:[{ t:"cable", on:"hndN", from:[24,196] }],
      a:fc({ ua:100, fa:110, uaF:96, faF:92 }), b:fc({ ua:-4, fa:4, uaF:96, faF:92 }) },
    "Élévation en Y à la poulie": { view:"face", props:[{ t:"cable", on:"hndN", from:[24,196] }, { t:"cable", on:"hndF", from:[176,196] }],
      a:fc({ ik:{ hndN:[94,132] } }), b:fc({ ua:-58, fa:-58 }) },
    "Face pull à genoux (poulie)": { props:[{ t:"cable", on:"hndN", from:[186,100] }], skip:["coude","epaule","cheville"],
      a:kn({ ik:{ hndN:[148,104] } }), b:kn({ ua:180, fa:-38 }) },
    "Développé épaules à la poulie": { view:"face", props:[{ t:"cable", on:"hndN", from:[176,196] }, { t:"cable", on:"hndF", from:[24,196] }],
      a:fc(pressA), b:fc(pressB) },
    "Développé épaules iso-latéral (machine à disques)": { support:true, props:[spSeat, { t:"lever", on:"hndN", pivot:[150,190], plate:true }],
      a:sp({ ik:{ hndN:[96,108] } }), b:sp({ ik:{ hndN:[90,58] } }) },
    "Élévations latérales assis (machine)": { view:"face", support:true, props:[fseat, { t:"padOn", on:"elbN", r:5 }, { t:"padOn", on:"elbF", r:5 }],
      a:fs({ ua:96, fa:60 }), b:fs({ ua:-2, fa:-60 }) },
    "Développé épaules (kettlebell)": { view:"face", props:[{ t:"kb", on:"hndN" }, { t:"kb", on:"hndF" }], a:fc(pressA), b:fc(pressB) }
  });
})();

/* ----- Biceps, triceps, avant-bras ----- */
(function(){
  const C = EX_FIGS["Curl biceps (haltères)"], B = EX_FIGS["Développé couché (barre)"], P = EX_FIGS["Pompes"], T = EX_FIGS["Tractions (pronation)"];
  const st = EXF.stand, lie = EXF.lieBench, fc = EXF.face;
  const curlA = st({ ua:88, fa:88 }), curlB = st({ ua:84, fa:-56 });
  const bar = { t:"plate", on:"hndN", r:15 }, cabF = { t:"cable", on:"hndN", from:[126,196] };
  // Pupitre (assis, bras sur le coussin incliné).
  const pr = o=> Object.assign({ hip:[70,159], tr:-80, ua:45, th:0, sn:90, ft:0 }, o);
  const prPad = [{ t:"seat", x:52, y:165, w:36 }, { t:"bench", x:75, y:117, ang:45, w:30, legs:[0.95] }];
  // Assis droit (machines).
  const sm = o=> Object.assign({ hip:[70,159], tr:-90, th:0, sn:90, ft:0 }, o);
  // Penché, genou et main sur le banc (kickback).
  const ob = o=> Object.assign({ hip:[70,128], tr:-6, hd:4, thF:90, snF:180, ftF:165, ik:{ ankN:[102,197], hndF:[116,166] }, ua:174 }, o);
  const obBench = { t:"bench", x:20, y:172, w:110 };
  // Triceps poulie haute.
  const pdA = st({ tr:-84, hd:-88, ua:94, fa:-30 }), pdB = st({ tr:-84, hd:-88, ua:94, fa:86 });
  const cabH = { t:"cable", on:"hndN", from:[114,6] };
  // Extension au-dessus de la tête, à la poulie (dos à la poulie).
  const ohA = st({ tr:-72, hd:-64, th:84, sn:96, ua:-66, fa:146 }), ohB = st({ tr:-72, hd:-64, th:84, sn:96, ua:-66, fa:-66 });
  // Barre au front / extensions couchées.
  const skA = lie({ ua:-100, fa:-232 }), skB = lie({ ua:-100, fa:-100 });
  // Curl poignets : assis, avant-bras sur les cuisses.
  const wc = (wr)=> ({ hip:[70,159], tr:-60, hd:-30, th:0, sn:90, ft:0, wr, ik:{ hndN:[114,152] } });
  // Dips (barres parallèles), buste droit.
  const dipsA = { at:["hndN",100,110], tr:-84, hd:-88, ua:90, fa:90, th:100, sn:150, ft:100 };
  const dipsB = { at:["hndN",100,110], tr:-66, hd:-74, ua:178, fa:72, th:106, sn:156, ft:100 };
  // Dips entre deux bancs (mains sur le banc derrière, talons au sol).
  const bd = (hip)=> ({ hip, tr:-95, hd:-90, ft:-60, ik:{ hndN:[40,160], ankN:[112,197] } });

  Object.assign(EX_FIGS, {
    "Curl biceps alterné (haltères)": C,
    "Curl barre droite": { props:[bar], a:curlA, b:curlB },
    "Curl barre EZ": { props:[bar], a:curlA, b:curlB },
    "Curl marteau (haltères)": C,
    "Curl marteau à la corde (poulie)": { props:[cabF], a:curlA, b:curlB },
    "Curl pupitre (machine)": { support:true, props:prPad.concat({ t:"lever", on:"hndN", pivot:[98,131] }), a:pr({ fa:45 }), b:pr({ fa:-100 }) },
    "Curl pupitre (barre EZ)": { support:true, props:prPad.concat(bar), a:pr({ fa:45 }), b:pr({ fa:-100 }) },
    "Curl pupitre (haltère)": { support:true, props:prPad.concat({ t:"db", on:"hndN" }), a:pr({ fa:45 }), b:pr({ fa:-100 }) },
    "Curl incliné (haltères)": { support:true, props:[{ t:"bench", x:108, y:158, ang:-125, w:62, legs:[0.1,0.7] }, { t:"seat", x:104, y:158, w:28 }, { t:"db", on:"hndN" }],
      a:{ hip:[112,152], tr:-125, hd:-110, ua:92, fa:92, ik:{ ankN:[150,197] } }, b:{ hip:[112,152], tr:-125, hd:-110, ua:95, fa:-40, ik:{ ankN:[150,197] } } },
    "Curl concentré (haltère)": { props:[{ t:"seat", x:50, y:165, w:36 }, { t:"db", on:"hndN" }],
      a:{ hip:[70,159], tr:-50, hd:10, ua:90, fa:90, th:0, sn:90, ft:0 }, b:{ hip:[70,159], tr:-50, hd:10, ua:90, fa:-40, th:0, sn:90, ft:0 } },
    "Curl à la poulie basse": { props:[cabF], a:curlA, b:curlB },
    "Curl poulie haute (bras en croix)": { view:"face", props:[{ t:"cable", on:"hndN", from:[194,62] }, { t:"cable", on:"hndF", from:[6,62] }],
      a:fc({ ua:-2, fa:-2 }), b:fc({ ua:-2, fa:-122 }) },
    "Curl Bayesian (poulie)": { props:[{ t:"cable", on:"hndN", from:[18,170] }], a:st({ ua:115, fa:115, uaF:90, faF:90 }), b:st({ ua:115, fa:-20, uaF:90, faF:90 }) },
    "Curl araignée / spider curl": { props:[{ t:"bench", x:74, y:155, ang:-40, w:62, legs:[0.2] }, { t:"db", on:"hndN" }],
      a:{ hip:[70,150], tr:-40, hd:-30, ua:90, fa:90, ft:80, ik:{ ankN:[26,188] } }, b:{ hip:[70,150], tr:-40, hd:-30, ua:90, fa:-48, ft:80, ik:{ ankN:[26,188] } } },
    "Curl Zottman (haltères)": C,
    "Curl biceps (machine)": { support:true, props:prPad.concat({ t:"lever", on:"hndN", pivot:[98,131] }), a:pr({ fa:45 }), b:pr({ fa:-100 }) },
    "Curl barre droite à la poulie": { props:[cabF], a:curlA, b:curlB },
    "Curl barre EZ à la poulie": { props:[cabF], a:curlA, b:curlB },
    "Curl unilatéral à la poulie": { props:[cabF], a:st({ ua:88, fa:88 }), b:st({ ua:84, fa:-56, uaF:88, faF:88 }) },
    "Curl concentré à la poulie": { props:[{ t:"seat", x:50, y:165, w:36 }, { t:"cable", on:"hndN", from:[104,196] }],
      a:{ hip:[70,159], tr:-50, hd:10, ua:90, fa:90, th:0, sn:90, ft:0 }, b:{ hip:[70,159], tr:-50, hd:10, ua:90, fa:-40, th:0, sn:90, ft:0 } },
    "Curl pupitre à la poulie": { support:true, props:prPad.concat({ t:"cable", on:"hndN", from:[150,196] }), a:pr({ fa:45 }), b:pr({ fa:-100 }) },
    "Curl biceps assis (machine à disques)": { support:true, props:prPad.concat({ t:"lever", on:"hndN", pivot:[98,131], plate:true }), a:pr({ fa:45 }), b:pr({ fa:-100 }) },
    "Curl biceps (sangles / TRX)": { props:[{ t:"strap", on:"hndN", from:[186,4] }],
      a:{ at:["ankN",130,197], tr:-115, hd:-100, th:65, sn:65, ft:-25, ua:-30, fa:-30 },
      b:{ at:["ankN",130,197], tr:-100, hd:-92, th:80, sn:80, ft:-10, ua:-30, fa:-150 } },

    "Triceps poulie haute (corde)": { props:[cabH], a:pdA, b:pdB },
    "Triceps poulie haute (barre droite)": { props:[cabH], a:pdA, b:pdB },
    "Triceps poulie haute (barre V)": { props:[cabH], a:pdA, b:pdB },
    "Extension triceps unilatérale (poulie)": { props:[cabH], a:Object.assign({}, pdA, { uaF:92, faF:90 }), b:Object.assign({}, pdB, { uaF:92, faF:90 }) },
    "Extension triceps (haltère)": { props:[{ t:"db", on:"hndN" }], a:st({ ua:-95, fa:115 }), b:st({ ua:-95, fa:-95 }) },
    "Extension triceps au-dessus de la tête (corde)": { props:[{ t:"cable", on:"hndN", from:[12,150] }], a:ohA, b:ohB },
    "Extension triceps couché (poulie)": { props:[{ t:"bench", x:34, y:166, w:96 }, { t:"cable", on:"hndN", from:[8,170] }], a:lie({ ua:-100, fa:-210 }), b:skB },
    "Extension triceps (machine)": { support:true, props:[{ t:"seat", x:52, y:165, w:36 }, { t:"bench", x:68, y:116, ang:40, w:32, legs:[0.95] }, { t:"lever", on:"hndN", pivot:[91,129] }],
      a:sm({ ua:40, fa:-60 }), b:sm({ ua:40, fa:40 }) },
    "Barre au front (barre EZ)": { props:[{ t:"bench", x:34, y:166, w:96 }, { t:"plate", on:"hndN", r:14 }], a:skA, b:skB },
    "Barre au front (haltères)": { props:[{ t:"bench", x:34, y:166, w:96 }, { t:"db", on:"hndN", long:true }], a:skA, b:skB },
    "Kickback triceps (haltère)": { props:[obBench, { t:"db", on:"hndN" }], a:ob({ fa:90 }), b:ob({ fa:174 }) },
    "Kickback triceps (poulie)": { props:[obBench, { t:"cable", on:"hndN", from:[150,196] }], a:ob({ fa:90 }), b:ob({ fa:174 }) },
    "Développé couché prise serrée (barre)": { props:B.props, a:B.a, b:lie({ ua:8, fa:-98 }) },
    "JM press (barre)": { props:B.props, a:B.a, b:lie({ ua:40, fa:-112 }) },
    "Dips (barres parallèles)": { ground:false, props:[{ t:"bars", x:100, y:110 }], pin:["hndN"], a:dipsA, b:dipsB },
    "Dips entre deux bancs": { props:[{ t:"bench", x:8, y:164, w:36, legs:[0.3] }], pin:["hndN","hndF","ankN","ankF"], skip:["epaule"], touch:["ankN"],
      a:bd([50,155]), b:bd([57,180]) },
    "Pompes diamant": { pin:P.pin, touch:P.touch, a:P.a, b:P.b },
    "Extension triceps au-dessus de la tête (barre, poulie)": { props:[{ t:"cable", on:"hndN", from:[12,150] }], a:ohA, b:ohB },
    "Extension triceps au-dessus de la tête unilatérale (poulie)": { props:[{ t:"cable", on:"hndN", from:[12,150] }],
      a:Object.assign({}, ohA, { uaF:92, faF:90 }), b:Object.assign({}, ohB, { uaF:92, faF:90 }) },
    "Triceps poulie haute prise inversée": { props:[cabH], a:pdA, b:pdB },
    "Extension triceps croisée (poulie)": { view:"face", props:[{ t:"cable", on:"hndN", from:[12,24] }, { t:"cable", on:"hndF", from:[188,24] }],
      a:fc({ scu:0.85, ua:96, fa:-128 }), b:fc({ scu:0.85, ua:96, fa:68 }) }, // coude fixe au flanc
    "Triceps poulie haute unilatéral (sans poignée)": { props:[cabH], a:Object.assign({}, pdA, { uaF:92, faF:90 }), b:Object.assign({}, pdB, { uaF:92, faF:90 }) },
    "Dips (machine assise)": { support:true, props:[{ t:"seat", x:62, y:165, w:36, back:[72,160,70,100] }, { t:"lever", on:"hndN", pivot:[24,150] }],
      a:sm({ hip:[80,159], tr:-92, ik:{ hndN:[88,126] } }), b:sm({ hip:[80,159], tr:-92, ik:{ hndN:[84,162] } }) },
    "Triceps barre au front (machine)": { support:true, props:[{ t:"seat", x:52, y:165, w:36 }, { t:"bench", x:68, y:116, ang:40, w:32, legs:[0.95] }, { t:"lever", on:"hndN", pivot:[91,129] }],
      a:sm({ ua:40, fa:-60 }), b:sm({ ua:40, fa:40 }) },
    "Extension triceps (sangles / TRX)": { props:[{ t:"strap", on:"hndN", from:[14,4] }],
      a:{ at:["toeN",58,198], tr:-55, hd:-40, th:125, sn:125, ft:60, ua:-55, fa:-55 },
      b:{ at:["toeN",58,198], tr:-48, hd:-36, th:132, sn:132, ft:65, ua:-55, fa:155 } },

    "Curl inversé (barre EZ)": { props:[bar], a:curlA, b:curlB },
    "Curl poignets (barre)": { props:[{ t:"seat", x:50, y:165, w:36 }, { t:"plate", on:"fngN", r:12 }], a:wc(80), b:wc(-40) },
    "Curl poignets inversé (barre)": { props:[{ t:"seat", x:50, y:165, w:36 }, { t:"plate", on:"fngN", r:12 }], a:wc(80), b:wc(-30) },
    "Rouleau de poignet (wrist roller)": { props:[{ t:"plate", on:"hndN", dy:62, r:13, move:true, rope:true }],
      a:st({ ua:-2, fa:-2, wr:30, pdy:0 }), b:st({ ua:-2, fa:-2, wr:-40, pdy:-34 }) },
    "Farmer walk (haltères)": { pin:["ankN","ankF"], props:[{ t:"db", on:"hndN" }, { t:"db", on:"hndF" }],
      a:{ hip:[100,122], tr:-88, ua:92, fa:90, ft:0, ftF:25, ik:{ ankN:[120,197], ankF:[80,192] } },
      b:{ hip:[100,122], tr:-88, ua:92, fa:90, ft:25, ftF:0, ik:{ ankN:[80,192], ankF:[120,197] } } },
    "Suspension à la barre (dead hang)": { ground:false, props:T.props, a:T.a, b:Object.assign({}, T.a, { shr:-5, th:66, sn:116 }) },
    "Curl inversé à la poulie": { props:[cabF], a:curlA, b:curlB },
    "Curl poignets à la poulie": { props:[{ t:"seat", x:50, y:165, w:36 }, { t:"cable", on:"fngN", from:[136,196] }], a:wc(80), b:wc(-40) }
  });
})();

/* ----- Jambes et mollets ----- */
(function(){
  const S = EX_FIGS["Squat (barre)"], L = EX_FIGS["Fentes (haltères)"];
  const st = EXF.stand, fc = EXF.face;
  const sq = (o)=> Object.assign({ at:["ankN",95,197], ft:0 }, o);
  const sqA = sq({ tr:-90, th:90, sn:90 }), sqB = sq({ tr:-58, th:12, sn:107 });
  const upB = sq({ tr:-66, hd:-80, th:12, sn:107 }); // squat buste droit
  // Squat avant : barre sur l'avant des épaules, coudes hauts.
  const frontArms = { ua:-8, fa:-160 };
  // Squat gobelet : charge tenue contre la poitrine.
  const gobArms = { ua:62, fa:-88 };
  // Hack squat / squat guidé : dos sur le dossier incliné, pieds sur la plateforme.
  const hk = (hip)=> ({ hip, tr:-115, hd:-100, ft:-12, ua:92, fa:70, ik:{ ankN:[125,190] } });
  const hkProps = (eq)=> [{ t:"pad", p:[116,175,74,85] }, { t:"pad", p:[108,199,150,183] }, { t:"padOn", on:"sho", dx:4, dy:-4, r:6 }].concat(eq||[]);
  // Presse à cuisses (dossier incliné, chariot vers le haut à droite).
  const lp = (ank, o)=> Object.assign({ hip:[60,165], tr:-140, hd:-120, ua:60, fa:20, ft:ank[1]<120 ? -117 : -83, ik:{ ankN:ank } }, o);
  const lpProps = (eq)=> [{ t:"pad", p:[66,172,26,128] }, { t:"lever", on:"toeN", pivot:[186,40] }].concat(eq||[]);
  // Presse horizontale.
  const lh = (ank, o)=> Object.assign({ hip:[60,160], tr:-112, hd:-100, ua:60, fa:20, ft:-80, ik:{ ankN:ank } }, o);
  // Leg extension (assis).
  const le = (sn, o)=> Object.assign({ hip:[66,150], tr:-96, ua:95, fa:60, th:0, sn, ft:sn-90 }, o);
  const leProps = [{ t:"seat", x:48, y:156, w:46, back:[58,152,54,100] }, { t:"lever", on:"ankN", pivot:[106,150] }, { t:"padOn", on:"ankN", dx:3, r:5 }];
  // Fentes avec barre sur le dos.
  const lunBar = [{ t:"plate", on:"sho", dx:-5, dy:3 }];
  const backArms = { ua:120, fa:-72 };
  const la = (o)=> Object.assign({}, L.a, o), lb = (o)=> Object.assign({}, L.b, o);
  // Mollets : pointe du pied posée au bord d'une marche.
  const cf = (ft, o)=> Object.assign({ at:["toeN",116,176], tr:-90, th:90, sn:90, ft, ua:92, fa:90 }, o);
  const step = { t:"box", x:104, y:178, w:50 };

  Object.assign(EX_FIGS, {
    "Squat avant / front squat (barre)": { noElbowCheck:true, props:[{ t:"plate", on:"sho", dx:9, dy:-3 }],
      a:Object.assign({}, sqA, frontArms), b:Object.assign({}, upB, frontArms) },
    "Squat (Smith)": { noElbowCheck:true, props:[{ t:"rail", x:93 }].concat(S.props), pin:[], a:S.a, b:S.b },
    "Squat gobelet (haltère)": { props:[{ t:"db", on:"hndN" }], a:Object.assign({}, sqA, gobArms), b:Object.assign({}, upB, gobArms) },
    "Hack squat (machine)": { support:true, props:hkProps(), pin:["ankN"], a:hk([96,118]), b:hk([112,150]) },
    "Pendulum squat (machine)": { support:true, props:hkProps([{ t:"lever", on:"sho", pivot:[20,20] }]), pin:["ankN"], a:hk([96,118]), b:hk([112,150]) },
    "Belt squat (machine)": { support:true, props:[{ t:"strap", on:"hip", from:[96,200] }, { t:"box", x:60, y:186, w:76 }],
      a:sq({ at:["ankN",95,183], tr:-88, th:90, sn:90, ua:-5, fa:-10 }), b:sq({ at:["ankN",95,183], tr:-72, hd:-82, th:14, sn:104, ua:-5, fa:-10 }) },
    "Pistol squat": { a:st({ thF:70, snF:80, ua:-8, fa:-8 }), b:sq({ tr:-60, hd:-50, th:-30, sn:110, thF:-4, snF:-4, ftF:-60, ua:-12, fa:-12 }) },
    "Squat sauté": { air:true, a:Object.assign({}, sqB, { ua:105, fa:100 }), b:sq({ at:["ankN",95,176], tr:-88, th:88, sn:92, ft:60, ua:-58, fa:-62 }) },
    "Squat bulgare (haltères)": { props:[{ t:"bench", x:8, y:157, w:46, legs:[0.5] }, { t:"db", on:"hndN" }],
      a:{ hip:[94,126], tr:-88, ua:90, fa:90, ftF:150, ik:{ ankN:[122,197], ankF:[42,150] } },
      b:{ hip:[84,150], tr:-80, ua:90, fa:90, ftF:150, ik:{ ankN:[122,197], ankF:[42,150] } }, pin:["ankF"] },
    "Fentes marchées (haltères)": L,
    "Fentes arrière (barre)": { pin:L.pin, props:lunBar, a:la(backArms), b:lb(backArms), noElbowCheck:true },
    "Fentes (Smith)": { pin:L.pin, props:[{ t:"rail", x:96 }].concat(lunBar), a:la(backArms), b:lb(backArms), noElbowCheck:true },
    "Step-up (haltères)": { support:true, props:[{ t:"box", x:108, y:160, w:54 }, { t:"db", on:"hndN" }], pin:["ankN"],
      a:{ hip:[95,125], tr:-84, ua:90, fa:90, ftF:0, ik:{ ankN:[125,157], ankF:[85,197] } },
      b:{ hip:[120,80], tr:-90, ua:90, fa:90, thF:100, snF:150, ftF:60, ik:{ ankN:[125,157] } } },
    "Presse à cuisses (machine)": { support:true, props:lpProps(), pin:["ankN","ankF"], a:lp([112,112]), b:lp([92,130]) },
    "Presse à cuisses unilatérale": { support:true, props:lpProps(), pin:["ankN"], a:lp([112,112], { ft:-117, thF:-20, snF:70, ftF:-20 }), b:lp([92,130], { ft:-83, thF:-20, snF:70, ftF:-20 }) },
    "Leg extension (machine)": { support:true, props:leProps, a:le(96), b:le(6) },
    "Leg extension unilatéral (machine)": { support:true, props:leProps, a:le(96), b:le(6, { snF:96, ftF:6 }) },
    "Sissy squat": { props:[{ t:"padOn", on:"ankN", dx:4, dy:-8, r:5 }], a:{ at:["toeN",108,198], tr:-90, th:90, sn:90, ft:30, ua:-10, fa:-10 },
      b:{ at:["toeN",108,198], tr:-128, hd:-110, th:52, sn:148, ft:55, ua:-30, fa:-30 } },
    "Adducteurs (machine)": { view:"face", support:true, props:[{ t:"seat", x:72, y:132, w:56 }, { t:"padOn", on:"kneN", dx:5, r:5 }, { t:"padOn", on:"kneF", dx:-5, r:5 }],
      a:fc({ hip:[100,120], ua:100, fa:80, th:20, sn:90 }), b:fc({ hip:[100,120], ua:100, fa:80, th:76, sn:90 }) },
    "Chaise contre le mur (wall sit)": { props:[{ t:"wall", x:50 }],
      a:{ hip:[58,159], tr:-90, ua:90, fa:60, th:0, sn:90, ft:0 }, b:{ hip:[58,159], tr:-90, ua:90, fa:60, th:0, sn:90, ft:0, shr:2 } },
    "Adduction à la poulie": { view:"face", props:[{ t:"cable", on:"ankN", from:[192,192] }],
      a:fc({ ua:100, fa:95, th:60, sn:60, thF:92, snF:90 }), b:fc({ ua:100, fa:95, th:116, sn:116, thF:92, snF:90 }) },
    "Squat à la poulie basse": { props:[{ t:"cable", on:"hndN", from:[160,196] }], a:Object.assign({}, sqA, gobArms), b:Object.assign({}, upB, gobArms) },
    "Fentes à la poulie": { pin:L.pin, props:[{ t:"cable", on:"hndN", from:[176,196] }], a:la({ ua:80, fa:30 }), b:lb({ ua:80, fa:30 }) },
    "Presse à cuisses inclinée (45°)": { support:true, props:lpProps(), pin:["ankN","ankF"], a:lp([112,112]), b:lp([92,130]) },
    "Presse à cuisses horizontale (machine)": { support:true, props:[{ t:"seat", x:40, y:166, w:40, back:[52,162,34,112] }, { t:"lever", on:"toeN", pivot:[196,150] }],
      a:lh([132,156]), b:lh([102,150]) },
    "Squat (machine guidée / V-squat)": { support:true, props:hkProps(), pin:["ankN"], a:hk([96,118]), b:hk([112,150]) },
    "Fentes (machine guidée)": { pin:L.pin, props:[{ t:"rail", x:96 }, { t:"padOn", on:"sho", dy:-4, r:6 }], a:la({ ua:120, fa:-60 }), b:lb({ ua:120, fa:-60 }), noElbowCheck:true },
    "Leg extension assis (machine)": { support:true, props:leProps, a:le(96), b:le(6) },
    "Goblet squat (kettlebell)": { props:[{ t:"kb", on:"hndN", dy:-8 }], a:Object.assign({}, sqA, gobArms), b:Object.assign({}, upB, gobArms) },
    "Fentes (kettlebell)": { pin:L.pin, props:[{ t:"kb", on:"hndN", dy:-8 }], a:L.a, b:L.b },
    "Squat (sangles / TRX)": { props:[{ t:"strap", on:"hndN", from:[186,4] }],
      a:sq({ tr:-90, th:90, sn:90, ua:-30, fa:-30 }), b:sq({ tr:-62, hd:-72, th:8, sn:104, ua:-38, fa:-38 }) },
    "Fentes sautées": { air:true, a:L.a, b:{ at:["ankN",128,182], tr:-90, ua:110, fa:100, uaF:60, faF:40, th:40, sn:110, ft:30, thF:110, snF:130, ftF:70 } },
    "Squat sumo (haltère / kettlebell)": { view:"face", pin:["ankN","ankF"], props:[{ t:"kb", on:"hndN", dx:-7 }],
      a:fc({ hip:[100,124], ik:{ hndN:[107,150], ankN:[140,197] } }), b:fc({ hip:[100,152], ik:{ hndN:[107,176], ankN:[140,197] } }) },
    "Fentes latérales (haltères)": { view:"face", pin:["ankN","ankF"], props:[{ t:"db", on:"hndN" }, { t:"db", on:"hndF" }],
      a:fc({ hip:[100,128], ik:{ ankN:[140,197], ankF:[60,197] } }), b:fc({ hip:[118,152], ik:{ ankN:[140,197], ankF:[60,197] } }) },
    "Copenhagen plank (gainage adducteurs)": { view:"face", support:true, props:[{ t:"bench", x:150, y:150, w:44, legs:[0.4] }],
      a:{ hip:[106,166], tr:192, hd:190, uaF:90, faF:180, ua:-10, fa:-10, th:-9, sn:-9, thF:5, snF:15, ftF:0 },
      b:{ hip:[106,156], tr:180, hd:180, uaF:90, faF:180, ua:-24, fa:-24, th:-2, sn:-2, thF:5, snF:15, ftF:0 } },
    "Adducteurs à l'élastique": { view:"face", props:[{ t:"strap", on:"ankN", from:[194,186] }],
      a:fc({ ua:100, fa:95, th:60, sn:60, thF:92, snF:90 }), b:fc({ ua:100, fa:95, th:116, sn:116, thF:92, snF:90 }) },

    "Mollets debout (machine)": { props:[step, { t:"padOn", on:"sho", dy:-4, r:6 }], support:true, a:cf(-25), b:cf(40) },
    "Mollets assis (machine)": { props:[{ t:"seat", x:20, y:150, w:40 }, step, { t:"padOn", on:"kneN", dy:-6, r:6 }], support:true,
      a:{ at:["toeN",116,176], tr:-90, th:0, sn:90, ft:-25, ua:80, fa:10 }, b:{ at:["toeN",116,176], tr:-90, th:0, sn:90, ft:30, ua:80, fa:10 } },
    "Mollets à la presse": { support:true, props:lpProps(), a:lp([112,112], { ft:-142 }), b:lp([112,112], { ft:-87 }) },
    "Mollets debout (Smith)": { props:[{ t:"rail", x:112 }, step, { t:"plate", on:"sho", dx:-5, dy:3 }], support:true, noElbowCheck:true,
      a:cf(-25, { ua:120, fa:-72 }), b:cf(40, { ua:120, fa:-72 }) },
    "Mollets unilatéral (haltère)": { props:[step, { t:"db", on:"hndN" }], support:true,
      a:cf(-25, { thF:110, snF:170, ftF:120 }), b:cf(40, { thF:110, snF:170, ftF:120 }) },
    "Mollets à l'âne / donkey calf": { props:[{ t:"box", x:68, y:178, w:50 }, { t:"pad", p:[166,110,166,200] }], support:true,
      a:{ at:["toeN",80,176], tr:-8, hd:0, th:90, sn:90, ft:-25, ua:30, fa:10 }, b:{ at:["toeN",80,176], tr:-8, hd:0, th:90, sn:90, ft:40, ua:30, fa:10 } },
    "Mollets (machine à disques)": { props:[step, { t:"lever", on:"sho", pivot:[20,60], plate:true }], support:true, a:cf(-25), b:cf(40) },
    "Tibias / releveurs (machine)": { support:true, props:[{ t:"seat", x:30, y:150, w:44 }, { t:"padOn", on:"toeN", dy:-6, r:5 }],
      a:{ hip:[56,144], tr:-92, ua:80, fa:10, th:0, sn:76, ft:40 }, b:{ hip:[56,144], tr:-92, ua:80, fa:10, th:0, sn:76, ft:-28 } }
  });
})();

/* ----- Ischios et fessiers ----- */
(function(){
  const D = EX_FIGS["Soulevé de terre (barre)"], X = EX_FIGS["Extension lombaire (banc à 45°)"];
  const fc = EXF.face;
  // Soulevé de terre roumain : debout → charnière de hanche, genoux à peine fléchis.
  const up = { hip:[94,119], tr:-90, ft:0, ua:94, fa:92, ik:{ ankN:[94,197] } };
  const rdl = (hip, hand)=> ({ hip, tr:-12, hd:-4, ft:0, ik:{ ankN:[94,197], hndN:hand } });
  const rdlA = up, rdlB = rdl([70,124], [104,166]), sldB = rdl([73,123], [106,172]);
  // Hip thrust : épaules sur le banc, tête à gauche, pieds au sol.
  const ht = (hip, tr, o)=> Object.assign({ hip, tr, hd:tr<-150||tr>150 ? 190 : -150, ft:0, ik:{ ankN:[140,197], hndN:[hip[0]-2, hip[1]-15] } }, o);
  const htA = ht([90,180], -137), htB = ht([103,147], 180);
  const htBench = { t:"bench", x:8, y:152, w:50, legs:[0.3] };
  // Pont fessier : épaules au sol.
  const gb = (hip, tr)=> ({ hip, tr, hd:-170, ua:-2, fa:-2, ft:0, ik:{ ankN:[132,197] } });
  // Leg curl allongé : sur le ventre, tête à droite.
  const lc = (sn)=> ({ hip:[82,140], tr:-4, hd:6, ua:100, fa:70, th:180, sn, ft:sn-90 });
  const lcProps = [{ t:"bench", x:56, y:147, w:100, legs:[0.15,0.85] }, { t:"padOn", on:"ankN", dx:2, dy:-6, r:5 }];
  // Leg curl assis.
  const ls = (sn)=> ({ hip:[66,150], tr:-96, ua:95, fa:60, th:0, sn, ft:sn-90 });
  // Kickback debout (buste penché, mains sur la machine).
  const kb = (th, sn)=> ({ hip:[92,121], tr:-62, hd:-50, ua:-10, fa:-20, thF:92, snF:88, ftF:0, th, sn, ft:sn-90, ik:{ ankF:[96,197] } });
  // Quadrupédie (genou du fond au sol).
  const qd = (th, sn)=> ({ hip:[80,157], tr:-17, hd:-10, ua:94, fa:94, thF:90, snF:180, ftF:165, th, sn, ft:sn-90 });
  // Abduction / adduction debout de face.
  const ab = (th)=> fc({ ua:100, fa:95, th, sn:th, thF:92, snF:90 });

  Object.assign(EX_FIGS, {
    "Soulevé de terre roumain (haltères)": { props:[{ t:"db", on:"hndN" }], a:rdlA, b:rdlB },
    "Soulevé de terre roumain (barre)": { props:D.props, a:rdlA, b:rdlB },
    "Soulevé de terre jambes tendues (barre)": { props:D.props, a:rdlA, b:sldB },
    "Soulevé de terre sumo (barre)": { view:"face", props:[{ t:"barF" }], pin:["ankN","ankF"],
      a:fc({ hip:[100,150], tr:-90, ua:96, fa:92, ik:{ ankN:[140,197] } }), b:fc({ hip:[100,128], tr:-90, ua:96, fa:92, ik:{ ankN:[140,197] } }) },
    "Good morning (barre)": { noElbowCheck:true, props:[{ t:"plate", on:"sho", dx:-5, dy:3 }],
      a:Object.assign({}, up, { ua:120, fa:-72 }), b:{ hip:[70,124], tr:-10, hd:0, ft:0, ua:150, fa:-30, ik:{ ankN:[94,197] } } },
    "Leg curl (machine)": { support:true, props:lcProps, a:lc(180), b:lc(-80) },
    "Leg curl allongé (machine)": { support:true, props:lcProps, a:lc(180), b:lc(-80) },
    "Leg curl assis (machine)": { support:true, props:[{ t:"seat", x:48, y:156, w:46, back:[58,152,54,100] }, { t:"padOn", on:"ankN", dx:4, r:5 }, { t:"padOn", on:"kneN", dy:-7, r:5 }],
      a:ls(6), b:ls(112) },
    "Leg curl debout unilatéral (machine)": { props:[{ t:"padOn", on:"ankN", dx:-5, r:5 }, { t:"pad", p:[130,60,130,200] }],
      a:{ hip:[95,119], tr:-84, ua:-10, fa:-20, th:92, sn:92, ft:2, thF:90, snF:90, ftF:0 }, b:{ hip:[95,119], tr:-84, ua:-10, fa:-20, th:96, sn:200, ft:60, thF:90, snF:90, ftF:0 } },
    "Nordic curl": { props:[{ t:"padOn", on:"ankN", dy:-7, r:5 }],
      a:{ at:["kneN",66,195], tr:-90, ua:92, fa:80, th:90, sn:180, ft:165 }, b:{ at:["kneN",66,195], tr:-32, hd:-20, ua:30, fa:20, th:148, sn:180, ft:165 } },
    "Hip thrust / fessier (machine)": { support:true, props:[htBench, { t:"padOn", on:"hip", dy:-7, r:6 }, { t:"lever", on:"hip", pivot:[176,140] }], a:htA, b:htB },
    "Hip thrust (barre)": { support:true, props:[htBench, { t:"plate", on:"hip", dy:-18 }], a:htA, b:htB },
    "Hip thrust unilatéral": { support:true, props:[htBench], a:ht([90,180], -137, { thF:-40, snF:10, ftF:-80 }), b:ht([103,147], 180, { thF:-10, snF:-10, ftF:-90 }) },
    "Pont fessier / glute bridge": { a:gb([98,192], 180), b:gb([93,168], -150) },
    "Kickback fessier (poulie)": { props:[{ t:"cable", on:"ankN", from:[160,196] }], a:kb(98, 100), b:kb(146, 146) },
    "Kickback fessier (machine)": { props:[{ t:"padOn", on:"ankN", dy:-6, r:5 }], touch:["hndN"], a:Object.assign(qd(96, 190), { ft:150 }), b:qd(188, -82) },
    "Abducteurs (machine)": { view:"face", support:true, props:[{ t:"seat", x:72, y:132, w:56 }, { t:"padOn", on:"kneN", dx:5, r:5 }, { t:"padOn", on:"kneF", dx:-5, r:5 }],
      a:fc({ hip:[100,120], ua:100, fa:80, th:76, sn:90 }), b:fc({ hip:[100,120], ua:100, fa:80, th:20, sn:90 }) },
    "Abduction à la poulie": { view:"face", props:[{ t:"cable", on:"ankN", from:[8,192] }], a:ab(98), b:ab(56) },
    "Marche latérale (élastique)": { view:"face", props:[{ t:"strap", on:"kneN", from:[100,175] }], pin:["ankN","ankF"],
      a:fc({ hip:[96,130], ua:100, fa:95, ik:{ ankN:[112,197], ankF:[78,197] } }), b:fc({ hip:[108,130], ua:100, fa:95, ik:{ ankN:[146,197], ankF:[78,197] } }) },
    "Hyperextension fessiers (banc à 45°)": X,
    "Swing kettlebell": { props:[{ t:"kb", on:"hndN" }], a:{ hip:[70,124], tr:-20, hd:-6, ft:0, ua:120, fa:120, ik:{ ankN:[94,197] } }, b:Object.assign({}, up, { ua:-6, fa:-6 }) },
    "Pull-through à la poulie": { props:[{ t:"cable", on:"hndN", from:[14,196] }], a:{ hip:[74,126], tr:-16, hd:-6, ft:0, ua:116, fa:116, ik:{ ankN:[96,197] } },
      b:{ hip:[96,119], tr:-88, ft:0, ua:96, fa:80, ik:{ ankN:[96,197] } } },
    "Soulevé de terre roumain à la poulie": { props:[{ t:"cable", on:"hndN", from:[150,196] }], a:rdlA, b:rdlB },
    "Leg curl debout à la poulie (chevillère)": { props:[{ t:"cable", on:"ankN", from:[150,196] }],
      a:{ hip:[95,119], tr:-86, ua:-10, fa:-20, th:92, sn:92, ft:2, thF:90, snF:90, ftF:0 }, b:{ hip:[95,119], tr:-86, ua:-10, fa:-20, th:96, sn:200, ft:60, thF:90, snF:90, ftF:0 } },
    "Extension de hanche à la poulie": { props:[{ t:"cable", on:"ankN", from:[160,196] }],
      a:{ hip:[96,121], tr:-86, ua:-10, fa:-20, thF:90, snF:90, ftF:0, th:84, sn:92, ft:2, ik:{ ankF:[96,197] } }, b:{ hip:[96,121], tr:-82, ua:-10, fa:-20, thF:90, snF:90, ftF:0, th:118, sn:122, ft:32, ik:{ ankF:[96,197] } } },
    "Hip thrust (machine à disques)": { support:true, props:[htBench, { t:"padOn", on:"hip", dy:-7, r:6 }, { t:"lever", on:"hip", pivot:[176,140], plate:true }], a:htA, b:htB },
    "Fessiers debout (machine glute)": { props:[{ t:"padOn", on:"kneN", dx:-6, r:5 }, { t:"pad", p:[128,90,140,130] }], a:kb(98, 100), b:kb(146, 146) },
    "Abducteurs debout (machine)": { view:"face", props:[{ t:"padOn", on:"kneN", dx:6, r:5 }], a:ab(92), b:ab(56) },
    "Soulevé de terre (kettlebell)": { props:[{ t:"kb", on:"hndN", dy:-1 }], a:Object.assign({}, D.a, { ua:93, fa:94 }), b:D.b }
  });
})();

/* ----- Abdos ----- */
(function(){
  const C = EX_FIGS["Crunch au sol"], P = EX_FIGS["Pompes"];
  const fc = EXF.face;
  // Allongé sur le dos au sol, tête à gauche, hanche fixe.
  const sup = (o)=> Object.assign({ hip:[112,191], tr:180, hd:180, ua:0, fa:0, ft:0 }, o);
  // Suspendu à la barre.
  const hang = (o)=> Object.assign({ at:["hndN",100,18], tr:-92, ua:-92, fa:-90, ft:30 }, o);
  const bar = [{ t:"pullbar", x:100, y:18 }];
  // Chaise romaine : avant-bras sur les appuis, dos contre le dossier.
  const rc = (o)=> Object.assign({ at:["elbN",100,92], tr:-90, ua:92, fa:-2, ft:30 }, o);
  const rcProps = [{ t:"padOn", on:"elbN", dy:3, r:5 }, { t:"pad", p:[88,70,88,140] }, { t:"pad", p:[110,95,110,200] }];
  // Gainage sur les avant-bras (pointes de pieds au sol).
  const plank = { at:["toeN",30,198], tr:-7.8, hd:-4, th:172.2, sn:172.2, ft:95, ua:90, fa:0 };
  // À genoux (poulie haute).
  const kn = (o)=> Object.assign({ hip:[96,157], th:90, sn:180, ft:165 }, o);
  // Assis de face en V (russian twist).
  const tw = (x)=> fc({ hip:[100,168], sct:0.85, th:-20, sn:70, ik:{ hndN:[x+4,128], hndF:[x-4,128] } });

  Object.assign(EX_FIGS, {
    "Crunch (machine ou poids du corps)": C,
    "Crunch à la poulie (à genoux)": { props:[{ t:"cable", on:"hndN", from:[96,6] }],
      a:kn({ tr:-80, hd:-80, ik:{ hndN:[112,100] } }), b:kn({ tr:-24, hd:20, ik:{ hndN:[148,150] } }) },
    "Crunch inversé": { a:{ at:["sho",64,191], tr:180, hd:180, ua:0, fa:0, th:-90, sn:0, ft:-90 }, b:{ at:["sho",64,191], tr:166, hd:180, ua:0, fa:0, th:-138, sn:-34, ft:-120 } },
    "Crunch oblique": C,
    "Crunch bicyclette": { support:true, a:sup({ tr:205, hd:215, ua:-30, fa:-150, th:-16, sn:-16, ft:-90, thF:-100, snF:-6, ftF:-90 }),
      b:sup({ tr:205, hd:215, ua:-30, fa:-150, thF:-16, snF:-16, ftF:-90, th:-100, sn:-6, ft:-90 }) },
    "Relevés de jambes": { a:sup({ th:0, sn:0, ft:-80 }), b:sup({ th:-88, sn:-88, ft:-170 }) },
    "Relevés de jambes suspendu": { ground:false, props:bar, a:hang({ th:90, sn:90 }), b:hang({ th:2, sn:2, ft:-60 }) },
    "Relevés de genoux suspendu": { ground:false, props:bar, a:hang({ th:90, sn:90 }), b:hang({ th:-4, sn:92, ft:10 }) },
    "Relevés de genoux (chaise romaine)": { support:true, props:rcProps, a:rc({ th:90, sn:90 }), b:rc({ th:-4, sn:92, ft:10 }) },
    "Gainage (planche)": { touch:["toeN"], a:plank, b:Object.assign({}, plank, { hd:-10 }) },
    "Gainage latéral": { view:"face", support:true,
      a:{ hip:[106,170], tr:194, hd:190, uaF:90, faF:180, ua:-10, fa:-10, th:-4, sn:-4, thF:-2, snF:-2 },
      b:{ hip:[106,156], tr:180, hd:180, uaF:90, faF:180, ua:-80, fa:-80, th:-2, sn:-2, thF:0, snF:0 } },
    "Planche commando (gainage dynamique)": { touch:["toeN"], pin:["hndN","hndF"], a:plank, b:{ at:["toeN",30,198], tr:-20, th:160, sn:160, ft:95, ua:103.4, fa:103.4 } },
    "Roue abdominale / ab wheel": { props:[{ t:"wheel", on:"hndN", dy:1 }],
      a:{ at:["kneN",56,195], tr:-25, hd:-10, th:70, sn:180, ft:165, ik:{ hndN:[92,189] } },
      b:{ at:["kneN",56,195], tr:-15, hd:-12, th:165, sn:180, ft:165, ik:{ hndN:[190,189] } } },
    "Russian twist": { view:"face", track:{ hndN:{ reach:30, side:"down" }, hndF:{ reach:30, side:"down" } }, support:true, props:[{ t:"ball", on:"hndN", dx:-5, r:8 }], a:tw(78), b:tw(140) },
    "Mountain climbers": { touch:["hndN"], pin:["ankN","ankF"], a:{ at:["hndN",136,196], tr:-20, ua:103.4, fa:103.4, th:12, sn:150, ft:130, thF:160, snF:160, ftF:95 },
      b:{ at:["hndN",136,196], tr:-20, ua:103.4, fa:103.4, thF:12, snF:150, ftF:130, th:160, sn:160, ft:95 } },
    "Hollow hold": { support:true, a:sup({ tr:192, hd:196, ua:188, fa:188, th:-10, sn:-10, ft:-80 }), b:sup({ tr:198, hd:204, ua:195, fa:195, th:-16, sn:-16, ft:-80 }) },
    "Dead bug": { support:true, a:sup({ ua:-90, fa:-90, th:-90, sn:0, ft:-90 }), b:sup({ ua:186, fa:186, uaF:-90, faF:-90, th:-90, sn:0, ft:-90, thF:-12, snF:-12, ftF:-100 }) },
    "Toes to bar": { ground:false, props:bar, skip:["epaule"], a:hang({ th:90, sn:90 }), b:hang({ tr:-140, ua:-62, fa:-62, th:-74, sn:-74, ft:-150 }) },
    "Sit-up": { a:C.a, b:Object.assign({}, C.a, { tr:262, hd:270, ua:-30, fa:-30 }) },
    "V-up": { support:true, a:sup({ ua:180, fa:180, th:0, sn:0, ft:-80 }), b:sup({ tr:228, hd:230, ua:-48, fa:-48, th:-52, sn:-52, ft:-130 }) },
    "Woodchopper (poulie)": { view:"face", track:{ hndN:{ reach:10, side:"down" }, hndF:{ reach:10, side:"down" } }, props:[{ t:"cable", on:"hndN", from:[192,24] }], a:fc({ ik:{ hndN:[150,44], hndF:[142,44] } }), b:fc({ ik:{ hndN:[68,140], hndF:[60,140] } }) },
    "Pallof press (poulie)": { view:"face", props:[{ t:"cable", on:"hndN", from:[194,100] }], a:fc({ ik:{ hndN:[106,104], hndF:[98,104] } }), b:fc({ sc:0.3, ik:{ hndN:[106,92], hndF:[98,92] } }) },
    "Dragon flag": { props:[{ t:"bench", x:30, y:178, w:100 }], support:true,
      a:{ at:["sho",64,172], tr:140, hd:180, ua:192, fa:150, th:-40, sn:-40, ft:-130 }, b:{ at:["sho",64,172], tr:172, hd:180, ua:192, fa:150, th:-8, sn:-8, ft:-98 } },
    "Crunch debout à la poulie": { props:[{ t:"cable", on:"hndN", from:[96,6] }],
      a:{ hip:[95,119], tr:-86, hd:-80, ft:0, ik:{ ankN:[95,197], hndN:[108,62] } }, b:{ hip:[90,121], tr:-40, hd:-10, ft:0, ik:{ ankN:[95,197], hndN:[136,102] } } },
    "Crunch oblique à la poulie": { props:[{ t:"cable", on:"hndN", from:[96,6] }],
      a:{ hip:[95,119], tr:-86, hd:-80, ft:0, ik:{ ankN:[95,197], hndN:[108,62] } }, b:{ hip:[90,121], tr:-44, hd:-14, ft:0, ik:{ ankN:[95,197], hndN:[132,100] } } },
    "Woodchopper haut vers bas (poulie)": { view:"face", track:{ hndN:{ reach:10, side:"down" }, hndF:{ reach:10, side:"down" } }, props:[{ t:"cable", on:"hndN", from:[192,24] }], a:fc({ ik:{ hndN:[150,44], hndF:[142,44] } }), b:fc({ ik:{ hndN:[68,140], hndF:[60,140] } }) },
    "Woodchopper bas vers haut (poulie)": { view:"face", track:{ hndN:{ reach:10, side:"down" }, hndF:{ reach:10, side:"down" } }, props:[{ t:"cable", on:"hndN", from:[192,196] }], a:fc({ ik:{ hndN:[150,142], hndF:[142,142] } }), b:fc({ ik:{ hndN:[68,44], hndF:[60,44] } }) },
    "Relevé de genoux à la poulie (couché)": { props:[{ t:"cable", on:"ankN", from:[196,196] }],
      a:{ at:["sho",64,191], tr:180, hd:180, ua:0, fa:0, th:-20, sn:0, ft:-90 }, b:{ at:["sho",64,191], tr:170, hd:180, ua:0, fa:0, th:-130, sn:-30, ft:-120 } },
    "Crunch (machine abdos)": { support:true, props:[{ t:"seat", x:52, y:165, w:36 }, { t:"padOn", on:"sho", dx:10, dy:4, r:6 }, { t:"lever", on:"sho", pivot:[80,40] }],
      a:{ hip:[70,159], tr:-92, ua:70, fa:-60, th:0, sn:90, ft:0 }, b:{ hip:[70,159], tr:-46, hd:-10, ua:110, fa:-20, th:0, sn:90, ft:0 } },
    "Rotation du buste (machine obliques)": { view:"face", support:true, props:[{ t:"seat", x:72, y:132, w:56 }],
      a:fc({ hip:[100,126], th:60, sn:95, ik:{ hndN:[80,96], hndF:[72,96] } }), b:fc({ hip:[100,126], th:60, sn:95, ik:{ hndN:[136,96], hndF:[128,96] } }) },
    "Chaise romaine / dips-abdos (station)": { support:true, props:rcProps, a:rc({ th:90, sn:90 }), b:rc({ th:-4, sn:92, ft:10 }) },
    "Rotation médecine-ball (lancer contre le mur)": { view:"face", track:{ hndN:{ reach:10, side:"down" }, hndF:{ reach:10, side:"down" } }, props:[{ t:"ball", on:"hndN", dx:-6 }], a:fc({ ik:{ hndN:[72,132], hndF:[64,132] } }), b:fc({ ik:{ hndN:[146,64], hndF:[138,64] } }) }
  });
})();

/* ----- Polyarticulaires ----- */
(function(){
  const D = EX_FIGS["Soulevé de terre (barre)"], M = EX_FIGS["Développé militaire (barre)"], T = EX_FIGS["Tractions (pronation)"];
  const st = EXF.stand;
  const rack = { ua:-8, fa:-160 }; // barre sur l'avant des épaules
  const plate = { t:"plate", on:"hndN" };
  const sq = (o)=> Object.assign({ at:["ankN",95,197], ft:0 }, o);
  const fsqB = sq({ tr:-66, hd:-80, th:12, sn:107 });
  const overhead = { ua:-92, fa:-94 };

  Object.assign(EX_FIGS, {
    "Soulevé de terre (trap bar)": D,
    "Épaulé / power clean (barre)": { noElbowCheck:true, props:[plate], a:D.a, b:st(rack, 94) },
    "Arraché / snatch (barre)": { props:[plate], a:D.a, b:st({ ua:-84, fa:-86 }, 94) },
    "Épaulé-jeté / clean & jerk (barre)": { noElbowCheck:true, pin:["ankN","ankF"], props:[{ t:"plate", on:"hndN" }],
      a:{ hip:[95,119], tr:-90, ft:0, ua:-8, fa:-160, ik:{ ankN:[95,197], ankF:[95,197] } },
      b:{ hip:[95,128], tr:-90, ft:0, ftF:60, ua:-92, fa:-94, ik:{ ankN:[128,197], ankF:[58,190] } } },
    "Push press (barre)": { noElbowCheck:true, props:[plate], a:st(rack), b:st(overhead) },
    "Thruster (barre)": { noElbowCheck:true, props:[plate], a:Object.assign({}, fsqB, rack), b:st(overhead) },
    "Thruster (haltères)": { props:[{ t:"db", on:"hndN" }], a:Object.assign({}, fsqB, { ua:62, fa:-88 }), b:st(overhead) },
    "Kettlebell clean & press": { props:[{ t:"kb", on:"hndN", dy:-8 }], a:st({ ua:62, fa:-88 }), b:st(overhead) },
    "Man maker (haltères)": { props:[{ t:"db", on:"hndN" }], a:Object.assign({}, D.a, { ua:88, fa:88 }), b:st({ ua:-88, fa:-90 }) },
    "Turkish get-up (kettlebell)": { props:[{ t:"kb", on:"hndN", dy:-16 }], support:true,
      a:{ hip:[110,191], tr:180, hd:180, ua:-90, fa:-90, uaF:4, faF:4, th:-48, sn:82, ft:0, thF:0, snF:0, ftF:-80 },
      b:{ hip:[110,191], tr:-148, hd:-130, ua:-90, fa:-90, uaF:92, faF:2, th:-48, sn:82, ft:0, thF:0, snF:0, ftF:-80 } },
    "Burpees": { air:true, a:{ at:["ankN",95,197], tr:-40, hd:-20, th:-5, sn:106, ft:0, ik:{ hndN:[128,197] } },
      b:{ at:["ankN",95,181], tr:-88, th:88, sn:92, ft:60, ua:-70, fa:-72 } },
    "Box jump": { air:true, props:[{ t:"box", x:116, y:160, w:62 }],
      a:Object.assign({}, EX_FIGS["Squat sauté"].a, { at:["ankN",60,197] }), b:{ at:["ankN",140,157], tr:-70, hd:-80, th:30, sn:104, ft:0, ua:-10, fa:-10 } },
    "Wall ball": { props:[{ t:"wall", x:186 }, { t:"ball", on:"hndN", dy:-6 }], a:Object.assign({}, fsqB, { ua:62, fa:-88 }), b:st({ ua:-70, fa:-80 }) },
    "Muscle-up": { ground:false, props:[{ t:"pullbar", x:100, y:96 }], pin:["hndN"],
      a:{ at:["hndN",100,96], tr:-100, ua:57, fa:-88, th:40, sn:130, ft:40 },
      b:{ at:["hndN",100,96], tr:-88, hd:-88, ua:92, fa:90, th:40, sn:130, ft:40 } },
    "Poussée de traîneau / sled push": { props:[{ t:"box", x:162, y:160, w:34 }, { t:"lever", on:"hndN", pivot:[168,160] }], pin:["ankN","ankF"],
      a:{ hip:[84,140], tr:-38, hd:-30, ft:20, ftF:35, ik:{ hndN:[150,112], ankN:[112,194], ankF:[48,192] } },
      b:{ hip:[90,140], tr:-38, hd:-30, ft:35, ftF:20, ik:{ hndN:[156,112], ankN:[60,192], ankF:[112,194] } } },
    "Battle rope (cordes ondulatoires)": { props:[{ t:"strap", on:"hndN", from:[196,192] }],
      a:sq({ tr:-80, th:40, sn:104, ua:-20, fa:-30 }), b:sq({ tr:-80, th:40, sn:104, ua:40, fa:30 }) },
    "Slam ball (médecine-ball)": { props:[{ t:"ball", on:"hndN", dy:-4 }],
      a:st({ ua:-84, fa:-88 }), b:{ hip:[72,126], tr:-20, hd:0, ft:0, ik:{ ankN:[95,197], hndN:[126,183] } } },
    "Tirage traîneau / sled pull": { props:[{ t:"strap", on:"hndN", from:[196,190] }],
      a:sq({ at:["ankN",110,197], tr:-108, hd:-96, th:40, sn:100, ua:-10, fa:-10 }), b:sq({ at:["ankN",110,197], tr:-112, hd:-98, th:40, sn:100, ua:100, fa:-30 }) }
  });
})();
