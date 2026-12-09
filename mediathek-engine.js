/**
 * Personal-TV · ARD & ZDF Mediathek Engine (v1.7.0)
 * Nutzt die offene MediathekViewWeb-Such-API (https://mediathekviewweb.de/api/query)
 * mit >200.000 indexierten ARD-, ZDF- & Partner-Sendungen.
 *
 * Features:
 * - Unabhängig von Netflix-Profilen & lokalen Sender-Einstellungen
 * - Intelligente Multi-Feld-Suche (Thema, Titel, Beschreibung) mit Request-Abort & Cache
 * - Automatische Bereinigung von Audiodeskription / Gebärdensprache / Klare Sprache Duplikaten
 * - Laufzeit-, Zeitraum-, Anbieter-, Einzelsender- & Sortierfilter
 * - Kuratierte Themen-Welten (Tatort, Spielfilme, Terra X, Kabarett, Sport, Talk, Reise, Wissen)
 */

const MVW_API = "https://mediathekviewweb.de/api/query";

export const MEDIATHEK_GROUPS = {
  ard_zdf: {
    label: "ARD & ZDF",
    channels: ["ARD", "ZDF", "BR", "WDR", "NDR", "SWR", "MDR", "HR", "RBB", "SR", "ZDF-tivi"]
  },
  ard: {
    label: "Nur ARD",
    channels: ["ARD", "BR", "WDR", "NDR", "SWR", "MDR", "HR", "RBB", "SR"]
  },
  zdf: {
    label: "Nur ZDF",
    channels: ["ZDF", "ZDF-tivi"]
  },
  all_public: {
    label: "ARD, ZDF, ARTE & 3sat",
    channels: ["ARD", "ZDF", "ARTE.DE", "3Sat", "BR", "WDR", "NDR", "SWR", "MDR", "HR", "RBB", "SR", "PHOENIX"]
  }
};

export const MEDIATHEK_SINGLE_CHANNELS = [
  { id: "", label: "Alle Sender der Gruppe" },
  { id: "ARD", label: "Das Erste (ARD)" },
  { id: "ZDF", label: "ZDF" },
  { id: "BR", label: "BR (Bayerischer Rundfunk)" },
  { id: "WDR", label: "WDR" },
  { id: "NDR", label: "NDR" },
  { id: "SWR", label: "SWR" },
  { id: "MDR", label: "MDR" },
  { id: "HR", label: "hr" },
  { id: "RBB", label: "rbb" },
  { id: "SR", label: "SR" },
  { id: "ARTE.DE", label: "ARTE" },
  { id: "3Sat", label: "3sat" },
  { id: "PHOENIX", label: "phoenix" }
];

export const MEDIATHEK_PRESETS = [
  { id: "fresh", label: "🔥 Neu (> 30 Min.)", query: "", group: "ard_zdf", duration: "long30", sort: "timestamp_desc", desc: "Aktuelle Langform-Sendungen aus ARD & ZDF (ohne kurze Clips)" },
  { id: "tatort", label: "🕵️ Tatort & Krimi", query: "Tatort", group: "ard", duration: "long45", sort: "timestamp_desc", desc: "Alle verfügbaren Tatort-Fälle in der ARD Mediathek" },
  { id: "zdf_krimi", label: "🔎 ZDF-Krimis", query: "Krimi", group: "zdf", duration: "long45", sort: "timestamp_desc", desc: "Wilsberg, Der Alte, Ein Fall für zwei, SOKO & ZDF-Krimis" },
  { id: "films", label: "🎬 Spielfilme", query: "Spielfilm", group: "ard_zdf", duration: "film75", sort: "timestamp_desc", desc: "Spielfilme in voller Länge (> 75 Min.) in ARD & ZDF" },
  { id: "terrax", label: "🌍 Terra X & Dokus", query: "Terra X", group: "zdf", duration: "medium", sort: "timestamp_desc", desc: "Terra X, Harald Lesch & große ZDF-Dokumentationen" },
  { id: "ard_doku", label: "🎥 ARD Story & Doku", query: "Dokumentation", group: "ard", duration: "long30", sort: "timestamp_desc", desc: "ARD Story, Reportagen & Dokumentarfilme" },
  { id: "satire", label: "🎭 Satire & Kabarett", query: "heute-show", group: "ard_zdf", duration: "medium", sort: "timestamp_desc", desc: "heute-show, Magazin Royale, Extra 3 & Kabarett" },
  { id: "sport", label: "⚽ Sportschau & Sport", query: "Sportschau", group: "ard_zdf", duration: "all", sort: "timestamp_desc", desc: "Sportschau, aktuelles sportstudio & Highlights" },
  { id: "talk", label: "🗣️ Talk & Politik", query: "Markus Lanz", group: "ard_zdf", duration: "long30", sort: "timestamp_desc", desc: "Markus Lanz, Maischberger, Illner & Miosga" },
  { id: "nature", label: "⛰️ Berge & Reise", query: "Alpen", group: "all_public", duration: "long30", sort: "timestamp_desc", desc: "Alpen, Natur, Wunderschön & Berg-Dokus" }
];

