// Fitcalculator : produits scannés. Deux actions, pour les comptes connectés seulement.
//
// - { code } : nom et marque d'un produit absent de la base commune et d'Open Food Facts. Source : UPCitemdb, offre gratuite
//   sans clé ni carte bancaire (100 recherches par jour pour toute l'app, 6 par minute). Elle ne répond pas aux navigateurs
//   (CORS), d'où ce relais. Jamais de macros : la personne complète, et sa saisie suit les règles de confiance (food_submit).
// - { share: ligne } : ajoute à la base commune un produit d'Open Food Facts. L'app n'est pas crue sur parole : la fiche est
//   relue ici à la source, et les macros doivent être les mêmes. Aucun compte ne peut écrire directement dans foods.
//
// Seul le code-barres est envoyé à ces sites, rien sur la personne.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ORIGIN = "https://fitcalculator.github.io";
const headers = { "Access-Control-Allow-Origin": ORIGIN, "Vary": "Origin", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json" };
const out = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
const clean = (x: unknown, n: number) => String(x ?? "").replace(/[\x00-\x1f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const key = (x: unknown) => String(x ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/œ/g, "oe").replace(/[^a-z0-9%]+/g, " ").trim();
const has = (x: unknown) => x != null && x !== "" && Number.isFinite(Number(x));
const r1 = (x: number) => Math.round(x * 10) / 10;

async function lookup(code: string) {
  const r = await fetch("https://api.upcitemdb.com/prod/trial/lookup?upc=" + code, { signal: AbortSignal.timeout(7000), headers: { Accept: "application/json" } });
  if (!r.ok) { console.log("code-barres: UPCitemdb " + r.status); return { found: false, reason: r.status === 429 ? "quota" : "source" }; }
  const it = (await r.json())?.items?.[0];
  const name = clean(it?.title, 70);
  return name.length < 2 ? { found: false } : { found: true, name, brand: clean(it?.brand, 40) };
}

type Row = Record<string, unknown>;
async function share(row: Row, code: string, uid: string) {
  const { data: old } = await admin.from("foods").select("reported_at").eq("barcode", code).maybeSingle();
  if (old) return old.reported_at ? { ok: false, reason: "reported" } : { ok: true };
  const fields = "product_name,product_name_fr,product_name_en,abbreviated_product_name,generic_name_fr,generic_name,brands,quantity,nutriments,serving_quantity,serving_size";
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?product_type=all&fields=${fields}`, { signal: AbortSignal.timeout(9000), headers: { "User-Agent": "Fitcalculator (https://fitcalculator.github.io)" } });
  if (!r.ok && r.status !== 404) return { ok: false, reason: "source" };
  const p = (await r.json())?.product, n = p?.nutriments || {};
  const kcal = has(n["energy-kcal_100g"]) ? Number(n["energy-kcal_100g"]) : has(n.energy_100g) ? Number(n.energy_100g) / 4.184 : NaN;
  const off = [kcal, n.proteins_100g, n.carbohydrates_100g, n.fat_100g], mine = [row.kcal, row.protein, row.carbs, row.fat];
  if (!p || !off.every(has) || !mine.every(has)) return { ok: false, reason: "unverified" };
  // mêmes macros que la fiche, telles quelles ou ramenées à 100 g quand la fiche a été remplie par dose
  const same = (f: number) => mine.every((v, i) => Math.abs(Number(v) - Number(off[i]) * f) <= Math.max(i ? 0.6 : 3, Number(off[i]) * f * 0.02));
  const dose = Number(p.serving_quantity), sum = Number(off[1]) + Number(off[2]) + Number(off[3]);
  const perDose = dose > 0 && dose <= 60 && sum >= dose * 0.5 && sum <= dose * 1.02; // même règle que suppFromLabel (nutrition.js)
  if (!same(1) && !(perDose && same(100 / dose))) return { ok: false, reason: "unverified" };
  // le nom de l'app s'il ne contient que des mots de la fiche, sinon celui de la fiche
  const base = [p.product_name_fr, p.product_name, p.product_name_en, p.abbreviated_product_name, p.generic_name_fr, p.generic_name].map(x => clean(x, 70)).find(Boolean);
  if (!base) return { ok: false, reason: "unverified" };
  const brand = clean(String(p.brands || "").split(",")[0], 40), words = new Set(key([p.product_name_fr, p.product_name, p.product_name_en, p.abbreviated_product_name, p.generic_name_fr, p.generic_name, p.brands, p.quantity].join(" ")).split(" "));
  const wanted = clean(row.name, 80), ok = wanted.length >= 2 && key(wanted).split(" ").every(w => words.has(w));
  const name = (ok ? wanted : brand && !key(base).includes(key(brand)) ? `${base} – ${brand}` : base).slice(0, 80);
  const fiber = has(n.fiber_100g) && Number(n.fiber_100g) >= 0 && Number(n.fiber_100g) <= 100 ? r1(Number(n.fiber_100g)) : null;
  const { error } = await admin.from("foods").insert({
    name, name_key: (key(name).slice(0, 64) + " #" + code).slice(0, 80), barcode: code, source: "scan", created_by: uid,
    kcal: Number(mine[0]), protein: Number(mine[1]), carbs: Number(mine[2]), fat: Number(mine[3]), fiber,
    serving: dose > 0 && dose <= 2000 ? r1(dose) || null : null,
  });
  if (error && error.code !== "23505") { console.log("code-barres: insert " + error.code + " " + error.message); return { ok: false, reason: /quota/.test(error.message) ? "quota" : "base" }; }
  return { ok: true };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return out(405, { error: "method" });
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u, error: ue } = await admin.auth.getUser(jwt);
  if (ue || !u?.user) return out(401, { error: "auth" });
  let body: { code?: unknown; share?: Row } = {};
  try { body = await req.json() || {}; } catch { /* */ }
  const row = body.share && typeof body.share === "object" ? body.share : null;
  const code = String((row ? row.barcode : body.code) ?? "");
  if (!/^\d{8,14}$/.test(code)) return out(400, { error: "code" });
  try {
    return out(200, row ? await share(row, code, u.user.id) : await lookup(code));
  } catch (e) {
    console.log("code-barres: " + (e as Error).name);
    return out(200, { ok: false, found: false, reason: "network" });
  }
});
