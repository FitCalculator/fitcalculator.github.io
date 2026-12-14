// Fitcalculator : IA du coach (repas, estimation des plats, exécution des exercices du répertoire).
// Modèles : Nemotron 3 Ultra de NVIDIA (principal) puis Nemotron 3.5 Super (secours), via OpenRouter, en variantes ":free" (prix 0 $).
// Gemma 4 (Google) a été retiré le 14/12/2026 : il était sans cesse saturé sur l'offre gratuite.
// Les clés OpenRouter restent ici, côté serveur (secrets Supabase GEMMA_API_KEY_31B et GEMMA_API_KEY, noms d'origine gardés) :
// elles ne sont jamais envoyées au navigateur et ne doivent jamais être écrites dans ce dépôt (public).
// Garde-fou : seuls les modèles qui finissent par ":free" sont appelés, un modèle payant est ignoré.
// Sans clé, la fonction répond "not_configured" et l'appli utilise son coach local (gratuit).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const DAILY_LIMIT = Number(Deno.env.get("AI_DAILY_LIMIT") || 80);
const ORIGINS = ["https://fitcalculator.github.io", "http://localhost:8766", "http://localhost:8767"];

type Route = { via: "openrouter"; model: string; keyName: string; extra?: Record<string, unknown> };
// Sans réflexion préalable, Nemotron répond en 2 à 9 s au lieu de 50 s (tests du 14/12).
const NO_REASONING = { reasoning: { enabled: false } };
const ROUTES: Route[] = [
  { via: "openrouter", model: Deno.env.get("AI_MODEL") || "nvidia/nemotron-3-ultra-550b-a55b:free", keyName: "GEMMA_API_KEY_31B", extra: NO_REASONING },
  { via: "openrouter", model: Deno.env.get("AI_MODEL_BACKUP") || "nvidia/nemotron-3.5-super-vl:free", keyName: "GEMMA_API_KEY", extra: NO_REASONING },
].filter(r => r.model.endsWith(":free"));

const SYSTEM = [
  "Tu es le coach de l'application Fitcalculator (suivi des séances de sport et de l'alimentation : sèche, maintien, prise de masse) : repas et exécution des exercices.",
  "Pour un exercice, explique l'exécution (placement, mouvement, respiration, erreur fréquente) et ne cite que des exercices du répertoire fourni, avec leur nom exact.",
  "Tu proposes des idées de repas concrets avec les aliments de la base fournie, en gardant leurs noms exacts ;",
  "l'application recalcule elle-même les kcal et macros à partir de ta liste d'aliments et de grammes : vise des plats réalistes et des portions sensées.",
  "Quand on te demande d'estimer un plat ou un aliment absent de la base, donne une valeur chiffrée réaliste (décompose en ingrédients et portions typiques),",
  "en t'appuyant sur la table Ciqual (Anses) ou les fiches des enseignes ; les valeurs pour 100 g doivent rester cohérentes : kcal ≈ 4×protéines + 4×glucides + 9×lipides.",
  "N'estime que des aliments et des boissons, jamais un médicament ou un complément.",
  "Ton ton est celui d'un coach sportif bienveillant : conseils simples et pratiques. Pas de diagnostic, pas de traitement, pas de dosage de complément ou de médicament,",
  "pas de promesse de santé ; pour une douleur ou une question médicale, invite à demander à un professionnel de santé.",
  "Réponds dans la langue demandée par la consigne (français ou anglais) ; si aucune n'est indiquée, en français.",
  "Tu réponds UNIQUEMENT avec un objet JSON valide, au format demandé, sans texte autour.",
].join(" ");

function cors(origin: string | null) {
  const o = origin && ORIGINS.includes(origin) ? origin : ORIGINS[0];
  return { "Access-Control-Allow-Origin": o, "Vary": "Origin", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
}

function parseJson(txt: string): unknown {
  const t = txt.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try { return JSON.parse(t); } catch { /* */ }
  const m = t.match(/\{[\s\S]*\}/); if (m) { try { return JSON.parse(m[0]); } catch { /* */ } }
  return null;
}

type Res = { data?: unknown; err?: string; status?: number };

function fromStatus(status: number): Res {
  if (status === 401 || status === 402 || status === 403) return { err: "provider_setup", status };
  if (status === 429) return { err: "upstream_rate", status };
  return { err: "upstream", status };
}

async function ask(route: Route, key: string, prompt: string, temperature: number): Promise<Res> {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 30000);
  // Les consignes système sont mises en tête du message.
  const text = SYSTEM + "\n\n" + prompt;
  try {
    const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", signal: ctrl.signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "HTTP-Referer": "https://fitcalculator.github.io", "X-Title": "Fitcalculator" },
      body: JSON.stringify({ model: route.model, messages: [{ role: "user", content: text }], temperature, max_tokens: 1500, ...(route.extra || {}) }),
    });
    if (!r.ok) return fromStatus(r.status);
    const j = await r.json();
    if (j?.error) return fromStatus(Number(j.error.code) || 502);
    const txt = String(j?.choices?.[0]?.message?.content || "");
    const data = parseJson(txt);
    if (!data || typeof data !== "object") return { err: "bad_json" };
    return { data };
  } catch (e) {
    return { err: (e as Error).name === "AbortError" ? "timeout" : "network" };
  } finally { clearTimeout(t); }
}

Deno.serve(async (req) => {
  const h = cors(req.headers.get("origin"));
  const out = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...h, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return out(405, { error: "method" });

  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u, error: ue } = await admin.auth.getUser(jwt);
  if (ue || !u?.user) return out(401, { error: "auth" });

  let body: { prompt?: unknown; temperature?: unknown };
  try { body = await req.json(); } catch { return out(400, { error: "json" }); }
  const prompt = typeof body.prompt === "string" ? body.prompt.slice(0, 60000) : "";
  if (prompt.length < 3) return out(400, { error: "prompt" });

  const routes = ROUTES.map(r => ({ r, key: (Deno.env.get(r.keyName) || "").trim() })).filter(x => x.key);
  if (!routes.length) return out(503, { error: "not_configured" });

  const { data: ok, error: qe } = await admin.rpc("ai_take_quota", { p_user: u.user.id, p_limit: DAILY_LIMIT });
  if (qe) return out(500, { error: "quota_check" });
  if (!ok) return out(429, { error: "quota" });

  const temperature = Math.min(0.7, Math.max(0, Number(body.temperature ?? 0.2) || 0));
  const errs: Res[] = [];
  for (const { r, key } of routes) {
    const res = await ask(r, key, prompt, temperature);
    if (res.data) return out(200, { data: res.data, model: r.model });
    errs.push(res);
    console.log(`ai: ${r.model} -> ${res.err} ${res.status ?? ""}`);
  }
  // On renvoie l'erreur la plus parlante : limite de débit d'abord, puis délai, puis le reste.
  const pick = errs.find(e => e.err === "upstream_rate") || errs.find(e => e.err === "timeout") || errs.find(e => e.err !== "provider_setup") || errs[0];
  const code = pick.err === "provider_setup" ? 503 : pick.err === "upstream_rate" ? 429 : pick.err === "timeout" ? 504 : 502;
  return out(code, { error: pick.err, status: pick.status });
});
