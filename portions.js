/* Fitcalculator — combien pèse « une pièce », une portion par défaut, et quelles quantités sont invraisemblables.
   Aucune dépendance au DOM ; normTxt vient de nutrition.js. Testé par tests/portions.test.mjs.
   Poids de la partie mangée (chair sans coquille, fruit sans noyau). Sources :
   [SC] Santé Canada, Valeur nutritive de quelques aliments usuels (tableaux 4, 5 et 8)
   [US] USDA, Nutritive Value of Foods (bulletin 72)
   Sans mention : poids courant, estimation à ajuster par la personne. */
const PIECE_G = [
  [/^(ail|gousses? d ail)\b(?!.*(poudre|seche))/, 3],                    // une gousse : 3 g (USDA)
  [/\b(clam|praire|palourde)s?\b.*(cuit|bouilli)/, 12], [/\b(clam|praire|palourde)s?\b/, 15],   // SC 5 grosses cuites = 60 g ; US 1 moyenne crue = 15 g
  [/^moules?\b/, 5],                                                      // SC 15 petites cuites = 75 g
  [/^huitres?\b/, 14],                                                    // SC, US 6 moyennes crues = 84 g
  [/saint jacques/, 13],                                                  // SC 6 moyennes cuites = 78 g
  [/crevettes? grises?/, 1], [/gambas|crevettes?.*tigree/, 20], [/langoustines?/, 15],
  [/^crevettes?\b.*crue/, 6], [/^crevettes?\b/, 5],                       // SC 6 moyennes cuites = 30 g
  [/^coques?\b/, 2], [/bigorneau/, 1.5], [/bulot/, 10], [/anchois/, 4],   // anchois : SC 2 = 8 g
  [/^sardines?\b/, 25], [/batonnets? de poisson/, 28], [/surimi/, 17],
  [/^olives?\b/, 4], [/^cornichons?\b/, 8], [/^capres?\b/, 0.5],
  [/^radis\b(?!.*noir)/, 5], [/^champignons?\b/, 18], [/^asperges?\b/, 15], [/choux? de bruxelles/, 21], // SC
  [/^echalotes?\b/, 25], [/oignons? (nouveau|frais|vert)/, 15], [/^oignons?\b/, 100], [/tomates? sechees?/, 3],
  [/tomates? cerises?/, 15], [/^tomates?\b/, 123], [/^carottes?\b/, 80], [/^celeri branche/, 40], [/^artichaut/, 120],
  [/^endives?\b/, 120], [/^concombre/, 300], [/^aubergine/, 250], [/^poireau/, 150], [/^courgette/, 200], [/^poivron/, 150],
  [/^pommes? de terre\b/, 135], [/^patates? douces?/, 150], [/^betterave/, 100], [/^avocat/, 150], [/^navet/, 100],
  [/^cerises?\b/, 7], [/^raisins? secs?/, 0.5], [/^raisins?\b/, 5], [/^fraises?\b/, 12], [/^framboises?\b/, 4], [/^myrtilles?\b/, 1], [/^mures?\b/, 5],
  [/^abricots? secs?/, 7], [/^abricots?\b/, 35], [/^figues? sechees?|^figues? seches?/, 9], [/^figues?\b/, 50],
  [/^dattes?\b/, 8], [/^pruneaux?\b/, 8], [/^prunes?\b/, 66], [/^litchis?\b/, 10], [/^kiwis?\b/, 76], [/^mandarines?\b/, 84], [/^clementines?\b/, 74],
  [/^nectarines?\b/, 136], [/^peches?\b/, 98], [/^poires?\b/, 166], [/^pommes?\b/, 138], [/^bananes?\b(?!.*plantain)/, 118], [/^oranges?\b/, 131],
  [/^mangues?\b/, 207], [/^pamplemousses?\b/, 240], [/^citrons?\b/, 58], [/^grenades?\b/, 154], [/^ananas\b/, 900], [/^melons?\b/, 500],
  [/^amandes?\b/, 1.2], [/^noisettes?\b/, 1.4], [/^noix de cajou/, 1.6], [/^noix de pecan/, 2], [/^noix du bresil/, 5], [/^noix de macadamia/, 2.5], [/^noix\b(?! de)/, 5], [/^pistaches?\b/, 0.7], [/^cacahuetes?\b/, 0.8],
  [/jaunes? d oeufs?/, 17], [/blancs? d oeufs?/, 33], [/oeufs? de caille/, 9], [/^oeufs?\b/, 55],
  [/^chipolatas?/, 60], [/^(knacks?|saucisses? de strasbourg|saucisses? de francfort)/, 35], [/^merguez/, 50], [/^saucisses?\b/, 100],
  [/^gesiers?\b/, 20], [/^brochettes?\b/, 100], [/^aiguillettes?\b/, 40], [/^nuggets?\b/, 20], [/^boulettes?\b/, 30], [/^escalopes?\b|\bescalope\b/, 120], [/^steaks?\b/, 100],
  [/^makis?\b/, 15], [/^sushis?\b/, 30], [/^gyozas?\b|^raviolis? chinois/, 20], [/^nems?\b/, 40], [/^rouleaux? de printemps/, 120], [/^accras?\b/, 20],
  [/^biscottes?\b/, 9], [/^cookies?\b/, 30], [/^biscuits?\b/, 8], [/^macarons?\b/, 15], [/^chouquettes?\b/, 10], [/^muffins?\b/, 80], [/^brownies?\b/, 56], [/^donuts?\b|^beignets?\b/, 60], [/^crepes?\b/, 60],
  [/^(barres?)\b/, 40], [/^bonbons?\b/, 6], [/^chocolats?\b/, 5], [/^sucre\b/, 5], [/^boules? de glace|^glaces?\b/, 55],
  [/^(cafe|coffee).*(expresso|espresso)|^expresso/, 40], [/^cafe\b/, 100], [/^(the|tisane|infusion)\b/, 200],
  [/^vins?\b/, 125], [/^(coca|pepsi|soda|bieres?|limonade|orangina|fanta|sprite|ice tea|the glace)\b/, 330], [/^jus\b/, 200], [/^smoothies?\b/, 250]
];
/* portion quand rien n'est dit (« crevettes », « persil ») */
const PORTION_G = [
  [/^(ail|gousses? d ail)\b/, 3], [/^(persil|basilic|ciboulette|coriandre|menthe|aneth|thym|romarin)\b/, 3], [/^(sel|poivre|curry|paprika|cumin|curcuma|epices?|cannelle)\b/, 2],
  [/^olives?\b/, 25], [/^cornichons?\b/, 20], [/^capres?\b/, 10], [/^echalotes?\b/, 25], [/^oignons?\b/, 50],
  [/^huiles?\b/, 10], [/^beurres?\b(?! de|.*(amande|cacahuete))/, 10], [/^(mayonnaise|ketchup|moutarde|vinaigrette)\b/, 15], [/^cremes? (fraiche|liquide|legere|epaisse|entiere)/, 15], [/^sauces? (?!graine|gombo)/, 30],
  [/^(palourde|clam|praire|moule|crevette|gambas|langoustine|coque|bulot|huitre|calmar|calamar|seiche)/, 100], [/saint jacques/, 80],
  [/^(cerise|fraise|framboise|myrtille|mure|raisins?(?! sec))/, 125], [/^raisins? secs?/, 30], [/^(datte|pruneau|abricots? sec|figues? sec)/, 25],
  [/^(amande|noisette|noix|pistache|cacahuete|graine)/, 30], [/^radis\b/, 50], [/^champignon/, 100], [/^tomates? cerises?/, 100], [/^asperge/, 90],
  [/^(saucisson|chorizo|coppa|rosette|jambon cru|bacon|lardon)/, 30], [/^(emmental|comte|cheddar|gruyere|parmesan|roquefort|brie|camembert|chevre|feta|raclette|reblochon|fromages?(?! blanc| frais))\b/, 30],
  [/^chocolat/, 20], [/^(chips|popcorn)/, 30], [/^soupes?\b|^veloutes?\b/, 300], [/^(lait|boisson)\b/, 200], [/^eau\b/, 250]
];
/* au-delà, la quantité d'une ligne est sûrement une erreur de lecture (« 200 g d'ail ») */
const MAX_G = [
  [/^(ail|gousses? d ail)\b/, 30], [/^(persil|basilic|ciboulette|coriandre|menthe|aneth|thym|romarin)\b/, 50], [/^(sel|poivre|curry|paprika|cumin|curcuma|epices?|cannelle)\b/, 15],
  [/^(huiles?|beurre(?! de| d)|margarine|mayonnaise)\b/, 80], [/^(ketchup|moutarde|vinaigrette|pesto|miel|confiture|sirop|sucre)\b/, 120], [/^beurre d/, 100],
  [/^(whey|proteine|caseine)/, 120], [/^(amande|noisette|noix(?! de coco| de saint)|pistache|cacahuete|graine)/, 200], [/^(olive|cornichon)/, 200],
  [/^(parmesan|fromages? rape|saucisson|chorizo|bacon|lardon)/, 200], [/^chocolat/, 250], [/^(lait|eau|jus|soda|coca|biere|the|cafe|soupe|boisson|limonade)\b/, 2000]
];
const byName = (table, name)=>{ const n = normTxt(name), hit = table.find(([re])=>re.test(n)); return hit ? hit[1] : null; };
const pieceGrams = name=>byName(PIECE_G, name);
const portionGrams = name=>byName(PORTION_G, name);
/* quantité invraisemblable pour une ligne ? (poids, ou plus de 2 500 kcal d'un seul aliment) */
function tooMuch(name, grams, kcal100){ return grams > (byName(MAX_G, name) || 1500) || grams*(kcal100||0)/100 > 2500; }
