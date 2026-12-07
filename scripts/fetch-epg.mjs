#!/usr/bin/env node
/**
 * TV-Kurator Live Data Pipeline
 * Fetches:
 *  1. German Free-TV + Sky Bundesliga + DAZN XMLTV EPG (free-epg.de with epgshare01 fallback)
 *  2. 1. Bundesliga & UEFA Champions League 14-day fixtures (OpenLigaDB) + Amazon Prime Tuesday Topspiel mapping
 *  3. Netflix Top 10 Germany Films & Series (Official Netflix Tudum TSV)
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "data");
const DAYS_DIR = path.join(DATA_DIR, "days");

fs.mkdirSync(DAYS_DIR, { recursive: true });

const TIMEZONE = "Europe/Berlin";

const CHANNELS = [
  // Free-TV Hauptsender
  { id: "ard", name: "Das Erste", short: "ARD", group: "freetv", color: "#1d4ed8", xmlIds: ["DasErste.de", "Das.Erste.de"], mediathek: "https://www.ardmediathek.de/live", defaultFav: true },
  { id: "zdf", name: "ZDF", short: "ZDF", group: "freetv", color: "#ea580c", xmlIds: ["ZDF.de"], mediathek: "https://www.zdf.de/live-tv", defaultFav: true },
  { id: "rtl", name: "RTL", short: "RTL", group: "freetv", color: "#dc2626", xmlIds: ["RTL.de"], mediathek: "https://plus.rtl.de/", defaultFav: true },
  { id: "sat1", name: "SAT.1", short: "SAT.1", group: "freetv", color: "#2563eb", xmlIds: ["SAT1.de", "SAT.1.de"], mediathek: "https://www.joyn.de/play/live-tv", defaultFav: true },
  { id: "pro7", name: "ProSieben", short: "Pro7", group: "freetv", color: "#e11d48", xmlIds: ["ProSieben.de"], mediathek: "https://www.joyn.de/play/live-tv", defaultFav: true },
  { id: "vox", name: "VOX", short: "VOX", group: "freetv", color: "#be123c", xmlIds: ["VOX.de"], mediathek: "https://plus.rtl.de/", defaultFav: true },
  { id: "kabeleins", name: "Kabel Eins", short: "K1", group: "freetv", color: "#f97316", xmlIds: ["KabelEins.de", "kabel.eins.de"], mediathek: "https://www.joyn.de/play/live-tv", defaultFav: false },
  { id: "rtl2", name: "RTLZWEI", short: "RTL2", group: "freetv", color: "#7c3aed", xmlIds: ["RTLZWEI.de"], mediathek: "https://plus.rtl.de/", defaultFav: false },
  { id: "arte", name: "ARTE", short: "ARTE", group: "freetv", color: "#f59e0b", xmlIds: ["ARTE.de"], mediathek: "https://www.arte.tv/de/live/", defaultFav: true },
  { id: "3sat", name: "3sat", short: "3sat", group: "freetv", color: "#b91c1c", xmlIds: ["3sat.de"], mediathek: "https://www.3sat.de/programm", defaultFav: true },
  // Free-TV Extra & Sport
  { id: "zdfneo", name: "ZDFneo", short: "neo", group: "freetv_extra", color: "#10b981", xmlIds: ["ZDFneo.de"], mediathek: "https://www.zdf.de/live-tv", defaultFav: true },
  { id: "one", name: "ONE", short: "ONE", group: "freetv_extra", color: "#6366f1", xmlIds: ["ONE.de"], mediathek: "https://www.ardmediathek.de/live", defaultFav: false },
  { id: "nitro", name: "NITRO", short: "NITRO", group: "freetv_extra", color: "#0284c7", xmlIds: ["NITRO.de"], mediathek: "https://plus.rtl.de/", defaultFav: false },
  { id: "pro7maxx", name: "ProSieben MAXX", short: "MAXX", group: "freetv_extra", color: "#9333ea", xmlIds: ["ProSiebenMAXX.de", "ProSieben.MAXX.de"], mediathek: "https://www.joyn.de/play/live-tv", defaultFav: false },
  { id: "dmax", name: "DMAX", short: "DMAX", group: "freetv_extra", color: "#ca8a04", xmlIds: ["DMAX.de"], mediathek: "https://dmax.de/", defaultFav: false },
  { id: "sport1", name: "SPORT1", short: "S1", group: "freetv_extra", color: "#eab308", xmlIds: ["SPORT1.de"], mediathek: "https://tv.sport1.de/", defaultFav: false },
  { id: "eurosport1", name: "Eurosport 1", short: "ESP1", group: "freetv_extra", color: "#1e40af", xmlIds: ["Eurosport1.de", "Eurosport.1.de"], mediathek: "https://www.eurosport.de/", defaultFav: false },
  { id: "wdr", name: "WDR", short: "WDR", group: "freetv_extra", color: "#0369a1", xmlIds: ["WDR.de"], mediathek: "https://www.ardmediathek.de/wdr", defaultFav: false },
  { id: "ndr", name: "NDR", short: "NDR", group: "freetv_extra", color: "#0c4a6e", xmlIds: ["NDR.de"], mediathek: "https://www.ardmediathek.de/ndr", defaultFav: false },
  { id: "br", name: "BR", short: "BR", group: "freetv_extra", color: "#0284c7", xmlIds: ["BR.de"], mediathek: "https://www.ardmediathek.de/br", defaultFav: false },
  { id: "ntv", name: "n-tv", short: "n-tv", group: "freetv_extra", color: "#dc2626", xmlIds: ["n-tv.de"], mediathek: "https://www.n-tv.de/mediathek/livestream/", defaultFav: false },
  // Fußball & Pay-TV
  { id: "sky-bl", name: "Sky Sport Bundesliga", short: "SKY BL", group: "football", color: "#0072ce", xmlIds: ["SkySportBundesliga.de", "Sky.Sport.Bundesliga.de"], mediathek: "https://www.skysport.de/", defaultFav: true },
  { id: "sky-bl1", name: "Sky Sport Bundesliga 1", short: "SKY 1", group: "football", color: "#0369a1", xmlIds: ["SkySportBundesliga1.de"], mediathek: "https://www.skysport.de/", defaultFav: false },
  { id: "sky-top", name: "Sky Sport Top Event", short: "SKY TOP", group: "football", color: "#1d4ed8", xmlIds: ["SkySportTopEvent.de"], mediathek: "https://www.skysport.de/", defaultFav: false },
  { id: "dazn1", name: "DAZN 1 (CL & BL)", short: "DAZN 1", group: "football", color: "#facc15", xmlIds: ["DAZN1.de", "DAZN.de"], mediathek: "https://www.dazn.com/de-DE/home", defaultFav: true },
  { id: "dazn2", name: "DAZN 2 (CL & BL)", short: "DAZN 2", group: "football", color: "#eab308", xmlIds: ["DAZN2.de"], mediathek: "https://www.dazn.com/de-DE/home", defaultFav: false },
  { id: "prime-football", name: "Amazon Prime (Fußball)", short: "PRIME ⚽", group: "football", color: "#00a8e1", xmlIds: [], mediathek: "https://www.amazon.de/gp/video/sports", defaultFav: true }
];

const XML_ID_TO_CHANNEL = new Map();
for (const ch of CHANNELS) {
  for (const xid of ch.xmlIds) XML_ID_TO_CHANNEL.set(xid, ch);
}

function formatBerlinDate(date) {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const y = parts.find((p) => p.type === "year").value;
  const m = parts.find((p) => p.type === "month").value;
  const d = parts.find((p) => p.type === "day").value;
  return `${y}-${m}-${d}`;
}

function formatBerlinTime(date) {
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(date);
}

function decodeXmlEntities(str = "") {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

function parseXmltvDate(raw) {
  // Format: 20261207201500 +0100
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\s*([+-]\d{2})(\d{2})?/.exec(raw.trim());
  if (!m) return null;
  const [, Y, M, D, h, min, s, tzH, tzM = "00"] = m;
  return new Date(`${Y}-${M}-${D}T${h}:${min}:${s}${tzH}:${tzM}`);
}

function classifyGenre(title, desc, rawCat) {
  const hay = `${title} ${desc} ${rawCat}`.toLowerCase();
  if (/bundesliga|champions league|fußball|fussball|dfb-pokal|europa league|uefa|premier league|sky90|doppelpass|sportschau|sportstudio/.test(hay)) return "Fußball";
  if (/sport|formel 1|tennis|biathlon|ski|boxen|nfl|nba|handball|olympia|darts|motorsport|snooker|radsport/.test(hay)) return "Sport";
  if (/tatort|polizeiruf|krimi|kommissar|mord|ermittler|wilsberg|barnaby|soko|der alte|ein fall für zwei|aktenzeichen|c\.s\.i|navy cis|ncis|criminal/.test(hay)) return "Krimi";
  if (/spielfilm|film|thriller|action|komödie|drama|sci-fi|science-fiction|fantasy|western|blockbuster|movie|kino/.test(rawCat.toLowerCase()) || /\b(spielfilm|thriller|komödie|actionfilm|liebesfilm|familienfilm|kriminalfilm)\b/.test(hay)) return "Spielfilm";
  if (/doku|dokumentation|reportage|terra x|weltspiegel|geschichte|natur|wissen|galileo|abenteuer leben|geo|expedition|arte journal/.test(hay)) return "Doku";
  if (/tagesschau|heute journal|heute-journal|tagesthemen|nachrichten|aktuell|rtl aktuell|newstime|maybrit illner|maischberger|miosga|hart aber fair|markus lanz/.test(hay)) return "News & Talk";
  if (/show|quiz|wer wird millionär|the voice|dsds|lets dance|let's dance|joko|klaas|schlag den|kitchen impossible|grill den|bachelor|comedy|kabarett|heute-show|magazin royale/.test(hay)) return "Show";
  if (/serie|staffel|folge|sitcom|the big bang|simpsons|two and a half|gute zeiten|sturm der liebe|rote rosen|in aller freundschaft/.test(hay)) return "Serie";
  return rawCat ? rawCat.slice(0, 22) : "Programm";
}

async function fetchXmltv() {
  const sources = [
    { name: "free-epg.de", url: "https://www.free-epg.de/api/epg/de.xml.gz" },
    { name: "epgshare01", url: "https://epgshare01.online/epgshare01/epg_ripper_DE1.xml.gz" }
  ];
  for (const src of sources) {
    try {
      console.log(`→ Lade XMLTV von ${src.name}...`);
      const res = await fetch(src.url, { signal: AbortSignal.timeout(25000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const xml = (buf[0] === 0x1f && buf[1] === 0x8b)
        ? zlib.gunzipSync(buf).toString("utf8")
        : buf.toString("utf8");
      if (xml.includes("<programme")) {
        console.log(`  ✓ ${src.name} geladen (${(xml.length / 1024 / 1024).toFixed(1)} MB XML)`);
        return { sourceName: src.name, xml };
      }
    } catch (err) {
      console.warn(`  ! Fehler bei ${src.name}: ${err.message}`);
    }
  }
  throw new Error("Keine XMLTV-Quelle erreichbar.");
}

function parseProgrammes(xml, validDateSet) {
  const byDay = new Map();
  for (const d of validDateSet) byDay.set(d, []);

  const progRegex = /<programme\s+([^>]+)>([\s\S]*?)<\/programme>/g;
  let match;
  let total = 0;

  while ((match = progRegex.exec(xml)) !== null) {
    const attrs = match[1];
    const body = match[2];

    const chMatch = /channel="([^"]+)"/.exec(attrs);
    if (!chMatch) continue;
    const ch = XML_ID_TO_CHANNEL.get(chMatch[1]);
    if (!ch) continue;

    const startMatch = /start="([^"]+)"/.exec(attrs);
    const stopMatch = /stop="([^"]+)"/.exec(attrs);
    if (!startMatch || !stopMatch) continue;

    const startDate = parseXmltvDate(startMatch[1]);
    const stopDate = parseXmltvDate(stopMatch[1]);
    if (!startDate || !stopDate || stopDate <= startDate) continue;

    const dayKey = formatBerlinDate(startDate);
    if (!byDay.has(dayKey)) continue;

    const titleRaw = /<title[^>]*>([\s\S]*?)<\/title>/.exec(body)?.[1] || "";
    const subTitleRaw = /<sub-title[^>]*>([\s\S]*?)<\/sub-title>/.exec(body)?.[1] || "";
    const descRaw = /<desc[^>]*>([\s\S]*?)<\/desc>/.exec(body)?.[1] || "";
    const catRaw = /<category[^>]*>([\s\S]*?)<\/category>/.exec(body)?.[1] || "";
    const yearRaw = /<date>(\d{4})<\/date>/.exec(body)?.[1] || "";

    const title = decodeXmlEntities(titleRaw);
    if (!title) continue;

    const subtitle = decodeXmlEntities(subTitleRaw);
    const desc = decodeXmlEntities(descRaw);
    const rawCat = decodeXmlEntities(catRaw);
    const genre = classifyGenre(title, desc, rawCat);

    const startTime = formatBerlinTime(startDate);
    const endTime = formatBerlinTime(stopDate);
    const durationMin = Math.round((stopDate - startDate) / 60000);
    const [hh, mm] = startTime.split(":").map(Number);
    const startMins = hh * 60 + mm;
    const isPrimeTime = startMins >= 20 * 60 && startMins <= 20 * 60 + 35;

    byDay.get(dayKey).push({
      id: `${ch.id}_${startDate.getTime()}`,
      channelId: ch.id,
      channelName: ch.name,
      channelShort: ch.short,
      channelColor: ch.color,
      group: ch.group,
      title,
      subtitle: subtitle || undefined,
      desc: desc.slice(0, 420),
      genre,
      year: yearRaw || undefined,
      start: startDate.toISOString(),
      stop: stopDate.toISOString(),
      startTime,
      endTime,
      durationMin,
      isPrimeTime,
      mediathek: ch.mediathek
    });
    total++;
  }

  console.log(`  ✓ ${total} TV-Sendungen über die Zielsender extrahiert.`);
  return byDay;
}

const GERMAN_CLUBS_RX = /bayern|dortmund|leverkusen|leipzig|stuttgart|frankfurt|freiburg|union berlin|hoffenheim|wolfsburg|mainz|augsburg|werder|bremen|gladbach|köln|schalke|hamburger|st\. pauli|heidenheim|bochum/i;

async function fetchFootball(validDateSet) {
  const now = new Date();
  const season = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  const leagues = [
    { key: "bl1", name: "1. Bundesliga", comp: "Bundesliga" },
    { key: "ucl", name: "UEFA Champions League", comp: "Champions League" }
  ];

  const allMatches = [];

  for (const lg of leagues) {
    try {
      const url = `https://api.openligadb.de/getmatchdata/${lg.key}/${season}`;
      console.log(`→ Lade OpenLigaDB ${lg.name} (${season}/${season + 1})...`);
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data)) continue;

      const filtered = data.filter((m) => {
        if (!m.matchDateTimeUTC) return false;
        const dt = new Date(m.matchDateTimeUTC);
        return validDateSet.has(formatBerlinDate(dt));
      });

      // For UCL Tuesday matches: pick the single Amazon Prime Video top match per Tuesday
      const primeMatchIds = new Set();
      if (lg.key === "ucl") {
        const byTuesday = new Map();
        for (const m of filtered) {
          const dt = new Date(m.matchDateTimeUTC);
          const berlinWeekday = new Intl.DateTimeFormat("en-US", { timeZone: TIMEZONE, weekday: "short" }).format(dt);
          if (berlinWeekday === "Tue") {
            const dk = formatBerlinDate(dt);
            if (!byTuesday.has(dk)) byTuesday.set(dk, []);
            byTuesday.get(dk).push(m);
          }
        }
        for (const [, tueMatches] of byTuesday.entries()) {
          // Prioritize 21:00 match with a German club (esp. Bayern / BVB / Leverkusen / Leipzig)
          const scored = tueMatches.map((m) => {
            const names = `${m.team1?.teamName || ""} ${m.team2?.teamName || ""}`;
            const startTime = formatBerlinTime(new Date(m.matchDateTimeUTC));
            let score = 0;
            if (/bayern/i.test(names)) score += 100;
            else if (/dortmund|leverkusen|leipzig|stuttgart|frankfurt/i.test(names)) score += 80;
            else if (GERMAN_CLUBS_RX.test(names)) score += 60;
            if (/real madrid|barcelona|manchester city|liverpool|arsenal|paris|inter|juventus/i.test(names)) score += 25;
            if (startTime >= "20:45") score += 15;
            return { m, score };
          }).sort((a, b) => b.score - a.score);
          if (scored[0]) primeMatchIds.add(scored[0].m.matchID);
        }
      }

      for (const m of filtered) {
        const dt = new Date(m.matchDateTimeUTC);
        const stopDt = new Date(dt.getTime() + 120 * 60000);
        const dayKey = formatBerlinDate(dt);
        const startTime = formatBerlinTime(dt);
        const endTime = formatBerlinTime(stopDt);
        const weekday = new Intl.DateTimeFormat("en-US", { timeZone: TIMEZONE, weekday: "short" }).format(dt);

        let broadcaster = "Sky Sport Bundesliga";
        let broadcasterId = "sky-bl";
        let broadcasterColor = "#0072ce";
        let streamUrl = "https://www.skysport.de/";
        let badgeNote = "Live bei Sky";

        if (lg.key === "bl1") {
          if (weekday === "Sun") {
            broadcaster = "DAZN (Bundesliga)";
            broadcasterId = "dazn1";
            broadcasterColor = "#facc15";
            streamUrl = "https://www.dazn.com/de-DE/home";
            badgeNote = "Sonntagsspiel • DAZN";
          } else {
            broadcaster = "Sky Sport Bundesliga";
            broadcasterId = "sky-bl";
            broadcasterColor = "#0072ce";
            streamUrl = "https://www.skysport.de/";
            badgeNote = weekday === "Sat" && startTime === "18:30"
              ? "Topspiel der Woche • Sky"
              : weekday === "Fri"
              ? "Flutlicht-Freitag • Sky"
              : "Live • Sky Bundesliga";
          }
        } else if (lg.key === "ucl") {
          if (primeMatchIds.has(m.matchID)) {
            broadcaster = "Amazon Prime Video";
            broadcasterId = "prime-football";
            broadcasterColor = "#00a8e1";
            streamUrl = "https://www.amazon.de/gp/video/sports";
            badgeNote = "Dienstags-Topspiel • Exklusiv bei Prime";
          } else {
            broadcaster = "DAZN (Champions League)";
            broadcasterId = "dazn1";
            broadcasterColor = "#facc15";
            streamUrl = "https://www.dazn.com/de-DE/home";
            badgeNote = "Live • DAZN Champions League";
          }
        }

        const team1 = m.team1?.teamName || "Team 1";
        const team2 = m.team2?.teamName || "Team 2";
        const finalRes = m.matchResults?.find((r) => r.resultTypeID === 2) || m.matchResults?.[0];
        const score = m.matchIsFinished && finalRes
          ? `${finalRes.pointsTeam1}:${finalRes.pointsTeam2}`
          : null;

        allMatches.push({
          id: `fb_${lg.key}_${m.matchID}`,
          competition: lg.comp,
          leagueKey: lg.key,
          matchday: m.group?.groupName || "",
          date: dayKey,
          start: dt.toISOString(),
          stop: stopDt.toISOString(),
          startTime,
          endTime,
          team1,
          team2,
          team1Icon: m.team1?.teamIconUrl || "",
          team2Icon: m.team2?.teamIconUrl || "",
          isGermanClub: GERMAN_CLUBS_RX.test(`${team1} ${team2}`),
          broadcaster,
          broadcasterId,
          broadcasterColor,
          badgeNote,
          streamUrl,
          isPrimeExclusive: broadcasterId === "prime-football",
          score
        });
      }
      console.log(`  ✓ ${filtered.length} Spiele für ${lg.name} im 15-Tage-Fenster gefunden.`);
    } catch (err) {
      console.warn(`  ! OpenLigaDB Fehler (${lg.key}): ${err.message}`);
    }
  }

  allMatches.sort((a, b) => a.start.localeCompare(b.start));
  return allMatches;
}

async function fetchNetflixGermany() {
  try {
    console.log("→ Lade Netflix Top 10 Deutschland (Tudum TSV)...");
    const res = await fetch("https://www.netflix.com/tudum/top10/data/all-weeks-countries.tsv", {
      signal: AbortSignal.timeout(45000)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const lines = text.split(/\r?\n/);

    // Columns: country_name, country_iso2, week, category, weekly_rank, show_title, season_title, cumulative_weeks_in_top_10
    let latestWeek = "";
    const deRows = [];
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line.startsWith("Germany\t")) continue;
      const cols = line.split("\t");
      if (cols.length < 8) continue;
      const week = cols[2];
      if (!latestWeek || week > latestWeek) latestWeek = week;
      deRows.push({
        week,
        category: cols[3],
        rank: Number(cols[4]),
        title: cols[5],
        season: cols[6] === "N/A" ? "" : cols[6],
        weeksInTop10: Number(cols[7]) || 1
      });
    }

    const latestRows = deRows.filter((r) => r.week === latestWeek);
    const films = latestRows
      .filter((r) => /film/i.test(r.category))
      .sort((a, b) => a.rank - b.rank)
      .map((r) => ({
        id: `nf_film_${r.rank}`,
        type: "Film",
        rank: r.rank,
        title: r.title,
        subtitle: r.weeksInTop10 === 1 ? "Neu in den Top 10" : `${r.weeksInTop10} Wochen in den Top 10`,
        weeksInTop10: r.weeksInTop10,
        url: `https://www.netflix.com/search?q=${encodeURIComponent(r.title)}`
      }));

    const series = latestRows
      .filter((r) => /tv/i.test(r.category))
      .sort((a, b) => a.rank - b.rank)
      .map((r) => ({
        id: `nf_tv_${r.rank}`,
        type: "Serie",
        rank: r.rank,
        title: r.title,
        subtitle: r.season || (r.weeksInTop10 === 1 ? "Neu in den Top 10" : `${r.weeksInTop10} Wochen in den Top 10`),
        weeksInTop10: r.weeksInTop10,
        url: `https://www.netflix.com/search?q=${encodeURIComponent(r.title)}`
      }));

    console.log(`  ✓ Netflix DE Stand ${latestWeek}: ${films.length} Filme, ${series.length} Serien.`);
    return { week: latestWeek, films, series };
  } catch (err) {
    console.warn(`  ! Netflix Fehler: ${err.message}`);
    return { week: "", films: [], series: [] };
  }
}

async function main() {
  const now = new Date();
  const dates = [];
  for (let i = 0; i <= 14; i++) {
    const d = new Date(now.getTime() + i * 86400000);
    dates.push(formatBerlinDate(d));
  }
  const validDateSet = new Set(dates);

  const [{ sourceName, xml }, football, netflix] = await Promise.all([
    fetchXmltv(),
    fetchFootball(validDateSet),
    fetchNetflixGermany()
  ]);

  const byDay = parseProgrammes(xml, validDateSet);

  // Inject Amazon Prime Video football & OpenLigaDB matches into day files so 15-day search & radar always find them
  for (const m of football) {
    const dayList = byDay.get(m.date);
    if (!dayList) continue;
    const isPrime = m.broadcasterId === "prime-football";
    dayList.push({
      id: m.id,
      channelId: m.broadcasterId,
      channelName: m.broadcaster,
      channelShort: isPrime ? "PRIME ⚽" : m.broadcasterId === "sky-bl" ? "SKY BL" : "DAZN",
      channelColor: m.broadcasterColor,
      group: "football",
      title: `${m.team1} – ${m.team2}`,
      subtitle: `${m.competition}${m.matchday ? ` • ${m.matchday}` : ""}`,
      desc: `${m.badgeNote}. Live-Übertragung: ${m.team1} gegen ${m.team2} (${m.competition}).`,
      genre: "Fußball",
      start: m.start,
      stop: m.stop,
      startTime: m.startTime,
      endTime: m.endTime,
      durationMin: 120,
      isPrimeTime: m.startTime >= "20:00" && m.startTime <= "21:15",
      mediathek: m.streamUrl,
      isFootballMatch: true,
      competition: m.competition,
      team1Icon: m.team1Icon,
      team2Icon: m.team2Icon
    });
  }

  // Clean old day files
  for (const f of fs.readdirSync(DAYS_DIR)) {
    if (f.endsWith(".json") && !validDateSet.has(f.replace(".json", ""))) {
      fs.unlinkSync(path.join(DAYS_DIR, f));
    }
  }

  const daySummaries = [];
  for (const dayKey of dates) {
    const items = byDay.get(dayKey) || [];
    items.sort((a, b) => a.start.localeCompare(b.start));
    const footballCount = football.filter((m) => m.date === dayKey).length;
    const tvCount = items.filter((p) => !p.isFootballMatch).length;

    fs.writeFileSync(
      path.join(DAYS_DIR, `${dayKey}.json`),
      JSON.stringify({ date: dayKey, tvCount, footballCount, programmes: items })
    );
    daySummaries.push({ date: dayKey, tvCount, footballCount, totalCount: items.length });
  }

  fs.writeFileSync(path.join(DATA_DIR, "football.json"), JSON.stringify({ updatedAt: now.toISOString(), matches: football }, null, 2));
  fs.writeFileSync(path.join(DATA_DIR, "netflix.json"), JSON.stringify({ updatedAt: now.toISOString(), ...netflix }, null, 2));

  const meta = {
    updatedAt: now.toISOString(),
    epgSource: sourceName,
    dates: daySummaries,
    channels: CHANNELS.map(({ xmlIds, ...rest }) => rest),
    stats: {
      totalDays: dates.length,
      tvDaysWithData: daySummaries.filter((d) => d.tvCount > 0).length,
      footballMatches: football.length,
      netflixTitles: netflix.films.length + netflix.series.length
    }
  };
  fs.writeFileSync(path.join(DATA_DIR, "meta.json"), JSON.stringify(meta, null, 2));

  console.log("\n✅ Daten-Pipeline erfolgreich abgeschlossen!");
  console.log(`   Tage: ${dates[0]} bis ${dates[dates.length - 1]} (${meta.stats.tvDaysWithData} Tage Free-TV EPG, ${football.length} Fußball-Spiele, ${meta.stats.netflixTitles} Netflix Top-10 Titel)`);
}

main().catch((err) => {
  console.error("❌ Pipeline fehlgeschlagen:", err);
  process.exit(1);
});
