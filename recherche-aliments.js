/* Fitcalculator — recherche d'aliments : découpage d'une saisie (« 200 g de riz », « 2 œufs », « 1 c. à s. d'huile »),
   mots-clés d'une recherche, classement des résultats, aliment le plus proche d'un texte libre.
   Aucune dépendance au DOM ni aux bases chargées : les listes d'aliments sont passées en paramètre
   (normTxt vient de nutrition.js). Testé tel quel par tests/recherche-aliments.test.mjs. */

/* ===== Recherche dans une liste (Ciqual, Open Food Facts) : chaque aliment a un champ hay (" mots normalisés").
   Les produits de marque arrivent du plus au moins scanné : à nom comparable, le plus courant passe devant. ===== */
/* « thé » ne doit pas être pris pour le « the » anglais, qui est ignoré */
const keepThe = t=>String(t==null ? "" : t).replace(/(^|[^\p{L}])thés?(?![\p{L}])/giu, "$1thes");
function foodQueryToks(q){
  const STOP = /^(de|du|des|la|le|les|au|aux|en|et|un|une|d|l|a|with|of|the|and|in)$/;
  return normTxt(keepThe(q)).split(" ").filter(t=>t.length>1 && !STOP.test(t)).map(t=>t.length>3 ? t.replace(/(s|x)$/, "") : t);
}
function listHits(list, q, limit, labOf){
  const qn = normTxt(q), toks = foodQueryToks(q);
  if(!toks.length || !list.length) return [];
  const out = [];
  for(const f of list){ if(toks.every(t=>f.hay.includes(" "+t))){ out.push(f); if(out.length > 400) break; } }
  return out.map((f,i)=>{ const lab = normTxt(labOf(f)); return { f, sc:(lab.startsWith(qn)?3:0) + (lab.startsWith(toks[0])?1:0) + (f.brand && toks.some(t=>f.brand.startsWith(t))?2:0) + (/\b(nature|plain)\b/.test(lab) && !/\b(nature|plain)\b/.test(qn) ? 0.5 : 0) - lab.length/120 - (f.off ? Math.min(i*0.03, 0.45) : i/2000) }; })
    .sort((a,b)=>b.sc-a.sc).slice(0, limit).map(x=>x.f);
}

