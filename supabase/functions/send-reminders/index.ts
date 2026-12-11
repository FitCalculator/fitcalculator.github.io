// Fitcalculator : rappels envoyés même app fermée (Web Push), appelée toutes les 15 min par pg_cron.
// Lit les réglages et le suivi de chaque abonné (table user_docs), envoie ce qui est dû, une seule fois par jour.
// Prévient aussi les administrateurs quand l'app remonte de nouvelles erreurs.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

type Rem = { key: string; title: string; sub: string };
const guessMeal = (t?: string) => { t = t || "12:00"; return t < "10:30" ? "breakfast" : t < "15:00" ? "lunch" : t < "18:00" ? "snack" : "dinner"; };

function localNow(tz: string) {
  let parts: Record<string, string> = {};
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date()).forEach(p => { parts[p.type] = p.value; });
  } catch { return localNow("Europe/Paris"); }
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hm: `${parts.hour}:${parts.minute}` };
}

async function dueFor(uid: string, day: string, hm: string): Promise<Rem[]> {
  const base = `data/users/${uid}/lists/`;
  const paths = [base + "meta/profile", base + "meta/weights", base + "food-log/" + day, base + "supplement-log/" + day];
  const { data: docs } = await sb.from("user_docs").select("path,data").eq("user_id", uid).in("path", paths);
  const get = (p: string) => (docs || []).find(d => d.path === p)?.data || null;
  const profile = get(paths[0]) || {};
  const R = Object.assign({ w: true, wt: "09:00", m: true, s: true, notif: false }, profile.reminders || {});
  if (!R.notif) return [];
  const en = profile.lang === "en";
  const T = (fr: string, e: string) => en ? e : fr;
  const out: Rem[] = [];
  const weights = (get(paths[1]) || {}).w || {};
  if (R.w && !weights[day] && hm >= R.wt) out.push({ key: "w", title: T("Pèse-toi à jeun", "Weigh yourself fasted"), sub: T("Pas encore de poids aujourd'hui", "No weight today yet") });
  if (R.m) {
    const entries: any[] = ((get(paths[2]) || {}).entries || []).filter((e: any) => !e.fromSupplement);
    const has = (id: string) => entries.some(e => (e.meal || guessMeal(e.time)) === id);
    if (hm >= "10:30" && hm < "14:30" && !entries.length) out.push({ key: "m-breakfast", title: T("Petit-déjeuner pas encore noté", "Breakfast not logged yet"), sub: T("Note-le pour garder des totaux justes", "Log it to keep your totals accurate") });
    if (hm >= "14:30" && !has("lunch")) out.push({ key: "m-lunch", title: T("Déjeuner pas encore noté", "Lunch not logged yet"), sub: T("Note-le pour garder des totaux justes", "Log it to keep your totals accurate") });
    if (hm >= "21:30" && !has("dinner")) out.push({ key: "m-dinner", title: T("Dîner pas encore noté", "Dinner not logged yet"), sub: T("Note-le pour garder des totaux justes", "Log it to keep your totals accurate") });
  }
  if (R.s) {
    const taken = (get(paths[3]) || {}).taken || {};
    const { data: sups } = await sb.from("user_docs").select("data").eq("user_id", uid).eq("coll", base + "supplements");
    (sups || []).forEach(({ data: s }: any) => {
      if (!s || !Array.isArray(s.times)) return;
      const done = (taken[s.id] || []).length;
      const next = s.times[done];
      if (next && next <= hm) out.push({ key: `s-${s.id}-${next}`, title: `${T("Complément", "Supplement")} : ${s.name}`, sub: `${s.dose ? s.dose + " · " : ""}${T("prévu à", "planned at")} ${next}` });
    });
  }
  return out;
}

