/**
 * Personal-TV · ARD & ZDF Mediathek Engine (v1.7.1)
 * Nutzt die offene MediathekViewWeb-Such-API (https://mediathekviewweb.de/api/query)
 * mit >200.000 indexierten ARD-, ZDF- & Partner-Sendungen.
 *
 * Features:
 * - 100 % unabhängig von Netflix-Profilen & lokalen Sender-Einstellungen
 * - Vollständige ARD- & ZDF-Senderfamilien inkl. ZDFneo, ZDFinfo, ONE, ARD-alpha & KiKA
 * - Multi-Reihen Themen-Welten (echte OR-Abfragen für Krimis, Satire, Talk, Dokus, Sport, Reise)
 * - Intelligente Multi-Feld-Suche (Thema, Titel, Beschreibung) mit Request-Abort & Cache
 * - Kombinierbare Zeitraum- & Sortierfilter (inkl. „Letzte 7 Tage + Längste zuerst“)
 * - Automatische Bereinigung von Audiodeskription / Gebärdensprache / Klare Sprache Duplikaten
 */

const MVW_API = "https://mediathekviewweb.de/api/query";

export const MEDIATHEK_GROUPS = {
  ard_zdf: {
    label: "ARD & ZDF",
    channels: ["ARD", "ZDF", "ZDFneo", "ZDFinfo", "ONE", "ARD-alpha", "tagesschau24", "BR", "WDR", "NDR", "SWR", "MDR", "HR", "RBB", "SR", "Radio Bremen TV", "RBTV", "rbtv", "ZDF-tivi", "Funk.net"]
  },
  ard: {
    label: "Nur ARD",
    channels: ["ARD", "ONE", "ARD-alpha", "tagesschau24", "BR", "WDR", "NDR", "SWR", "MDR", "HR", "RBB", "SR", "Radio Bremen TV", "RBTV", "rbtv"]
  },
  zdf: {
    label: "Nur ZDF",
    channels: ["ZDF", "ZDFneo", "ZDFinfo", "ZDF-tivi"]
  },
  all_public: {
    label: "Alle (ARD, ZDF, ARTE, 3sat, ORF)",
    channels: ["ARD", "ZDF", "ZDFneo", "ZDFinfo", "ONE", "ARD-alpha", "tagesschau24", "ARTE.DE", "3Sat", "BR", "WDR", "NDR", "SWR", "MDR", "HR", "RBB", "SR", "Radio Bremen TV", "RBTV", "rbtv", "PHOENIX", "KiKA", "ORF", "SRF", "Funk.net"]
  }
};

export const MEDIATHEK_SINGLE_CHANNELS = [
  { id: "", label: "Alle Sender der Gruppe" },
  { id: "ARD", label: "Das Erste (ARD)" },
  { id: "ZDF", label: "ZDF" },
  { id: "ZDFneo", label: "ZDFneo" },
  { id: "ZDFinfo", label: "ZDFinfo" },
  { id: "ONE", label: "ONE (ARD)" },
  { id: "ARD-alpha", label: "ARD-alpha" },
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
  { id: "PHOENIX", label: "phoenix" },
  { id: "KiKA", label: "KiKA" }
];

