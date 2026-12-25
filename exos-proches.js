/* Fitcalculator — retrouve l'exercice du répertoire dont parle un nom écrit à la main (« squat barre », « dc haltères »),
   seulement pour montrer son mouvement : le nom écrit n'est jamais changé. Dans le doute, rien : pas d'image plutôt qu'une fausse.
   Module sans DOM, chargé après nutrition.js (normTxt). Testé par tests/exos-proches.test.mjs. */
const EXN_SAME = [ // façons courantes de dire → mots du répertoire (dans l'ordre)
  [/\b(rdl|romanian deadlift)\b/g, "souleve terre roumain"], [/\b(sdt|deadlift|souleve de terre|souleve terre)\b/g, "souleve terre"],
  [/\b(dc|bench press|bench)\b/g, "developpe couche"], [/\bdi\b/g, "developpe incline"], [/\b(dm|ohp|overhead press)\b/g, "developpe militaire"],
  [/\b(shoulder press|developpe epaule)\b/g, "developpe epaules"], [/\b(pull ups?|pullups?)\b/g, "tractions pronation"], [/\b(chin ups?|chinups?)\b/g, "tractions supination"],
  [/(?<!pike |handstand )\b(push ups?|pushups?)\b/g, "pompes"], [/\blunges?\b/g, "fentes"], [/\bleg press\b/g, "presse cuisses"], [/\bpresse\b(?! (a )?(cuisse|cuisses))(?=$| (horizontale|inclinee?|unilaterale?|45|jambes?))/g, "presse cuisses"],
  [/\b(lateral|side) raises?\b/g, "elevations laterales"], [/\b(calf raises?|extensions? mollets?)\b/g, "mollets"], [/\bskull ?crushers?\b/g, "barre front"],
  [/\b(butterfly|peck deck)\b/g, "pec deck"], [/\bplank\b/g, "planche"], [/\btirage (poitrine|nuque)\b/g, "tirage vertical"], [/\btirage menton\b/g, "rowing menton"], [/\btirage visage\b/g, "face pull"],
  [/\b(hammer|curl marteaux?)\b/g, "curl marteau"], [/\b(dumbbells?|db)\b/g, "halteres"], [/\bbarbell\b/g, "barre"], [/\bcables?\b/g, "poulie"], [/\brow\b/g, "rowing"], [/\bgainage planche\b/g, "gainage"], [/^planche$/g, "gainage"], [/\bfentes? bulgares?\b/g, "squat bulgare"],
  [/^curl( biceps)?$/g, "curl biceps"], [/^curl barre$/g, "curl barre droite"], [/\btriceps corde\b/g, "triceps poulie haute corde"], [/\barnold press\b/g, "developpe arnold"],
  [/\bpresse (a )?epaules?\b/g, "developpe epaules"], [/\bpresse (a )?(pecs?|pectoraux)\b/g, "chest press"], [/\b(un|1) bras\b/g, "unilateral"]
];
const EXN_SKIP = new Set("a au aux avec d de des du en et l la le les ma mes mon sur un une pause pauses lent lente lents lentes lourd lourde leger legere tempo controle explosif negatif negative sec secs seconde secondes min serie series reps rep salle maison normal classique perso".split(" "));
const EXN_EXTRA = ["leste"]; // précision qui ne change pas le mouvement
const EXN_GEAR = ["barre","haltere","machine","poulie","smith","kettlebell","elastique","trx","disque"];
function exnWords(t){
  let s = normTxt(t); EXN_SAME.forEach(([re, by])=>{ s = s.replace(re, by); });
  return [...new Set(s.split(" ").filter(w=>w && !/^\d+$/.test(w) && !EXN_SKIP.has(w)).map(w=>w.length>3 ? w.replace(/s$/,"") : w))];
}
/* fautes de frappe (lettre en trop, en moins, changée, inversée) */
function exnDist(a, b){
  const d = Array.from({ length:a.length+1 }, (_, i)=>[i]);
  for(let j=0; j<=b.length; j++) d[0][j] = j;
  for(let i=1; i<=a.length; i++) for(let j=1; j<=b.length; j++){
    d[i][j] = Math.min(d[i-1][j]+1, d[i][j-1]+1, d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
    if(i>1 && j>1 && a[i-1]===b[j-2] && a[i-2]===b[j-1]) d[i][j] = Math.min(d[i][j], d[i-2][j-2]+1);
  }
  return d[a.length][b.length];
}
function exnSame(typed, word){
  if(typed===word) return true;
  if(typed.length>=3 && word.length>=6 && word.startsWith(typed)) return true; // « lat » pour latérales
  return typed.length>=5 && word.length>=5 && typed[0]===word[0] && exnDist(typed, word) <= (typed.length>=9 ? 2 : 1);
}
const exnIndexes = new WeakMap();
function exnIndex(names){
  if(!exnIndexes.has(names)) exnIndexes.set(names, names.map(n=>{
    const title = n.replace(/\([^)]*\)/g, " "), all = exnWords(n);
    // « Tirage vertical / lat pulldown » : l'un ou l'autre nom suffit
    return { n, key:normTxt(n), all, cores: title.split(" / ").map(p=>exnWords(p)).filter(c=>c.length) };
  }));
  return exnIndexes.get(names);
}
/* names : noms du répertoire (toujours la même liste). Renvoie un de ces noms, ou null. */
function closestExercise(text, names){
  const key = normTxt(text); if(!key) return null;
  const index = exnIndex(names), same = index.find(e=>e.key===key); if(same) return same.n;
  const typed = exnWords(text); if(!typed.length) return null;
  const found = [];
  index.forEach(e=>{
    let missing = 0;
    for(const w of typed) if(!e.all.some(x=>exnSame(w, x))){ if(!EXN_GEAR.includes(w) && !EXN_EXTRA.some(x=>exnSame(w, x))) return; missing++; }
    const typos = typed.filter(w=>!e.all.some(x=>x===w || x.startsWith(w))).length - missing;
    let best = 0, core = null;
    e.cores.forEach(c=>{
      const hit = c.filter(x=>typed.some(w=>exnSame(w, x))), cover = hit.length/c.length;
      if(cover>0.5 && hit.some(x=>!EXN_GEAR.includes(x)) && cover>best){ best = cover; core = c.join(" "); }
    });
    if(!core) return;
    const gear = EXN_GEAR.findIndex(g=>e.all.includes(g)), extra = e.all.filter(x=>!typed.some(w=>exnSame(w, x))).length;
    found.push({ n:e.n, core, score: best*10 - missing*3 - typos*0.5 - extra*0.3 - (gear<0 ? 0 : gear*0.01) });
  });
  found.sort((a,b)=>b.score-a.score);
  if(!found.length) return null;
  // plusieurs mouvements différents aussi probables (« développé », « mollets ») : on ne choisit pas
  if(found.some(f=>f.core!==found[0].core && found[0].score-f.score<0.2)) return null;
  return found[0].n;
}
