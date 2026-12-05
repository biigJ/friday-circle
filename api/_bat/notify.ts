// Supabase Edge Function "bat-notify": Mails zu Redakteursanträgen und Vorschlägen (via Resend).
// Secrets: RESEND_API_KEY, BAT_ADMIN_EMAIL, optional BAT_MAIL_FROM.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const SITE = "https://www.fridaycircle.club/berlinarchtour#konto";

function esc(s: string) {
  return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
}

async function send(to: string, subject: string, html: string) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key || !to) return { skipped: true };
  const from = Deno.env.get("BAT_MAIL_FROM") || "Berlin Architecture Tour <onboarding@resend.dev>";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });
  return { ok: r.ok, status: r.status };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
  try {
    const auth = req.headers.get("Authorization") || "";
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await sb.auth.getUser();
    if (!u?.user) return json({ error: "unauthorized" }, 401);
    const { type, id } = await req.json();
    const admin = Deno.env.get("BAT_ADMIN_EMAIL") || "";
    const { data: prof } = await sb.from("bat_profiles").select("display_name,email,role").eq("id", u.user.id).maybeSingle();
    const name = prof?.display_name ? `${prof.display_name} (${u.user.email})` : u.user.email;

    if (type === "request") {
      const { data: r } = await sb.from("bat_editor_requests").select("message,created_at").eq("id", id).eq("user_id", u.user.id).maybeSingle();
      if (!r) return json({ error: "not found" }, 404);
      return json(await send(admin, `Redakteursantrag: ${name}`,
        `<p><b>${esc(name)}</b> möchte Redakteur der Berlin Architecture Tour werden.</p><blockquote>${esc(r.message || "")}</blockquote><p><a href="${SITE}">Im Adminbereich freigeben</a></p>`));
    }
    if (type === "edit") {
      const { data: e } = await sb.from("bat_place_edits").select("place_id,payload,note").eq("id", id).eq("user_id", u.user.id).maybeSingle();
      if (!e) return json({ error: "not found" }, 404);
      const title = (e.payload as Record<string, string>)?.nameDe || e.place_id || "Projekt";
      const fields = Object.keys(e.payload || {}).join(", ");
      return json(await send(admin, `${e.place_id ? "Ergänzung" : "Neues Projekt"}: ${title}`,
        `<p><b>${esc(name)}</b> hat ${e.place_id ? "eine Ergänzung zu" : "ein neues Projekt"} <b>${esc(title)}</b> eingereicht.</p><p>Felder: ${esc(fields)}</p>${e.note ? `<p>Hinweis: ${esc(e.note)}</p>` : ""}<p><a href="${SITE}">Im Adminbereich prüfen</a></p>`));
    }
    if (type === "request-approved") {
      if (prof?.role !== "admin") return json({ error: "forbidden" }, 403);
      const { data: r } = await sb.from("bat_editor_requests").select("user_id,status").eq("id", id).maybeSingle();
      if (!r || r.status !== "approved") return json({ error: "not found" }, 404);
      const { data: users } = await sb.rpc("bat_admin_users");
      const target = (users || []).find((x: { id: string }) => x.id === r.user_id);
      return json(await send(target?.email || "", "Du bist jetzt Redakteur der Berlin Architecture Tour",
        `<p>Hallo${target?.display_name ? " " + esc(target.display_name) : ""},</p><p>dein Antrag ist freigegeben. Unter <a href="${SITE}">Profil</a> kannst du jetzt neue Projekte anlegen und Texte ergänzen. Jede Änderung wird vor der Veröffentlichung geprüft.</p>`));
    }
    return json({ error: "bad type" }, 400);
  } catch (err) {
    return json({ error: String(err) }, 500);
  }
});
