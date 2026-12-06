#!/usr/bin/env node
/**
 * data/wga-catalog.json -> data/wga-catalog.js (window.__WGA_CATALOG__)
 * Werke mit "hidden": true (Notion: Website = aus) bleiben im JSON, fehlen aber auf der Website.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const jsonPath = path.join(root, "data/wga-catalog.json");
const jsPath = path.join(root, "data/wga-catalog.js");
const catalog = JSON.parse(fs.readFileSync(jsonPath, "utf8"));

const hiddenImages = new Set();
let hidden = 0;
for (const section of catalog.sections || []) {
  section.works = (section.works || []).filter((w) => {
    if (!w || !w.hidden) return true;
    (w.images || []).forEach((src) => hiddenImages.add(src));
    hidden++;
    return false;
  });
}
if (Array.isArray(catalog.heroSlides)) {
  catalog.heroSlides = catalog.heroSlides.filter((s) => !hiddenImages.has(s.src));
}

fs.writeFileSync(jsPath, `window.__WGA_CATALOG__=${JSON.stringify(catalog, null, 2)}\n;\n`);
console.log(`Wrote ${jsPath} (${(fs.statSync(jsPath).size / 1024).toFixed(1)} KB, ${hidden} ausgeblendet)`);
