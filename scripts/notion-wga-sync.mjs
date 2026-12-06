#!/usr/bin/env node
/**
 * Sync WGA catalog <-> Notion database "WGA Katalog".
 *
 *   NOTION_TOKEN=... node scripts/notion-wga-sync.mjs pull   # Notion -> data/wga-catalog.json + .js
 *   NOTION_TOKEN=... node scripts/notion-wga-sync.mjs seed   # create missing works in Notion (once)
 *
 * Key: Notion "Werk-Nr" = work.catalogId.
 * Never exported to the website: "Bei wem", "Notiz".
 */
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const jsonPath = path.join(root, "data/wga-catalog.json");
const DB_ID = process.env.NOTION_WGA_DB || "42e8fa4deaa2815a843fce21644e0dfe";
const TOKEN = process.env.NOTION_TOKEN;
const API = "https://api.notion.com/v1";
const SITE = "https://biig.works/";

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

function readProps(page) {
  const p = page.properties;
  return {
    catalogId: plain(p["Werk-Nr"]?.title),
    name: plain(p["Name"]?.rich_text),
    medium: p["Technik"]?.select?.name || "",
    year: plain(p["Jahr"]?.rich_text),
    dimensions: plain(p["Maße"]?.rich_text),
    price: p["Preis"]?.number ?? null,
    status: p["Status"]?.select?.name || "",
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

async function pull() {
  const catalog = loadCatalog();
  const rows = new Map();
  for (const page of await allPages()) {
    const r = readProps(page);
    if (r.catalogId) rows.set(r.catalogId, r);
  }
  let changed = 0;
  eachWork(catalog, (work) => {
    const r = rows.get(work.catalogId);
    if (!r) return;
    const before = JSON.stringify(work);
    if (r.medium) work.medium = r.medium;
    work.title = r.name || r.medium || work.title;
    work.year = r.year || "—";
    work.dimensions = r.dimensions || "—";
    if (r.price) work.price = { value: r.price };
    else delete work.price;
    const st = STATUS_TO_SITE[r.status];
    if (st) {
      work.berlinStatus = st.berlinStatus;
      if (st.availability) work.availability = st.availability;
      else delete work.availability;
    }
    if (JSON.stringify(work) !== before) changed++;
  });
  console.log(`Notion rows: ${rows.size}, works changed: ${changed}`);
  if (!changed) return;
  fs.writeFileSync(jsonPath, JSON.stringify(catalog, null, 2) + "\n");
  execFileSync("node", [path.join(root, "scripts/sync-wga-catalog-js.mjs")], { stdio: "inherit" });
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
    const img = SITE + encodeURI(work.images[0]).replace(/'/g, "%27");
    const props = {
      "Werk-Nr": { title: [{ text: { content: work.catalogId } }] },
      Technik: work.medium ? { select: { name: work.medium } } : undefined,
      Jahr: { rich_text: work.year && work.year !== "—" ? [{ text: { content: work.year } }] : [] },
      Maße: { rich_text: work.dimensions && work.dimensions !== "—" ? [{ text: { content: work.dimensions } }] : [] },
      Richtpreis: { rich_text: [{ text: { content: prices.format(prices.forWork(work, section), "de") } }] },
      Status: { select: { name: work.berlinStatus === "available" ? "Verfügbar" : "Unklar" } },
      Ordner: { select: { name: section.title.trim().replace(/,/g, "") } },
      Bild: { url: img },
    };
    if (work.title && work.title !== work.medium) props.Name = { rich_text: [{ text: { content: work.title } }] };
    if (work.price && work.price.value) props.Preis = { number: work.price.value };
    Object.keys(props).forEach((k) => props[k] === undefined && delete props[k]);
    await notion("POST", "/pages", {
      parent: { database_id: DB_ID },
      cover: { type: "external", external: { url: img } },
      properties: props,
    });
    await sleep(350);
  }
  console.log("Seed done");
}

const mode = process.argv[2] || "pull";
(mode === "seed" ? seed() : pull()).catch((e) => {
  console.error(e.message);
  process.exit(1);
});