export const MEDIATHEK_PRESETS = [
  {
    id: "tatort",
    label: "🕵️ Tatort & Polizeiruf",
    query: "",
    topics: ["Tatort", "Polizeiruf 110"],
    group: "ard",
    duration: "long45",
    sort: "timestamp_desc",
    desc: "Alle verfügbaren Tatort- und Polizeiruf-110-Fälle in der ARD Mediathek"
  },
  {
    id: "zdf_krimi",
    label: "🔎 ZDF-Krimis",
    query: "",
    topics: ["Wilsberg", "Der Alte", "Ein Fall für zwei", "Nord Nord Mord", "Stralsund", "SOKO", "Friesland", "München Mord"],
    group: "zdf",
    duration: "long45",
    sort: "timestamp_desc",
    desc: "Wilsberg, Der Alte, Ein Fall für zwei, Nord Nord Mord, Stralsund, SOKO, Friesland & München Mord"
  },
  {
    id: "films",
    label: "🎬 Spielfilme",
    query: "Spielfilm",
    topics: null,
    group: "ard_zdf",
    duration: "film75",
    sort: "timestamp_desc",
    desc: "Spielfilme in voller Länge (> 75 Min.) in ARD & ZDF"
  },
  {
    id: "kultur",
    label: "🎨 Kultur",
    query: "",
    topics: ["ttt", "aspekte", "Kulturzeit", "Capriccio", "Westart", "Kulturjournal", "rbb Kultur", "Kultur und Pop"],
    group: "all_public",
    duration: "all",
    sort: "timestamp_desc",
    desc: "ttt, aspekte, Kulturzeit, Capriccio, Westart, Kulturjournal & ARTE Kultur"
  },
  {
    id: "klassik",
    label: "🎻 Klassik",
    query: "",
    topics: ["BR Klassik", "ARD Klassik", "Sinfonie", "Philharmoniker", "Kammermusik", "ARTE Concert - Klassik", "Oper"],
    topicFields: ["topic", "title"],
    group: "all_public",
    duration: "medium",
    sort: "timestamp_desc",
    desc: "Sinfoniekonzerte, Philharmoniker, Oper, Kammermusik, BR Klassik & NDR Elbphilharmonie"
  },
  {
    id: "konzerte",
    label: "🎶 Konzerte",
    query: "",
    topics: ["Konzert", "ARTE Concert", "Rockpalast", "Live-Konzert", "Festival"],
    topicFields: ["topic", "title"],
    group: "all_public",
    duration: "medium",
    sort: "timestamp_desc",
    desc: "Live-Konzerte, ARTE Concert, Rockpalast, Festivals & Bühnen-Performances"
  },
  {
    id: "terrax",
    label: "🌍 Terra X & ZDF-Dokus",
    query: "",
    topics: ["Terra X", "ZDFzeit", "37 Grad", "ZDFinfo"],
    group: "zdf",
    duration: "medium",
    sort: "timestamp_desc",
    desc: "Terra X, Harald Lesch, ZDFzeit, 37 Grad & ZDFinfo-Dokumentationen"
  },
  {
    id: "ard_doku",
    label: "🎥 ARD Story & Doku",
    query: "",
    topics: ["ARD Story", "Erlebnis Erde", "WDR Doku", "NDR Story", "Dokumentarfilm"],
    group: "ard",
    duration: "long30",
    sort: "timestamp_desc",
    desc: "ARD Story, Erlebnis Erde, WDR/NDR-Dokus & Dokumentarfilme"
  },
  {
    id: "satire",
    label: "🎭 Satire & Kabarett",
    query: "",
    topics: ["heute-show", "ZDF Magazin Royale", "extra 3", "Die Anstalt", "Nuhr im Ersten"],
    group: "ard_zdf",
    duration: "medium",
    sort: "timestamp_desc",
    desc: "heute-show, ZDF Magazin Royale, extra 3, Die Anstalt & Nuhr im Ersten"
  },
  {
    id: "sport",
    label: "⚽ Sportschau & Sport",
    query: "",
    topics: ["Sportschau", "aktuelles sportstudio", "sportstudio"],
    group: "ard_zdf",
    duration: "all",
    sort: "timestamp_desc",
    desc: "Sportschau, aktuelles sportstudio & Highlights"
  },
  {
    id: "talk",
    label: "🗣️ Talk & Politik",
    query: "",
    topics: ["Markus Lanz", "maischberger", "maybrit illner", "Caren Miosga", "hart aber fair"],
    group: "ard_zdf",
    duration: "long30",
    sort: "timestamp_desc",
    desc: "Markus Lanz, maischberger, maybrit illner, Caren Miosga & hart aber fair"
  },
  {
    id: "nature",
    label: "⛰️ Berge & Reise",
    query: "",
    topics: ["Wunderschön", "Bergauf-Bergab", "Alpen", "mareTV"],
    group: "all_public",
    duration: "long30",
    sort: "timestamp_desc",
    desc: "Wunderschön, Bergauf-Bergab, mareTV & Alpen-Dokus"
  }
];

