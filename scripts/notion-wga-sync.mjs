#!/usr/bin/env node
/**
 * Sync WGA catalog <-> Notion database "WGA Katalog".
 *
 *   NOTION_TOKEN=... node scripts/notion-wga-sync.mjs pull      # Notion -> data/wga-catalog.json + .js (+ neue Fotos)
 *   NOTION_TOKEN=... node scripts/notion-wga-sync.mjs finalize  # nach erfolgreichem Push: Notion-Felder leeren, Bild-URLs setzen
 *   NOTION_TOKEN=... node scripts/notion-wga-sync.mjs seed      # fehlende Werke in Notion anlegen
 *   NOTION_TOKEN=... node scripts/notion-wga-sync.mjs images    # Bild-URL + Titelbild aller Notion-Seiten neu setzen
 *   NOTION_TOKEN=... node scripts/notion-wga-sync.mjs website-ein  # leere Website-Spalte mit "ein" füllen
 *
 * Key: Notion "Werk-Nr" = work.catalogId.
 * Never exported to the website: "Bei wem", "Notiz".
 *
 * Neue Fotos: Notion-Feld "Neues Foto" (Dateien). Erstes Foto ersetzt das Hauptbild,
 * außer "Als Zusatzbild" ist angehakt; weitere Fotos kommen als Zusatzbilder dazu.
 * Zeile ohne Werk-Nr, aber mit Ordner + Foto = neues Werk mit nächster freier Nummer.
 */
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const jsonPath = path.join(root, "data/wga-catalog.json");
const finalizePath = path.join(root, ".wga-notion-finalize.json");
const DB_ID = process.env.NOTION_WGA_DB || "42e8fa4deaa2815a843fce21644e0dfe";
const TOKEN = process.env.NOTION_TOKEN;
const API = "https://api.notion.com/v1";
const SITE = "https://www.biig.works/";
const WEBP_WIDTH = 1000;
const preview = (url) => ({ files: [{ name: "Bild", type: "external", external: { url } }] });

const STATUS_TO_SITE = {
  "Verfügbar": { berlinStatus: "available", availability: "available" },
  "Verkauft": { berlinStatus: "unavailable", availability: "sold" },
  "Verliehen": { berlinStatus: "unavailable", availability: "on_loan" },
  "In Nutzung": { berlinStatus: "unavailable", availability: "in_use" },
  "Unklar": { berlinStatus: "unavailable", availability: null },
};

