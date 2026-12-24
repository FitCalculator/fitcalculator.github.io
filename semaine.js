/* Fitcalculator — un jour de la semaine pour chaque séance du programme (1 = lundi … 7 = dimanche).
   Module sans DOM, chargé avant app.js. Testé par tests/semaine.test.mjs. */
const WEEK_DAYS = ["Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi","Dimanche"];
const WEEK_DAYS_EN = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];

/* { id de séance: jour ou null } : d'abord les jours choisis (chosen), puis les jours d'entraînement restants dans l'ordre */
function assignDays(ids, trainDays, chosen){
  const out = {}, used = new Set();
  ids.forEach(id=>{
    const d = (chosen||{})[id];
    if(trainDays.includes(d) && !used.has(d)){ out[id] = d; used.add(d); }
  });
  const free = trainDays.filter(d=>!used.has(d)).sort((a,b)=>a-b);
  ids.forEach(id=>{ if(!out[id]) out[id] = free.shift() || null; });
  return out;
}
/* jour proposé pour une nouvelle séance : un jour d'entraînement sans séance, sinon le premier jour libre */
function freeDay(days, trainDays){
  const used = Object.values(days);
  return trainDays.slice().sort((a,b)=>a-b).find(d=>!used.includes(d)) || [1,2,3,4,5,6,7].find(d=>!used.includes(d)) || null;
}
/* met la séance id au jour day. Si une autre séance l'occupe, les deux échangent leur jour.
   from = jour actuel de la séance, ou jour proposé si elle est nouvelle. */
function moveToDay(days, trainDays, id, day, from){
  const next = Object.assign({}, days), old = days[id] || null;
  const other = Object.keys(days).find(k=>k!==id && days[k]===day);
  if(other) next[other] = from || null;
  next[id] = day;
  const kept = trainDays.filter(d=>d!==old);
  return { days: next, trainDays: [...new Set(kept.concat(Object.values(next).filter(Boolean)))].sort((a,b)=>a-b) };
}
