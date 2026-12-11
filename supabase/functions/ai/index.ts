// Fitcalculator : IA (Mistral) pour le coach repas et l'estimation des plats.
// La clé MISTRAL_API_KEY reste ici, côté serveur (secret Supabase) : elle n'est jamais envoyée au navigateur.
// Seuls les comptes connectés peuvent appeler, avec un quota par jour et par compte.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const MODEL = Deno.env.get("MISTRAL_MODEL") || "mistral-small-latest";
const DAILY_LIMIT = Number(Deno.env.get("AI_DAILY_LIMIT") || 80);
const ORIGINS = ["https://fitcalculator.github.io", "http://localhost:8766", "http://localhost:8767"];

const SYSTEM = [
  "Tu es le moteur nutritionnel et le coach de l'application Fitcalculator (musculation, sèche, prise de masse).",
  "Règles : tu donnes TOUJOURS une valeur chiffrée, la plus juste possible, même pour un plat inconnu, maison ou de fast-food :",
  "décompose-le en ingrédients et portions typiques, puis additionne. Ne réponds jamais « je ne sais pas ».",
  "Références à privilégier : table CIQUAL (ANSES), USDA FoodData Central, fiches officielles des enseignes. Quand l'application te fournit",
  "des aliments de sa base avec leurs valeurs, utilise-les en priorité et garde leurs noms exacts.",
  "Les valeurs pour 100 g doivent être cohérentes : kcal ≈ 4×protéines + 4×glucides + 9×lipides (±10 %).",
  "Tu ne parles que de nutrition, d'entraînement et de récupération ; pas de diagnostic médical.",
  "Tu réponds UNIQUEMENT avec un objet JSON valide, au format demandé, sans texte autour.",
].join(" ");

function cors(origin: string | null) {
  const o = origin && ORIGINS.includes(origin) ? origin : ORIGINS[0];
  return { "Access-Control-Allow-Origin": o, "Vary": "Origin", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
}

Deno.serve(async (req) => {
  const h = cors(req.headers.get("origin"));
  const out = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...h, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return out(405, { error: "method" });

  // 1. qui appelle ? (jeton de session Supabase obligatoire)
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u, error: ue } = await admin.auth.getUser(jwt);
  if (ue || !u?.user) return out(401, { error: "auth" });

  // 2. requête bornée
  let body: { prompt?: unknown; temperature?: unknown };
  try { body = await req.json(); } catch { return out(400, { error: "json" }); }
  const prompt = typeof body.prompt === "string" ? body.prompt.slice(0, 40000) : "";
  if (prompt.length < 3) return out(400, { error: "prompt" });

  const key = Deno.env.get("MISTRAL_API_KEY");
  if (!key) return out(503, { error: "not_configured" });

  // 3. quota par compte et par jour
  const { data: ok, error: qe } = await admin.rpc("ai_take_quota", { p_user: u.user.id, p_limit: DAILY_LIMIT });
  if (qe) return out(500, { error: "quota_check" });
  if (!ok) return out(429, { error: "quota" });

  // 4. appel Mistral
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 30000);
  try {
    const r = await fetch("https://api.mistral.ai/v1/chat/completions", {
      method: "POST", signal: ctrl.signal,
      headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL, temperature: Math.min(0.7, Math.max(0, Number(body.temperature ?? 0.2) || 0)), max_tokens: 1500,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: SYSTEM }, { role: "user", content: prompt }],
      }),
    });
    if (r.status === 429) return out(429, { error: "upstream_rate" });
    if (r.status === 401 || r.status === 402 || r.status === 403) return out(503, { error: "provider_setup", status: r.status });
    if (!r.ok) return out(502, { error: "upstream", status: r.status });
    const j = await r.json();
    const txt: string = j?.choices?.[0]?.message?.content || "";
    let data: unknown = null;
    try { data = JSON.parse(txt); } catch { const m = txt.match(/\{[\s\S]*\}/); if (m) { try { data = JSON.parse(m[0]); } catch { /* */ } } }
    if (!data || typeof data !== "object") return out(502, { error: "bad_json" });
    return out(200, { data });
  } catch (e) {
    return out(504, { error: (e as Error).name === "AbortError" ? "timeout" : "network" });
  } finally { clearTimeout(t); }
});