/* ===== Aliment le plus proche d'un texte libre ===== */
const MATCH_STOP = new Set(["de","du","des","d","la","le","les","l","un","une","au","aux","a","avec","et","en","g","gr","grammes","gramme","ml","cl","of","with","and","the","some","an","grams","gram"]);
function tokens(t){ return normTxt(keepThe(t)).split(" ").filter(w=>w && !MATCH_STOP.has(w)).map(w=>w.length>3 && w.endsWith("s") ? w.slice(0,-1) : w); }
/* Formulations courantes → aliment le plus logique (« 2 œufs » = œufs durs/coque, pas des blancs) */
const FOOD_ALIASES = {
  "Riz thaï / jasmin (cuit)": ["riz thai", "riz jasmin", "riz parfume", "riz thai cuit", "jasmine rice"],
  "Riz brisé / cassé (cuit)": ["riz casse", "riz casse 2 fois", "riz casse deux fois", "riz brise", "riz brisure", "brisures de riz", "broken rice"],
  "Riz rond / arborio (cuit)": ["riz rond", "riz arborio", "riz a risotto", "riz carnaroli", "riz pour risotto"],
  "Riz étuvé (cuit)": ["riz etuve", "riz uncle ben s", "riz incollable", "parboiled rice"],
  "Riz long grain (cuit)": ["riz long", "riz long grain"],
  "Riz sauvage (cuit)": ["riz sauvage", "wild rice"],
  "Riz rouge (cuit)": ["riz rouge", "riz rouge de camargue"],
  "Riz noir (cuit)": ["riz noir", "riz venere", "black rice"],
  "Riz gluant (cuit)": ["riz gluant", "sticky rice", "riz glutineux"],
  "Riz à sushi vinaigré (cuit)": ["riz a sushi", "riz sushi", "riz vinaigre"],
  "Riz brisé / cassé (cru)": ["riz casse cru", "riz brise cru"],
  "Burger poulet frit / pané (type fast-food)": ["burger poulet", "burger poulet frit", "burger au poulet", "burger poulet pane", "burger de poulet", "chicken burger", "burger chicken", "crispy chicken burger", "fried chicken burger", "mcchicken", "mc chicken", "mccrispy", "mc crispy", "fillet burger", "zinger", "sandwich poulet frit", "sandwich poulet pane"],
  "Crêpe nature (maison)": ["crepe", "crepes", "crepe nature", "crepe maison", "pancake crepe"],
  "Crêpe nature (du commerce)": ["crepe du commerce", "crepe industrielle", "crepes paysannes"],
  "Crêpe au sucre (du commerce)": ["crepe au sucre", "crepe sucree", "sugar crepe"],
  "Galette de sarrasin (nature)": ["galette", "galette de sarrasin", "galette bretonne", "crepe de sarrasin", "buckwheat crepe"],
  "Gaufre (liégeoise ou bruxelloise)": ["gaufre", "gaufres", "gaufre liegeoise", "waffle", "waffles"],
  "Flan pâtissier": ["flan", "flan patissier", "flan parisien", "custard tart"],
  "Tarte aux pommes": ["tarte aux pommes", "tartelette aux pommes", "apple tart", "apple pie"],
  "Mousse au chocolat (pot du commerce)": ["mousse au chocolat", "mousse chocolat", "chocolate mousse"],
  "Pain naan": ["naan", "nan", "pain naan", "naan bread"],
  "Samoussa (légumes)": ["samoussa", "samoussas", "samosa", "samosas"],
  "Falafel": ["falafel", "falafels"],
  "Pad thaï": ["pad thai", "phad thai"],
  "Bo bun": ["bo bun", "bobun", "bun bo"],
  "Assiette kebab (viande, frites, salade, sauce)": ["assiette kebab", "kebab assiette", "kebab plate"],
  "Sauce blanche (kebab)": ["sauce blanche", "sauce kebab", "white sauce", "garlic sauce"],
  "Attiéké sec (industriel, à réhydrater)": ["attieke sec", "attieke deshydrate", "dry attieke"],
  "Blanquette de veau": ["blanquette", "blanquette de veau", "veal blanquette"],
  "Bœuf bourguignon": ["boeuf bourguignon", "bourguignon", "beef bourguignon"],
  "Hachis parmentier": ["hachis parmentier", "parmentier", "shepherd s pie", "cottage pie"],
  "Tartiflette": ["tartiflette"],
  "Gratin dauphinois": ["gratin dauphinois", "gratin de pommes de terre", "potato gratin"],
  "Pot-au-feu": ["pot au feu"],
  "Paella": ["paella"],
  "Moussaka": ["moussaka"],
  "Choucroute garnie": ["choucroute", "choucroute garnie", "sauerkraut"],
  "Cassoulet": ["cassoulet"],
  "Croque-madame": ["croque madame"],
  "Tiramisu": ["tiramisu"],
  "Accras de morue": ["accras", "accra", "acras", "accras de morue", "cod fritters"],
  "Hot-dog": ["hot dog", "hotdog"],
  "Chausson aux pommes": ["chausson aux pommes", "chausson", "apple turnover"],
  "Croissant aux amandes": ["croissant aux amandes", "almond croissant"],
  "Madeleine": ["madeleine", "madeleines"],
  "Éclair (chocolat ou café)": ["eclair", "eclair au chocolat", "eclair au cafe", "chocolate eclair"],
  "Pain aux raisins": ["pain aux raisins", "pain au raisin", "escargot", "raisin swirl"],
  "Pizza 4 fromages": ["pizza 4 fromages", "pizza quatre fromages", "4 cheese pizza", "four cheese pizza"],
  "Nems au porc": ["nem", "nems", "nems au porc", "spring rolls", "egg rolls"],
  "Big Mac (McDonald's)": ["big mac", "bigmac"],
  "Cheeseburger (McDonald's)": ["cheeseburger", "cheese burger"],
  "Tacos M (O'Tacos)": ["o tacos", "otacos", "tacos m", "tacos o tacos", "french tacos"],
  "Poulet rôti entier (avec peau, partie mangeable)": ["poulet roti entier", "poulet entier", "poulet roti", "whole chicken", "whole roast chicken", "roast chicken"],
  "Demi-poulet rôti (avec peau, partie mangeable)": ["demi poulet", "demi poulet roti", "1/2 poulet", "half chicken", "half roast chicken"],
  "Quart de poulet rôti (cuisse avec peau)": ["quart de poulet", "cuisse de poulet roti", "chicken quarter", "chicken leg quarter"],
  "Poulet rôti sans la peau": ["poulet roti sans peau", "skinless roast chicken"],
  "Poulet braisé entier (avec peau, partie mangeable)": ["poulet braise", "poulet braise entier", "poulet grille", "poulet braise africain", "braised chicken", "grilled chicken whole"],
  "Demi-poulet braisé (avec peau, partie mangeable)": ["demi poulet braise", "1/2 poulet braise", "half braised chicken", "half grilled chicken"],
  "Cuisse de poulet braisée (avec peau)": ["cuisse braisee", "cuisse de poulet braisee", "braised chicken leg"],
  "Ailes de poulet (cuites, partie mangeable)": ["ailes de poulet", "ailerons", "chicken wings", "wings"],
  "Poulet tandoori": ["tandoori", "chicken tandoori"],
  "Banane plantain frite (alloco)": ["alloco", "aloko", "plantain frit", "bananes plantains frites", "banane plantain frite", "dodo", "fried plantain", "plantain"],
  "Banane plantain (cuite à l'eau)": ["banane plantain", "plantain bouilli", "boiled plantain"],
  "Banane plantain (crue)": ["plantain cru", "raw plantain"],
  "Attiéké (nature)": ["attieke", "atieke", "acheke", "attiéké", "attieke nature", "cassava couscous"],
  "Garba (attiéké au thon frit)": ["garba", "attieke poisson", "attieke thon", "attieke poisson frit"],
  "Thiéboudienne (tieb, riz au poisson)": ["tieb", "tiep", "thieb", "thiep", "thieboudienne", "ceebu jen", "riz au poisson", "thieboudiene"],
  "Thiébou yapp (riz à la viande)": ["thiebou yapp", "tieb viande", "riz a la viande"],
  "Riz jollof": ["jollof", "riz jollof", "jollof rice"],
  "Mafé (bœuf, sauce arachide)": ["mafe", "maffe", "sauce arachide", "peanut stew"],
  "Mafé de poulet": ["mafe poulet", "mafe de poulet", "chicken mafe"],
  "Poulet yassa": ["yassa", "yassa poulet", "chicken yassa"],
  "Poulet DG": ["poulet dg", "dg"],
  "Kedjenou de poulet": ["kedjenou", "kedjenou poulet"],
  "Poisson braisé (partie mangeable)": ["poisson braise", "poisson grille", "tilapia braise", "carpe braisee", "grilled fish"],
  "Brochettes de bœuf (suya / dibi)": ["suya", "dibi", "brochettes", "brochette de boeuf", "beef skewers"],
  "Sauce graine": ["sauce graine", "palm nut soup", "banga"],
  "Sauce gombo": ["gombo", "sauce gombo", "okra soup", "okra stew"],
  "Ndolé": ["ndole"],
  "Saka-saka (pondu)": ["saka saka", "pondu", "feuilles de manioc", "cassava leaves"],
  "Foutou banane": ["foutou", "foutou banane", "foufou", "fufu"],
  "Fufu de manioc": ["fufu manioc", "foufou manioc", "cassava fufu"],
  "Manioc (cuit)": ["manioc", "cassava", "yuca"],
  "Igname (cuite)": ["igname", "yam"],
  "Gari (sec)": ["gari", "garri", "tapioca"],
  "Niébé (cuit)": ["niebe", "haricots niebe", "black eyed peas"],
  "Beignets africains (puff-puff)": ["puff puff", "beignets africains", "gbofloto", "bofrot", "beignet"],
  "Bissap (jus sucré)": ["bissap", "jus de bissap", "hibiscus juice"],
  "Jus de gingembre (sucré)": ["jus de gingembre", "gnamakoudji", "ginger juice"],
  "Injera": ["injera"],
  "Couscous royal": ["couscous royal"],
  "Couscous poulet": ["couscous poulet", "couscous au poulet", "chicken couscous"],
  "Couscous agneau": ["couscous agneau", "couscous mouton", "lamb couscous"],
  "Couscous légumes": ["couscous legumes", "couscous vegetarien", "vegetable couscous"],
  "Tajine de poulet (olives et citron)": ["tajine", "tajine poulet", "tajine de poulet", "tagine", "chicken tagine"],
  "Tajine d'agneau aux pruneaux": ["tajine agneau", "tajine aux pruneaux", "lamb tagine"],
  "Tajine kefta aux œufs": ["tajine kefta", "kefta", "kefta tagine"],
  "Tajine de légumes": ["tajine legumes", "vegetable tagine"],
  "Harira": ["harira"],
  "Chorba": ["chorba", "chorba frik", "shorba"],
  "Pastilla au poulet": ["pastilla", "bastilla", "pastilla poulet"],
  "Msemen": ["msemen", "msemmen", "rghaif"],
  "Pain marocain (khobz)": ["khobz", "pain marocain", "moroccan bread"],
  "Brick au thon": ["brick", "brik", "brick au thon", "tuna brik"],
  "Chakchouka": ["chakchouka", "shakshuka", "chakchuka"],
  "Loubia (haricots blancs en sauce)": ["loubia", "lobia"],
  "Foul (fèves en sauce)": ["foul", "ful", "ful medames"],
  "Riz blanc (cuit)": ["riz","riz blanc","riz cuit","rice","white rice","cooked rice"],
  "Pâtes (cuites)": ["pates","pate","pasta","spaghetti","spaghettis","tagliatelles","coquillettes","penne","macaroni","fusilli","farfalle","linguine","torsades"],
  "Ail": ["ail", "gousse d ail", "gousses d ail", "garlic"],
  "Crevettes (cuites)": ["crevettes", "crevettes decortiquees", "gambas", "shrimp"],
  "Pommes de terre (cuites)": ["pommes de terre","patates","potatoes","potato"],
  "Poulet (blanc, cuit)": ["poulet","blanc de poulet","filet de poulet","chicken","chicken breast"],
  "Bœuf haché 15% (cuit)": ["steak hache","steak hache 15%","steaks haches","ground beef","minced beef","burger patty","beef patty","mince"],
  "Bœuf haché 5% (cuit)": ["steak hache 5%"],
  "Pain de mie": ["pain de mie","tranches de pain de mie","bread","sandwich bread","toast"],
  "Œufs durs / coque / pochés": ["oeufs","oeuf","oeufs durs","oeuf a la coque","oeufs poches","oeuf mollet","egg","eggs","boiled eggs","poached eggs"],
  "Omelette nature": ["omelette","omelette nature"],
  "Œuf au plat (avec matière grasse)": ["oeuf au plat","oeufs au plat","oeufs sur le plat","fried egg","fried eggs"],
  "Œufs brouillés (avec matière grasse)": ["oeufs brouilles","brouillade","scrambled eggs"],
  "Blanc de poulet (tranches, type jambon)": ["tranches de poulet","jambon de poulet"],
  "Blanc de dinde (tranches, type jambon)": ["tranches de dinde","jambon de dinde"],
  "Lait demi-écrémé": ["lait", "lait demi ecreme", "milk", "semi skimmed milk"],
  "Steak de bœuf (cuit)": ["boeuf", "steak", "beef steak"],
  "Saucisse de Toulouse (cuite)": ["saucisse", "saucisses", "sausage", "sausages"],
  "Boisson soja": ["lait de soja", "lait soja", "soy milk", "soya milk"]
};
/* aliments végétaux : formulations courantes */
Object.entries({"Tofu nature": ["tofu ferme", "firm tofu", "tofu bio"], "Tofu soyeux": ["silken tofu", "tofu silken"], "Tofu fumé": ["smoked tofu"], "Seitan": ["gluten de ble"], "Protéines de soja texturées (sèches)": ["pst", "pst seche", "proteines de soja", "soja texture", "textured soy protein", "tvp"], "Protéines de soja texturées (réhydratées)": ["pst rehydratee", "pst cuite", "soja texture rehydrate"], "Protéines de pois texturées (sèches)": ["proteines de pois", "pois texture"], "Haché végétal (type Beyond / Like Meat)": ["hache vegetal", "hache vegan", "viande hachee vegetale", "like meat", "beyond meat"], "Burger végétal (type Beyond Burger)": ["beyond burger", "burger vegan", "steak vegan", "burger vegetal"], "Steak végétal au soja": ["steak de soja", "galette de soja", "pave de soja", "steak soja"], "Émincés végétaux façon poulet": ["emince vegetal", "emince vegan", "poulet vegan", "poulet vegetal", "aiguillettes vegetales"], "Nuggets végétaux": ["nuggets vegan", "nuggets vegetal"], "Saucisse végétale": ["saucisse vegan", "saucisse vegetarienne"], "Lardons végétaux": ["lardons vegan", "bacon vegan"], "Jambon végétal (tranches)": ["jambon vegan", "jambon vegetal"], "Boulettes végétales": ["boulettes vegan"], "Cordon bleu végétal": ["cordon bleu vegan"], "Poisson pané végétal": ["poisson pane vegan", "fish vegan"], "Mycoprotéine hachée (type Quorn)": ["quorn", "mycoproteine"], "Jacquier jeune (conserve, égoutté)": ["jackfruit", "jacquier", "fruit du jacquier"], "Graines de soja (cuites)": ["soja en grains", "feves de soja"], "Yaourt au soja nature": ["yaourt soja", "yaourt vegan", "soy yogurt", "skyr vegan"]}).forEach(([k,a])=>{ FOOD_ALIASES[k] = (FOOD_ALIASES[k]||[]).concat(a); });
/* simples précisions : leur absence dans le nom d'un aliment ne change pas l'aliment */
const MATCH_IGNORE = new Set("cuit cuite cuits cuites cru crue crus crues nature maison grille grillee frais fraiche bio light leger legere entier entiere demi petit petite gros grosse grand grande moyen moyenne portion part tranche morceau piece bol verre assiette tasse cuillere cas cac sachet pot boite barquette normal classique simple".split(" "));
function matchScore(q, label){
  const ft = tokens(label); if(!ft.length) return 0;
  let hit = 0;
  q.forEach(w=>{ if(ft.includes(w)) hit += 1; else if(w.length>=4 && ft.some(x=>x.startsWith(w) || (x.length>=4 && w.startsWith(x)))) hit += 0.8; });
  if(!hit) return 0;
  // le nom commence par l'aliment principal (« Thon (boîte) », pas « Brick au thon ») : bonus s'il correspond à la saisie,
  // pénalité si aucun mot tapé n'en est le début (« café » ne doit pas donner « Éclair (chocolat ou café) »)
  const head = ft[0], isHead = q.some(w=>w===head || (w.length>=4 && (head.startsWith(w) || w.startsWith(head))));
  return hit/q.length + hit/ft.length*0.35 + (isHead && hit===q.length ? 0.15 : isHead ? 0 : -0.45);
}
/* aliment de foods le plus proche d'un texte libre (null si rien d'assez proche). trName : traduction du nom (anglais) ou rien */
function bestMatchIn(foods, text, trName){
  const q = tokens(text); if(!q.length) return null;
  const exact = normTxt(text), same = foods.find(f=>normTxt(f.name)===exact);
  if(same) return same;   // nom exact : pas de classement
  let best = null, bestScore = 0;
  foods.forEach(f=>{
    // produit de marque de la base commune (« Gousses d'ail – Regalo ») : seulement si la marque est écrite
    const b = f.name.split(" – ")[1];
    if(b && !f.custom && !tokens(b).some(w=>q.includes(w))) return;
    let sc = matchScore(q, f.name);
    if(trName) sc = Math.max(sc, matchScore(q, trName(f.name)));
    (FOOD_ALIASES[f.name]||[]).concat(f.aliases||[]).forEach(a=>{ sc = Math.max(sc, matchScore(q, a) - 0.1); });
    if(!sc) return;
    // à égalité, le mot qui compte l'emporte sur la précision : « yaourt grec nature » = yaourt grec, pas yaourt nature
    const ft = tokens(f.name);
    if(q.some(w=>MATCH_IGNORE.has(w) && ft.includes(w)) && q.some(w=>!MATCH_IGNORE.has(w) && !ft.includes(w))) sc -= 0.02;
    const fn = normTxt(f.name), qn = q.join(" ");
    if(/\b(crue?s?|vegetal|poudre|seche?s?)\b/.test(fn) && !/\b(crue?s?|vegetal|poudre|seche?s?)\b/.test(qn)) sc -= 0.04;
    sc += (f.custom?0.05:0);
    if(sc > bestScore){ bestScore = sc; best = f; }
  });
  return bestScore >= 0.75 ? best : null;
}