async function pushTo(subs: any[], payload: object) {
  let ok = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(s.sub, JSON.stringify(payload), { TTL: 3600, urgency: "normal" });
      ok++;
      await sb.from("push_subscriptions").update({ last_ok: new Date().toISOString() }).eq("endpoint", s.endpoint);
    } catch (e: any) {
      if (e && (e.statusCode === 404 || e.statusCode === 410)) await sb.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      else console.error("push", e?.statusCode, e?.body || String(e));
    }
  }
  return ok;
}

Deno.serve(async (req) => {
  const { data: sec } = await sb.rpc("fc_push_secrets");
  if (!sec || !sec.fc_vapid_private) return new Response("not configured", { status: 500 });
  webpush.setVapidDetails("mailto:contact@fitcalculator.app", sec.fc_vapid_public, sec.fc_vapid_private);
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.headers.get("x-cron-secret") !== sec.fc_cron_secret) {
    // bouton « Tester » de l'app : une notification à l'utilisateur connecté, et à lui seul
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = token ? await sb.auth.getUser(token) : { data: null } as any;
    if (!u || !u.user) return new Response("forbidden", { status: 403, headers: cors });
    const { data: mine } = await sb.from("push_subscriptions").select("endpoint,sub").eq("user_id", u.user.id);
    let lang = "fr"; try { const b = await req.json(); if (b && b.lang === "en") lang = "en"; } catch { /* pas de corps */ }
    const n = await pushTo(mine || [], { title: "Fitcalculator", body: lang === "en" ? "Notifications are working ✓" : "Les notifications fonctionnent ✓", tag: "test" });
    return Response.json({ devices: (mine || []).length, sent: n }, { headers: cors });
  }

  const { data: subs } = await sb.from("push_subscriptions").select("endpoint,user_id,sub,tz");
  const byUser: Record<string, any[]> = {};
  (subs || []).forEach(s => { (byUser[s.user_id] ||= []).push(s); });

  let sent = 0;
  for (const uid of Object.keys(byUser)) {
    try {
      const { day, hm } = localNow(byUser[uid][0].tz || "Europe/Paris");
      if (hm < "07:00" || hm > "22:45") continue; // pas de notification la nuit
      const due = await dueFor(uid, day, hm);
      if (!due.length) continue;
      const { data: already } = await sb.from("push_sent").select("key").eq("user_id", uid).eq("day", day);
      const seen = new Set((already || []).map(r => r.key));
      const fresh = due.filter(r => !seen.has(r.key));
      if (!fresh.length) continue;
      const title = fresh[0].title + (fresh.length > 1 ? ` (+${fresh.length - 1})` : "");
      const text = fresh.length > 1 ? fresh.map(r => "• " + r.title).join("\n") : fresh[0].sub;
      const ok = await pushTo(byUser[uid], { title, body: text, tag: "fc-" + day + "-" + fresh.map(r => r.key).join(",") });
      if (ok) { await sb.from("push_sent").upsert(fresh.map(r => ({ user_id: uid, day, key: r.key }))); sent++; }
    } catch (e) { console.error("user", uid, String(e)); }
  }

  // alertes d'erreurs pour les administrateurs
  const { data: errs } = await sb.from("app_errors").select("id,message").eq("notified", false).order("id").limit(50);
  if (errs && errs.length) {
    const { data: admins } = await sb.from("app_admins").select("user_id");
    const adminSubs = (subs || []).filter(s => (admins || []).some(a => a.user_id === s.user_id));
    if (adminSubs.length) {
      const n = errs.length;
      const ok = await pushTo(adminSubs, { title: `⚠️ ${n} nouvelle${n > 1 ? "s" : ""} erreur${n > 1 ? "s" : ""} dans l'app`, body: errs[0].message.slice(0, 140), tag: "fc-errors" });
      if (ok) await sb.from("app_errors").update({ notified: true }).in("id", errs.map(e => e.id));
    }
  }
  // ménage : rappels envoyés il y a plus de 3 jours
  await sb.from("push_sent").delete().lt("day", new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10));
  return Response.json({ users: Object.keys(byUser).length, sent, errors: errs?.length || 0 });
});