if (!TOKEN) {
  console.error("NOTION_TOKEN missing");
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function notion(method, url, body) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(API + url, {
      method,
      headers: {
        Authorization: "Bearer " + TOKEN,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 429 || res.status >= 500) {
      await sleep(1000 * (attempt + 1));
      continue;
    }
    const data = await res.json();
    if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${data.message || ""}`);
    return data;
  }
  throw new Error(`${method} ${url}: retries exhausted`);
}

async function allPages() {
  const pages = [];
  let cursor;
  do {
    const data = await notion("POST", `/databases/${DB_ID}/query`, {
      page_size: 100,
      ...(cursor ? { start_cursor: cursor } : {}),
    });
    pages.push(...data.results);
    cursor = data.has_more ? data.next_cursor : null;
  } while (cursor);
  return pages;
}

const plain = (rt) => (rt || []).map((t) => t.plain_text).join("").trim();
const folderKey = (s) => String(s || "").normalize("NFC").trim().replace(/,/g, "");

function readProps(page) {
  const p = page.properties;
  return {
    pageId: page.id,
    catalogId: plain(p["Werk-Nr"]?.title),
    name: plain(p["Name"]?.rich_text),
    medium: p["Technik"]?.select?.name || "",
    year: plain(p["Jahr"]?.rich_text),
    dimensions: plain(p["Maße"]?.rich_text),
    price: p["Preis"]?.number ?? null,
    status: p["Status"]?.select?.name || "",
    website: p["Website"]?.select?.name || "",
    folder: p["Ordner"]?.select?.name || "",
    newPhotos: (p["Neues Foto"]?.files || [])
      .map((f) => (f.type === "file" ? f.file.url : f.external?.url))
      .filter(Boolean),
    asExtra: !!p["Als Zusatzbild"]?.checkbox,
  };
}

function loadCatalog() {
  return JSON.parse(fs.readFileSync(jsonPath, "utf8"));
}

function eachWork(catalog, fn) {
  for (const section of catalog.sections || []) {
    for (const work of section.works || []) {
      if (work && !work.empty && work.catalogId) fn(work, section);
    }
  }
}

/** Public URL that actually exists on biig.works (Vercel slim build keeps only WebP variants). */
function publicImageUrl(imagePath) {
  const base = imagePath.replace(/\.[^.]+$/, "");
  let rel = imagePath;
  for (const w of [1000, 800, 1200, 1400, 1600]) {
    if (fs.existsSync(path.join(root, `${base}-${w}.webp`))) {
      rel = `${base}-${w}.webp`;
      break;
    }
  }
  return SITE + encodeURI(rel.normalize("NFC")).replace(/'/g, "%27");
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${String(d.getUTCFullYear()).slice(2)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}

function sectionDir(section) {
  const withImage = (section.works || []).find((w) => w.images && w.images[0]);
  if (withImage) return withImage.images[0].split("/").slice(0, -1).join("/");
  return "assets/wolfgang-grope/" + section.title;
}

function nextCatalogId(catalog, section) {
  const nn = section.title.trim().slice(0, 2);
  let max = 0;
  eachWork(catalog, (w) => {
    const m = /^WG-(\d{2})-(\d{3})$/.exec(w.catalogId);
    if (m && m[1] === nn) max = Math.max(max, Number(m[2]));
  });
  return `WG-${nn}-${String(max + 1).padStart(3, "0")}`;
}

async function savePhoto(url, dir, baseName) {
  const sharp = (await import("sharp")).default;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const absDir = path.join(root, dir);
  fs.mkdirSync(absDir, { recursive: true });
  const jpgRel = `${dir}/${baseName}.jpg`;
  await sharp(buf).rotate().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85 }).toFile(path.join(root, jpgRel));
  await sharp(buf).rotate().resize({ width: WEBP_WIDTH, withoutEnlargement: true })
    .webp({ quality: 80 }).toFile(path.join(root, `${dir}/${baseName}-${WEBP_WIDTH}.webp`));
  return jpgRel;
}

function applyProps(work, r) {
  if (r.medium) work.medium = r.medium;
  work.title = r.name || r.medium || work.title;
  work.year = r.year || "—";
  work.dimensions = r.dimensions || "—";
  if (r.price) work.price = { value: r.price };
  else delete work.price;
  if (r.website === "aus") work.hidden = true;
  else delete work.hidden;
  // Jeder Status außer "Verfügbar" = auf der Website nicht verfügbar (auch neue wie "Kaputt")
  const st = STATUS_TO_SITE[r.status] || (r.status ? { berlinStatus: "unavailable", availability: null } : null);
  if (st) {
    work.berlinStatus = st.berlinStatus;
    if (st.availability) work.availability = st.availability;
    else delete work.availability;
  }
}

async function pull() {
  const catalog = loadCatalog();
  const rows = (await allPages()).map(readProps);
  const byId = new Map(rows.filter((r) => r.catalogId).map((r) => [r.catalogId, r]));
  const sectionByFolder = new Map(catalog.sections.map((s) => [folderKey(s.title), s]));
  const finalize = [];
  let changed = 0;

  // 1) Felder übernehmen
  eachWork(catalog, (work) => {
    const r = byId.get(work.catalogId);
    if (!r) return;
    const before = JSON.stringify(work);
    applyProps(work, r);
    if (JSON.stringify(work) !== before) changed++;
  });

  // 2) Neue Fotos für bestehende Werke
  const worksById = new Map();
  eachWork(catalog, (w, s) => worksById.set(w.catalogId, [w, s]));
  for (const r of rows.filter((r) => r.catalogId && r.newPhotos.length)) {
    const hit = worksById.get(r.catalogId);
    if (!hit) { console.warn(`${r.catalogId}: nicht im Katalog, Foto übersprungen`); continue; }
    const [work, section] = hit;
    const added = [];
    for (let i = 0; i < r.newPhotos.length; i++) {
      added.push(await savePhoto(r.newPhotos[i], sectionDir(section), `${work.catalogId}-${stamp()}-${i + 1}`));
    }
    work.images = work.images || [];
    if (r.asExtra) work.images.push(...added);
    else work.images = [added[0], ...work.images.slice(1), ...added.slice(1)];
    changed++;
    finalize.push({ pageId: r.pageId, image: work.images[0] });
    console.log(`${work.catalogId}: ${added.length} Foto(s) übernommen`);
  }

  // 3) Neue Werke: Zeile ohne Werk-Nr, mit Ordner + Foto
  for (const r of rows.filter((r) => !r.catalogId && r.newPhotos.length)) {
    const section = sectionByFolder.get(folderKey(r.folder));
    if (!section) { console.warn(`Neue Zeile ohne gültigen Ordner übersprungen (${r.pageId})`); continue; }
    const catalogId = nextCatalogId(catalog, section);
    const images = [];
    for (let i = 0; i < r.newPhotos.length; i++) {
      images.push(await savePhoto(r.newPhotos[i], sectionDir(section), `${catalogId}-${stamp()}-${i + 1}`));
    }
    const work = { id: catalogId.toLowerCase(), catalogId, title: "", year: "—", medium: "", dimensions: "—", body: "", berlinStatus: "available", images };
    applyProps(work, { ...r, status: r.status || "Verfügbar" });
    section.works.push(work);
    changed++;
    finalize.push({ pageId: r.pageId, image: images[0], catalogId });
    console.log(`Neues Werk ${catalogId} in "${section.title.trim()}"`);
  }

  console.log(`Notion rows: ${rows.length}, works changed: ${changed}`);
  if (finalize.length) fs.writeFileSync(finalizePath, JSON.stringify(finalize));
  if (!changed) return;
  fs.writeFileSync(jsonPath, JSON.stringify(catalog, null, 2) + "\n");
  execFileSync("node", [path.join(root, "scripts/sync-wga-catalog-js.mjs")], { stdio: "inherit" });
}

async function finalize() {
  if (!fs.existsSync(finalizePath)) return console.log("Nichts zu finalisieren");
  const items = JSON.parse(fs.readFileSync(finalizePath, "utf8"));
  for (const it of items) {
    const url = publicImageUrl(it.image);
    const properties = {
      "Neues Foto": { files: [] },
      "Als Zusatzbild": { checkbox: false },
      Bild: { url },
      Vorschau: preview(url),
    };
    if (it.catalogId) {
      properties["Werk-Nr"] = { title: [{ text: { content: it.catalogId } }] };
      properties.Website = { select: { name: "ein" } };
    }
    await notion("PATCH", `/pages/${it.pageId}`, { properties, cover: { type: "external", external: { url } } });
    await sleep(350);
  }
  fs.unlinkSync(finalizePath);
  console.log(`Finalisiert: ${items.length}`);
}

async function seed() {
  const catalog = loadCatalog();
  const existing = new Set((await allPages()).map((p) => readProps(p).catalogId));
  globalThis.window = {};
  await import(path.join(root, "data/wga-prices.js"));
  const prices = globalThis.window.WGA_PRICES;
  const todo = [];
  eachWork(catalog, (work, section) => {
    if (!existing.has(work.catalogId)) todo.push([work, section]);
  });
  console.log(`Existing: ${existing.size}, to create: ${todo.length}`);
  for (const [work, section] of todo) {
    const img = publicImageUrl(work.images[0]);
    const props = {
      "Werk-Nr": { title: [{ text: { content: work.catalogId } }] },
      Jahr: { rich_text: work.year && work.year !== "—" ? [{ text: { content: work.year } }] : [] },
      Maße: { rich_text: work.dimensions && work.dimensions !== "—" ? [{ text: { content: work.dimensions } }] : [] },
      Richtpreis: { rich_text: [{ text: { content: prices.format(prices.forWork(work, section), "de") } }] },
      Status: { select: { name: work.berlinStatus === "available" ? "Verfügbar" : "Unklar" } },
      Ordner: { select: { name: folderKey(section.title) } },
      Bild: { url: img },
      Vorschau: preview(img),
    };
    if (work.medium) props.Technik = { select: { name: work.medium } };
    if (work.title && work.title !== work.medium) props.Name = { rich_text: [{ text: { content: work.title } }] };
    if (work.price && work.price.value) props.Preis = { number: work.price.value };
    await notion("POST", "/pages", {
      parent: { database_id: DB_ID },
      cover: { type: "external", external: { url: img } },
      properties: props,
    });
    await sleep(350);
  }
  console.log("Seed done");
}

async function images() {
  const catalog = loadCatalog();
  const imgById = new Map();
  eachWork(catalog, (w) => w.images && w.images[0] && imgById.set(w.catalogId, w.images[0]));
  let n = 0;
  for (const page of await allPages()) {
    const r = readProps(page);
    const img = imgById.get(r.catalogId);
    if (!img) continue;
    const url = publicImageUrl(img);
    await notion("PATCH", `/pages/${page.id}`, {
      properties: { Bild: { url }, Vorschau: preview(url) },
      cover: { type: "external", external: { url } },
    });
    n++;
    await sleep(350);
  }
  console.log(`Bild-URLs gesetzt: ${n}`);
}

async function websiteEin() {
  let n = 0;
  for (const page of await allPages()) {
    if (page.properties["Website"]?.select) continue;
    await notion("PATCH", `/pages/${page.id}`, { properties: { Website: { select: { name: "ein" } } } });
    n++;
    await sleep(350);
  }
  console.log(`Website = ein gesetzt: ${n}`);
}

const MODES = { pull, finalize, seed, images, "website-ein": websiteEin };
const mode = process.argv[2] || "pull";
(MODES[mode] || pull)().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
