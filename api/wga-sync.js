// Startet den Notion -> Website Sync (GitHub Action "WGA Katalog aus Notion") per Klick.
// Aufruf: POST /api/wga-sync?key=<WGA_SYNC_KEY>  (z. B. Notion Button "Webhook senden")
// Vercel Env: WGA_SYNC_KEY (frei gewählt), GITHUB_DISPATCH_TOKEN (Fine-grained PAT, Repo friday-circle, Actions: Read and write)
import crypto from "node:crypto";

function sameKey(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  const expected = process.env.WGA_SYNC_KEY;
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!expected || !token) return res.status(503).send("not configured");
  const key = (req.query && req.query.key) || req.headers["x-wga-key"] || "";
  if (!key || !sameKey(key, expected)) return res.status(401).send("unauthorized");

  const r = await fetch(
    "https://api.github.com/repos/biigJ/friday-circle/actions/workflows/notion-wga-sync.yml/dispatches",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref: "main", inputs: { mode: "pull" } }),
    }
  );
  if (r.status !== 204) return res.status(502).send("github " + r.status);
  return res.status(200).send("Sync gestartet. Website ist in ca. 3 Minuten aktuell.");
}