export const MEDIATHEK_EXTRA_PRESETS = [
  {
    id: "history",
    label: "📜 Geschichte",
    query: "",
    topics: ["Terra X History", "ZDF-History", "Geschichte im Ersten", "Der Osten - Entdecke wo du lebst", "Zeitreise"],
    topicFields: ["topic", "title"],
    group: "all_public",
    duration: "medium",
    sort: "timestamp_desc",
    desc: "Terra X History, ZDF-History, Geschichte im Ersten & Zeitgeschehen"
  },
  {
    id: "science",
    label: "🔬 Wissen & Technik",
    query: "",
    topics: ["Quarks", "nano", "Leschs Kosmos", "Scobel", "Planet Wissen", "Wissen"],
    topicFields: ["topic", "title"],
    group: "all_public",
    duration: "all",
    sort: "timestamp_desc",
    desc: "Quarks, nano, Leschs Kosmos, Scobel & Planet Wissen"
  },
  {
    id: "cooking",
    label: "🍳 Kochen & Genuss",
    query: "",
    topics: ["Die Küchenschlacht", "Besseresser", "Land & Lecker", "Kochen", "Kulinarik"],
    topicFields: ["topic", "title"],
    group: "ard_zdf",
    duration: "all",
    sort: "timestamp_desc",
    desc: "Die Küchenschlacht, Besseresser, Land & Lecker & Kulinarik"
  },
  {
    id: "animals",
    label: "🌿 Natur & Tiere",
    query: "",
    topics: ["Erlebnis Erde", "Expeditionen ins Tierreich", "Abenteuer Erde", "Wildes Deutschland", "Tier"],
    topicFields: ["topic", "title"],
    group: "all_public",
    duration: "medium",
    sort: "timestamp_desc",
    desc: "Erlebnis Erde, Expeditionen ins Tierreich & Tierdokumentationen"
  },
  {
    id: "truecrime",
    label: "⚖️ True Crime & Justiz",
    query: "",
    topics: ["Aktenzeichen XY", "True Crime", "Kripo live", "Verbrechen"],
    topicFields: ["topic", "title"],
    group: "ard_zdf",
    duration: "all",
    sort: "timestamp_desc",
    desc: "Aktenzeichen XY, True Crime, Kripo live & Justiz-Dokus"
  },
  {
    id: "news_mag",
    label: "📰 Nachrichten & Magazine",
    query: "",
    topics: ["tagesschau", "Tagesthemen", "heute journal", "Monitor", "Frontal", "Panorama", "Kontraste"],
    group: "ard_zdf",
    duration: "all",
    sort: "timestamp_desc",
    desc: "tagesschau, Tagesthemen, heute journal, Monitor, Frontal & Panorama"
  },
  {
    id: "economy",
    label: "💶 Wirtschaft & Verbraucher",
    query: "",
    topics: ["WISO", "Plusminus", "Marktcheck", "Markt", "Börse"],
    group: "ard_zdf",
    duration: "all",
    sort: "timestamp_desc",
    desc: "WISO, Plusminus, Marktcheck & Verbrauchermagazine"
  },
  {
    id: "health",
    label: "🩺 Gesundheit & Medizin",
    query: "",
    topics: ["Visite", "Hauptsache gesund", "Doc Esser", "Abenteuer Diagnose", "Gesundheit"],
    topicFields: ["topic", "title"],
    group: "ard_zdf",
    duration: "all",
    sort: "timestamp_desc",
    desc: "Visite, Hauptsache gesund, Doc Esser & Abenteuer Diagnose"
  },
  {
    id: "quiz",
    label: "🧩 Quiz & Show",
    query: "",
    topics: ["Wer weiß denn sowas", "Gefragt - Gejagt", "Bares für Rares", "Quizduell"],
    group: "ard_zdf",
    duration: "all",
    sort: "timestamp_desc",
    desc: "Wer weiß denn sowas, Gefragt - Gejagt, Bares für Rares & Quizduell"
  },
  {
    id: "opera",
    label: "🎭 Oper & Theater",
    query: "",
    topics: ["Oper", "Ballett", "Theater", "Bühnen-Performance"],
    topicFields: ["topic", "title"],
    group: "all_public",
    duration: "medium",
    sort: "timestamp_desc",
    desc: "Opern, Ballett, Theateraufführungen & Bühnenkunst"
  },
  {
    id: "trains",
    label: "🚂 Eisenbahn & Handwerk",
    query: "",
    topics: ["Eisenbahn-Romantik", "Handwerkskunst", "Wie geht das"],
    group: "ard_zdf",
    duration: "all",
    sort: "timestamp_desc",
    desc: "Eisenbahn-Romantik, Handwerkskunst & Technik-Reportagen"
  },
  {
    id: "series",
    label: "📺 Serien & Miniserien",
    query: "Miniserie",
    topics: null,
    group: "ard_zdf",
    duration: "medium",
    sort: "timestamp_desc",
    desc: "ARD & ZDF Serien-Highlights und Miniserien"
  }
];

