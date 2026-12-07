#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const requiredFiles = [
  "index.html",
  "styles.css",
  "app.js",
  "sw.js",
  "manifest.json",
  "version.json",
  "icon.svg",
  "data/meta.json",
  "data/football.json",
  "data/netflix.json"
];

let failed = false;
for (const rel of requiredFiles) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) {
    console.error(`❌ Fehlt: ${rel}`);
    failed = true;
  }
}

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const ver = JSON.parse(fs.readFileSync(path.join(ROOT, "version.json"), "utf8"));
const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

if (pkg.version !== ver.version) {
  console.error(`❌ Version-Mismatch: package.json (${pkg.version}) != version.json (${ver.version})`);
  failed = true;
}
if (!sw.includes(`personal-tv-v${ver.version}`)) {
  console.error(`❌ Service Worker CACHE_NAME enthält nicht personal-tv-v${ver.version}`);
  failed = true;
}
if (!html.includes(`v${ver.version}`)) {
  console.error(`❌ index.html zeigt nicht v${ver.version}`);
  failed = true;
}

const meta = JSON.parse(fs.readFileSync(path.join(ROOT, "data/meta.json"), "utf8"));
if (!meta.dates || meta.dates.length < 15) {
  console.error(`❌ meta.json hat weniger als 15 Tage (${meta.dates?.length || 0})`);
  failed = true;
}

if (failed) process.exit(1);
console.log(`✅ Build-Verifikation bestanden! Personal-TV v${ver.version} (${meta.stats.tvDaysWithData} Tage Free-TV, ${meta.stats.footballMatches} Fußballspiele, ${meta.stats.netflixTitles} Netflix-Titel)`);
