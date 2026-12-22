// Fitcalculator : cherche sur internet le nom d'un produit absent de la base commune et d'Open Food Facts.
// Source : UPCitemdb, offre gratuite sans clé ni carte bancaire (100 recherches par jour pour toute l'app, 6 par minute).
// Elle ne répond pas aux navigateurs (CORS), d'où ce relais. Elle donne un nom et une marque, jamais les macros :
// la personne vérifie et complète avant que l'app n'enregistre le produit dans la base commune.
// Seul le code-barres est envoyé, rien sur la personne.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ORIGIN = "https://fitcalculator.github.io";
const headers = { "Access-Control-Allow-Origin": ORIGIN, "Vary": "Origin", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json" };
const out = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
const clean = (x: unknown, n: number) => String(x ?? "").replace(/[\x00-\x1f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return out(405, { error: "method" });
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u, error: ue } = await admin.auth.getUser(jwt);
  if (ue || !u?.user) return out(401, { error: "auth" });
  let code = "";
  try { code = String((await req.json())?.code ?? ""); } catch { /* */ }
  if (!/^\d{8,14}$/.test(code)) return out(400, { error: "code" });
  try {
    const r = await fetch("https://api.upcitemdb.com/prod/trial/lookup?upc=" + code, { signal: AbortSignal.timeout(7000), headers: { Accept: "application/json" } });
    if (r.status === 429) { console.log("code-barres: quota UPCitemdb atteint"); return out(200, { found: false, reason: "quota" }); }
    if (!r.ok) { console.log("code-barres: UPCitemdb " + r.status); return out(200, { found: false, reason: "source" }); }
    const it = (await r.json())?.items?.[0];
    const name = clean(it?.title, 70);
    if (name.length < 2) return out(200, { found: false });
    return out(200, { found: true, name, brand: clean(it?.brand, 40) });
  } catch (e) {
    console.log("code-barres: " + (e as Error).name);
    return out(200, { found: false, reason: "network" });
  }
});
