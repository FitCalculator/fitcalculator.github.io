/* Fitcalculator — repas écrit en une phrase → un texte par aliment, chacun une seule fois, avec sa quantité.
   « 150g de poulet cuit dans du beurre avec riz et brocoli » → « 150g de poulet cuit », « 1 cas de beurre », « riz », « brocoli ».
   Un plat connu (« pâtes à la carbonara », « pain au chocolat ») reste entier.
   Aucune dépendance au DOM ; tokens, parsePart, MATCH_IGNORE viennent de recherche-aliments.js, normTxt de nutrition.js.
   Mesuré sur les phrases de tests/donnees/ par tests/repas-ecrit.test.mjs.
   Pas de (?<…) dans les expressions : l'app ne s'ouvrirait plus sur les iPhone d'avant iOS 16.4. */
const COOK_WORDS = "cuit|cuisin[eé]|grill[eé]|po[eê]l[eé]|saut[eé]|revenu|r[oô]ti|fait|pr[eé]par[eé]|assaisonn[eé]|arros[eé]|servi|accompagn[eé]|mijot[eé]|napp[eé]|cooked|fried|grilled|served";
const COOK_END = new RegExp("(?:^|\\s)(?:"+COOK_WORDS+")(?:es|e|s)?(?:\\s+(?:(?:à|a) la po[eê]le|au four|(?:à|a) l['’]ail))?(?:\\s+et)?$", "i");
const COOK_START = new RegExp("^(?:"+COOK_WORDS+")(?:es|e|s)?(?:\\s|$)", "i");
const PASSIVE = new RegExp("\\s*(?:que j['’]ai|qui (?:a|à|ont) [eé]t[eé]|(?:a|à|ont) [eé]t[eé]|qui est|est|sont|[eé]tait|was|were)\\s+(?:"+COOK_WORDS+")(?:es|e|s)?(?=\\s|$)", "i");
/* « poêlé », « revenu »… disparaissent ; cuit, grillé et rôti restent (le riz serait cru, le poulet rôti a sa fiche) */
const COOK_DROP = new RegExp("(^|\\s)(?:"+COOK_WORDS.replace("cuit|", "").replace("grill[eé]|", "").replace("r[oô]ti|", "")+")(?:es|e|s)?(?:\\s+(?:(?:à|a) la po[eê]le|au four|(?:à|a) l['’]ail))?$", "i");
/* ce qui sert à cuire ou à accompagner : toujours une ligne à part */
const ADDED = /^(huile|beurre|margarine|ghee|creme(?= fraiche| liquide| entiere| legere| epaisse|$)|sauce|mayonnaise|mayo|ketchup|moutarde|vinaigrette|miel(?! pops)|confiture|sirop|pesto|parmesan|sucre|olive oil|oil|butter|honey)\b/;
const NO_KCAL = /^(sel|gros sel|poivre|epices?|herbes?( de provence)?|paprika|curcuma|cumin|persil|basilic|ail|citron|jus de citron|salt|pepper)$/;
/* garnitures comprises dans le plat : « sandwich jambon beurre », « pizza jambon fromage » */
const FILLED = /^(sandwich|panini|pizza|wrap|burger|bagel|crepe|galette(?! de riz)|tartine|tacos|kebab|omelette|quiche|croque|tarte|gratin|soupe|smoothie|compote|jus|glace|sorbet|salade (?:de|d|compose)|bowl|poke|cake|muffin|gateau|barre|biscuit)s?\b/;
/* toujours un aliment à part, même après un plat inconnu ou garni : « burger frites coca », « rougail saucisse riz » */
const SIDE = /^(frites?|potatoes|coca|pepsi|soda|fanta|sprite|orangina|eau|biere|cafe)$/, STARCH = /^(riz|puree|pates?|semoule|salade|boulgour|quinoa)$/;
/* un parfum n'est pas un aliment : « yaourt vanille », « poulet curry » */
const FLAVOUR = new Set("curry citron vanille coco caramel ail herbe epice basilic paprika menthe cannelle nature chocolat vapeur maison blanc noir rouge vert entier complet demi frais seche".split(" "));
const CUTS = new Set("blanc filet escalope cuisse haut steak pave tranche dos aiguillette emince morceau".split(" "));
const ARTICLE = /^(?:du |de la |de l['’]\s?|des |de |d['’]|le |la |les |l['’]|mon |ma |mes |ce |cette |some |the )/i;
const isDetail = w=>MATCH_IGNORE.has(normTxt(w)) || MATCH_IGNORE.has(tokens(w)[0]) || FLAVOUR.has(normTxt(w)) || FLAVOUR.has(tokens(w)[0]);
const NUM = "\\d+(?:[.,]\\d+)?|1\\/2|½";
const UNITS = "kg|g|gr|grammes?|ml|cl|l|cas|cac|tranches?|poign[eé]es?|bols?|verres?|tasses?|scoops?|doses?|mesurettes?|bo[iî]tes?|pots?|portions?|parts?|assiettes?|carr[eé]s?|morceaux?|pinc[eé]es?|gourdes?|sachets?";
const QTY = new RegExp("(^|\\s)((?:"+NUM+")\\s?(?:"+UNITS+")|(?:une?|deux|trois|quatre|cinq|six)\\s(?:"+UNITS+"))(?=\\s|$)", "gi");
const COUNT = /^(?:\d+|1\/2|une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)$/i;

const noArticle = t=>t.trim().replace(ARTICLE, "").trim();
const hasQty = pr=>pr.grams!=null || pr.count!=null || !!pr.unit;
/* mots qui désignent l'aliment, sans les simples précisions (« blanc de poulet cuit » → blanc, poulet) */
const foodWords = t=>tokens(t).filter(w=>!MATCH_IGNORE.has(w) && !/^\d/.test(w));
/* « le poulet » reparle-t-il de « blanc de poulet cuit Carrefour » ? (mais pas de « pâtes au poulet ») */
function sameFood(short, long){
  const a = foodWords(short), b = foodWords(long), main = b.find(w=>!CUTS.has(w)) || b[0];
  if(/\s(?:à|a|au|aux|et)\s/i.test(long) && a.length<b.length) return false;   // « café au lait » n'est pas « café »
  return a.length>0 && a.includes(main) && a.every(w=>b.includes(w));
}

/* ----- écriture : abréviations, quantités, introductions, fautes ----- */
function cleanMeal(text){
  return " "+String(text).replace(/[’`´]/g, "'").replace(/[\t ]+/g, " ")
    .replace(/(\d)\s?(?:grammes?|grs?|gr)\b/gi, "$1g")
    .replace(/\b(?:c\.? ?(?:à|a)\.? ?s(?![a-zà-ÿ])\.?|cuill?[eè]res? (?:à|a) soupe|cuill?[eè]res? soupe)/gi, "cas")
    .replace(/(^|[\s\d])(?:càs|c\/s|cs)(?=\s)/gi, "$1cas")
    .replace(/\b(?:c\.? ?(?:à|a)\.? ?c(?![a-zà-ÿ])\.?|cuill?[eè]res? (?:à|a) (?:caf[eé]|th[eé]))/gi, "cac")
    .replace(/(^|[\s\d])(?:càc|c\/c)(?=\s)/gi, "$1cac")
    .replace(/(^|\s)(?:une?|1)\s+(?:petite?\s+)?(?:filet|peu|trait|goutte|soup[cç]on|noix|noisette)\s+(?=(?:de |d')\s*(?:l')?(?:huile|beurre|cr[eè]me|miel|vinaigrette|margarine))/gi, "$11 cac ")
    .replace(/(^|\s)une? demie?[ -]/gi, "$11/2 ")
    .replace(/\s*\(\s*(?=\d)/g, " ").replace(/(\d ?[a-z]*)\s*\)/gi, "$1,")            // « poulet (150g) »
    .replace(/\s*[:=]\s*(?=\d)/g, " ").replace(/\s[-–—]\s/g, ", ").replace(/[•·&/](?!\d)/g, ", ")
    .replace(/(^|[\s,])([^,\n\d]+?) ?x ?(\d+)(?=\s*(?:$|[,\n]))/gi, "$1$3 $2").replace(/(^|\s)(\d+) ?x (?=\D)/gi, "$1$2 ") // « yaourt x2 »
    .replace(/(^|\s)([5-9]\d|[1-9]\d\d)(?= (?:de |d'))/g, "$1$2g")                    // « 150 de poulet »
    .replace(/(^|[\s,.;])(?:(?:ce|au|à|a|le|hier|pour le|pour|en|comme) )?(?:midi|matin|soir|petit[- ]d[eé]j(?:euner)?|d[eé]jeuner|d[iî]ner|go[uû]ter|entr[eé]e|dessert|boisson|collation)(?=[\s,:.;]|$)\s*[:,]?/gi, "$1, ")
    .replace(/(^|[\s,;.])(?:et\s+)?(?:j'ai|je me suis|on a)\s+(?:aussi\s+|ensuite\s+)?(?:mang[eé]|pris|bu|ajout[eé]|mis|cuit|fait)(?=\s)/gi, "$1, ")
    .replace(/(^|\s)(?:et\s+)?(?:bu|mang[eé]) (?=(?:une?|du|de la|des|\d))/gi, "$1, ")
    .replace(/(^|\s)(?:environ|[aà] peu pr[eè]s|genre|accompagn[eé]e?s? de|ainsi que|suivie?s? de|puis|ensuite)(?=\s)/gi, m=>/accomp|ainsi|suivi|puis|ensuite/i.test(m) ? " , " : " ");
}
/* distance d'une faute au plus : une lettre en trop, en moins, changée, ou deux lettres inversées */
function oneTypo(a, b){
  if(a===b || Math.abs(a.length-b.length)>1) return a===b;
  let i = 0; while(i<a.length && a[i]===b[i]) i++;
  const ra = a.slice(i), rb = b.slice(i);
  return ra.slice(1)===rb.slice(1) || ra===rb.slice(1) || ra.slice(1)===rb || (ra[0]===rb[1] && ra[1]===rb[0] && ra.slice(2)===rb.slice(2));
}
/* « poulte » → « poulet ». vocab : { words : mots des aliments connus, les plus courants d'abord ; isBrand(mot) } */
const TYPO_SKIP = new RegExp("^(?:"+COOK_WORDS+"|avec|dans|sans|toute?s?|petite?s?|grande?s?|"+UNITS+"|entree|dessert|boisson)(?:es|e|s)?$");
function fixTypos(text, vocab, K){
  if(!vocab) return text;
  const words = vocab.words;
  return text.replace(/[a-zà-ÿœ]{5,}/gi, w=>{
    const n = normTxt(w), base = n.replace(/s$/, "");
    if(words.has(n) || words.has(base) || words.has(base+"s") || MATCH_IGNORE.has(n) || TYPO_SKIP.test(n) || vocab.isBrand(n)) return w;
    for(const v of words) if(v.length>3 && v[0]===base[0] && oneTypo(base, v.replace(/s$/, "")) && K.food(v)) return v;   // seulement vers un aliment (« Fleury » reste « Fleury »)
    return w;
  });
}
const mealVocab = names=>new Set(names.flatMap(n=>normTxt(n).split(" ")).filter(w=>w.length>3 && !/^\d/.test(w)));

/* ----- un plat connu sous ce nom reste entier ----- */
function makeKnown(find){
  const memo = new Map();
  const get = t=>{ const k = normTxt(t); if(!memo.has(k)) memo.set(k, find(t) || null); return memo.get(k); };
  /* « riz poulet », « pâtes jambon » : chaque mot est un aliment courant, un plat Ciqual du même nom ne les réunit pas */
  const pair = t=>{ const w = t.split(" "); return w.some((x,i)=>i>0 && !/^(?:de|d'|à|a|au|aux|en|et|la|l'|le|les|avec)$/i.test(w[i-1]) && !isDetail(x) &&
    x.length>3 && (f=>f && f!==true && !f.off && !f.ciq)(get(x))); };
  const side = t=>{ const w = t.split(" "); return w.some((x,i)=>i>0 && SIDE.test(normTxt(x)) && !/^(?:de|d'|à|a|au|aux|en|et|la|l'|le|les)$/i.test(w[i-1])); };
  return {
    get,
    /* début d'aliment sûr : dans les bases génériques, et le nom commence par ce qui est écrit */
    food(t){ const f = side(t) ? null : get(t); if(!f || f===true) return !!f; const w = foodWords(t), h = foodWords(f.name);
      return !f.off && w.length>0 && (!f.ciq || (h[0]===w[0] && !pair(t))); },
    /* plat connu : même premier mot ; celui d'une marque ne compte que si la marque est écrite */
    dish(t){ const f = side(t) ? null : get(t); if(!f || f===true) return !!f; const w = foodWords(t), h = foodWords(f.name);
      if(f.off){ const b = (f.brand||"").split(" ")[0], g = b && get(b);   // « Riz au » est une marque, mais « riz » est un aliment
        return !!b && tokens(t).includes(b) && !(g && g!==true && !g.off); }
      return !f.ciq || (h[0]===w[0] && !/\s(?:et|avec)\s/i.test(t) && !pair(t)); }
  };
}

/* huile, beurre, sauce… sans quantité → une cuillère, jamais 100 g */
function addedText(t){
  t = noArticle(t.trim());
  const pr = parsePart(t), bare = noArticle(t.replace(/^(?:une?|1)\s+(?!ca[sc]\b)/i, ""));
  // un sucre = un morceau (5 g), pas une cuillère
  if(ADDED.test(normTxt(bare)) && !/^sucre/i.test(bare) && (!hasQty(pr) || (pr.count===1 && !/^\d/.test(t))))
    return (/^sauce/.test(normTxt(bare)) ? "2 cas " : "1 cas ")+(/^[aeiouh]/.test(normTxt(bare)) ? "d'" : "de ")+bare;
  return t;
}

/* ----- quantités au milieu : « riz 200g poulet 150g », « 200g riz 150g poulet », « un steak de 150g » ----- */
function splitQty(text){
  const q = []; let m; QTY.lastIndex = 0;
  while((m = QTY.exec(text))){ const s = m.index+m[1].length; q.push({ s, e:s+m[2].length, t:m[2] }); QTY.lastIndex = s+m[2].length; }
  if(!q.length) return [text];
  // « riz 200g poulet 150g », « bavette 180g frites 150g sauce… » : le poids suit l'aliment
  const last = q[q.length-1], after = q[0].s>0 && (!text.slice(last.e).trim() || q.filter(x=>/\d\s?(?:k?g|c?m?l)$/i.test(x.t)).length>1);
  const out = []; let pos = 0;
  const put = (name, qty)=>{
    name = name.trim().replace(/\s+(?:de|et)$/i, "").trim();
    if(!name){ if(qty && out.length && !hasQty(parsePart(out[out.length-1]))) out[out.length-1] = qty+" de "+out[out.length-1]; return; }
    out.push(qty ? qty+" de "+noArticle(name).replace(/^une?\s+/i, "") : name);
  };
  q.forEach((x,i)=>{
    const before = text.slice(pos, x.s), next = text.slice(x.e, i+1<q.length ? q[i+1].s : text.length);
    const rest = next.trim();
    const trailing = before.trim() && !/(?:^|\s)(?:avec|dans|sur|et)\s*$/i.test(before) &&
      (/\sde\s*$/i.test(before) || !rest || /^(?:avec|dans|sur|et)\s/i.test(rest) || COOK_START.test(rest) || (after && !/^(?:de |d'|du |des )/i.test(rest)));
    if(trailing){ put(before, x.t); pos = x.e; return; }
    // la quantité précède son aliment : ce qui est avant est un autre morceau (« … dans » reste collé, pour la cuisson)
    if(/(?:^|\s)(?:avec|dans|sur)\s*$/i.test(before)) return;
    if(before.trim()){ out.push(before.trim().replace(/\s+et$/i, "")); pos = x.s; }
  });
  if(text.slice(pos).trim()){
    const end = text.slice(pos).trim();
    // « 125g » puis « cuit à l'huile » : la cuisson se rapporte à l'aliment qui précède
    if(out.length && (COOK_START.test(end) || /^(?:avec|dans|sur)\s/i.test(end))) out[out.length-1] += " "+end; else out.push(end.replace(/^et\s+/i, ""));
  }
  return out;
}

/* ----- cuisson et accompagnement ----- */
/* un morceau → { base, added:[…], cook } ; base = l'aliment lui-même, "" si la phrase dit seulement « cuit avec… » */
function splitAdded(part, K){
  const re = /(?:^|\s|\()(avec|dans|sur|with|in|à|a|au|aux)\s+/gi;
  let m;
  while((m = re.exec(part))){
    const left = part.slice(0, m.index).replace(/[\s(]+$/, ""), word = m[1].toLowerCase();
    const right = part.slice(re.lastIndex).replace(/\)\s*$/, "").trim();
    re.lastIndex = m.index + m[0].length - 1;
    if(!right) continue;
    const cook = COOK_END.test(left), pr = parsePart(noArticle(right)), what = noArticle(pr.name);
    const isAdded = ADDED.test(normTxt(what)), qty = hasQty(pr), filled = FILLED.test(normTxt(parsePart(left).name));
    let ok;
    if(/^(avec|with)$/.test(word)) ok = isAdded || (qty && !(pr.count && K.dish(part))) || !left ||
      (!K.dish(part) && (filled ? /^(frite|salade|boisson|coca|riz|legume|puree)/.test(normTxt(what)) || /^omelette/.test(normTxt(left)) || K.food(parsePart(left).name) : true) &&
        (startsKnown(what, K) || (!filled && /^(?:du |de la |de l'|des |une? )/i.test(right) && !/^(?:morceau|pepite|peau|os|arete|noyau)/.test(normTxt(what)))));   // « avec du … » : un aliment à part
    else if(/^(dans|in|sur)$/.test(word)) ok = (isAdded && (cook || qty)) || (qty && !pr.count);
    else ok = isAdded && cook;   // « cuit au beurre », mais pas « thon à l'huile » ni « sandwich au beurre »
    if(!ok) continue;
    // « le poulet a été cuit » → « le poulet cuit » ; « poulet cuit » garde « cuit »
    let base = left.replace(PASSIVE, " cuit").replace(COOK_DROP, "$1").replace(/\s+(?:(?:à|a) la po[eê]le|et)$/i, "")
      .replace(/\s+/g, " ").replace(/\(([^()]*)$/, "$1").trim();
    if(!foodWords(parsePart(base).name).filter(w=>!/^(tout|il|elle|ils|elles|ca|cela|je|ai|it)$/.test(w)).length) base = "";
    const sub = splitAdded(right, K);
    const added = [sub.base].concat(sub.added).filter(Boolean);
    return { base, added, cook: cook || isAdded };
  }
  return { base: part, added: [], cook: false };
}

/* ----- aliments collés : « riz poulet brocoli », « poulet et riz et haricots verts » ----- */
/* longueur du plus long aliment connu qui commence au mot i (0 si aucun) */
function knownAt(words, i, K, alone){
  const w0 = tokens(words[i])[0];
  if(!w0 || /^(?:de|du|des|la|le|les|à|a|au|aux|et|en|avec|sans)$|^[dl]'$/i.test(words[i]) || /^\d/.test(w0)) return 0;
  if(!alone && isDetail(words[i])) return 0;
  for(let j = Math.min(words.length, i+6); j>i; j--){
    if(/^(?:de|du|des|la|le|les|à|a|au|aux|et|en|avec|sans)$/i.test(words[j-1])) continue;
    if(j>i+1 && COUNT.test(words[j-1])) continue;
    const t = words.slice(i, j).join(" ");
    if(!/\s(?:et|avec)\s/i.test(t) && K.food(t)) return j-i;
  }
  return 0;
}
const startsKnown = (t, K)=>K.dish(t) || knownAt(noArticle(t).split(" "), 0, K, true)>0;
/* quantité d'un morceau lu par parsePart, remise en texte (« 150g de », « 2 tranche de », « 3 ») */
function qtyText(pr){
  return pr.grams!=null ? pr.grams+"g de " : pr.unit==="noisette" ? "1 cac de " : pr.unit ? pr.n+" "+pr.unit+" de " : pr.count!=null ? pr.count+" " : "";
}
function splitWords(text, K){
  const pr = parsePart(text), name = noArticle(pr.name);
  if(!name) return [];
  const qty = qtyText(pr), whole = [text];
  const words = (pr.unit==="tranche" && !/\s(?:tranches?|slices?)$/i.test(pr.raw) ? name.replace(/\s(?:tranches|slices)$/, "") : name).split(" ");
  if(words.length<2 || K.dish(name)) return whole;
  const cuts = [0];
  let i = knownAt(words, 0, K, true), seen = i>0;
  // « croque monsieur salade » : le plat a déjà son nom complet, ce qui suit est un autre aliment
  const filled = FILLED.test(normTxt(name)) && (i<2 || /^(sandwich|panini|pizza|wrap|burger|bagel|tacos|omelette|crepe)/.test(normTxt(name)));
  if(!i) i = 1;
  while(i<words.length){
    const w = words[i].toLowerCase();
    if(w==="et" || w==="plus" || w==="+"){
      // « riz et poulet » : deux aliments ; « compote pomme et banane », « sandwich jambon et beurre » : un seul
      const n = noArticleAt(words, i+1);
      const k = n<words.length ? knownAt(words, n, K, true) : 0;
      if(k && !filled){ cuts.push(i); i = n+k; seen = true; continue; }
      i += 2; continue;
    }
    if(/^(?:de|d'|à|a|en|sans|façon|type|au|aux|l')$/.test(w) || /^(?:d|l)'./.test(w)){ i += /^(?:d|l)'./.test(w) ? 1 : /^(?:la|l')$/i.test(words[i+1]||"") ? 3 : 2; continue; }
    if(/^(?:du|des)$/.test(w)){ const k = knownAt(words, i+1, K, true); if(k && seen){ cuts.push(i); i += 1+k; continue; } i += 2; continue; }
    if(COUNT.test(w) && i+1<words.length){ const k = knownAt(words, i+1, K, true); if(k && seen){ cuts.push(i); i += 1+k; continue; } i++; continue; }
    const added = !filled && ADDED.test(normTxt(words.slice(i).join(" ")));
    const k = filled ? 0 : knownAt(words, i, K, false), nw = normTxt(w);
    const side = SIDE.test(nw) || (!filled && STARCH.test(nw));
    if((k || added || side) && (seen || side)){ cuts.push(i); i += k || 1; continue; }
    if(k) seen = true;
    i += k || 1;
  }
  if(cuts.length<2) return whole;
  const list = cuts.map((c,n)=>words.slice(c, cuts[n+1]).join(" ").replace(/^(?:et|plus|\+)\s+/i, ""));
  // quantité écrite après (« riz poulet 150g ») : elle va au dernier, sinon au premier
  return list.map((t,n)=>n===0 && qty ? qty+t : noArticle(t));
}
function noArticleAt(words, i){ while(i<words.length && /^(?:du|de|la|le|les|des|un|une|l')$/i.test(words[i])) i++; return i; }

/* find(texte) → aliment des bases ou null ; already : aliments déjà dans la liste ({ name, grams }) ; vocab : voir fixTypos */
function mealParts(text, find, already, vocab){
  const K = makeKnown(find || (()=>null));
  const chunks = cleanMeal(text)
    // virgule entre deux chiffres = nombre (« 1,5 kg ») ; point après « env. », « g. » = abréviation
    .replace(/(^|\D),(?=\d)/g, "$1\n")
    .replace(/(\S+)\.\s+/g, (m0, w)=>/^(?:.*\.)?(?:c|s|à|a|\d*g|cas|cac|env|cuil)$/i.test(w) ? w+" " : w+"\n")
    .replace(/([a-zà-ÿœ] \d{1,2})\s+et\s+/gi, "$1\n")   // « poisson pané 3 et épinards »
    .split(/\n|,(?!\d)|;|\s\+\s|\s+et\s+(?=\d|une? |du |de la |de l'|des |le |la |les |l')/i)
    .map(x=>(x||"").trim().replace(/^(?:et|plus)\s+/i, "").replace(/[.!]+$/, "").trim()).filter(Boolean)
    .map(x=>x.replace(/(\s(?:cuit|r[oô]ti|grill[eé])(?:es|e|s)?)\s+(?:au four|(?:à|a) la (?:po[eê]le|vapeur)|(?:à|a) l'eau)$/i, "$1"));
  const rows = [];
  chunks.forEach(c=>{
    const name = parsePart(c).name;
    const text2 = K.get(name) ? c : fixTypos(c, vocab, K);
    // « poisson pané 3 » → « 3 poisson pané »
    const tail = text2.match(/^(\D+?)\s+(\d{1,2})$/), text3 = tail && !(K.dish(text2) && normTxt((K.get(text2)||{}).name).split(" ").includes(tail[2])) && K.food(noArticle(tail[1])) ? tail[2]+" "+noArticle(tail[1]) : text2;
    splitQty(text3).forEach(p=>{
      const r = splitAdded(p, K), all = [];
      if(r.base) splitWords(r.base, K).forEach(t=>all.push({ text:t, cook:r.cook }));
      r.added.forEach(a=>splitWords(a, K).forEach(t=>all.push({ text:t, cook:false })));
      rows.push(...all);
    });
  });
  const out = rows.map(r=>({ text: noArticle(r.text), cook: r.cook }))
    .filter((r,i,l)=>r.text && (l.length===1 || !NO_KCAL.test(normTxt(r.text))))
    .map(r=>({ text: /^sauce/.test(normTxt(r.text)) && rows.length===1 ? r.text : addedText(r.text), cook: r.cook }));
  // un aliment redit pour préciser sa cuisson n'est pas compté deux fois
  out.forEach((o,i)=>{
    if(!o.cook) return;
    const pr = parsePart(o.text), qty = hasQty(pr);
    const same = x=>{ const q = parsePart(x); return sameFood(pr.name, q.name) && (!qty || !hasQty(q) || (pr.grams!=null && pr.grams===q.grams)); };
    const twin = out.find((x,j)=>j!==i && x.text && same(x.text));
    if(twin){
      if(qty && !hasQty(parsePart(twin.text))) twin.text = qtyText(pr)+twin.text;
      o.text = "";
    } else if((already||[]).some(it=>sameFood(pr.name, it.name) && (!qty || pr.grams===it.grams))) o.text = "";
  });
  return out.map(o=>o.text).filter(Boolean);
}