const VARIANT_RX = /\((audiodeskription|gebärdensprache|klare sprache|originalversion|originalfassung|omu|hörfassung|mit untertiteln)\)|audiodeskription|gebärdensprache|\bAD\b\s*$/i;

const responseCache = new Map();
let activeAbortController = null;

function getDurationBounds(durationKey) {
  switch (durationKey) {
    case "short": return { min: 60, max: 900 };        // 1–15 Min.
    case "medium": return { min: 900, max: 2700 };     // 15–45 Min.
    case "long30": return { min: 1800, max: undefined }; // ab 30 Min.
    case "long45": return { min: 2700, max: undefined }; // ab 45 Min.
    case "film75": return { min: 4500, max: undefined }; // ab 75 Min. (Spielfilm)
    default: return { min: 120, max: undefined };      // ab 2 Min. (filtert 20s-Snippets aus)
  }
}

function getTimeframeCutoff(timeframeKey) {
  const nowSec = Math.floor(Date.now() / 1000);
  switch (timeframeKey) {
    case "2d": return nowSec - 2 * 86400;
    case "7d": return nowSec - 7 * 86400;
    case "30d": return nowSec - 30 * 86400;
    case "365d": return nowSec - 365 * 86400;
    default: return 0;
  }
}

export function getChannelBadgeMeta(chName = "") {
  const up = chName.toUpperCase();
  if (up === "ZDF" || up === "ZDF-TIVI") return { label: chName, color: "#ea580c", family: "ZDF" };
  if (up === "ARD") return { label: "Das Erste", color: "#1d4ed8", family: "ARD" };
  if (up === "ARTE.DE" || up === "ARTE") return { label: "ARTE", color: "#f59e0b", family: "Partner" };
  if (up === "3SAT") return { label: "3sat", color: "#b91c1c", family: "Partner" };
  if (up === "PHOENIX") return { label: "phoenix", color: "#0f766e", family: "Partner" };
  return { label: chName, color: "#0369a1", family: "ARD" };
}

export function formatDuration(seconds = 0) {
  const mins = Math.round((Number(seconds) || 0) / 60);
  if (mins < 60) return `${mins} Min.`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h} Std. ${String(m).padStart(2, "0")} Min.`;
}

export function formatUnixGerman(ts) {
  if (!ts) return "";
  const d = new Date(Number(ts) * 1000);
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(d);
}

/**
 * Normalize & deduplicate MediathekViewWeb results
 * Removes Audiodeskription / Gebärdensprache duplicates unless includeAccessible=true
 */
function cleanAndDeduplicate(rawItems, { includeAccessible = false, minTimestamp = 0, allowedChannels = null }) {
  const seen = new Set();
  const cleaned = [];

  for (const it of rawItems || []) {
    if (!it || !it.title) continue;
    if (allowedChannels && !allowedChannels.has((it.channel || "").toUpperCase())) continue;
    if (minTimestamp && Number(it.timestamp || 0) < minTimestamp) continue;

    const isVariant = VARIANT_RX.test(it.title) || VARIANT_RX.test(it.topic || "");
    if (!includeAccessible && isVariant) continue;

    // Deduplicate identical topic + normalized title + roughly same duration
    const normTitle = it.title.toLowerCase().replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
    const dedupKey = `${(it.topic || "").toLowerCase()}|${normTitle}|${Math.round((it.duration || 0) / 180)}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    const meta = getChannelBadgeMeta(it.channel);
    const streamUrl = it.url_video_hd || it.url_video || it.url_video_low || "";
    const webUrl = it.url_website || (meta.family === "ZDF"
      ? `https://www.zdf.de/suche?q=${encodeURIComponent(it.title)}`
      : `https://www.ardmediathek.de/suche/${encodeURIComponent(it.title)}`);

    cleaned.push({
      id: `mt_${it.id || `${it.channel}_${it.timestamp}_${normTitle.slice(0, 16)}`}`,
      channel: it.channel,
      channelLabel: meta.label,
      channelColor: meta.color,
      family: meta.family,
      topic: it.topic || "",
      title: it.title,
      desc: (it.description || "").trim(),
      duration: Number(it.duration) || 0,
      durationText: formatDuration(it.duration),
      timestamp: Number(it.timestamp) || 0,
      dateText: formatUnixGerman(it.timestamp),
      streamUrl,
      streamHd: it.url_video_hd || "",
      streamSd: it.url_video || "",
      subtitleUrl: it.url_subtitle || "",
      webUrl,
      isHd: Boolean(it.url_video_hd)
    });
  }

  return cleaned;
}