export const MEDIATHEK_ALL_CATALOG_PRESETS = [...MEDIATHEK_PRESETS, ...MEDIATHEK_EXTRA_PRESETS];

const VARIANT_RX = /\((audiodeskription|gebärdensprache|klare sprache|originalversion|originalfassung|omu|hörfassung|mit untertiteln)\)|audiodeskription|gebärdensprache|\bAD\b\s*$/i;

const responseCache = new Map();
let activeAbortController = null;

function getDurationBounds(durationKey, hasTextQuery = false) {
  switch (durationKey) {
    case "short": return { min: 60, max: 900 };          // 1–15 Min.
    case "medium": return { min: 900, max: 2700 };       // 15–45 Min.
    case "long30": return { min: 1800, max: undefined }; // ab 30 Min.
    case "long45": return { min: 2700, max: undefined }; // ab 45 Min.
    case "film75": return { min: 4500, max: undefined }; // ab 75 Min. (Spielfilm)
    default: return { min: hasTextQuery ? undefined : 60, max: undefined }; // Bei Textsuche KEIN verstecktes Minimum!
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
  if (up === "ZDFNEO") return { label: "ZDFneo", color: "#c2410c", family: "ZDF" };
  if (up === "ZDFINFO") return { label: "ZDFinfo", color: "#9a3412", family: "ZDF" };
  if (up === "ARD") return { label: "Das Erste", color: "#1d4ed8", family: "ARD" };
  if (up === "ONE") return { label: "ONE", color: "#2563eb", family: "ARD" };
  if (up === "ARD-ALPHA") return { label: "ARD-alpha", color: "#1e40af", family: "ARD" };
  if (up === "ARTE.DE" || up === "ARTE") return { label: "ARTE", color: "#f59e0b", family: "Partner" };
  if (up === "3SAT") return { label: "3sat", color: "#b91c1c", family: "Partner" };
  if (up === "PHOENIX") return { label: "phoenix", color: "#0f766e", family: "Partner" };
  if (up === "KIKA") return { label: "KiKA", color: "#16a34a", family: "Partner" };
  if (up === "ORF") return { label: "ORF", color: "#dc2626", family: "Partner" };
  if (up === "SRF") return { label: "SRF", color: "#b91c1c", family: "Partner" };
  if (up === "TAGESSCHAU24") return { label: "tagesschau24", color: "#1e3a8a", family: "ARD" };
  if (up === "RADIO BREMEN TV" || up === "RBTV") return { label: "Radio Bremen", color: "#0369a1", family: "ARD" };
  if (up === "FUNK.NET") return { label: "funk", color: "#7c3aed", family: "Partner" };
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
function cleanAndDeduplicate(rawItems, { includeAccessible = false, minTimestamp = 0, maxTimestamp = 0, allowedChannels = null }) {
  const seen = new Set();
  const cleaned = [];

  for (const it of rawItems || []) {
    if (!it || !it.title) continue;
    if (allowedChannels && !allowedChannels.has((it.channel || "").toUpperCase())) continue;
    const ts = Number(it.timestamp || 0);
    if (minTimestamp && ts < minTimestamp) continue;
    if (maxTimestamp && ts > maxTimestamp) continue;

    const isVariant = VARIANT_RX.test(it.title) || VARIANT_RX.test(it.topic || "");
    if (!includeAccessible && isVariant) continue;

    // Deduplicate identical topic + normalized title + roughly same duration
    const normTitle = it.title.toLowerCase().replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
    const dedupKey = `${(it.topic || "").toLowerCase()}|${normTitle}|${Math.round((it.duration || 0) / 180)}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    const meta = getChannelBadgeMeta(it.channel);
    const streamHd = it.url_video_hd || "";
    const streamSd = it.url_video || it.url_video_low || "";
    const streamUrl = streamHd || streamSd || "";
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
      streamHd,
      streamSd,
      subtitleUrl: it.url_subtitle || "",
      webUrl,
      isHd: Boolean(streamHd)
    });
  }

  return cleaned;
}

function sortItemsClientSide(items, sort) {
  const arr = items.slice();
  switch (sort) {
    case "timestamp_asc": return arr.sort((a, b) => a.timestamp - b.timestamp);
    case "duration_desc": return arr.sort((a, b) => b.duration - a.duration);
    case "duration_asc": return arr.sort((a, b) => a.duration - b.duration);
    default: return arr.sort((a, b) => b.timestamp - a.timestamp);
  }
}

/**
 * Execute live search against MediathekViewWeb API
 */
export async function searchMediathek({
  query = "",
  topics = null,       // Optional array of topic strings for multi-series OR presets
  topicFields = null,  // Optional fields array for topic presets (default: ["topic"])
  searchScope = "all", // 'all' | 'title' | 'topic'
  group = "ard_zdf",
  singleChannel = "",
  duration = "all",
  timeframe = "all",
  sort = "timestamp_desc", // 'timestamp_desc' | 'timestamp_asc' | 'duration_desc' | 'duration_asc'
  includeAccessible = false,
  offset = 0,
  size = 45
} = {}) {
  const cleanQuery = query.trim();
  const topicList = Array.isArray(topics) && topics.length && !cleanQuery ? topics : null;
  const effectiveTopicFields = Array.isArray(topicFields) && topicFields.length ? topicFields : ["topic"];

  const cacheKey = JSON.stringify({
    query: cleanQuery.toLowerCase(),
    topics: topicList,
    topicFields: effectiveTopicFields,
    searchScope,
    group,
    singleChannel,
    duration,
    timeframe,
    sort,
    includeAccessible,
    offset,
    size
  });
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
    for (const ch of grp.channels) {
      queries.push({ fields: ["channel"], query: ch });
    }
  }

  // Multi-topic OR preset vs. user text query
  if (topicList) {
    for (const t of topicList) {
      queries.push({ fields: effectiveTopicFields, query: t });
    }
  } else if (cleanQuery) {
    const fields = searchScope === "topic"
      ? ["topic"]
      : searchScope === "title"
        ? ["topic", "title"]
        : ["topic", "title", "description"];
    queries.push({ fields, query: cleanQuery });
  }

  const bounds = getDurationBounds(duration, Boolean(cleanQuery));
  const [sortBy, sortOrder] = sort.split("_");
  const minTimestamp = getTimeframeCutoff(timeframe);

  // If a timeframe is active AND the user chose a non-newest sort (e.g. longest first or oldest first),
  // fetch the newest batch first so we get items inside the timeframe, then sort client-side!
  const needsClientTimeframeSort = Boolean(minTimestamp) && sort !== "timestamp_desc";

  const payload = {
    queries,
    sortBy: needsClientTimeframeSort ? "timestamp" : (sortBy === "duration" ? "duration" : "timestamp"),
    sortOrder: needsClientTimeframeSort ? "desc" : (sortOrder === "asc" ? "asc" : "desc"),
    // future: true ist entscheidend, damit auch „Vorab in der Mediathek“-Folgen (Online-First) gefunden werden!
    future: true,
    offset: needsClientTimeframeSort ? 0 : offset,
    size: needsClientTimeframeSort ? 150 : Math.min(80, Math.round(size * 1.6))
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

  const rawResults = json.result?.results || [];
  // Echte Vorab-Folgen liegen max. ~30 Tage in der Zukunft; kaputte Platzhalter wie 01.01.2030 beim Stöbern ausblenden!
  const maxTimestamp = !cleanQuery && !topicList ? Math.floor(Date.now() / 1000) + 30 * 86400 : 0;
  let items = cleanAndDeduplicate(rawResults, { includeAccessible, minTimestamp, maxTimestamp, allowedChannels });
  if (needsClientTimeframeSort) {
    items = sortItemsClientSide(items, sort);
  }

  const apiTotal = Number(json.result?.queryInfo?.totalResults || items.length);
  const reachedTimeframeEnd = Boolean(minTimestamp) && rawResults.length > 0 && Number(rawResults[rawResults.length - 1]?.timestamp || 0) < minTimestamp;

  const data = {
    items,
    totalResults: minTimestamp ? items.length : apiTotal,
    rawCount: rawResults.length,
    searchTimeMs: Number(json.result?.queryInfo?.searchEngineTime || 0),
    hasMore: needsClientTimeframeSort || reachedTimeframeEnd ? false : (offset + payload.size) < apiTotal
  };

  responseCache.set(cacheKey, { at: Date.now(), data });
  return data;
}