/* "200g riz", "2 œufs", "1 c.à.s huile d'olive", "riz" → {qty, unit, name} */
function parsePart(part){
  let t = part.trim().replace(/\s+/g," ");
  let grams = null, count = null, spoon = null;
  // « omelette de 3 œufs » / « omelette 3 oeufs » → poids de l'omelette
  t = t.replace(/^(?:une?\s+)?omelette\s+(?:de\s+|a\s+|à\s+)?(\d+)\s*(?:oeufs?|œufs?)\b/i, (m0,n)=>(Number(n)*55)+"g omelette");
  // « pain de mie 3 tranches » → « 3 tranches de pain de mie »
  t = t.replace(/^([^\d].*?)[\s:]+(\d+(?:[.,]\d+)?)\s*(tranches?|poign[eé]es?|bols?|verres?|tasses?|scoops?|doses?|pots?|portions?|parts?|carr[eé]s?|morceaux?|slices?|pieces?)$/i, "$2 $3 de $1");
  // « 1 gousse d'ail » : la gousse est la pièce ; « noix de saint-jacques » : idem
  t = t.replace(/\b(?:gousses?|t[eê]tes?|brins?|feuilles?|pi[eè]ces?|unit[eé]s?) (?:de |d'|d’)(?=\S)/i, x=>/^t/i.test(x) ? "12 " : "").replace(/^(?:\d+|une?) 12 /, "12 ").trim();
  let m = t.match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|gr|grammes?|grams?|ml|cl|l)\b\.?\s*(?:de |d'|d’|of )?(.*)$/i);
  if(m){
    const n = parseFloat(m[1].replace(",", ".")), u = m[2].toLowerCase();
    grams = u==="kg"||u==="l" ? n*1000 : u==="cl" ? n*10 : n;
    t = m[3];
  } else if((m = t.match(/^(.*?)\s+(\d+(?:[.,]\d+)?)\s*(kg|g|gr|ml|cl)\b\.?$/i))){
    const n = parseFloat(m[2].replace(",", ".")), u = m[3].toLowerCase();
    grams = u==="kg" ? n*1000 : u==="cl" ? n*10 : n;
    t = m[1];
  } else if((m = t.match(/^(\d+(?:[.,]\d+)?|1\/2|½|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|douze|quinze|vingt|demi|demie|one|two|three|four|five|six|seven|eight|nine|ten|twelve|half|a|an)\s+(c\.?\s?a\.?\s?s\.?|c\.?\s?à\.?\s?s\.?|cas|càs|cs|cuill[eè]res? à soupe|cuill[eè]res? a soupe|c\.?\s?a\.?\s?c\.?|c\.?\s?à\.?\s?c\.?|cac|càc|cc|cuill[eè]res? à caf[eé]|cuill[eè]res? a caf[eé]|cuill[eè]res?|tranches?|poign[eé]es?|bols?|verres?|tasses?|scoops?|doses?|mesurettes?|bo[iî]tes?|conserves?|pots?|portions?|parts?|assiettes?|carr[eé]s?|morceaux?|pinc[eé]es?|gourdes?|noisettes? de beurre|tbsps?|tablespoons?|tsps?|teaspoons?|handfuls?|slices?|bowls?|glass(?:es)?|cups?|cans?|tins?|servings?|plates?|squares?|pieces?|pinch(?:es)?|pouch(?:es)?|knobs? of butter)?\s*(?:de |d'|d’|du |des |of )?(.*)$/i))){
    const words = {one:1,two:2,three:3,four:4,five:5,seven:7,eight:8,nine:9,ten:10,twelve:12,half:0.5,a:1,an:1,un:1,une:1,deux:2,trois:3,quatre:4,cinq:5,six:6,sept:7,huit:8,neuf:9,dix:10,douze:12,quinze:15,vingt:20,demi:0.5,demie:0.5,"1/2":0.5,"½":0.5};
    const n = words[m[1].toLowerCase()] || parseFloat(m[1].replace(",", "."));
    const u = (m[2]||"").toLowerCase();
    t = m[3].replace(/^(?:pour |de |d'|d’|du |des |l'|l’|la |le |les |of |the )+/i, "");
    let unit = null;
    if(!u) count = n;
    else if(/noisette|knob/.test(u)){ unit = "noisette"; t = "beurre"; }
    else if(/caf|c\.?\s?[aà]\.?\s?c|^cac$|^càc$|^cc$|^tsp|teaspoon/.test(u)) unit = "cac";
    else if(/soupe|c\.?\s?[aà]\.?\s?s|^cas$|^càs$|^cs$|cuill|^tbsp|tablespoon/.test(u)) unit = "cas";
    else if(/handful/.test(u)) unit = "poignee";
    else if(/^slice/.test(u)){ unit = "tranche"; if(/chicken|turkey/i.test(t) && !/slice/i.test(t)) t = t+" slices"; }
    else if(/^bowl/.test(u)) unit = "bol";
    else if(/^glass/.test(u)) unit = "verre";
    else if(/^cup/.test(u)) unit = "tasse";
    else if(/^(can|tin)/.test(u)) unit = "boite";
    else if(/^serving/.test(u)) unit = "portion";
    else if(/^plate/.test(u)) unit = "assiette";
    else if(/^square/.test(u)) unit = "carre";
    else if(/^piece/.test(u)) unit = "morceau";
    else if(/^pinch/.test(u)) unit = "pincee";
    else if(/^pouch/.test(u)) unit = "gourde";
    else if(/tranche/.test(u)){ unit = "tranche"; if(/poulet|dinde/i.test(t) && !/tranche/i.test(t)) t = t+" tranches"; }
    else if(/poign/.test(u)) unit = "poignee";
    else if(/bol/.test(u)) unit = "bol";
    else if(/verre/.test(u)) unit = "verre";
    else if(/tasse/.test(u)) unit = "tasse";
    else if(/scoop|dose|mesurette/.test(u)) unit = "dose";
    else if(/bo[iî]te|conserve/.test(u)) unit = "boite";
    else if(/pot/.test(u)) unit = "pot";
    else if(/portion|part/.test(u)) unit = "portion";
    else if(/assiette/.test(u)) unit = "assiette";
    else if(/carr/.test(u)) unit = "carre";
    else if(/morceau/.test(u)) unit = "morceau";
    else if(/pinc/.test(u)) unit = "pincee";
    else if(/gourde/.test(u)) unit = "gourde";
    if(unit) return { raw: part.trim(), name: t.trim(), grams: null, count: null, unit, n };
  }
  return { raw: part.trim(), name: t.trim(), grams: grams!=null ? grams : spoon, count };
}