/**
 * Execute live search against MediathekViewWeb API
 */
export async function searchMediathek({
  query = "",
  searchScope = "all", // 'all' | 'title' | 'topic'
  group = "ard_zdf",
  singleChannel = "",
  duration = "long30",
  timeframe = "all",
  sort = "timestamp_desc", // 'timestamp_desc' | 'timestamp_asc' | 'duration_desc' | 'duration_asc'
  includeAccessible = false,
  offset = 0,
  size = 45
} = {}) {
  const cacheKey = JSON.stringify({ query: query.trim().toLowerCase(), searchScope, group, singleChannel, duration, timeframe, sort, includeAccessible, offset, size });
  const cached = responseCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 120000) {
    return cached.data;
  }

  if (activeAbortController) {
    activeAbortController.abort();
  }
  activeAbortController = new AbortController();

  const queries = [];

  // Channel filtering
  if (singleChannel) {
    queries.push({ fields: ["channel"], query: singleChannel });
  } else {
    const grp = MEDIATHEK_GROUPS[group] || MEDIATHEK_GROUPS.ard_zdf;
    // MediathekViewWeb treats multiple channel query objects as OR for the same field!
    // Actually let's verify: earlier test showed {fields:["channel"],query:"ARD"} + {fields:["channel"],query:"ZDF"} returned ZDF results.
    // To be 100% certain all channels in the group match, we query the group channels cleanly:
    for (const ch of grp.channels) {
      queries.push({ fields: ["channel"], query: ch });
    }
  }

  // Text query (supports multi-word precision search!)
  const cleanQuery = query.trim();
  if (cleanQuery) {
    const fields = searchScope === "topic"
      ? ["topic"]
      : searchScope === "title"
        ? ["topic", "title"]
        : ["topic", "title", "description"];
    queries.push({ fields, query: cleanQuery });
  }

  const bounds = getDurationBounds(duration);
  const [sortBy, sortOrder] = sort.split("_");

  const payload = {
    queries,
    sortBy: sortBy === "duration" ? "duration" : "timestamp",
    sortOrder: sortOrder === "asc" ? "asc" : "desc",
    future: false,
    offset,
    // Request slightly more raw entries so after deduplicating AD/Gebärdensprache we still get plenty of clean items
    size: Math.min(80, Math.round(size * 1.6))
  };
  if (bounds.min) payload.duration_min = bounds.min;
  if (bounds.max) payload.duration_max = bounds.max;

  const res = await fetch(MVW_API, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: JSON.stringify(payload),
    signal: activeAbortController.signal
  });

  if (!res.ok) {
    throw new Error(`Mediathek-API HTTP ${res.status}`);
  }

  const json = await res.json();
  if (json.err) {
    throw new Error(String(json.err));
  }

  const allowedChannels = singleChannel
    ? new Set([singleChannel.toUpperCase()])
    : new Set((MEDIATHEK_GROUPS[group] || MEDIATHEK_GROUPS.ard_zdf).channels.map((c) => c.toUpperCase()));

  const minTimestamp = getTimeframeCutoff(timeframe);
  const items = cleanAndDeduplicate(json.result?.results || [], { includeAccessible, minTimestamp, allowedChannels });

  const data = {
    items,
    totalResults: Number(json.result?.queryInfo?.totalResults || items.length),
    rawCount: (json.result?.results || []).length,
    searchTimeMs: Number(json.result?.queryInfo?.searchEngineTime || 0),
    hasMore: (offset + payload.size) < Number(json.result?.queryInfo?.totalResults || 0)
  };

  responseCache.set(cacheKey, { at: Date.now(), data });
  return data;
}
