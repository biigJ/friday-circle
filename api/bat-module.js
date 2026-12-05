// Delivers the editor and admin code of the Berlin Architecture Tour only to signed-in users with the matching role.
// The code itself lives in api/_bat/ and is never served as a static file.
import { readFile } from "node:fs/promises";
import path from "node:path";

const SB_URL = "https://eoyktusefikssktttjyb.supabase.co";
const SB_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVveWt0dXNlZmlrc3NrdHR0anliIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDY3ODkxODcsImV4cCI6MjA2MjM2NTE4N30.-YSGCxehc8OlCBn0W2aGfJB06B-JIfJTkRYPAbStSmc";
const NEED = { editor: ["editor", "admin"], admin: ["admin"] };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  const name = String((req.query && req.query.m) || "");
  if (!NEED[name]) return res.status(404).send("not found");
  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return res.status(401).send("unauthorized");
  try {
    const u = await fetch(SB_URL + "/auth/v1/user", { headers: { apikey: SB_KEY, Authorization: "Bearer " + token } });
    if (!u.ok) return res.status(401).send("unauthorized");
    const user = await u.json();
    const p = await fetch(SB_URL + "/rest/v1/bat_profiles?select=role&id=eq." + encodeURIComponent(user.id), { headers: { apikey: SB_KEY, Authorization: "Bearer " + token } });
    const rows = p.ok ? await p.json() : [];
    const role = rows && rows[0] && rows[0].role;
    if (!NEED[name].includes(role)) return res.status(403).send("forbidden");
    const code = await readFile(path.join(process.cwd(), "api", "_bat", name + ".js"), "utf8");
    res.setHeader("Content-Type", "text/javascript; charset=utf-8");
    return res.status(200).send(code);
  } catch (e) {
    return res.status(500).send("error");
  }
}
