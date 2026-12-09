import {
  parseNetflixCsv,
  normalizeNetflixHistory,
  generateRecommendations,
  getDemoNetflixHistory
} from "./netflix-engine.js?v=1.5.3";
import {
  buildAppsScriptSnippet,
  loadSyncConfig,
  saveSyncConfig,
  getLocalSyncTs,
  setLocalSyncTs,
  isSyncConfigured,
  maskSyncKey,
  generateSyncSecret,
  buildPairingLink,
  consumePairingLinkFromUrl,
  pullCloudState,
  pushCloudState
} from "./cloud-sync.js?v=1.3.5";

import {
  MEDIATHEK_GROUPS,
  MEDIATHEK_SINGLE_CHANNELS,
  MEDIATHEK_PRESETS,
  MEDIATHEK_ALL_CATALOG_PRESETS,
  searchMediathek
} from "./mediathek-engine.js?v=1.7.8";

const APP_VERSION = "1.7.8";
const STORAGE_KEYS = {
  theme: "tvk_theme",
  watchlist: "tvk_watchlist_v1",
  radar: "tvk_radar_v1",
  favorites: "tvk_favorites_v1",
  enabledChannels: "tvk_enabled_channels_v1",
  channelOrder: "tvk_channel_order_v1",
  viewMode: "tvk_viewmode_v1",
  footballViewMode: "tvk_fb_viewmode_v1",
  mediathekViewMode: "tvk_mt_viewmode_v1",
  mediathekRecent: "tvk_mt_recent_v1",
  mediathekPresets: "tvk_mt_presets_v1",
  netflixProfiles: "tvk_nf_profiles_v1",
  netflixActiveProfile: "tvk_nf_active_profile_v1",
  deviceName: "tvk_device_name_v1",
  lockedProfile: "tvk_locked_nf_profile_v1"
};

const DEFAULT_RADAR = ["Tatort", "Bayern", "Champions League", "Doku", "Krimi", "Thriller"];
const TIME_OPTIONS = [
  "06:00", "08:00", "10:00", "12:00", "14:00", "16:00",
  "17:00", "18:00", "19:00", "20:00", "20:15", "21:00",
  "22:00", "23:00", "00:00"
];
const GENRE_OPTIONS = ["Spielfilm", "Krimi", "Serie", "Doku", "Show", "News & Talk", "Sport", "Fußball"];

const state = {
  meta: null,
  football: [],
  netflix: { week: "", films: [], series: [] },
  daysCache: new Map(),
  allDaysLoaded: false,
  selectedDate: "",
  activeView: "tv",
  searchQuery: "",
  // TV filters: time + multi-select genres + multi-select channels
  tvTimeMode: "now", // 'all' | 'now' | 'primetime' | 'from'
  tvFromTime: "",    // e.g. '18:00', '22:00'
  tvGenres: [],      // [] = alle Rubriken, otherwise multi-select array
  tvChannels: [],    // [] = alle aktiven Sender, otherwise multi-select array
  tvChannelFilterOpen: false,
  tvViewMode: localStorage.getItem(STORAGE_KEYS.viewMode) === "list" ? "list" : "cards", // 'cards' | 'list'
  footballFilter: "all",
  footballViewMode: localStorage.getItem(STORAGE_KEYS.footballViewMode) === "list" ? "list" : "cards",
  mediathek: {
    query: "",
    searchScope: "all",
    group: "ard_zdf",
    singleChannel: "",
    duration: "all",
    timeframe: "all",
    sort: "timestamp_desc",
    activePreset: "",
    viewMode: localStorage.getItem(STORAGE_KEYS.mediathekViewMode) === "list" ? "list" : "cards",
    filtersOpen: false,
    managePresetsOpen: false,
    managePoolOpen: false,
    presetConfig: loadJson(STORAGE_KEYS.mediathekPresets, null),
    items: [],
    totalResults: 0,
    searchTimeMs: 0,
    hasMore: false,
    offset: 0,
    loading: false,
    error: "",
    loadedOnce: false,
    recentQueries: loadJson(STORAGE_KEYS.mediathekRecent, [])
  },
  netflixFilter: "all",
  netflixSubTab: "foryou", // 'foryou' | 'watching' | 'seen' | 'top10'
  netflixTypeFilter: "all", // 'all' | 'Film' | 'Serie'
  netflixTop10FilmsDesc: false,
  netflixTop10SeriesDesc: false,
  netflixRefreshOpen: false,
  netflixHistoryQuery: "",
  netflixProfiles: loadJson(STORAGE_KEYS.netflixProfiles, {
    Johannes: { name: "Johannes", history: [], importedAt: null }
  }),
  netflixActiveProfile: localStorage.getItem(STORAGE_KEYS.netflixActiveProfile) || "Johannes",
  watchlist: loadJson(STORAGE_KEYS.watchlist, []),
  radarTerms: loadJson(STORAGE_KEYS.radar, DEFAULT_RADAR),
  favoriteChannels: loadJson(STORAGE_KEYS.favorites, null),
  enabledChannels: loadJson(STORAGE_KEYS.enabledChannels, null),
  channelOrder: loadJson(STORAGE_KEYS.channelOrder, null)
};

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

// Nur Netflix-Profile (Verlauf/Weitersehen/Gesehen) werden über die Cloud gesynct.
// Sender, Favoriten, Radar, Merkliste & aktives Profil bleiben 100 % individuell pro Gerät!
const SYNCED_KEYS = new Set([
  STORAGE_KEYS.netflixProfiles
]);

let cloudSyncStatus = isSyncConfigured() ? "idle" : "local"; // 'local' | 'idle' | 'syncing' | 'synced' | 'error'
let cloudSyncBusy = false;
let cloudPushTimer = null;
let suppressCloudPush = false;

function saveJson(key, val) {
  localStorage.setItem(key, JSON.stringify(val));
  if (!suppressCloudPush && SYNCED_KEYS.has(key)) {
    const now = Date.now();
    setLocalSyncTs(now);
    scheduleCloudPush(now);
  }
}

function getSyncPayload() {
  return {
    netflixProfiles: state.netflixProfiles
  };
}

function getFullDeviceBackupPayload() {
  return {
    watchlist: state.watchlist,
    radarTerms: state.radarTerms,
    favoriteChannels: state.favoriteChannels,
    enabledChannels: state.enabledChannels,
    netflixProfiles: state.netflixProfiles,
    netflixActiveProfile: state.netflixActiveProfile
  };
}

function applySyncPayload(remote, ts, includeDeviceSettings = false) {
  if (!remote || typeof remote !== "object") return;
  suppressCloudPush = true;
  try {
    if (remote.netflixProfiles && typeof remote.netflixProfiles === "object") {
      for (const prof of Object.values(remote.netflixProfiles)) {
        if (prof && Array.isArray(prof.history)) {
          const res = normalizeNetflixHistory(prof.history);
          if (res.changed) prof.history = res.list;
        }
      }
      state.netflixProfiles = remote.netflixProfiles;
      localStorage.setItem(STORAGE_KEYS.netflixProfiles, JSON.stringify(state.netflixProfiles));
    }
    if (includeDeviceSettings) {
      if (Array.isArray(remote.watchlist)) {
        state.watchlist = remote.watchlist;
        localStorage.setItem(STORAGE_KEYS.watchlist, JSON.stringify(state.watchlist));
      }
      if (Array.isArray(remote.radarTerms)) {
        state.radarTerms = remote.radarTerms;
        localStorage.setItem(STORAGE_KEYS.radar, JSON.stringify(state.radarTerms));
      }
      if (Array.isArray(remote.favoriteChannels)) {
        state.favoriteChannels = remote.favoriteChannels;
        localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(state.favoriteChannels));
      }
      if (Array.isArray(remote.enabledChannels)) {
        state.enabledChannels = remote.enabledChannels;
        localStorage.setItem(STORAGE_KEYS.enabledChannels, JSON.stringify(state.enabledChannels));
      }
      if (remote.netflixActiveProfile && state.netflixProfiles[remote.netflixActiveProfile]) {
        state.netflixActiveProfile = remote.netflixActiveProfile;
        localStorage.setItem(STORAGE_KEYS.netflixActiveProfile, state.netflixActiveProfile);
      }
    }
    if (ts) setLocalSyncTs(ts);
  } finally {
    suppressCloudPush = false;
  }
  updateWatchlistCounters();
  renderDateStrip();
  renderActiveView();
}

function updateSyncUi() {
  const footerSync = document.getElementById("footer-sync-status");
  if (!footerSync) return;
  if (!isSyncConfigured()) {
    footerSync.textContent = "";
    return;
  }
  if (cloudSyncStatus === "syncing") footerSync.textContent = "☁️ Sync… •";
  else if (cloudSyncStatus === "error") footerSync.textContent = "☁️ Sync-Fehler •";
  else footerSync.textContent = "☁️ Synchron •";
}

function scheduleCloudPush(ts = Date.now()) {
  if (!isSyncConfigured()) return;
  clearTimeout(cloudPushTimer);
  cloudPushTimer = setTimeout(async () => {
    cloudSyncStatus = "syncing";
    updateSyncUi();
    try {
      const res = await pushCloudState(getSyncPayload(), ts);
      cloudSyncStatus = res && res.ok ? "synced" : "error";
    } catch {
      cloudSyncStatus = "error";
    }
    updateSyncUi();
  }, 750);
}

function countNetflixItems(profilesObj) {
  if (!profilesObj || typeof profilesObj !== "object") return 0;
  return Object.values(profilesObj).reduce((sum, p) => sum + ((p && Array.isArray(p.history)) ? p.history.length : 0), 0);
}

async function forcePullFromCloud() {
  if (!isSyncConfigured()) {
    showToast("Bitte zuerst Google Apps Script URL & Schlüssel eintragen.");
    return;
  }
  cloudSyncStatus = "syncing";
  updateSyncUi();
  try {
    const res = await pullCloudState();
    if (!res || !res.ok) {
      cloudSyncStatus = "error";
      updateSyncUi();
      showToast(`Cloud-Abruf fehlgeschlagen (${res?.error || res?.reason || "Netzwerk"})`);
      return;
    }
    const remoteProfiles = res.state?.netflixProfiles;
    const total = countNetflixItems(remoteProfiles);
    const profCount = remoteProfiles ? Object.keys(remoteProfiles).length : 0;
    if (remoteProfiles && profCount > 0) {
      applySyncPayload(res.state, Number(res.updatedAt || Date.now()));
      cloudSyncStatus = "synced";
      showToast(`⬇ Geladen: ${profCount} Profil${profCount > 1 ? "e" : ""} (${total} Titel) aus der Cloud!`);
    } else {
      cloudSyncStatus = "synced";
      showToast("In der Cloud liegen noch keine Netflix-Profile – bitte erst am Mac auf „⬆ In Cloud senden“ klicken.");
    }
  } catch (err) {
    cloudSyncStatus = "error";
    showToast(`Cloud-Abruf Fehler: ${err?.message || "Netzwerk"}`);
  }
  updateSyncUi();
}

async function forcePushToCloud() {
  if (!isSyncConfigured()) {
    showToast("Bitte zuerst Google Apps Script URL & Schlüssel eintragen.");
    return;
  }
  cloudSyncStatus = "syncing";
  updateSyncUi();
  try {
    const now = Date.now();
    const res = await pushCloudState(getSyncPayload(), now);
    if (res && res.ok) {
      cloudSyncStatus = "synced";
      const total = countNetflixItems(state.netflixProfiles);
      const profCount = Object.keys(state.netflixProfiles).length;
      showToast(`⬆ Gesichert: ${profCount} Profil${profCount > 1 ? "e" : ""} (${total} Titel) in Google Drive!`);
    } else {
      cloudSyncStatus = "error";
      showToast(`Upload fehlgeschlagen (${res?.error || res?.reason || "Netzwerk"})`);
    }
  } catch (err) {
    cloudSyncStatus = "error";
    showToast(`Upload Fehler: ${err?.message || "Netzwerk"}`);
  }
  updateSyncUi();
}

async function syncWithCloud(manual = false) {
  if (!isSyncConfigured()) {
    cloudSyncStatus = "local";
    updateSyncUi();
    if (manual) showToast("Bitte zuerst Google Apps Script URL & Schlüssel eintragen.");
    return;
  }
  if (cloudSyncBusy) return;
  cloudSyncBusy = true;
  cloudSyncStatus = "syncing";
  updateSyncUi();
  try {
    const res = await pullCloudState();
    if (!res || !res.ok) {
      cloudSyncStatus = "error";
      updateSyncUi();
      const errCode = res?.error || res?.reason || "Netzwerk";
      if (manual) {
        if (errCode === "unauthorized") {
          showToast("🔑 Sync-Schlüssel stimmt nicht überein – bitte Kopplungslink vom Mac erneut öffnen.");
        } else {
          showToast(`Cloud-Sync fehlgeschlagen (${errCode})`);
        }
      }
      return;
    }
    const cloudTs = Number(res.updatedAt || 0);
    const localTs = getLocalSyncTs();
    const cloudTotal = countNetflixItems(res.state?.netflixProfiles);
    const localTotal = countNetflixItems(state.netflixProfiles);
    const cloudProfCount = res.state?.netflixProfiles ? Object.keys(res.state.netflixProfiles).length : 0;
    const localProfCount = Object.keys(state.netflixProfiles).length;

    // Schutzregel: Ein leeres Gerät darf niemals eine gefüllte Cloud überschreiben!
    const shouldPull =
      (cloudTotal > 0 && localTotal === 0) ||
      (cloudProfCount > localProfCount && cloudTotal >= localTotal) ||
      (cloudTs > localTs && cloudTotal > 0);

    if (shouldPull && res.state) {
      applySyncPayload(res.state, cloudTs || Date.now());
      cloudSyncStatus = "synced";
      if (manual) showToast(`☁️ ${cloudProfCount} Profile (${cloudTotal} Titel) aus der Cloud geladen!`);
    } else if (localTotal > 0 && (localTs > cloudTs || cloudTotal === 0)) {
      const pushTs = localTs || Date.now();
      const pushRes = await pushCloudState(getSyncPayload(), pushTs);
      cloudSyncStatus = pushRes && pushRes.ok ? "synced" : "error";
      if (manual) showToast(pushRes?.ok ? `☁️ ${localProfCount} Profile (${localTotal} Titel) in die Cloud gesichert!` : "Cloud-Upload fehlgeschlagen.");
    } else {
      cloudSyncStatus = "synced";
      if (manual) showToast("☁️ Alle Profile sind aktuell!");
    }
  } catch (err) {
    cloudSyncStatus = "error";
    if (manual) showToast(`Cloud-Sync Fehler: ${err?.message || "URL/Bereitstellung prüfen"}`);
  } finally {
    cloudSyncBusy = false;
    updateSyncUi();
  }
}

function esc(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getBerlinDateOffset(offsetDays = 0) {
  const dt = new Date(Date.now() + offsetDays * 86400000);
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(dt);
  const y = parts.find((p) => p.type === "year").value;
  const m = parts.find((p) => p.type === "month").value;
  const d = parts.find((p) => p.type === "day").value;
  return `${y}-${m}-${d}`;
}

function formatDayLabel(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const wd = new Intl.DateTimeFormat("de-DE", { weekday: "short" }).format(dt).replace(".", "");
  const num = `${d}.${m}.`;
  if (dateStr === getBerlinDateOffset(0)) return { top: "Heute", num };
  if (dateStr === getBerlinDateOffset(1)) return { top: "Morgen", num };
  return { top: wd, num };
}

function formatGermanDate(isoStr = "") {
  if (!isoStr) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) {
    return `${isoStr.slice(8, 10)}.${isoStr.slice(5, 7)}.${isoStr.slice(0, 4)}`;
  }
  return isoStr;
}

function formatFullDate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat("de-DE", {
    weekday: "long",
    day: "numeric",
    month: "long"
  }).format(dt);
}

function timeToMinutes(hhmm) {
  const [h, m] = (hhmm || "00:00").split(":").map(Number);
  return h * 60 + m;
}

function getLiveStatus(startIso, stopIso) {
  const now = Date.now();
  const s = new Date(startIso).getTime();
  const e = new Date(stopIso).getTime();
  if (now >= s && now < e) {
    const pct = Math.max(2, Math.min(99, Math.round(((now - s) / (e - s)) * 100)));
    return { isLive: true, pct };
  }
  return { isLive: false, pct: 0 };
}

function getOrderedChannels() {
  if (!state.meta?.channels) return [];
  const byId = new Map(state.meta.channels.map((c) => [c.id, c]));
  const order = Array.isArray(state.channelOrder) && state.channelOrder.length
    ? state.channelOrder
    : state.meta.channels.map((c) => c.id);
  const result = [];
  const seen = new Set();
  for (const id of order) {
    if (byId.has(id) && !seen.has(id)) {
      seen.add(id);
      result.push(byId.get(id));
    }
  }
  for (const ch of state.meta.channels) {
    if (!seen.has(ch.id)) result.push(ch);
  }
  return result;
}

function getChannelOrderMap() {
  return new Map(getOrderedChannels().map((c, idx) => [c.id, idx]));
}

function getEnabledChannelSet() {
  return new Set(state.enabledChannels || []);
}

function isChannelEnabled(channelId) {
  if (!state.enabledChannels) return true;
  return state.enabledChannels.includes(channelId);
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), 2400);
}

// Theme
function initTheme() {
  const saved = localStorage.getItem(STORAGE_KEYS.theme) || "dark";
  document.documentElement.setAttribute("data-theme", saved);
  document.getElementById("theme-icon").textContent = saved === "dark" ? "☀" : "☾";
}

function toggleTheme() {
  const cur = document.documentElement.getAttribute("data-theme") || "dark";
  const next = cur === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem(STORAGE_KEYS.theme, next);
  document.getElementById("theme-icon").textContent = next === "dark" ? "☀" : "☾";
}

// Data Loading
async function loadDay(dateStr) {
  if (state.daysCache.has(dateStr)) return state.daysCache.get(dateStr);
  try {
    const res = await fetch(`./data/days/${dateStr}.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.daysCache.set(dateStr, data);
    return data;
  } catch {
    const empty = { date: dateStr, tvCount: 0, footballCount: 0, programmes: [] };
    state.daysCache.set(dateStr, empty);
    return empty;
  }
}

function getVisibleDates() {
  const todayStr = getBerlinDateOffset(0);
  const all = state.meta?.dates || [];
  const upcoming = all.filter((d) => d.date >= todayStr);
  return upcoming.length ? upcoming : all;
}

async function preloadAllDays() {
  if (state.allDaysLoaded || !state.meta) return;
  await Promise.all(getVisibleDates().map((d) => loadDay(d.date)));
  state.allDaysLoaded = true;
  renderDateStrip();
  if (state.activeView === "foryou" || state.searchQuery) renderActiveView();
}

async function initData() {
  const [metaRes, fbRes, nfRes] = await Promise.all([
    fetch(`./data/meta.json?t=${Date.now()}`, { cache: "no-cache" }),
    fetch(`./data/football.json?t=${Date.now()}`, { cache: "no-cache" }),
    fetch(`./data/netflix.json?t=${Date.now()}`, { cache: "no-cache" })
  ]);

  state.meta = await metaRes.json();
  const fbJson = await fbRes.json();
  state.football = fbJson.matches || [];
  state.netflix = await nfRes.json();

  const allChannelIds = state.meta.channels.map((c) => c.id);
  if (!state.enabledChannels) {
    state.enabledChannels = [...allChannelIds];
  } else {
    state.enabledChannels = state.enabledChannels.filter((id) => allChannelIds.includes(id));
  }

  if (!Array.isArray(state.channelOrder) || !state.channelOrder.length) {
    state.channelOrder = [...allChannelIds];
  } else {
    const valid = state.channelOrder.filter((id) => allChannelIds.includes(id));
    for (const id of allChannelIds) {
      if (!valid.includes(id)) valid.push(id);
    }
    state.channelOrder = valid;
  }

  if (!state.favoriteChannels) {
    state.favoriteChannels = state.meta.channels.filter((c) => c.defaultFav).map((c) => c.id);
  }

  const visibleDates = getVisibleDates();
  const todayBerlin = getBerlinDateOffset(0);
  const yesterdayBerlin = getBerlinDateOffset(-1);
  const hasToday = visibleDates.some((d) => d.date === todayBerlin);
  state.selectedDate = hasToday ? todayBerlin : (visibleDates[0]?.date || "");
  await Promise.all([
    loadDay(state.selectedDate),
    loadDay(yesterdayBerlin) // Für Sendungen, die vor Mitternacht begannen und nach 00:00 noch live laufen
  ]);

  // Update counters & freshness
  const updated = new Date(state.meta.updatedAt);
  const fmtUpd = new Intl.DateTimeFormat("de-DE", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
  }).format(updated);
  document.getElementById("data-freshness").textContent =
    `Heute + 14 Tage • Stand ${fmtUpd} Uhr`;
  document.getElementById("footer-meta").textContent =
    `Aktualisiert: ${fmtUpd} Uhr • ${state.meta.stats.tvDaysWithData} Tage Free-TV EPG • ${state.football.length} Spiele`;

  const todayBerlinStr = getBerlinDateOffset(0);
  const upcomingFootballCount = state.football.filter((m) => m.date >= todayBerlinStr).length;
  document.getElementById("nav-football-count").textContent = upcomingFootballCount;
  updateWatchlistCounters();

  // Einmalige automatische Bereinigung älterer ungruppierter Serien-Folgen in allen lokalen Profilen
  let migratedAny = false;
  for (const prof of Object.values(state.netflixProfiles || {})) {
    const res = normalizeNetflixHistory(prof.history || []);
    if (res.changed) {
      prof.history = res.list;
      migratedAny = true;
    }
  }
  if (migratedAny) {
    localStorage.setItem(STORAGE_KEYS.netflixProfiles, JSON.stringify(state.netflixProfiles));
  }

  document.getElementById("loading-state").classList.add("hidden");
  renderDateStrip();
  renderActiveView();

  preloadAllDays();
}

function updateWatchlistCounters() {
  const count = state.watchlist.length;
  document.getElementById("nav-watchlist-count").textContent = count;
  const mobBadge = document.getElementById("mob-watchlist-badge");
  mobBadge.textContent = count > 0 ? `(${count})` : "";
}

function isSaved(id) {
  return state.watchlist.some((w) => w.id === id);
}

function toggleWatchlist(item) {
  const idx = state.watchlist.findIndex((w) => w.id === item.id);
  if (idx >= 0) {
    state.watchlist.splice(idx, 1);
    showToast("Aus Merkliste entfernt");
  } else {
    state.watchlist.push(item);
    showToast("Zur Merkliste hinzugefügt");
  }
  saveJson(STORAGE_KEYS.watchlist, state.watchlist);
  updateWatchlistCounters();
  renderActiveView();
}

// ICS Calendar Export
function toIcsStamp(iso) {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function downloadIcs(items, filename = "personal-tv.ics") {
  const events = items
    .filter((it) => it.start && it.stop)
    .map((it) => [
      "BEGIN:VEVENT",
      `UID:${it.id}@personal-tv.app`,
      `DTSTAMP:${toIcsStamp(new Date().toISOString())}`,
      `DTSTART:${toIcsStamp(it.start)}`,
      `DTEND:${toIcsStamp(it.stop)}`,
      `SUMMARY:${(it.title || "").replace(/[,;]/g, " ")} (${it.channelName || "TV"})`,
      `DESCRIPTION:${(it.desc || it.subtitle || "").replace(/\r?\n/g, " ").slice(0, 300)}`,
      "END:VEVENT"
    ].join("\r\n"));

  if (!events.length) {
    showToast("Keine terminierten Sendungen für Kalender-Export.");
    return;
  }

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Personal-TV//14-Tage TV Guide//DE",
    "CALSCALE:GREGORIAN",
    ...events,
    "END:VCALENDAR"
  ].join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast(`Kalenderdatei (${events.length} Termin${events.length > 1 ? "e" : ""}) heruntergeladen`);
}

// Radar Matching across all loaded days (respecting enabled channels)
function matchesRadar(prog) {
  if (!state.radarTerms.length) return null;
  const hay = `${prog.title} ${prog.subtitle || ""} ${prog.desc || ""} ${prog.genre || ""} ${prog.channelName || ""}`.toLowerCase();
  for (const term of state.radarTerms) {
    if (term && hay.includes(term.toLowerCase())) return term;
  }
  return null;
}

function getAllRadarHits() {
  const hits = [];
  const seen = new Set();
  const enabled = getEnabledChannelSet();
  for (const d of getVisibleDates()) {
    const dayData = state.daysCache.get(d.date);
    if (!dayData) continue;
    for (const p of dayData.programmes) {
      if (!enabled.has(p.channelId)) continue;
      if (new Date(p.stop).getTime() < Date.now()) continue;
      const matched = matchesRadar(p);
      if (matched && !seen.has(p.id)) {
        seen.add(p.id);
        hits.push({ ...p, date: d.date, matchedTerm: matched });
      }
    }
  }
  return hits.sort((a, b) => a.start.localeCompare(b.start));
}

async function selectDateAndRender(dateStr) {
  state.selectedDate = dateStr;
  const todayStr = getBerlinDateOffset(0);
  if (state.selectedDate !== todayStr && state.tvTimeMode === "now") {
    state.tvTimeMode = "primetime";
  } else if (state.selectedDate === todayStr && state.tvTimeMode === "primetime") {
    state.tvTimeMode = "now";
  }
  await loadDay(state.selectedDate);
  renderDateStrip();
  renderActiveView();
}

function openCalendarModal() {
  const modal = document.getElementById("calendar-modal");
  const body = document.getElementById("calendar-modal-body");
  const visible = getVisibleDates();
  if (!visible.length || !modal || !body) return;

  const visibleMap = new Map(visible.map((d) => [d.date, d]));
  const todayStr = getBerlinDateOffset(0);
  const tomorrowStr = getBerlinDateOffset(1);
  const primeDates = new Set(state.football.filter((m) => m.isPrimeExclusive).map((m) => m.date));
  const radarDates = new Set();
  if (state.allDaysLoaded) {
    for (const hit of getAllRadarHits()) radarDates.add(hit.date);
  }

  // Find next Saturday in visible range for quick jump
  const weekendDate = visible.find((d) => {
    const [y, m, day] = d.date.split("-").map(Number);
    return new Date(y, m - 1, day).getDay() === 6;
  })?.date;

  // Group all calendar weeks covering first..last visible date by month
  const [sy, sm, sd] = visible[0].date.split("-").map(Number);
  const [ey, em, ed] = visible[visible.length - 1].date.split("-").map(Number);
  const startDt = new Date(sy, sm - 1, sd);
  const endDt = new Date(ey, em - 1, ed);

  // Build month blocks covering startDt..endDt
  const months = [];
  let curY = startDt.getFullYear();
  let curM = startDt.getMonth();
  while (curY < endDt.getFullYear() || (curY === endDt.getFullYear() && curM <= endDt.getMonth())) {
    const firstOfMonth = new Date(curY, curM, 1);
    const daysInMonth = new Date(curY, curM + 1, 0).getDate();
    const monthLabel = new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric" }).format(firstOfMonth);

    // Only show weeks that contain at least one visible date (keeps popup super crisp!)
    const monthDates = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${curY}-${String(curM + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      monthDates.push({ day, iso, dow: (new Date(curY, curM, day).getDay() + 6) % 7 }); // 0=Mo .. 6=So
    }
    const firstVisIdx = monthDates.findIndex((x) => visibleMap.has(x.iso));
    const lastVisIdx = monthDates.findLastIndex((x) => visibleMap.has(x.iso));
    if (firstVisIdx >= 0) {
      const startWeekIdx = Math.max(0, firstVisIdx - monthDates[firstVisIdx].dow);
      const endWeekIdx = Math.min(monthDates.length - 1, lastVisIdx + (6 - monthDates[lastVisIdx].dow));
      const slice = monthDates.slice(startWeekIdx, endWeekIdx + 1);
      const leadingBlanks = slice[0].dow;
      months.push({ monthLabel, slice, leadingBlanks });
    }
    curM++;
    if (curM > 11) { curM = 0; curY++; }
  }

  body.innerHTML = `
    <div class="cal-quick-row">
      <button type="button" class="pill-btn ${state.selectedDate === todayStr ? "active" : ""}" data-cal-pick="${todayStr}">Heute</button>
      ${visibleMap.has(tomorrowStr) ? `<button type="button" class="pill-btn ${state.selectedDate === tomorrowStr ? "active" : ""}" data-cal-pick="${tomorrowStr}">Morgen</button>` : ""}
      ${weekendDate ? `<button type="button" class="pill-btn ${state.selectedDate === weekendDate ? "active" : ""}" data-cal-pick="${weekendDate}">Wochenende</button>` : ""}
    </div>

    ${months.map((mo) => `
      <div class="cal-month-title">${esc(mo.monthLabel)}</div>
      <div class="cal-weekdays">
        <span>Mo</span><span>Di</span><span>Mi</span><span>Do</span><span>Fr</span><span>Sa</span><span>So</span>
      </div>
      <div class="cal-grid">
        ${Array.from({ length: mo.leadingBlanks }).map(() => `<span class="cal-cell-empty"></span>`).join("")}
        ${mo.slice.map((cell) => {
          const info = visibleMap.get(cell.iso);
          const isSel = cell.iso === state.selectedDate;
          const isToday = cell.iso === todayStr;
          const dots = info ? [
            info.footballCount > 0 ? `<span class="day-dot fb"></span>` : "",
            primeDates.has(cell.iso) ? `<span class="day-dot prime"></span>` : "",
            radarDates.has(cell.iso) ? `<span class="day-dot radar"></span>` : ""
          ].join("") : "";
          return `
            <button type="button" class="cal-cell ${isSel ? "active" : ""} ${isToday ? "is-today" : ""}"
                    ${info ? `data-cal-pick="${cell.iso}"` : "disabled"}>
              <span>${cell.day}</span>
              <span class="day-dots">${dots}</span>
            </button>
          `;
        }).join("")}
      </div>
    `).join("")}

    <div class="cal-legend">
      <span><i class="day-dot fb"></i> Fußball</span>
      <span><i class="day-dot prime"></i> Prime Topspiel</span>
      <span><i class="day-dot radar"></i> Radar-Treffer</span>
    </div>
  `;

  body.querySelectorAll("[data-cal-pick]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      modal.classList.add("hidden");
      await selectDateAndRender(btn.dataset.calPick);
    });
  });

  modal.classList.remove("hidden");
}

// Compact Date Bar + Calendar Picker Trigger
function renderDateStrip() {
  const wrap = document.getElementById("date-strip");
  if (!state.meta || !wrap) return;

  const visible = getVisibleDates();
  const idx = visible.findIndex((d) => d.date === state.selectedDate);
  const cur = visible[idx] || visible[0];
  if (!cur) return;

  const todayStr = getBerlinDateOffset(0);
  const lbl = formatDayLabel(cur.date);
  const fullShort = cur.date === todayStr
    ? `Heute • ${lbl.num}`
    : cur.date === getBerlinDateOffset(1)
      ? `Morgen • ${lbl.num}`
      : `${lbl.top}, ${lbl.num}`;

  const prevDate = idx > 0 ? visible[idx - 1].date : "";
  const nextDate = idx >= 0 && idx < visible.length - 1 ? visible[idx + 1].date : "";

  wrap.innerHTML = `
    <div class="date-nav-group">
      <button type="button" class="date-arrow-btn" id="date-prev-btn" ${!prevDate ? "disabled" : ""} aria-label="Vorheriger Tag">‹</button>
      <button type="button" class="date-picker-trigger" id="open-calendar-btn" aria-label="Kalender öffnen">
        <span>📅 ${esc(fullShort)}</span>
        <span style="opacity:0.75;">▾</span>
      </button>
      <button type="button" class="date-arrow-btn" id="date-next-btn" ${!nextDate ? "disabled" : ""} aria-label="Nächster Tag">›</button>
    </div>
    ${cur.date !== todayStr ? `<button type="button" class="pill-btn" id="date-today-btn">Heute</button>` : ""}
  `;

  document.getElementById("open-calendar-btn")?.addEventListener("click", openCalendarModal);
  document.getElementById("date-prev-btn")?.addEventListener("click", () => prevDate && selectDateAndRender(prevDate));
  document.getElementById("date-next-btn")?.addEventListener("click", () => nextDate && selectDateAndRender(nextDate));
  document.getElementById("date-today-btn")?.addEventListener("click", () => selectDateAndRender(todayStr));
}

// Program Card Renderer
function renderProgramCard(p, showDateBadge = false) {
  const live = getLiveStatus(p.start, p.stop);
  const saved = isSaved(p.id);
  const darkText = p.channelColor === "#facc15" || p.channelColor === "#eab308" ? "dark-text" : "";
  const isPrimeFb = p.channelId === "prime-football";
  const lbl = formatDayLabel(p.date || p.start.slice(0, 10));
  const datePrefix = showDateBadge ? `${lbl.top} ${lbl.num} • ` : "";

  return `
    <article class="prog-card ${live.isLive ? "is-live" : ""} ${isPrimeFb ? "is-prime-fb" : ""}" data-open-id="${esc(p.id)}" data-open-date="${esc(p.date || state.selectedDate)}">
      <div class="card-top">
        <span class="channel-pill ${darkText}" style="background:${esc(p.channelColor || "#334155")}">
          ${esc(p.channelShort || p.channelName)}
        </span>
        <span class="time-label">
          ${live.isLive ? `<span class="live-dot">LIVE</span>` : ""}
          ${datePrefix}${esc(p.startTime)}–${esc(p.endTime)}
        </span>
      </div>
      <h3 class="card-title">${esc(p.title)}</h3>
      ${p.matchedTerm ? `<div class="card-subtitle">🎯 Radar: „${esc(p.matchedTerm)}“</div>` : (p.subtitle ? `<div class="card-subtitle">${esc(p.subtitle)}</div>` : "")}
      ${p.desc ? `<p class="card-desc">${esc(p.desc)}</p>` : ""}
      ${live.isLive ? `<div class="progress-bar"><div class="progress-fill" style="width:${live.pct}%"></div></div>` : ""}
      <div class="card-foot">
        <span class="genre-tag">${esc(p.genre || "TV")} • ${p.durationMin || 60} Min.</span>
        <div class="card-mini-actions">
          <button class="mini-btn ${saved ? "saved" : ""}" data-save-id="${esc(p.id)}" data-save-date="${esc(p.date || state.selectedDate)}" title="Merken">
            ${saved ? "★ Gemerkt" : "☆ Merken"}
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderMatchCard(m) {
  const saved = isSaved(m.id);
  const darkText = m.broadcasterColor === "#facc15" ? "dark-text" : "";
  const dayInfo = formatFullDate(m.date);
  return `
    <article class="match-card ${m.isPrimeExclusive ? "prime-card" : ""}" data-match-id="${esc(m.id)}">
      <div class="card-top">
        <span class="channel-pill ${darkText}" style="background:${esc(m.broadcasterColor)}">
          ${esc(m.broadcaster)}
        </span>
        <span class="time-label">${esc(m.startTime)} Uhr</span>
      </div>
      <div class="section-sub">${esc(m.competition)} • ${esc(dayInfo)}</div>
      <div class="match-teams">
        <div class="team-side">
          ${m.team1Icon ? `<img class="team-crest" src="${esc(m.team1Icon)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'" />` : ""}
          <span class="team-name">${esc(m.team1)}</span>
        </div>
        <span class="match-vs">${m.score ? esc(m.score) : "VS"}</span>
        <div class="team-side right">
          <span class="team-name">${esc(m.team2)}</span>
          ${m.team2Icon ? `<img class="team-crest" src="${esc(m.team2Icon)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'" />` : ""}
        </div>
      </div>
      <div class="card-foot">
        <span class="genre-tag">${esc(m.badgeNote)}</span>
        <div class="card-mini-actions">
          <button class="mini-btn ${saved ? "saved" : ""}" data-save-match="${esc(m.id)}">
            ${saved ? "★ Gemerkt" : "☆ Merken"}
          </button>
        </div>
      </div>
    </article>
  `;
}

function getLockedNfProfile() {
  return (localStorage.getItem(STORAGE_KEYS.lockedProfile) || "").trim();
}

function setLockedNfProfile(profileName) {
  const clean = (profileName || "").trim();
  if (clean) {
    localStorage.setItem(STORAGE_KEYS.lockedProfile, clean);
    if (state.netflixProfiles[clean]) {
      state.netflixActiveProfile = clean;
      localStorage.setItem(STORAGE_KEYS.netflixActiveProfile, clean);
    }
  } else {
    localStorage.removeItem(STORAGE_KEYS.lockedProfile);
  }
}

function getActiveNfProfile() {
  const locked = getLockedNfProfile();
  if (locked && state.netflixProfiles[locked]) {
    state.netflixActiveProfile = locked;
    return state.netflixProfiles[locked];
  }
  if (!state.netflixProfiles[state.netflixActiveProfile]) {
    const firstKey = Object.keys(state.netflixProfiles)[0] || "Johannes";
    if (!state.netflixProfiles[firstKey]) {
      state.netflixProfiles[firstKey] = { name: firstKey, history: [], importedAt: null };
    }
    state.netflixActiveProfile = firstKey;
  }
  return state.netflixProfiles[state.netflixActiveProfile];
}

function saveNfProfiles() {
  saveJson(STORAGE_KEYS.netflixProfiles, state.netflixProfiles);
  localStorage.setItem(STORAGE_KEYS.netflixActiveProfile, state.netflixActiveProfile);
}

function getNfHistoryStatus(title) {
  const hist = getActiveNfProfile().history || [];
  const low = (title || "").toLowerCase();
  return hist.find((h) => h.title.toLowerCase() === low) || null;
}

function upsertNfHistoryItem({ title, type = "Serie", status = "watching", season = "", episode = "" }) {
  const prof = getActiveNfProfile();
  const cleanTitle = title.trim();
  if (!cleanTitle) return;
  const low = cleanTitle.toLowerCase();
  const existing = prof.history.find((h) => h.title.toLowerCase() === low);
  const today = getBerlinDateOffset(0);
  if (existing) {
    existing.status = status;
    existing.lastWatched = today;
    if (season) existing.lastSeason = season;
    if (episode) existing.lastEpisode = episode;
  } else {
    prof.history.unshift({
      id: `nf_hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle,
      type,
      episodesWatched: type === "Serie" ? 1 : 0,
      lastSeason: season || (type === "Serie" ? "Staffel 1" : ""),
      lastEpisode: episode,
      lastWatched: today,
      status,
      rating: 0
    });
  }
  saveNfProfiles();
}

function renderNetflixCard(item) {
  const saved = isSaved(item.id);
  const histMatch = getNfHistoryStatus(item.title);
  const statusTag = histMatch
    ? (histMatch.status === "watching"
      ? `<span class="watching-badge">▶</span>`
      : `<span class="seen-badge">✓</span>`)
    : "";
  return `
    <div class="netflix-card" data-netflix-id="${esc(item.id)}">
      <div class="nf-rank">#${item.rank}</div>
      <div class="nf-body">
        <div class="nf-title-wrap">
          <div class="nf-title">${esc(item.title)}</div>
          <div class="nf-sub">${esc(item.subtitle)}</div>
        </div>
        <div class="nf-row-badges">
          ${statusTag}
          ${saved ? `<span style="color:var(--accent);font-size:0.85rem;">★</span>` : ""}
          <span style="color:var(--text-dim);font-size:0.85rem;">›</span>
        </div>
      </div>
    </div>
  `;
}

// Views
function renderSearchView() {
  const q = state.searchQuery.trim().toLowerCase();
  const enabled = getEnabledChannelSet();
  const tvResults = [];
  for (const d of getVisibleDates()) {
    const dayData = state.daysCache.get(d.date);
    if (!dayData) continue;
    for (const p of dayData.programmes) {
      if (!enabled.has(p.channelId)) continue;
      const hay = `${p.title} ${p.subtitle || ""} ${p.desc || ""} ${p.channelName} ${p.genre}`.toLowerCase();
      if (hay.includes(q)) tvResults.push({ ...p, date: d.date });
    }
  }
  const nfAll = [...(state.netflix.films || []), ...(state.netflix.series || [])];
  const nfResults = nfAll.filter((n) => `${n.title} ${n.subtitle}`.toLowerCase().includes(q));

  return `
    <section class="section-block">
      <div class="section-head">
        <h2 class="section-title">⌕ Suchergebnisse für „${esc(state.searchQuery)}“</h2>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <span class="section-sub">${tvResults.length} TV-/Fußball-Treffer • ${nfResults.length} Netflix-Treffer</span>
          <button type="button" class="btn btn-primary" id="jump-search-mediathek">🏛️ In ARD &amp; ZDF Mediathek suchen →</button>
        </div>
      </div>
      ${nfResults.length ? `<div class="netflix-grid" style="margin-bottom:18px;">${nfResults.map(renderNetflixCard).join("")}</div>` : ""}
      ${tvResults.length
        ? `<div class="cards-grid">${tvResults.slice(0, 60).map((p) => renderProgramCard(p, true)).join("")}</div>`
        : (!nfResults.length ? `<div class="empty-state">Keine Treffer für „${esc(state.searchQuery)}“ im 15-Tage-TV-Plan. Tippe oben auf <strong>🏛️ In ARD &amp; ZDF Mediathek suchen</strong> für über 200.000 Mediathek-Sendungen!</div>` : "")}
    </section>
  `;
}

function getLiveProgrammesNow() {
  const todayStr = getBerlinDateOffset(0);
  const yesterdayStr = getBerlinDateOffset(-1);
  const pool = [
    ...(state.daysCache.get(yesterdayStr)?.programmes || []).map((p) => ({ ...p, date: yesterdayStr })),
    ...(state.daysCache.get(todayStr)?.programmes || []).map((p) => ({ ...p, date: todayStr }))
  ];
  const seen = new Set();
  const live = [];
  for (const p of pool) {
    if (seen.has(p.id)) continue;
    if (getLiveStatus(p.start, p.stop).isLive) {
      seen.add(p.id);
      live.push(p);
    }
  }
  return live;
}

function renderForYouView() {
  const todayStr = getBerlinDateOffset(0);
  const selectedData = state.daysCache.get(state.selectedDate) || { programmes: [] };
  const enabled = getEnabledChannelSet();
  const favSet = new Set(state.favoriteChannels.filter((id) => enabled.has(id)));

  const liveNow = getLiveProgrammesNow()
    .filter((p) => enabled.has(p.channelId) && (favSet.size ? favSet.has(p.channelId) : true))
    .slice(0, 6);

  const primeTime = selectedData.programmes
    .filter((p) => enabled.has(p.channelId) && p.isPrimeTime && (favSet.size ? favSet.has(p.channelId) : true))
    .slice(0, 8);

  const radarHits = getAllRadarHits().slice(0, 9);

  const upcomingFb = state.football
    .filter((m) => new Date(m.stop).getTime() >= Date.now())
    .slice(0, 4);

  const nfPicks = [
    ...(state.netflix.films || []).slice(0, 3),
    ...(state.netflix.series || []).slice(0, 3)
  ];

  return `
    <section class="radar-panel">
      <div class="radar-top">
        <div>
          <h2 class="section-title">🎯 Dein 14-Tage Stichwort-Radar</h2>
          <span class="section-sub">Scannt automatisch Free-TV, Sky Bundesliga, Champions League &amp; Prime Fußball über alle 15 Tage.</span>
        </div>
        <form class="radar-form" id="radar-form">
          <input type="text" id="radar-input" placeholder="Thema (z. B. BVB, Arte, Sci-Fi)…" />
          <button type="submit" class="btn btn-primary">+ Hinzufügen</button>
        </form>
      </div>
      <div class="radar-chips">
        ${state.radarTerms.map((t) => `
          <span class="radar-chip">${esc(t)} <button type="button" data-remove-radar="${esc(t)}" aria-label="${esc(t)} entfernen">✕</button></span>
        `).join("")}
      </div>
      ${radarHits.length
        ? `<div class="cards-grid">${radarHits.map((p) => renderProgramCard(p, true)).join("")}</div>`
        : `<div class="info-banner" style="margin:0;">Noch keine Radar-Treffer geladen oder keine Übereinstimmung für die aktuellen Begriffe.</div>`}
    </section>

    ${liveNow.length ? `
      <section class="section-block">
        <div class="section-head">
          <h2 class="section-title"><span class="live-dot">LIVE</span> Jetzt auf deinen Lieblingssendern</h2>
          <button class="pill-btn" data-jump-tv="now">Alle laufenden →</button>
        </div>
        <div class="cards-grid">${liveNow.map((p) => renderProgramCard({ ...p, date: todayStr })).join("")}</div>
      </section>
    ` : ""}

    <section class="section-block">
      <div class="section-head">
        <h2 class="section-title">🌟 Prime Time 20:15 • ${esc(formatFullDate(state.selectedDate))}</h2>
        <button class="pill-btn" data-jump-tv="primetime">Komplettes Tagesprogramm →</button>
      </div>
      ${primeTime.length
        ? `<div class="cards-grid">${primeTime.map((p) => renderProgramCard({ ...p, date: state.selectedDate })).join("")}</div>`
        : `<div class="info-banner">Für ${esc(formatFullDate(state.selectedDate))} liegen noch keine Free-TV-EPG-Daten vor (EPG-Vorlauf ca. 8–10 Tage). Fußball-Spielplan &amp; Netflix sind bereits aktiv!</div>`}
    </section>

    <section class="section-block">
      <div class="section-head">
        <h2 class="section-title">⚽ Nächste Fußball-Highlights (Sky • CL • Prime)</h2>
        <button class="pill-btn" data-switch-view="football">Alle ${state.football.length} Spiele →</button>
      </div>
      ${upcomingFb.length
        ? `<div class="football-grid">${upcomingFb.map(renderMatchCard).join("")}</div>`
        : `<div class="empty-state">Aktuell keine anstehenden Spiele im 15-Tage-Fenster.</div>`}
    </section>

    <section class="section-block">
      <div class="section-head">
        <h2 class="section-title">🎬 Netflix für ${esc(getActiveNfProfile().name)}</h2>
        <button class="pill-btn" data-switch-view="netflix">Zum Netflix-Hub →</button>
      </div>
      ${(() => {
        const prof = getActiveNfProfile();
        const watching = (prof.history || []).filter((h) => h.status === "watching").slice(0, 3);
        if (watching.length) {
          return `
            <div class="cards-grid" style="margin-bottom:14px;">
              ${watching.map((w) => `
                <article class="nf-rec-card">
                  <div class="card-top">
                    <span class="watching-badge">▶ Weitersehen</span>
                    <span class="time-label">${esc(formatGermanDate(w.lastWatched || ""))}</span>
                  </div>
                  <h3 class="card-title">${esc(w.title)}</h3>
                  <div class="card-subtitle">${esc([w.type, w.lastSeason, w.lastEpisode].filter(Boolean).join(" • "))}</div>
                  <div class="card-foot">
                    <a class="mini-btn" href="https://www.netflix.com/search?q=${encodeURIComponent(w.title)}" target="_blank" rel="noopener">▶ Fortsetzen ↗</a>
                    <button class="mini-btn" data-nf-set-status="${esc(w.id)}" data-nf-next-status="completed">✓ Beendet</button>
                  </div>
                </article>
              `).join("")}
            </div>
          `;
        }
        return nfPicks.length
          ? `<div class="netflix-grid">${nfPicks.map(renderNetflixCard).join("")}</div>`
          : `<div class="empty-state">Netflix-Daten werden beim nächsten Update geladen.</div>`;
      })()}
    </section>
  `;
}

function matchesFromTime(prog, fromTimeStr) {
  const fromMin = timeToMinutes(fromTimeStr);
  const startMin = timeToMinutes(prog.startTime);
  let endMin = timeToMinutes(prog.endTime);
  if (endMin <= startMin) endMin += 24 * 60; // crosses midnight

  if (fromTimeStr === "00:00") {
    return startMin < 360 || startMin >= 23 * 60;
  }
  // Starts at/after fromMin, OR is currently running at fromMin
  return startMin >= fromMin || (startMin < fromMin && endMin > fromMin);
}

function renderTvView() {
  const dayData = state.daysCache.get(state.selectedDate) || { programmes: [], tvCount: 0 };
  const enabled = getEnabledChannelSet();
  const favSet = new Set(state.favoriteChannels);
  const orderedChannels = getOrderedChannels();
  const activeChannelList = orderedChannels.filter((c) => enabled.has(c.id));

  // Clean out any selected channels that were disabled
  state.tvChannels = state.tvChannels.filter((id) => enabled.has(id));

  // Im "● Jetzt"-Modus auch Sendungen einschließen, die vor Mitternacht gestartet sind und noch laufen!
  let list = state.tvTimeMode === "now"
    ? getLiveProgrammesNow().filter((p) => enabled.has(p.channelId))
    : dayData.programmes.filter((p) => enabled.has(p.channelId));

  // 1. Multi-select Channel filter
  if (state.tvChannels.length > 0) {
    const chSet = new Set(state.tvChannels);
    list = list.filter((p) => chSet.has(p.channelId));
  }

  // 2. Time filter
  const chOrder = getChannelOrderMap();
  if (state.tvTimeMode === "now") {
    list.sort((a, b) => (chOrder.get(a.channelId) ?? 999) - (chOrder.get(b.channelId) ?? 999));
  } else if (state.tvTimeMode === "primetime") {
    list = list.filter((p) => p.isPrimeTime);
    list.sort((a, b) => (chOrder.get(a.channelId) ?? 999) - (chOrder.get(b.channelId) ?? 999));
  } else if (state.tvTimeMode === "from" && state.tvFromTime) {
    list = list.filter((p) => matchesFromTime(p, state.tvFromTime));
  }

  // 3. Multi-select Genre filter
  if (state.tvGenres.length > 0) {
    const gSet = new Set(state.tvGenres);
    list = list.filter((p) => gSet.has(p.genre));
  }

  const favIdsActive = activeChannelList.filter((c) => favSet.has(c.id)).map((c) => c.id);
  const isFavSelectionActive =
    favIdsActive.length > 0 &&
    state.tvChannels.length === favIdsActive.length &&
    favIdsActive.every((id) => state.tvChannels.includes(id));

  const hiddenCount = state.meta.channels.length - activeChannelList.length;

  return `
    <div class="section-head">
      <div>
        <h2 class="section-title">📺 Programm • ${esc(formatFullDate(state.selectedDate))}</h2>
        <span class="section-sub">
          ${list.length} Sendungen
          ${state.tvChannels.length ? ` • ${state.tvChannels.length} Sender gewählt` : ` • ${activeChannelList.length} aktive Sender`}
        </span>
      </div>
      <div class="view-switch">
        <button class="${state.tvViewMode === "cards" ? "active" : ""}" data-viewmode="cards">Karten</button>
        <button class="${state.tvViewMode === "list" ? "active" : ""}" data-viewmode="list">Zeitliste</button>
      </div>
    </div>

    <div class="filter-section">
      <!-- Kompakte Uhrzeit-Leiste + optionaler Sender-Filter-Klappbutton -->
      <div class="filter-row">
        <div class="filter-pills" style="width:100%;">
          <button class="pill-btn ${state.tvTimeMode === "all" ? "active" : ""}" data-time-mode="all">Ganzer Tag</button>
          <button class="pill-btn ${state.tvTimeMode === "now" ? "active" : ""}" data-time-mode="now">● Jetzt</button>
          <button class="pill-btn ${state.tvTimeMode === "primetime" ? "active" : ""}" data-time-mode="primetime">20:15 Prime</button>
          <label class="time-select-wrap ${state.tvTimeMode === "from" && state.tvFromTime ? "active" : ""}">
            <span>Ab:</span>
            <select id="tv-from-time" class="time-select" aria-label="Uhrzeit ab auswählen">
              <option value="">Uhrzeit…</option>
              ${TIME_OPTIONS.map((t) => `<option value="${t}" ${state.tvTimeMode === "from" && state.tvFromTime === t ? "selected" : ""}>${t} Uhr</option>`).join("")}
            </select>
          </label>
          <button class="pill-btn ${state.tvChannels.length > 0 || state.tvChannelFilterOpen ? "active" : ""}" id="toggle-ch-filter-btn" title="Einzelne Sender vorübergehend filtern">
            📺 Sender${state.tvChannels.length > 0 ? ` (${state.tvChannels.length})` : ""} ${state.tvChannelFilterOpen ? "▴" : "▾"}
          </button>
        </div>
      </div>

      ${state.tvChannelFilterOpen ? `
        <div class="filter-row" style="padding-top:8px;border-top:1px solid var(--border);">
          <div class="filter-pills">
            <button class="pill-btn ${state.tvChannels.length === 0 ? "active" : ""}" data-ch-reset="1">Alle aktiven</button>
            <button class="pill-btn ${isFavSelectionActive ? "active" : ""}" data-ch-favs="1">★ Favoriten</button>
            ${activeChannelList.map((c) => {
              const on = state.tvChannels.includes(c.id);
              return `
                <button class="pill-btn ${on ? "active" : ""}" data-ch-toggle="${c.id}" title="${esc(c.name)} (Mehrfachauswahl möglich)">
                  ${on ? "✓ " : (favSet.has(c.id) ? "★ " : "")}${esc(c.short)}
                </button>
              `;
            }).join("")}
            <button class="pill-btn" id="inline-manage-channels" title="Sender dauerhaft sortieren oder ausblenden">
              ⚙ Verwalten${hiddenCount > 0 ? ` (${hiddenCount} aus)` : ""}
            </button>
          </div>
        </div>
      ` : ""}
    </div>

    ${dayData.tvCount === 0 ? `
      <div class="info-banner">
        <strong>Hinweis zum 14-Tage-Vorlauf:</strong> Für ${esc(formatFullDate(state.selectedDate))} sind die Free-TV-XMLTV-Daten noch nicht veröffentlicht (Aktualisierung erfolgt automatisch ca. 8–10 Tage im Voraus). Unten siehst du bereits die terminierten Fußball-Spiele dieses Tages.
      </div>
    ` : ""}

    ${activeChannelList.length === 0
      ? `<div class="empty-state">Du hast aktuell alle Sender ausgeblendet. Öffne <strong>⚙ Einstellungen → Sender verwalten</strong>, um Sender wieder hinzuzufügen.</div>`
      : list.length === 0
          ? `<div class="empty-state">Keine Sendungen für diese Filter-Kombination gefunden.</div>`
          : state.tvViewMode === "cards"
            ? `<div class="cards-grid">${list.slice(0, 120).map((p) => renderProgramCard({ ...p, date: state.selectedDate })).join("")}</div>`
            : `<div class="compact-list">${list.slice(0, 160).map((p) => {
                const saved = isSaved(p.id);
                const darkText = p.channelColor === "#facc15" ? "dark-text" : "";
                return `
                  <div class="compact-row" data-open-id="${esc(p.id)}" data-open-date="${esc(state.selectedDate)}">
                    <span class="compact-time">${esc(p.startTime)}–${esc(p.endTime)}</span>
                    <span class="channel-pill ${darkText}" style="background:${esc(p.channelColor)};justify-content:center;">${esc(p.channelShort)}</span>
                    <div>
                      <div class="compact-title">${esc(p.title)}</div>
                      <div class="compact-meta">${esc(p.genre)} • ${p.durationMin} Min.${p.subtitle ? ` • ${esc(p.subtitle)}` : ""}</div>
                    </div>
                    <div class="card-mini-actions">
                      <button class="mini-btn ${saved ? "saved" : ""}" data-save-id="${esc(p.id)}" data-save-date="${esc(state.selectedDate)}">${saved ? "★" : "☆"}</button>
                    </div>
                  </div>
                `;
              }).join("")}</div>`
    }
  `;
}

function renderFootballList(matches) {
  const byDate = new Map();
  for (const m of matches) {
    if (!byDate.has(m.date)) byDate.set(m.date, []);
    byDate.get(m.date).push(m);
  }

  return [...byDate.entries()].map(([dateStr, dayMatches]) => `
    <div class="fb-day-group">
      <div class="fb-day-heading">${esc(formatFullDate(dateStr))}</div>
      <div class="fb-list">
        ${dayMatches.map((m) => {
          const saved = isSaved(m.id);
          const darkText = m.broadcasterColor === "#facc15" ? "dark-text" : "";
          const shortBroadcaster = m.isPrimeExclusive ? "Prime Video" : m.broadcasterId === "sky-bl" ? "Sky BL" : "DAZN";
          return `
            <div class="fb-list-row ${m.isPrimeExclusive ? "prime-row" : ""}" data-match-id="${esc(m.id)}">
              <span class="fb-list-time">${esc(m.startTime)}</span>
              <span class="channel-pill fb-list-broadcaster ${darkText}" style="background:${esc(m.broadcasterColor)};justify-content:center;">${esc(shortBroadcaster)}</span>
              <div class="fb-list-teams">
                ${m.team1Icon ? `<img class="fb-list-crest" src="${esc(m.team1Icon)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'" />` : ""}
                <span class="fb-list-matchup">${esc(m.team1)} – ${esc(m.team2)}</span>
                ${m.team2Icon ? `<img class="fb-list-crest" src="${esc(m.team2Icon)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'" />` : ""}
                <span class="fb-list-comp">• ${esc(m.competition)}</span>
              </div>
              <div class="card-mini-actions">
                <button class="mini-btn ${saved ? "saved" : ""}" data-save-match="${esc(m.id)}">${saved ? "★" : "☆"}</button>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    </div>
  `).join("");
}

function renderFootballView() {
  const todayStr = getBerlinDateOffset(0);
  const upcomingAll = state.football.filter((m) => m.date >= todayStr);
  const skyCount = upcomingAll.filter((m) => m.broadcasterId === "sky-bl").length;
  const clCount = upcomingAll.filter((m) => m.leagueKey === "ucl").length;
  const primeCount = upcomingAll.filter((m) => m.isPrimeExclusive).length;

  let matches = upcomingAll.slice();
  if (state.footballFilter === "sky") matches = matches.filter((m) => m.broadcasterId === "sky-bl");
  else if (state.footballFilter === "ucl") matches = matches.filter((m) => m.leagueKey === "ucl");
  else if (state.footballFilter === "prime") matches = matches.filter((m) => m.isPrimeExclusive);
  else if (state.footballFilter === "bl") matches = matches.filter((m) => m.leagueKey === "bl1");

  const dayData = state.daysCache.get(state.selectedDate) || { programmes: [] };
  const linearSports = dayData.programmes.filter(
    (p) => !p.isFootballMatch && ["sky-bl", "sky-bl1", "sky-top", "dazn1", "dazn2"].includes(p.channelId) && isChannelEnabled(p.channelId)
  ).slice(0, 12);

  return `
    <div class="section-head">
      <div>
        <h2 class="section-title">⚽ Fußball-Zentrale (Heute + 14 Tage)</h2>
        <span class="section-sub">Sky Bundesliga • UEFA Champions League • Amazon Prime (nur Fußball)</span>
      </div>
      <div class="view-switch">
        <button class="${state.footballViewMode === "cards" ? "active" : ""}" data-fb-viewmode="cards">Karten</button>
        <button class="${state.footballViewMode === "list" ? "active" : ""}" data-fb-viewmode="list">Liste</button>
      </div>
    </div>

    <div class="toolbar">
      <div class="filter-pills">
        <button class="pill-btn ${state.footballFilter === "all" ? "active" : ""}" data-fb-filter="all">Alle Spiele (${upcomingAll.length})</button>
        <button class="pill-btn sky ${state.footballFilter === "sky" ? "active" : ""}" data-fb-filter="sky">Sky Bundesliga (${skyCount})</button>
        <button class="pill-btn ${state.footballFilter === "ucl" ? "active" : ""}" data-fb-filter="ucl">Champions League (${clCount})</button>
        <button class="pill-btn prime ${state.footballFilter === "prime" ? "active" : ""}" data-fb-filter="prime">Amazon Prime Fußball (${primeCount})</button>
        <button class="pill-btn ${state.footballFilter === "bl" ? "active" : ""}" data-fb-filter="bl">Alle 1. Bundesliga</button>
      </div>
    </div>

    ${matches.length
      ? (state.footballViewMode === "list"
        ? `<div style="margin-bottom:28px;">${renderFootballList(matches)}</div>`
        : `<div class="football-grid" style="margin-bottom:32px;">${matches.map(renderMatchCard).join("")}</div>`)
      : `<div class="empty-state" style="margin-bottom:28px;">Keine Spiele für diesen Filter im 15-Tage-Fenster.</div>`}

    ${linearSports.length ? `
      <section class="section-block">
        <div class="section-head">
          <h2 class="section-title">📡 Sky Sport Bundesliga &amp; DAZN TV-Programm • ${esc(formatFullDate(state.selectedDate))}</h2>
        </div>
        ${state.footballViewMode === "list"
          ? `<div class="compact-list">${linearSports.map((p) => {
              const saved = isSaved(p.id);
              const darkText = p.channelColor === "#facc15" ? "dark-text" : "";
              return `
                <div class="compact-row" data-open-id="${esc(p.id)}" data-open-date="${esc(state.selectedDate)}">
                  <span class="compact-time">${esc(p.startTime)}–${esc(p.endTime)}</span>
                  <span class="channel-pill ${darkText}" style="background:${esc(p.channelColor)};justify-content:center;">${esc(p.channelShort)}</span>
                  <div>
                    <div class="compact-title">${esc(p.title)}</div>
                    <div class="compact-meta">${esc(p.genre)} • ${p.durationMin} Min.</div>
                  </div>
                  <div class="card-mini-actions">
                    <button class="mini-btn ${saved ? "saved" : ""}" data-save-id="${esc(p.id)}" data-save-date="${esc(state.selectedDate)}">${saved ? "★" : "☆"}</button>
                  </div>
                </div>
              `;
            }).join("")}</div>`
          : `<div class="cards-grid">${linearSports.map((p) => renderProgramCard({ ...p, date: state.selectedDate })).join("")}</div>`}
      </section>
    ` : ""}
  `;
}

function renderNetflixView() {
  const prof = getActiveNfProfile();
  const profileNames = Object.keys(state.netflixProfiles);
  const history = prof.history || [];
  const watchingList = history.filter((h) => h.status === "watching");
  const seenList = history.filter((h) => h.status !== "watching");

  const { profile: taste, recommendations } = generateRecommendations(
    history,
    state.netflix,
    state.radarTerms
  );

  const recsMatchingType = recommendations
    .filter((r) => state.netflixTypeFilter === "all" || r.type === state.netflixTypeFilter)
    .sort((a, b) => (a.year || 9999) - (b.year || 9999) || b.matchPct - a.matchPct);
  const filteredRecs = recsMatchingType;

  const q = state.netflixHistoryQuery.trim().toLowerCase();
  const watchingMatchingType = watchingList.filter((w) => state.netflixTypeFilter === "all" || w.type === state.netflixTypeFilter);
  const seenMatchingType = seenList.filter((s) => state.netflixTypeFilter === "all" || s.type === state.netflixTypeFilter);

  const filteredWatching = watchingMatchingType.filter((w) => !q || w.title.toLowerCase().includes(q));
  const filteredSeen = seenMatchingType.filter((s) => !q || s.title.toLowerCase().includes(q));

  // Exakte Zähler für die rechten Filter-Pills (Alle = Serien + Filme) bezogen auf den aktiven Unter-Reiter
  const activeBaseList =
    state.netflixSubTab === "foryou"
      ? recommendations
      : state.netflixSubTab === "watching"
        ? watchingList
        : seenList;
  const tabAllCount = activeBaseList.length;
  const tabSeriesCount = activeBaseList.filter((x) => x.type === "Serie").length;
  const tabFilmsCount = activeBaseList.filter((x) => x.type !== "Serie").length;

  const typeSuffix = state.netflixTypeFilter === "Serie" ? " Serien" : state.netflixTypeFilter === "Film" ? " Filme" : "";

  const seenSeriesCount = seenList.filter((s) => s.type === "Serie").length;
  const seenFilmCount = seenList.filter((s) => s.type !== "Serie").length;
  const films = (state.netflix.films || []).slice();
  const series = (state.netflix.series || []).slice();
  if (state.netflixTop10FilmsDesc) films.reverse();
  if (state.netflixTop10SeriesDesc) series.reverse();
  const weekText = state.netflix.week
    ? `Offizielle Netflix-Charts DE (Stand ${formatGermanDate(state.netflix.week)})`
    : "Netflix Deutschland Top 10";

  return `
    <section class="nf-hero-bar">
      <div class="nf-hero-top">
        <div class="nf-hero-id">
          <div class="nf-n-mark" aria-hidden="true">N</div>
          <div>
            <div class="nf-hero-title-row">
              <h2 class="nf-hero-title">Netflix</h2>
              <span class="genre-tag" style="color:var(--text);font-weight:700;">${esc(prof.name)}</span>
            </div>
            <div class="nf-hero-stats">
              ${history.length > 0
                ? `<span>${watchingList.length} aktiv</span><span>•</span><span>${seenList.length} gesehen</span>${prof.importedAt ? `<span>•</span><span>Stand ${esc(prof.importedAt)}</span>` : ""}${isSyncConfigured() ? `<span>•</span><span style="color:var(--green);">☁️ Synchron</span>` : ""}`
                : `<span>Noch kein Verlauf importiert</span>`}
            </div>
          </div>
        </div>

        <div class="nf-hero-controls">
          ${getLockedNfProfile() ? "" : `
            <div class="nf-profile-switcher" role="tablist" aria-label="Netflix-Profil wechseln">
              ${profileNames.map((name) => `
                <button type="button" class="nf-profile-pill ${name === prof.name ? "active" : ""}" data-nf-profile="${esc(name)}">
                  ${esc(name)}
                </button>
              `).join("")}
              <button type="button" class="nf-profile-pill" id="nf-add-profile-btn" title="Neues Profil anlegen">+</button>
            </div>
          `}
          <button type="button" class="nf-refresh-trigger ${state.netflixRefreshOpen ? "active" : ""}" id="toggle-nf-refresh-btn" title="${state.netflixRefreshOpen ? "CSV-Refresh schließen" : "10-Sekunden-Refresh am Mac öffnen"}">
            <span>${state.netflixRefreshOpen ? "✕" : "↻"}</span>
            <span>${state.netflixRefreshOpen ? "Schließen" : "CSV-Refresh"}</span>
          </button>
        </div>
      </div>

      ${state.netflixRefreshOpen ? `
        <div class="nf-refresh-drawer">
          <div class="nf-step-card">
            <div class="nf-step-head">
              <span class="nf-step-num">1</span>
              <span class="nf-step-title">Verlauf bei Netflix herunterladen</span>
            </div>
            <p class="nf-step-desc">Öffne deinen Titelverlauf für <strong>${esc(prof.name)}</strong> und klicke dort ganz unten auf <em>„Alle herunterladen“</em>.</p>
            <div class="nf-step-actions">
              <a class="btn btn-secondary" href="https://www.netflix.com/viewingactivity" target="_blank" rel="noopener">
                Netflix öffnen ↗
              </a>
            </div>
          </div>

          <div class="nf-step-card drop-card" id="nf-dropzone">
            <div class="nf-step-head">
              <span class="nf-step-num">2</span>
              <span class="nf-step-title">CSV hier ablegen – fertig!</span>
            </div>
            <p class="nf-step-desc">Ziehe <code>NetflixViewingHistory.csv</code> einfach hier rein. ${isSyncConfigured() ? "Wird automatisch auf alle iPhones gesynct." : "Deine Bewertungen bleiben erhalten."}</p>
            <div class="nf-step-actions">
              <label class="btn btn-primary" style="cursor:pointer;">
                📂 Datei wählen
                <input type="file" id="nf-csv-input" accept=".csv,text/csv" style="display:none;" />
              </label>
              ${history.length === 0 ? `<button type="button" class="btn btn-secondary" id="nf-load-demo-btn">✨ Demo</button>` : ""}
              ${history.length > 0 ? `<button type="button" class="mini-btn" id="nf-clear-history-btn" title="Verlauf dieses Profils zurücksetzen">Verlauf leeren</button>` : ""}
            </div>
          </div>
        </div>
      ` : ""}
    </section>

    <div class="toolbar">
      <div class="filter-pills">
        <button class="pill-btn netflix ${state.netflixSubTab === "foryou" ? "active" : ""}" data-nf-subtab="foryou">✨ Vorschläge (${recsMatchingType.length}${typeSuffix})</button>
        <button class="pill-btn netflix ${state.netflixSubTab === "watching" ? "active" : ""}" data-nf-subtab="watching">▶ Weitersehen (${watchingMatchingType.length}${typeSuffix})</button>
        <button class="pill-btn netflix ${state.netflixSubTab === "seen" ? "active" : ""}" data-nf-subtab="seen">✅ Gesehen (${seenMatchingType.length}${typeSuffix})</button>
        <button class="pill-btn netflix ${state.netflixSubTab === "top10" ? "active" : ""}" data-nf-subtab="top10">🔥 Top 10 DE</button>
      </div>
      ${state.netflixSubTab !== "top10" ? `
        <div class="filter-pills">
          <button class="pill-btn ${state.netflixTypeFilter === "all" ? "active" : ""}" data-nf-type="all">Alle (${tabAllCount})</button>
          <button class="pill-btn ${state.netflixTypeFilter === "Serie" ? "active" : ""}" data-nf-type="Serie">Serien (${tabSeriesCount})</button>
          <button class="pill-btn ${state.netflixTypeFilter === "Film" ? "active" : ""}" data-nf-type="Film">Filme (${tabFilmsCount})</button>
        </div>
      ` : ""}
    </div>

    ${(state.netflixSubTab === "watching" || state.netflixSubTab === "seen") ? `
      <form class="nf-manual-form" id="nf-manual-form">
        <input type="text" id="nf-manual-title" placeholder="Film oder Serie schnell eintragen (z. B. Dark, Severance…)" required />
        <select id="nf-manual-type">
          <option value="Serie">Serie</option>
          <option value="Film">Film</option>
        </select>
        <select id="nf-manual-status">
          <option value="watching" ${state.netflixSubTab === "watching" ? "selected" : ""}>▶ Weitersehen</option>
          <option value="completed" ${state.netflixSubTab === "seen" ? "selected" : ""}>✅ Gesehen</option>
        </select>
        <button type="submit" class="btn btn-primary">+ Eintragen</button>
      </form>
    ` : ""}

    ${state.netflixSubTab === "foryou" ? `
      <section class="section-block">
        <div class="section-head">
          <h3 class="section-title">✨ Persönliche Empfehlungen für ${esc(prof.name)}</h3>
          <span class="section-sub">Chronologisch (Älteste zuerst) • Tippe auf eine Kachel für Netflix-Start, Weitersehen, Gesehen &amp; Merkliste</span>
        </div>
        <div class="cards-grid">
          ${filteredRecs.map((r) => {
            const saved = isSaved(r.id);
            return `
              <article class="nf-rec-card" data-open-rec="${esc(r.id)}" style="cursor:pointer;">
                <div class="card-top">
                  <span class="match-badge">${r.matchPct} % Match</span>
                  <span class="time-label">${esc(r.type)}${r.year ? ` • ${r.year}` : ""}${saved ? " • ★" : ""}</span>
                </div>
                <h3 class="card-title">${esc(r.title)}</h3>
                <div class="card-subtitle">💡 ${esc(r.reason)}</div>
                <p class="card-desc">${esc(r.desc)}</p>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:4px;">
                  ${r.genres.slice(0, 3).map((g) => `<span class="genre-tag">${esc(g)}</span>`).join("")}
                </div>
              </article>
            `;
          }).join("")}
        </div>
      </section>
    ` : ""}

    ${state.netflixSubTab === "watching" ? `
      <section class="section-block">
        <div class="section-head">
          <h3 class="section-title">▶ Weitersehen (noch nicht zu Ende gesehen)</h3>
          <span class="section-sub">${filteredWatching.length} aktive Titel</span>
        </div>
        ${filteredWatching.length ? `
          <div class="cards-grid">
            ${filteredWatching.map((w) => `
              <article class="nf-rec-card">
                <div class="card-top">
                  <span class="watching-badge">▶ Am Schauen</span>
                  <span class="time-label">${w.lastWatched ? `Zuletzt ${esc(formatGermanDate(w.lastWatched))}` : esc(w.type)}</span>
                </div>
                <h3 class="card-title">${esc(w.title)}</h3>
                <div class="card-subtitle">
                  ${esc([w.type, w.lastSeason, w.lastEpisode, w.episodesWatched ? `${w.episodesWatched} Folge${w.episodesWatched > 1 ? "n" : ""}` : ""].filter(Boolean).join(" • "))}
                </div>
                <div class="card-foot">
                  <a class="mini-btn" href="https://www.netflix.com/search?q=${encodeURIComponent(w.title)}" target="_blank" rel="noopener">▶ Fortsetzen ↗</a>
                  <div class="card-mini-actions">
                    <button class="mini-btn ${w.rating === 1 ? "saved" : ""}" data-nf-rate="${esc(w.id)}" data-nf-rate-val="1" title="Gefällt mir">👍</button>
                    <button class="mini-btn" data-nf-set-status="${esc(w.id)}" data-nf-next-status="completed">✓ Beendet</button>
                  </div>
                </div>
              </article>
            `).join("")}
          </div>
        ` : `<div class="empty-state">Aktuell keine angefangenen Titel in diesem Profil. Importiere oben deine <strong>NetflixViewingHistory.csv</strong> oder trage einen Titel manuell ein.</div>`}
      </section>
    ` : ""}

    ${state.netflixSubTab === "seen" ? `
      <section class="section-block">
        <div class="section-head">
          <div>
            <h3 class="section-title">✅ Bereits gesehen (${filteredSeen.length}${typeSuffix})</h3>
            <span class="section-sub">${seenSeriesCount} Serien + ${seenFilmCount} Filme = ${seenList.length} Titel gesamt</span>
          </div>
          <input type="search" id="nf-history-search" value="${esc(state.netflixHistoryQuery)}" placeholder="Im Verlauf filtern…" style="background:var(--bg-card);border:1px solid var(--border);border-radius:999px;padding:6px 13px;color:var(--text);font-size:0.84rem;" />
        </div>
        ${filteredSeen.length ? `
          <div class="nf-seen-list">
            ${filteredSeen.slice(0, 200).map((s) => {
              const fmtDate = formatGermanDate(s.lastWatched) || "—";
              const metaStr = [
                s.type,
                s.episodesWatched ? `${s.episodesWatched} Folge${s.episodesWatched > 1 ? "n" : ""}` : "",
                s.lastSeason
              ].filter(Boolean).join(" • ");
              return `
                <div class="nf-seen-row">
                  <span class="nf-seen-date">${esc(fmtDate)}</span>
                  <div class="nf-seen-main">
                    <span class="nf-seen-title">${esc(s.title)}</span>
                    <span class="nf-seen-meta ${s.type === "Serie" ? "is-series" : ""}">${esc(metaStr)}</span>
                  </div>
                  <div class="card-mini-actions">
                    <button class="mini-btn ${s.rating === 1 ? "saved" : ""}" data-nf-rate="${esc(s.id)}" data-nf-rate-val="1" title="Top – mehr davon empfehlen">👍</button>
                    <button class="mini-btn ${s.rating === -1 ? "saved" : ""}" data-nf-rate="${esc(s.id)}" data-nf-rate-val="-1" title="Weniger davon empfehlen">👎</button>
                    <button class="mini-btn" data-nf-set-status="${esc(s.id)}" data-nf-next-status="watching" title="Zurück zu Weitersehen">▶</button>
                    <button class="mini-btn" data-nf-delete="${esc(s.id)}" title="Entfernen">✕</button>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
          ${filteredSeen.length > 200 ? `<p class="section-sub" style="margin-top:10px;text-align:center;">Zeige die 200 neuesten von ${filteredSeen.length} Einträgen – nutze „Im Verlauf filtern…“ für ältere Titel.</p>` : ""}
        ` : `<div class="empty-state">Noch keine gesehenen Titel gespeichert. Importiere oben deine offizielle <strong>NetflixViewingHistory.csv</strong>!</div>`}
      </section>
    ` : ""}

    ${state.netflixSubTab === "top10" ? `
      <div class="section-head" style="margin-bottom:10px;">
        <span class="section-sub">${esc(weekText)} • Titel aus deinem Profil werden automatisch als ✓ Gesehen / ▶ Am Schauen markiert</span>
      </div>
      <div class="toolbar">
        <div class="filter-pills">
          <button class="pill-btn netflix ${state.netflixFilter === "all" ? "active" : ""}" data-nf-filter="all">Filme &amp; Serien</button>
          <button class="pill-btn netflix ${state.netflixFilter === "films" ? "active" : ""}" data-nf-filter="films">Top 10 Filme</button>
          <button class="pill-btn netflix ${state.netflixFilter === "series" ? "active" : ""}" data-nf-filter="series">Top 10 Serien</button>
        </div>
      </div>

      <div class="netflix-charts-cols">
        ${(state.netflixFilter === "all" || state.netflixFilter === "films") ? `
          <section class="section-block">
            <div class="section-head" style="margin-bottom:10px;">
              <h3 class="section-title">🍿 Top 10 Filme</h3>
              <button type="button" class="mini-btn" id="toggle-nf-films-order" title="Reihenfolge umkehren">
                ${state.netflixTop10FilmsDesc ? "↕ #10 → #1" : "↕ #1 → #10"}
              </button>
            </div>
            ${films.length
              ? `<div class="netflix-grid">${films.map(renderNetflixCard).join("")}</div>`
              : `<div class="empty-state">Noch keine Netflix-Film-Daten vorhanden.</div>`}
          </section>
        ` : ""}

        ${(state.netflixFilter === "all" || state.netflixFilter === "series") ? `
          <section class="section-block">
            <div class="section-head" style="margin-bottom:10px;">
              <h3 class="section-title">📺 Top 10 Serien</h3>
              <button type="button" class="mini-btn" id="toggle-nf-series-order" title="Reihenfolge umkehren">
                ${state.netflixTop10SeriesDesc ? "↕ #10 → #1" : "↕ #1 → #10"}
              </button>
            </div>
            ${series.length
              ? `<div class="netflix-grid">${series.map(renderNetflixCard).join("")}</div>`
              : `<div class="empty-state">Noch keine Netflix-Serien-Daten vorhanden.</div>`}
          </section>
        ` : ""}
      </div>
    ` : ""}
  `;
}

// ============================================================
// ARD & ZDF Mediathek (unabhängig von Netflix & lokalen Sendern)
// ============================================================
let mtDebounceTimer = null;

function rememberMediathekQuery(q) {
  const clean = (q || "").trim();
  if (clean.length < 2) return;
  const mt = state.mediathek;
  mt.recentQueries = [clean, ...mt.recentQueries.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
  localStorage.setItem(STORAGE_KEYS.mediathekRecent, JSON.stringify(mt.recentQueries));
}

function closeDetailModal() {
  const detailModal = document.getElementById("detail-modal");
  if (!detailModal) return;
  detailModal.querySelectorAll("video").forEach((v) => {
    try { v.pause(); v.removeAttribute("src"); v.load(); } catch {}
  });
  const bodyEl = document.getElementById("modal-body");
  if (bodyEl) bodyEl.innerHTML = "";
  detailModal.classList.add("hidden");
}

function buildMediathekWatchlistItem(item) {
  return {
    id: item.id,
    isMediathek: true,
    title: item.title,
    subtitle: `${item.channelLabel} Mediathek • ${item.topic || item.durationText}`,
    desc: item.desc,
    channelName: `${item.channelLabel} Mediathek`,
    channelLabel: item.channelLabel,
    channelColor: item.channelColor,
    family: item.family,
    topic: item.topic || "",
    genre: item.durationText,
    durationText: item.durationText,
    dateText: item.dateText || "",
    streamUrl: item.streamUrl || "",
    streamHd: item.streamHd || "",
    streamSd: item.streamSd || "",
    isHd: Boolean(item.isHd),
    webUrl: item.webUrl,
    mediathek: item.webUrl
  };
}

function stripLeadingEmoji(str = "") {
  return String(str).replace(/^[^\p{L}\p{N}]+/u, "").trim();
}

function getMediathekPresetConfig() {
  const mt = state.mediathek;
  if (!mt.presetConfig || !Array.isArray(mt.presetConfig.activeIds)) {
    mt.presetConfig = {
      activeIds: MEDIATHEK_PRESETS.map((p) => p.id),
      customPresets: [],
      deletedCatalogIds: []
    };
  }
  if (!Array.isArray(mt.presetConfig.customPresets)) mt.presetConfig.customPresets = [];
  if (!Array.isArray(mt.presetConfig.deletedCatalogIds)) mt.presetConfig.deletedCatalogIds = [];
  return mt.presetConfig;
}

function saveMediathekPresetConfig() {
  const cfg = getMediathekPresetConfig();
  localStorage.setItem(STORAGE_KEYS.mediathekPresets, JSON.stringify(cfg));
}

function getAllAvailableMediathekPresets() {
  const cfg = getMediathekPresetConfig();
  const deletedSet = new Set(cfg.deletedCatalogIds || []);
  return [
    ...MEDIATHEK_ALL_CATALOG_PRESETS.filter((p) => !deletedSet.has(p.id)),
    ...(cfg.customPresets || [])
  ];
}

function getActiveMediathekPresets() {
  const cfg = getMediathekPresetConfig();
  const byId = new Map(getAllAvailableMediathekPresets().map((p) => [p.id, p]));
  return cfg.activeIds.map((id) => byId.get(id)).filter(Boolean);
}

function getAddableMediathekCatalogPresets() {
  const cfg = getMediathekPresetConfig();
  const activeSet = new Set(cfg.activeIds);
  return getAllAvailableMediathekPresets()
    .filter((p) => !activeSet.has(p.id))
    .sort((a, b) => stripLeadingEmoji(a.label).localeCompare(stripLeadingEmoji(b.label), "de", { sensitivity: "base" }));
}

function findMediathekPresetById(id) {
  if (!id) return null;
  return getAllAvailableMediathekPresets().find((p) => p.id === id) || null;
}

function addMediathekRubric(rawInput) {
  const raw = (rawInput || "").trim();
  if (raw.length < 2) return null;
  const cfg = getMediathekPresetConfig();
  const cleanMatch = raw.toLowerCase();
  // Smart-Matching: Erkennt bekannte Katalog-Rubriken (auch zuvor gelöschte) automatisch
  const catalogMatch = MEDIATHEK_ALL_CATALOG_PRESETS.find((p) => {
    const plain = stripLeadingEmoji(p.label).toLowerCase();
    return plain === cleanMatch || p.id.toLowerCase() === cleanMatch;
  });
  if (catalogMatch) {
    cfg.deletedCatalogIds = (cfg.deletedCatalogIds || []).filter((id) => id !== catalogMatch.id);
    if (!cfg.activeIds.includes(catalogMatch.id)) {
      cfg.activeIds.push(catalogMatch.id);
    }
    saveMediathekPresetConfig();
    return catalogMatch;
  }
  // Prüfen, ob exakt diese eigene Rubrik schon im Pool existiert (z. B. zuvor von Übersicht entferntes „Hotel“)
  const existingCustom = (cfg.customPresets || []).find((p) =>
    (p.query || "").toLowerCase() === cleanMatch || stripLeadingEmoji(p.label).toLowerCase() === cleanMatch
  );
  if (existingCustom) {
    if (!cfg.activeIds.includes(existingCustom.id)) {
      cfg.activeIds.push(existingCustom.id);
      saveMediathekPresetConfig();
    }
    return existingCustom;
  }
  const customId = `custom_${cleanMatch.replace(/[^a-z0-9äöüß]+/g, "_")}_${Date.now().toString(36).slice(-4)}`;
  const customPreset = {
    id: customId,
    label: `🏷️ ${raw}`,
    query: raw,
    topics: null,
    group: "all_public",
    duration: "all",
    sort: "timestamp_desc",
    desc: `Eigene Suchgruppe für „${raw}“`,
    isCustom: true
  };
  cfg.customPresets = [...(cfg.customPresets || []), customPreset];
  cfg.activeIds.push(customId);
  saveMediathekPresetConfig();
  return customPreset;
}

function renderMediathekResultsHtml() {
  const mt = state.mediathek;
  const qClean = mt.query.trim();
  const ardSearchUrl = `https://www.ardmediathek.de/suche/${encodeURIComponent(qClean)}`;
  const zdfSearchUrl = `https://www.zdf.de/suche?q=${encodeURIComponent(qClean)}`;
  const activePresets = getActiveMediathekPresets();
  const alreadyRubric = !qClean || activePresets.some((p) =>
    (p.query || "").toLowerCase() === qClean.toLowerCase() ||
    p.label.replace(/^[^\p{L}\p{N}]+/u, "").trim().toLowerCase() === qClean.toLowerCase()
  );

  return `
    <div class="section-head">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <h3 class="section-title">
          ${qClean
            ? `${mt.searchScope === "topic" ? "Sendereihe" : "Treffer für"} „${esc(qClean)}“`
            : (findMediathekPresetById(mt.activePreset)?.label || "Aktuelle Sendungen")}
        </h3>
        ${qClean && !alreadyRubric ? `
          <button type="button" class="mini-btn" id="mt-save-query-as-rubric" title="Diese Suche dauerhaft als eigene Rubrik speichern">
            + Als Rubrik speichern
          </button>
        ` : ""}
      </div>
      <span class="section-sub">
        ${(() => {
          if (mt.loading) return "Suche läuft…";
          const ardCnt = mt.items.filter((x) => x.family === "ARD").length;
          const zdfCnt = mt.items.filter((x) => x.family === "ZDF").length;
          const splitText = (ardCnt > 0 && zdfCnt > 0) ? ` (${ardCnt} ARD • ${zdfCnt} ZDF)` : "";
          const totalText = mt.totalResults > mt.items.length ? ` von ${mt.totalResults.toLocaleString("de-DE")} Treffern` : "";
          const msText = mt.searchTimeMs ? ` • ${mt.searchTimeMs} ms` : "";
          return `${mt.items.length} angezeigt${splitText}${totalText}${msText}`;
        })()}
      </span>
    </div>

    ${mt.error ? `<div class="info-banner" style="border-color:var(--live);color:#fca5a5;">⚠️ ${esc(mt.error)}</div>` : ""}

    ${mt.loading && mt.items.length === 0
      ? `<div class="loading-state" style="padding:48px 20px;"><div class="spinner"></div><p>Durchsuche ARD &amp; ZDF Mediathek…</p></div>`
      : mt.items.length === 0
        ? `<div class="empty-state">
            <p style="margin:0 0 12px;">Keine Mediathek-Sendungen für diese Auswahl gefunden.</p>
            ${qClean ? `
              <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
                ${mt.group !== "all_public" || mt.singleChannel || mt.duration !== "all" ? `
                  <button type="button" class="btn btn-primary" id="mt-expand-all-channels">🔍 In allen Sendern &amp; Längen suchen</button>
                ` : ""}
                <a class="btn btn-secondary" href="${esc(ardSearchUrl)}" target="_blank" rel="noopener">Direkt in ARD Mediathek ↗</a>
                <a class="btn btn-secondary" href="${esc(zdfSearchUrl)}" target="_blank" rel="noopener">Direkt in ZDF Mediathek ↗</a>
              </div>
            ` : `<p style="margin:0;color:var(--text-muted);font-size:0.84rem;">Wähle eine andere Themen-Welt oder passe die Filter an.</p>`}
          </div>`
        : `${mt.viewMode === "list"
            ? renderMediathekList(mt.items)
            : `<div class="cards-grid">${mt.items.map(renderMediathekCard).join("")}</div>`}
           ${mt.hasMore ? `
             <div class="mt-load-more-wrap">
               <button type="button" class="btn btn-secondary" id="mt-load-more" ${mt.loading ? "disabled" : ""}>
                 ${mt.loading ? "Lade weitere…" : "Weitere Sendungen laden ↓"}
               </button>
             </div>
           ` : ""}`}
  `;
}

function bindMediathekResultEvents(container) {
  if (!container) return;
  const mt = state.mediathek;

  container.querySelector("#mt-load-more")?.addEventListener("click", () => {
    runMediathekSearch({ append: true });
  });

  container.querySelector("#mt-save-query-as-rubric")?.addEventListener("click", () => {
    const q = mt.query.trim();
    const added = addMediathekRubric(q);
    if (added) {
      mt.activePreset = added.id;
      renderActiveView();
      showToast(`Rubrik gespeichert: ${added.label}`);
    }
  });

  container.querySelector("#mt-expand-all-channels")?.addEventListener("click", () => {
    mt.group = "all_public";
    mt.singleChannel = "";
    mt.duration = "all";
    mt.timeframe = "all";
    mt.searchScope = "all";
    renderActiveView();
    runMediathekSearch();
  });

  container.querySelectorAll("[data-mt-open]").forEach((el) => {
    el.addEventListener("click", () => {
      const item = mt.items.find((x) => x.id === el.dataset.mtOpen);
      if (item) openMediathekModal(item, false);
    });
  });

  container.querySelectorAll("[data-mt-play]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const item = mt.items.find((x) => x.id === btn.dataset.mtPlay);
      if (item) openMediathekModal(item, true);
    });
  });

  container.querySelectorAll("[data-mt-save]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const item = mt.items.find((x) => x.id === btn.dataset.mtSave);
      if (!item) return;
      toggleWatchlist(buildMediathekWatchlistItem(item));
    });
  });
}

function updateMediathekResultsOnly() {
  const region = document.getElementById("mt-results-region");
  if (!region) {
    renderActiveView();
    return;
  }
  region.innerHTML = renderMediathekResultsHtml();
  bindMediathekResultEvents(region);
}

async function runMediathekSearch({ append = false } = {}) {
  const mt = state.mediathek;
  mt.loading = true;
  mt.error = "";
  if (!append) mt.offset = 0;
  if (state.activeView === "mediathek" && !state.searchQuery.trim()) {
    updateMediathekResultsOnly();
  }

  const activePresetObj = findMediathekPresetById(mt.activePreset);
  const presetTopics = activePresetObj?.topics && !mt.query.trim() ? activePresetObj.topics : null;
  const presetTopicFields = activePresetObj?.topicFields || null;

  try {
    const res = await searchMediathek({
      query: mt.query,
      topics: presetTopics,
      topicFields: presetTopicFields,
      searchScope: mt.searchScope,
      group: mt.group,
      singleChannel: mt.singleChannel,
      duration: mt.duration,
      timeframe: mt.timeframe,
      sort: mt.sort,
      includeAccessible: false,
      offset: mt.offset,
      size: 36
    });
    if (append) {
      const existingIds = new Set(mt.items.map((x) => x.id));
      mt.items = [...mt.items, ...res.items.filter((x) => !existingIds.has(x.id))];
    } else {
      mt.items = res.items;
    }
    mt.totalResults = res.totalResults;
    mt.searchTimeMs = res.searchTimeMs;
    mt.hasMore = res.hasMore;
    mt.offset += Math.max(36, res.rawCount || 36);
    mt.loadedOnce = true;
  } catch (err) {
    if (err?.name === "AbortError") return;
    mt.error = err?.message || "Mediathek gerade nicht erreichbar.";
  } finally {
    mt.loading = false;
    if (state.activeView === "mediathek" && !state.searchQuery.trim()) {
      // WICHTIG für iPhone/iOS: Nur #mt-results-region neu rendern!
      // Das Suchfeld #mt-search-input bleibt unangetastet im DOM, sodass die iPhone-Tastatur NIEMALS zuklappt!
      updateMediathekResultsOnly();
    }
  }
}

function renderMediathekCard(item) {
  const saved = isSaved(item.id);
  return `
    <article class="prog-card" data-mt-open="${esc(item.id)}">
      <div class="card-top">
        <span class="channel-pill" style="background:${esc(item.channelColor)}">${esc(item.channelLabel)}</span>
        <span class="time-label">
          ${item.isHd ? `<span class="mt-hd-tag">HD</span>` : ""}
          ${esc(item.dateText)}
        </span>
      </div>
      ${item.topic ? `<div class="mt-card-topic">${esc(item.topic)}</div>` : ""}
      <h3 class="card-title">${esc(item.title)}</h3>
      ${item.desc ? `<p class="card-desc">${esc(item.desc)}</p>` : ""}
      <div class="card-foot">
        <span class="genre-tag">${esc(item.durationText)}</span>
        <div class="card-mini-actions">
          ${item.streamUrl ? `<button class="mini-btn" data-mt-play="${esc(item.id)}" title="Direkt im HD-Player abspielen">▶ Play</button>` : ""}
          <button class="mini-btn ${saved ? "saved" : ""}" data-mt-save="${esc(item.id)}" title="Auf Merkliste setzen">
            ${saved ? "★ Gemerkt" : "☆ Merken"}
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderMediathekList(items) {
  return `
    <div class="mt-list">
      ${items.map((item) => {
        const saved = isSaved(item.id);
        return `
          <div class="mt-list-row" data-mt-open="${esc(item.id)}">
            <span class="nf-seen-date">${esc(item.dateText)}</span>
            <span class="channel-pill" style="background:${esc(item.channelColor)};justify-content:center;">${esc(item.channelLabel)}</span>
            <div style="min-width:0;">
              <div class="compact-title">${esc(item.title)}</div>
              <div class="compact-meta">
                ${item.topic ? `<strong>${esc(item.topic)}</strong> • ` : ""}${esc(item.durationText)}${item.isHd ? " • HD" : ""}
              </div>
            </div>
            <div class="card-mini-actions">
              ${item.streamUrl ? `<button class="mini-btn" data-mt-play="${esc(item.id)}" title="Direkt abspielen">▶</button>` : ""}
              <button class="mini-btn ${saved ? "saved" : ""}" data-mt-save="${esc(item.id)}" title="Merken">${saved ? "★" : "☆"}</button>
            </div>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function renderMediathekView() {
  const mt = state.mediathek;
  const activePresets = getActiveMediathekPresets();
  const addablePresets = getAddableMediathekCatalogPresets();
  const activeFilterCount =
    (mt.singleChannel ? 1 : 0) +
    (mt.duration !== "all" ? 1 : 0) +
    (mt.timeframe !== "all" ? 1 : 0) +
    (mt.searchScope !== "all" ? 1 : 0) +
    (mt.sort !== "timestamp_desc" ? 1 : 0);

  return `
    <section class="mt-hero-bar">
      <div class="mt-hero-top">
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <div class="mt-brand-badges">
            <span class="mt-badge-ard">ARD</span>
            <span class="mt-badge-zdf">ZDF</span>
          </div>
          <div>
            <h2 class="nf-hero-title">ARD &amp; ZDF Mediathek</h2>
            <div class="nf-hero-stats">
              <span>Über 200.000 Sendungen auf Abruf • Direkt im HD-Player oder in der offiziellen Mediathek</span>
            </div>
          </div>
        </div>
        <div class="view-switch">
          <button class="${mt.viewMode === "cards" ? "active" : ""}" data-mt-viewmode="cards">Karten</button>
          <button class="${mt.viewMode === "list" ? "active" : ""}" data-mt-viewmode="list">Liste</button>
        </div>
      </div>

      <form class="mt-search-form" id="mt-search-form">
        <div class="mt-search-input-wrap">
          <span class="search-icon" aria-hidden="true">⌕</span>
          <input type="search" id="mt-search-input" class="mt-search-input" value="${esc(mt.query)}" placeholder="Suche in ARD &amp; ZDF (Titel, Sendung, Schauspieler, Thema, Beschreibung)…" autocomplete="off" />
          <button type="button" class="icon-clear ${mt.query ? "" : "hidden"}" id="mt-clear-query" aria-label="Suche leeren">✕</button>
        </div>
        <button type="submit" class="btn btn-primary">Suchen</button>
        <button type="button" class="btn btn-secondary" id="mt-toggle-filters">
          ⚙ Filter${activeFilterCount ? ` (${activeFilterCount})` : ""} ${mt.filtersOpen ? "▴" : "▾"}
        </button>
      </form>

      ${mt.recentQueries.length ? `
        <div class="mt-search-history">
          <span>Zuletzt:</span>
          ${mt.recentQueries.map((rq) => `<button type="button" class="mini-btn" data-mt-recent="${esc(rq)}">${esc(rq)}</button>`).join("")}
        </div>
      ` : ""}

      <div class="mt-presets-row">
        ${activePresets.map((p) => `
          <span class="mt-preset-chip">
            <button type="button" class="pill-btn ${mt.activePreset === p.id ? "active" : ""}" data-mt-preset="${esc(p.id)}" title="${esc(p.desc || p.label)}">
              ${esc(p.label)}
              ${mt.managePresetsOpen ? `<span class="mt-preset-del" data-mt-remove-preset="${esc(p.id)}" title="Suchgruppe entfernen" role="button" aria-label="Entfernen">×</span>` : ""}
            </button>
          </span>
        `).join("")}
        <button type="button" class="pill-btn mt-preset-manage-btn ${mt.managePresetsOpen ? "active" : ""}" id="mt-toggle-manage-presets" title="Rubriken hinzufügen oder entfernen">
          ${mt.managePresetsOpen ? "✓ Fertig" : "+/- Rubrik"}
        </button>
      </div>

      ${mt.managePresetsOpen ? `
        <div class="mt-preset-manager">
          <form class="mt-preset-custom-form" id="mt-custom-preset-form">
            <input type="text" id="mt-custom-preset-input" class="mt-preset-custom-input" list="mt-rubric-suggestions" placeholder="Rubrik wählen oder neu eingeben (A–Z)…" autocomplete="off" />
            <datalist id="mt-rubric-suggestions">
              ${addablePresets.map((p) => `<option value="${esc(stripLeadingEmoji(p.label))}"></option>`).join("")}
            </datalist>
            <button type="submit" class="btn btn-primary" style="padding:7px 14px;font-size:0.82rem;">+ Hinzufügen</button>
          </form>
          <button type="button" class="mini-btn ${mt.managePoolOpen ? "saved" : ""}" id="mt-toggle-pool" title="Vorschlagsliste anzeigen &amp; Einträge endgültig löschen">
            ✎ Vorschlagsliste (${addablePresets.length}) ${mt.managePoolOpen ? "▴" : "▾"}
          </button>
          <button type="button" class="mini-btn" id="mt-presets-reset" title="Standard-Rubriken wiederherstellen">↺ Standard</button>

          ${mt.managePoolOpen ? `
            <div class="mt-preset-pool-box">
              <div class="mt-preset-pool-head">
                <span><strong>Vorschlagsliste (A–Z)</strong> • Klick auf Namen = zur Übersicht • <strong>×</strong> = endgültig löschen</span>
              </div>
              ${addablePresets.length ? `
                <div class="mt-preset-pool-list">
                  ${addablePresets.map((p) => `
                    <span class="mt-pool-chip">
                      <button type="button" class="mt-pool-add-btn" data-mt-pool-add="${esc(p.id)}" title="Wieder zur Übersicht hinzufügen">+ ${esc(p.label)}</button>
                      <button type="button" class="mt-preset-del" data-mt-purge-preset="${esc(p.id)}" title="Endgültig aus Vorschlagsliste löschen" aria-label="Endgültig löschen">×</button>
                    </span>
                  `).join("")}
                </div>
              ` : `<span style="font-size:0.8rem;color:var(--text-muted);">Alle Rubriken sind aktuell auf der Übersicht aktiv.</span>`}
            </div>
          ` : ""}
        </div>
      ` : ""}
    </section>

    <div class="mt-filters-panel">
      <div class="filter-pills">
        ${Object.entries(MEDIATHEK_GROUPS).map(([key, cfg]) => `
          <button type="button" class="pill-btn ${mt.group === key && !mt.singleChannel ? "active" : ""}" data-mt-group="${key}">${esc(cfg.label)}</button>
        `).join("")}
      </div>

      ${mt.filtersOpen ? `
        <div class="mt-select-grid" style="padding-top:8px;border-top:1px solid var(--border);">
          <label class="mt-select-pill">
            <span>Sender:</span>
            <select id="mt-single-channel">
              ${MEDIATHEK_SINGLE_CHANNELS.map((c) => `<option value="${esc(c.id)}" ${mt.singleChannel === c.id ? "selected" : ""}>${esc(c.label)}</option>`).join("")}
            </select>
          </label>

          <label class="mt-select-pill">
            <span>Laufzeit:</span>
            <select id="mt-duration">
              <option value="all" ${mt.duration === "all" ? "selected" : ""}>Alle (> 2 Min.)</option>
              <option value="short" ${mt.duration === "short" ? "selected" : ""}>Kurz (1–15 Min.)</option>
              <option value="medium" ${mt.duration === "medium" ? "selected" : ""}>Mittel (15–45 Min.)</option>
              <option value="long30" ${mt.duration === "long30" ? "selected" : ""}>Ab 30 Min.</option>
              <option value="long45" ${mt.duration === "long45" ? "selected" : ""}>Ab 45 Min.</option>
              <option value="film75" ${mt.duration === "film75" ? "selected" : ""}>Spielfilm (> 75 Min.)</option>
            </select>
          </label>

          <label class="mt-select-pill">
            <span>Zeitraum:</span>
            <select id="mt-timeframe">
              <option value="all" ${mt.timeframe === "all" ? "selected" : ""}>Alle Zeiträume</option>
              <option value="2d" ${mt.timeframe === "2d" ? "selected" : ""}>Heute &amp; Gestern</option>
              <option value="7d" ${mt.timeframe === "7d" ? "selected" : ""}>Letzte 7 Tage</option>
              <option value="30d" ${mt.timeframe === "30d" ? "selected" : ""}>Letzte 30 Tage</option>
              <option value="365d" ${mt.timeframe === "365d" ? "selected" : ""}>Letztes Jahr</option>
            </select>
          </label>

          <label class="mt-select-pill">
            <span>Suchbereich:</span>
            <select id="mt-scope">
              <option value="all" ${mt.searchScope === "all" ? "selected" : ""}>Überall (Titel, Reihe &amp; Text)</option>
              <option value="title" ${mt.searchScope === "title" ? "selected" : ""}>Nur Titel &amp; Sendung</option>
              <option value="topic" ${mt.searchScope === "topic" ? "selected" : ""}>Nur Sendereihe / Thema</option>
            </select>
          </label>

          <label class="mt-select-pill">
            <span>Sortierung:</span>
            <select id="mt-sort">
              <option value="timestamp_desc" ${mt.sort === "timestamp_desc" ? "selected" : ""}>Neueste zuerst</option>
              <option value="timestamp_asc" ${mt.sort === "timestamp_asc" ? "selected" : ""}>Älteste zuerst</option>
              <option value="duration_desc" ${mt.sort === "duration_desc" ? "selected" : ""}>Längste zuerst</option>
              <option value="duration_asc" ${mt.sort === "duration_asc" ? "selected" : ""}>Kürzeste zuerst</option>
            </select>
          </label>

          ${activeFilterCount > 0 ? `
            <button type="button" class="mini-btn" id="mt-reset-filters" title="Alle Filter auf Standard zurücksetzen">↺ Filter zurücksetzen</button>
          ` : ""}
        </div>
      ` : ""}
    </div>

    <div id="mt-results-region">
      ${renderMediathekResultsHtml()}
    </div>
  `;
}

function openMediathekModal(item, showPlayer = false, quality = "hd") {
  const modal = document.getElementById("detail-modal");
  const body = document.getElementById("modal-body");
  const saved = isSaved(item.id);
  const hasBothQualities = Boolean(item.streamHd && item.streamSd && item.streamHd !== item.streamSd);
  const activeStream = quality === "sd" && item.streamSd ? item.streamSd : (item.streamHd || item.streamUrl || item.streamSd || "");
  const channelLabel = item.channelLabel || item.channelName || "Mediathek";
  const family = item.family || (String(channelLabel).toUpperCase().includes("ZDF") ? "ZDF" : "ARD");
  const webUrl = item.webUrl || item.mediathek || "#";

  body.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap;">
      <span class="channel-pill" style="background:${esc(item.channelColor || "#1d4ed8")}">${esc(channelLabel)}</span>
      <span class="time-label">${item.dateText ? `${esc(item.dateText)} • ` : ""}${esc(item.durationText || item.genre || "")}${item.isHd ? " • HD" : ""}</span>
    </div>
    ${item.topic ? `<div class="mt-card-topic" style="margin-bottom:4px;">${esc(item.topic)}</div>` : ""}
    <h2 id="modal-title" class="modal-heading">${esc(item.title)}</h2>

    ${showPlayer && activeStream ? `
      <div class="mt-player-wrap">
        <video id="mt-active-video" class="mt-player-video" controls autoplay playsinline preload="metadata" src="${esc(activeStream)}">
          Dein Browser unterstützt das Video-Format nicht.
        </video>
      </div>
      ${hasBothQualities ? `
        <div style="display:flex;align-items:center;gap:8px;margin:-6px 0 12px;flex-wrap:wrap;">
          <span style="font-size:0.74rem;color:var(--text-muted);font-weight:600;">Qualität:</span>
          <button type="button" class="mini-btn ${quality !== "sd" ? "saved" : ""}" id="mt-qual-hd">HD (Standard)</button>
          <button type="button" class="mini-btn ${quality === "sd" ? "saved" : ""}" id="mt-qual-sd">SD (Datensparmodus)</button>
        </div>
      ` : ""}
    ` : ""}

    <p class="modal-desc">${esc(item.desc || "Keine ausführliche Beschreibung in der Mediathek hinterlegt.")}</p>

    <div class="modal-actions">
      ${activeStream && !showPlayer ? `<button type="button" class="btn btn-primary" id="mt-modal-play">▶ Direkt hier abspielen${item.isHd ? " (HD)" : ""}</button>` : ""}
      <a class="btn ${showPlayer || !activeStream ? "btn-primary" : "btn-secondary"}" href="${esc(webUrl)}" target="_blank" rel="noopener">In ${esc(family)} Mediathek ↗</a>
      <button type="button" class="btn btn-secondary" id="mt-modal-save">${saved ? "★ Gemerkt" : "☆ Merken"}</button>
      ${item.topic ? `<button type="button" class="btn btn-secondary" id="mt-modal-series">🔍 Alle Folgen „${esc(item.topic.slice(0, 24))}“</button>` : ""}
      ${activeStream ? `<a class="btn btn-secondary" href="${esc(activeStream)}" target="_blank" rel="noopener" download>⬇ ${quality === "sd" ? "SD" : "HD"}-Stream</a>` : ""}
    </div>
  `;

  modal.classList.remove("hidden");

  document.getElementById("mt-modal-play")?.addEventListener("click", () => {
    openMediathekModal(item, true, quality);
  });

  const switchQuality = (nextQual) => {
    const vid = document.getElementById("mt-active-video");
    const pos = vid ? vid.currentTime : 0;
    openMediathekModal(item, true, nextQual);
    const newVid = document.getElementById("mt-active-video");
    if (newVid && pos > 1) {
      newVid.addEventListener("loadedmetadata", () => {
        try { newVid.currentTime = pos; } catch {}
      }, { once: true });
    }
  };
  document.getElementById("mt-qual-hd")?.addEventListener("click", () => switchQuality("hd"));
  document.getElementById("mt-qual-sd")?.addEventListener("click", () => switchQuality("sd"));

  document.getElementById("mt-modal-save")?.addEventListener("click", (e) => {
    toggleWatchlist(buildMediathekWatchlistItem(item));
    const nowSaved = isSaved(item.id);
    e.currentTarget.textContent = nowSaved ? "★ Gemerkt" : "☆ Merken";
  });

  document.getElementById("mt-modal-series")?.addEventListener("click", () => {
    closeDetailModal();
    const mt = state.mediathek;
    mt.query = item.topic;
    mt.searchScope = "topic";
    mt.duration = "all";
    mt.timeframe = "all";
    mt.activePreset = "";
    rememberMediathekQuery(item.topic);
    switchView("mediathek");
    runMediathekSearch();
  });
}

function renderWatchlistView() {
  const items = state.watchlist.slice().sort((a, b) => (a.start || "9999").localeCompare(b.start || "9999"));
  return `
    <div class="section-head">
      <h2 class="section-title">🔖 Deine Merkliste (${items.length})</h2>
      ${items.length ? `
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-primary" id="export-all-ics">📅 Alle in Kalender (.ics)</button>
          <button class="btn btn-secondary" id="clear-watchlist-btn">Leeren</button>
        </div>
      ` : ""}
    </div>

    ${items.length === 0
      ? `<div class="empty-state">Deine Merkliste ist noch leer. Tippe bei einer TV-Sendung, einem Fußballspiel oder einem Netflix-Titel auf <strong>☆ Merken</strong>, um deinen persönlichen 14-Tage-Plan zusammenzustellen.</div>`
      : `<div class="cards-grid">${items.map((it) => `
          <article class="prog-card" data-saved-open="${esc(it.id)}">
            <div class="card-top">
              <span class="channel-pill" style="background:${esc(it.channelColor || "#e50914")}">${esc(it.channelName || "Netflix")}</span>
              <span class="time-label">${it.startTime ? `${esc(formatGermanDate(it.date || ""))} • ${esc(it.startTime)}` : "On Demand"}</span>
            </div>
            <h3 class="card-title">${esc(it.title)}</h3>
            ${it.subtitle ? `<div class="card-subtitle">${esc(it.subtitle)}</div>` : ""}
            <div class="card-foot">
              <span class="genre-tag">${esc(it.genre || it.type || "Highlight")}</span>
              <div class="card-mini-actions">
                ${it.start ? `<button class="mini-btn" data-ics-one="${esc(it.id)}">📅 .ics</button>` : ""}
                <button class="mini-btn saved" data-remove-saved="${esc(it.id)}">✕ Entfernen</button>
              </div>
            </div>
          </article>
        `).join("")}</div>`}
  `;
}

// Main Render Dispatcher
function renderActiveView() {
  const root = document.getElementById("view-root");
  const dateStripWrap = document.getElementById("date-strip-wrap");

  const showDateStrip = !state.searchQuery.trim() && ["foryou", "tv", "football"].includes(state.activeView);
  dateStripWrap.classList.toggle("hidden", !showDateStrip);

  if (state.searchQuery.trim()) {
    root.innerHTML = renderSearchView();
  } else if (state.activeView === "foryou") {
    root.innerHTML = renderForYouView();
  } else if (state.activeView === "tv") {
    root.innerHTML = renderTvView();
  } else if (state.activeView === "mediathek") {
    root.innerHTML = renderMediathekView();
  } else if (state.activeView === "football") {
    root.innerHTML = renderFootballView();
  } else if (state.activeView === "netflix") {
    root.innerHTML = renderNetflixView();
  } else if (state.activeView === "watchlist") {
    root.innerHTML = renderWatchlistView();
  }

  bindViewEvents();
}

function findProgram(id, dateStr) {
  const day = state.daysCache.get(dateStr);
  if (day) {
    const found = day.programmes.find((p) => p.id === id);
    if (found) return { ...found, date: dateStr };
  }
  for (const [dk, d] of state.daysCache.entries()) {
    const found = d.programmes.find((p) => p.id === id);
    if (found) return { ...found, date: dk };
  }
  return null;
}

function openNetflixRecModal(r) {
  const modal = document.getElementById("detail-modal");
  const body = document.getElementById("modal-body");
  const saved = isSaved(r.id);

  body.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap;">
      <span class="match-badge">${r.matchPct} % Match</span>
      <span class="time-label">Netflix • ${esc(r.type)}${r.year ? ` • ${r.year}` : ""}</span>
    </div>
    <h2 id="modal-title" class="modal-heading">${esc(r.title)}</h2>
    <div class="card-subtitle" style="margin:4px 0 10px;">💡 ${esc(r.reason)}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      ${(r.genres || []).map((g) => `<span class="genre-tag">${esc(g)}</span>`).join("")}
    </div>
    <p class="modal-desc">${esc(r.desc || "")}</p>
    <div class="modal-actions">
      <a class="btn btn-primary" href="${esc(r.url)}" target="_blank" rel="noopener">Auf Netflix öffnen ↗</a>
      <button class="btn btn-secondary" id="rec-modal-watch">▶ Schau ich</button>
      <button class="btn btn-secondary" id="rec-modal-seen">✓ Gesehen</button>
      <button class="btn btn-secondary" id="rec-modal-save">${saved ? "★ Gemerkt" : "☆ Merken"}</button>
    </div>
  `;

  modal.classList.remove("hidden");

  document.getElementById("rec-modal-watch")?.addEventListener("click", () => {
    upsertNfHistoryItem({ title: r.title, type: r.type, status: "watching" });
    modal.classList.add("hidden");
    renderActiveView();
    showToast(`„${r.title}“ zu Weitersehen hinzugefügt`);
  });

  document.getElementById("rec-modal-seen")?.addEventListener("click", () => {
    upsertNfHistoryItem({ title: r.title, type: r.type, status: "completed" });
    modal.classList.add("hidden");
    renderActiveView();
    showToast(`„${r.title}“ als gesehen markiert`);
  });

  document.getElementById("rec-modal-save")?.addEventListener("click", () => {
    toggleWatchlist({
      id: r.id,
      title: r.title,
      subtitle: `Netflix Empfehlung (${r.matchPct} % Match) • ${r.type}`,
      desc: r.desc,
      channelName: "Netflix",
      channelColor: "#e50914",
      genre: r.type,
      mediathek: r.url
    });
    openNetflixRecModal(r);
  });
}

function openDetailModal(item) {
  const modal = document.getElementById("detail-modal");
  const body = document.getElementById("modal-body");
  const saved = isSaved(item.id);
  const darkText = item.channelColor === "#facc15" ? "dark-text" : "";

  body.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap;">
      <span class="channel-pill ${darkText}" style="background:${esc(item.channelColor || "#e50914")}">${esc(item.channelName || "Netflix")}</span>
      <span class="time-label">${item.date ? `${esc(formatFullDate(item.date))} • ` : ""}${item.startTime ? `${esc(item.startTime)}–${esc(item.endTime || "")}` : "Auf Abruf"}</span>
    </div>
    <h2 id="modal-title" class="modal-heading">${esc(item.title)}</h2>
    ${item.subtitle ? `<div class="card-subtitle" style="margin:4px 0 8px;">${esc(item.subtitle)}</div>` : ""}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
      ${item.genre ? `<span class="genre-tag">${esc(item.genre)}</span>` : ""}
      ${item.durationMin ? `<span class="genre-tag">${item.durationMin} Min.</span>` : ""}
      ${item.year ? `<span class="genre-tag">${esc(item.year)}</span>` : ""}
    </div>
    <p class="modal-desc">${esc(item.desc || "Keine ausführliche Beschreibung im EPG hinterlegt.")}</p>
    <div class="modal-actions">
      <button class="btn btn-primary" id="modal-save-btn">${saved ? "★ Auf deiner Merkliste" : "☆ Auf Merkliste setzen"}</button>
      ${item.start ? `<button class="btn btn-secondary" id="modal-ics-btn">📅 In Kalender (.ics)</button>` : ""}
      ${item.mediathek ? `<a class="btn btn-secondary" href="${esc(item.mediathek)}" target="_blank" rel="noopener">Direkt öffnen ↗</a>` : ""}
    </div>
  `;

  modal.classList.remove("hidden");

  document.getElementById("modal-save-btn").addEventListener("click", () => {
    toggleWatchlist(item);
    openDetailModal(item);
  });
  document.getElementById("modal-ics-btn")?.addEventListener("click", () => {
    downloadIcs([item], `${item.id}.ics`);
  });
}

function renderChannelsManagerList() {
  const listEl = document.getElementById("channels-manager-list");
  const modalSheet = listEl.closest(".modal-sheet");
  const enabledSet = getEnabledChannelSet();
  const favSet = new Set(state.favoriteChannels);
  const ordered = getOrderedChannels();

  listEl.innerHTML = ordered.map((ch) => {
    const isOn = enabledSet.has(ch.id);
    const isFav = favSet.has(ch.id);
    return `
      <div class="channel-row ${isOn ? "" : "disabled"}" data-ch-id="${ch.id}">
        <span class="drag-handle" title="Halten &amp; nach oben/unten ziehen" aria-label="Verschieben">⋮⋮</span>
        <div class="channel-row-left" data-mgr-enable="${ch.id}">
          <span class="channel-dot" style="background:${ch.color}"></span>
          <span class="channel-row-name">${esc(ch.name)}</span>
        </div>
        <div class="channel-row-actions">
          <button type="button" class="fav-star-btn ${isFav ? "active" : ""}" data-mgr-fav="${ch.id}" title="Als Lieblingssender markieren">
            ${isFav ? "★" : "☆"}
          </button>
          <button type="button" class="ch-enable-btn ${isOn ? "" : "off"}" data-mgr-enable="${ch.id}">
            ${isOn ? "Aktiv" : "Aus"}
          </button>
        </div>
      </div>
    `;
  }).join("");

  // Rock-solid Touch (iOS Safari) + Mouse Drag & Drop mit Window-Listenern (kein pointercancel bei DOM-Move!)
  function startRowDrag(row, startClientY, isTouch) {
    row.classList.add("dragging");
    if (modalSheet) modalSheet.style.overflowY = "hidden";

    let lastClientY = startClientY;
    let scrollRaf = null;

    const autoScroll = () => {
      if (modalSheet) {
        const rect = modalSheet.getBoundingClientRect();
        const edge = 68;
        if (lastClientY < rect.top + edge) {
          modalSheet.scrollTop -= 10;
        } else if (lastClientY > rect.bottom - edge) {
          modalSheet.scrollTop += 10;
        }
      }
      scrollRaf = requestAnimationFrame(autoScroll);
    };
    scrollRaf = requestAnimationFrame(autoScroll);

    const reorderAtY = (clientY) => {
      lastClientY = clientY;
      const siblings = [...listEl.querySelectorAll(".channel-row:not(.dragging)")];
      let targetBefore = null;
      for (const sib of siblings) {
        const box = sib.getBoundingClientRect();
        if (clientY < box.top + box.height / 2) {
          targetBefore = sib;
          break;
        }
      }
      if (targetBefore) {
        if (row.nextElementSibling !== targetBefore) {
          listEl.insertBefore(row, targetBefore);
        }
      } else if (listEl.lastElementChild !== row) {
        listEl.appendChild(row);
      }
    };

    const onTouchMove = (ev) => {
      if (ev.cancelable) ev.preventDefault();
      const t = ev.touches[0];
      if (t) reorderAtY(t.clientY);
    };

    const onMouseMove = (ev) => {
      ev.preventDefault();
      reorderAtY(ev.clientY);
    };

    const finishDrag = () => {
      cancelAnimationFrame(scrollRaf);
      row.classList.remove("dragging");
      if (modalSheet) modalSheet.style.overflowY = "";
      if (isTouch) {
        window.removeEventListener("touchmove", onTouchMove, { passive: false });
        window.removeEventListener("touchend", finishDrag);
        window.removeEventListener("touchcancel", finishDrag);
      } else {
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", finishDrag);
      }
      const newOrder = [...listEl.querySelectorAll(".channel-row")].map((r) => r.dataset.chId);
      state.channelOrder = newOrder;
      saveJson(STORAGE_KEYS.channelOrder, state.channelOrder);
    };

    if (isTouch) {
      window.addEventListener("touchmove", onTouchMove, { passive: false });
      window.addEventListener("touchend", finishDrag);
      window.addEventListener("touchcancel", finishDrag);
    } else {
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", finishDrag);
    }
  }

  listEl.querySelectorAll(".drag-handle").forEach((handle) => {
    handle.addEventListener("touchstart", (e) => {
      const row = handle.closest(".channel-row");
      const t = e.touches[0];
      if (!row || !t) return;
      if (e.cancelable) e.preventDefault();
      startRowDrag(row, t.clientY, true);
    }, { passive: false });

    handle.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      const row = handle.closest(".channel-row");
      if (!row) return;
      e.preventDefault();
      startRowDrag(row, e.clientY, false);
    });
  });

  listEl.querySelectorAll("[data-mgr-enable]").forEach((el) => {
    el.addEventListener("click", () => {
      const id = el.dataset.mgrEnable;
      const set = getEnabledChannelSet();
      if (set.has(id)) set.delete(id);
      else set.add(id);
      state.enabledChannels = [...set];
      saveJson(STORAGE_KEYS.enabledChannels, state.enabledChannels);
      renderChannelsManagerList();
    });
  });

  listEl.querySelectorAll("[data-mgr-fav]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.mgrFav;
      const set = new Set(state.favoriteChannels);
      if (set.has(id)) set.delete(id);
      else {
        set.add(id);
        if (!state.enabledChannels.includes(id)) {
          state.enabledChannels.push(id);
          saveJson(STORAGE_KEYS.enabledChannels, state.enabledChannels);
        }
      }
      state.favoriteChannels = [...set];
      saveJson(STORAGE_KEYS.favorites, state.favoriteChannels);
      renderChannelsManagerList();
    });
  });
}

function openChannelsModal() {
  renderChannelsManagerList();
  switchSettingsTab("channels");
  document.getElementById("channels-modal").classList.remove("hidden");
}

function bindViewEvents() {
  const root = document.getElementById("view-root");

  // Radar form
  root.querySelector("#radar-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = root.querySelector("#radar-input");
    const val = input.value.trim();
    if (!val) return;
    if (!state.radarTerms.some((t) => t.toLowerCase() === val.toLowerCase())) {
      state.radarTerms.unshift(val);
      saveJson(STORAGE_KEYS.radar, state.radarTerms);
      renderDateStrip();
      renderActiveView();
      showToast(`Radar-Begriff „${val}“ hinzugefügt`);
    }
  });

  root.querySelectorAll("[data-remove-radar]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const term = btn.dataset.removeRadar;
      state.radarTerms = state.radarTerms.filter((t) => t !== term);
      saveJson(STORAGE_KEYS.radar, state.radarTerms);
      renderDateStrip();
      renderActiveView();
    });
  });

  // Quick jumps
  root.querySelectorAll("[data-jump-tv]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tvTimeMode = btn.dataset.jumpTv;
      state.tvFromTime = "";
      switchView("tv");
    });
  });

  root.querySelectorAll("[data-switch-view]").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.switchView));
  });

  // TV Time Mode & Dropdown
  root.querySelectorAll("[data-time-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tvTimeMode = btn.dataset.timeMode;
      state.tvFromTime = "";
      renderActiveView();
    });
  });

  root.querySelector("#tv-from-time")?.addEventListener("change", (e) => {
    const val = e.target.value;
    if (val) {
      state.tvTimeMode = "from";
      state.tvFromTime = val;
    } else {
      state.tvTimeMode = "all";
      state.tvFromTime = "";
    }
    renderActiveView();
  });

  // TV Genres Multi-Select
  root.querySelector("[data-genre-reset]")?.addEventListener("click", () => {
    state.tvGenres = [];
    renderActiveView();
  });

  root.querySelectorAll("[data-genre-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const g = btn.dataset.genreToggle;
      if (state.tvGenres.includes(g)) {
        state.tvGenres = state.tvGenres.filter((x) => x !== g);
      } else {
        state.tvGenres = [...state.tvGenres, g];
      }
      renderActiveView();
    });
  });

  // Toggle collapsible channel filter bar
  root.querySelector("#toggle-ch-filter-btn")?.addEventListener("click", () => {
    state.tvChannelFilterOpen = !state.tvChannelFilterOpen;
    renderActiveView();
  });

  // TV Channels Multi-Select
  root.querySelector("[data-ch-reset]")?.addEventListener("click", () => {
    state.tvChannels = [];
    renderActiveView();
  });

  root.querySelector("[data-ch-favs]")?.addEventListener("click", () => {
    const enabled = getEnabledChannelSet();
    const favActive = state.favoriteChannels.filter((id) => enabled.has(id));
    state.tvChannels = favActive;
    renderActiveView();
  });

  root.querySelectorAll("[data-ch-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.chToggle;
      if (state.tvChannels.includes(id)) {
        state.tvChannels = state.tvChannels.filter((x) => x !== id);
      } else {
        state.tvChannels = [...state.tvChannels, id];
      }
      renderActiveView();
    });
  });

  root.querySelector("#inline-manage-channels")?.addEventListener("click", openChannelsModal);

  // View Mode Switch (Karten / Zeitliste / Vergleich)
  root.querySelectorAll("[data-viewmode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tvViewMode = btn.dataset.viewmode;
      localStorage.setItem(STORAGE_KEYS.viewMode, state.tvViewMode);
      renderActiveView();
    });
  });

  // Bridge from global search → ARD & ZDF Mediathek
  root.querySelector("#jump-search-mediathek")?.addEventListener("click", () => {
    const q = state.searchQuery.trim();
    const gInput = document.getElementById("global-search");
    if (gInput) gInput.value = "";
    document.getElementById("clear-search")?.classList.add("hidden");
    state.searchQuery = "";
    state.mediathek.query = q;
    state.mediathek.activePreset = "";
    state.mediathek.duration = "all";
    rememberMediathekQuery(q);
    switchView("mediathek");
    runMediathekSearch();
  });

  // Mediathek Events
  const mt = state.mediathek;
  root.querySelector("#mt-search-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    clearTimeout(mtDebounceTimer);
    const inp = root.querySelector("#mt-search-input");
    mt.query = inp?.value.trim() || "";
    mt.activePreset = "";
    if (mt.query) {
      mt.duration = mt.duration === "long30" ? "all" : mt.duration;
      rememberMediathekQuery(mt.query);
    }
    inp?.blur();
    renderActiveView();
    runMediathekSearch();
  });

  root.querySelector("#mt-search-input")?.addEventListener("input", (e) => {
    mt.query = e.target.value;
    mt.activePreset = "";
    // Clear-Button & Preset-Markierung direkt im DOM aktualisieren (kein Re-Render → iPhone-Tastatur bleibt stabil!)
    document.getElementById("mt-clear-query")?.classList.toggle("hidden", !mt.query);
    root.querySelectorAll("[data-mt-preset].active").forEach((b) => b.classList.remove("active"));
    // Bei Textsuche automatisch das >30-Min-Limit der Startseite aufheben, damit auch kürzere Folgen gefunden werden!
    if (mt.query.trim().length >= 2 && mt.duration === "long30") {
      mt.duration = "all";
      const durSel = document.getElementById("mt-duration");
      if (durSel) durSel.value = "all";
    }
    clearTimeout(mtDebounceTimer);
    mtDebounceTimer = setTimeout(() => {
      if (mt.query.trim().length >= 2 || mt.query.trim().length === 0) {
        runMediathekSearch();
      }
    }, 420);
  });

  root.querySelector("#mt-clear-query")?.addEventListener("click", () => {
    mt.query = "";
    mt.activePreset = "";
    mt.duration = "all";
    renderActiveView();
    runMediathekSearch();
  });

  root.querySelector("#mt-toggle-filters")?.addEventListener("click", () => {
    mt.filtersOpen = !mt.filtersOpen;
    renderActiveView();
  });

  root.querySelectorAll("[data-mt-recent]").forEach((btn) => {
    btn.addEventListener("click", () => {
      mt.query = btn.dataset.mtRecent;
      mt.activePreset = "";
      mt.duration = "all";
      renderActiveView();
      runMediathekSearch();
    });
  });

  root.querySelector("#mt-toggle-manage-presets")?.addEventListener("click", () => {
    mt.managePresetsOpen = !mt.managePresetsOpen;
    if (!mt.managePresetsOpen) mt.managePoolOpen = false;
    renderActiveView();
  });

  root.querySelector("#mt-toggle-pool")?.addEventListener("click", () => {
    mt.managePoolOpen = !mt.managePoolOpen;
    renderActiveView();
  });

  // Aus Übersicht entfernen → bleibt im alphabetischen Dropdown-Pool erhalten!
  root.querySelectorAll("[data-mt-remove-preset]").forEach((del) => {
    del.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = del.dataset.mtRemovePreset;
      const cfg = getMediathekPresetConfig();
      const removed = findMediathekPresetById(id);
      cfg.activeIds = cfg.activeIds.filter((x) => x !== id);
      saveMediathekPresetConfig();
      if (mt.activePreset === id) {
        mt.activePreset = "";
        mt.query = "";
        mt.duration = "all";
        renderActiveView();
        runMediathekSearch();
      } else {
        renderActiveView();
      }
      showToast(`Aus Übersicht entfernt (jetzt in Vorschlagsliste): ${removed ? removed.label : ""}`);
    });
  });

  // Aus Vorschlagsliste wieder auf Übersicht holen
  root.querySelectorAll("[data-mt-pool-add]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.mtPoolAdd;
      const cfg = getMediathekPresetConfig();
      if (!cfg.activeIds.includes(id)) {
        cfg.activeIds.push(id);
        saveMediathekPresetConfig();
      }
      const added = findMediathekPresetById(id);
      renderActiveView();
      showToast(`Wieder auf Übersicht: ${added ? added.label : ""}`);
    });
  });

  // Endgültig aus Vorschlagsliste löschen
  root.querySelectorAll("[data-mt-purge-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.mtPurgePreset;
      const cfg = getMediathekPresetConfig();
      const target = findMediathekPresetById(id);
      cfg.activeIds = cfg.activeIds.filter((x) => x !== id);
      if (target?.isCustom) {
        cfg.customPresets = (cfg.customPresets || []).filter((x) => x.id !== id);
      } else {
        if (!cfg.deletedCatalogIds.includes(id)) cfg.deletedCatalogIds.push(id);
      }
      saveMediathekPresetConfig();
      renderActiveView();
      showToast(`Endgültig gelöscht: ${target ? target.label : ""}`);
    });
  });

  root.querySelector("#mt-custom-preset-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = root.querySelector("#mt-custom-preset-input");
    const added = addMediathekRubric(inp?.value || "");
    if (!added) return;
    renderActiveView();
    showToast(`Rubrik hinzugefügt: ${added.label}`);
  });

  root.querySelector("#mt-presets-reset")?.addEventListener("click", () => {
    state.mediathek.presetConfig = {
      activeIds: MEDIATHEK_PRESETS.map((p) => p.id),
      customPresets: [],
      deletedCatalogIds: []
    };
    saveMediathekPresetConfig();
    renderActiveView();
    showToast("Standard-Rubriken wiederhergestellt");
  });

  root.querySelectorAll("[data-mt-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = findMediathekPresetById(btn.dataset.mtPreset);
      if (!p) return;
      mt.activePreset = p.id;
      mt.query = p.query;
      mt.group = p.group;
      mt.singleChannel = "";
      mt.duration = p.duration;
      mt.sort = p.sort;
      mt.searchScope = "all";
      renderActiveView();
      runMediathekSearch();
    });
  });

  root.querySelectorAll("[data-mt-group]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextGroup = btn.dataset.mtGroup;
      mt.group = nextGroup;
      mt.singleChannel = "";
      const curPreset = findMediathekPresetById(mt.activePreset);
      if (curPreset && !mt.query.trim() && curPreset.group !== nextGroup && (curPreset.group === "ard" || curPreset.group === "zdf") && (nextGroup === "ard" || nextGroup === "zdf")) {
        mt.activePreset = "";
      }
      renderActiveView();
      runMediathekSearch();
    });
  });

  root.querySelector("#mt-single-channel")?.addEventListener("change", (e) => {
    mt.singleChannel = e.target.value;
    renderActiveView();
    runMediathekSearch();
  });
  root.querySelector("#mt-duration")?.addEventListener("change", (e) => {
    mt.duration = e.target.value;
    renderActiveView();
    runMediathekSearch();
  });
  root.querySelector("#mt-timeframe")?.addEventListener("change", (e) => {
    mt.timeframe = e.target.value;
    renderActiveView();
    runMediathekSearch();
  });
  root.querySelector("#mt-scope")?.addEventListener("change", (e) => {
    mt.searchScope = e.target.value;
    renderActiveView();
    runMediathekSearch();
  });
  root.querySelector("#mt-sort")?.addEventListener("change", (e) => {
    mt.sort = e.target.value;
    renderActiveView();
    runMediathekSearch();
  });
  root.querySelector("#mt-reset-filters")?.addEventListener("click", () => {
    mt.singleChannel = "";
    mt.duration = "all";
    mt.timeframe = "all";
    mt.searchScope = "all";
    mt.sort = "timestamp_desc";
    renderActiveView();
    runMediathekSearch();
  });

  root.querySelectorAll("[data-mt-viewmode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      mt.viewMode = btn.dataset.mtViewmode;
      localStorage.setItem(STORAGE_KEYS.mediathekViewMode, mt.viewMode);
      renderActiveView();
    });
  });

  bindMediathekResultEvents(root.querySelector("#mt-results-region"));

  // Football & Netflix filters
  root.querySelectorAll("[data-fb-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.footballFilter = btn.dataset.fbFilter;
      renderActiveView();
    });
  });

  root.querySelectorAll("[data-fb-viewmode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.footballViewMode = btn.dataset.fbViewmode;
      localStorage.setItem(STORAGE_KEYS.footballViewMode, state.footballViewMode);
      renderActiveView();
    });
  });
  root.querySelectorAll("[data-nf-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.netflixFilter = btn.dataset.nfFilter;
      renderActiveView();
    });
  });

  root.querySelector("#toggle-nf-films-order")?.addEventListener("click", () => {
    state.netflixTop10FilmsDesc = !state.netflixTop10FilmsDesc;
    renderActiveView();
  });

  root.querySelector("#toggle-nf-series-order")?.addEventListener("click", () => {
    state.netflixTop10SeriesDesc = !state.netflixTop10SeriesDesc;
    renderActiveView();
  });

  // Netflix Personal Hub Events
  root.querySelectorAll("[data-nf-subtab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.netflixSubTab = btn.dataset.nfSubtab;
      renderActiveView();
    });
  });

  root.querySelectorAll("[data-nf-type]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.netflixTypeFilter = btn.dataset.nfType;
      renderActiveView();
    });
  });

  root.querySelector("#toggle-nf-refresh-btn")?.addEventListener("click", () => {
    state.netflixRefreshOpen = !state.netflixRefreshOpen;
    renderActiveView();
  });

  root.querySelectorAll("[data-nf-profile]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.netflixActiveProfile = btn.dataset.nfProfile;
      saveNfProfiles();
      renderActiveView();
      showToast(`Netflix-Profil „${state.netflixActiveProfile}“ aktiv`);
    });
  });

  root.querySelector("#nf-add-profile-btn")?.addEventListener("click", () => {
    const name = window.prompt("Name für das neue Netflix-Profil (z. B. Partner, Familie):");
    const clean = (name || "").trim();
    if (!clean) return;
    if (!state.netflixProfiles[clean]) {
      state.netflixProfiles[clean] = { name: clean, history: [], importedAt: null };
    }
    state.netflixActiveProfile = clean;
    saveNfProfiles();
    renderActiveView();
    showToast(`Profil „${clean}“ angelegt`);
  });

  async function handleNetflixCsvFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseNetflixCsv(text);
      if (!parsed.length) {
        showToast("Keine gültigen Netflix-Einträge in der CSV gefunden.");
        return;
      }
      const prof = getActiveNfProfile();
      const prevMap = new Map((prof.history || []).map((h) => [h.title.toLowerCase(), h]));
      let addedCount = 0;
      prof.history = parsed.map((item) => {
        const prev = prevMap.get(item.title.toLowerCase());
        if (prev) {
          return {
            ...item,
            rating: prev.rating || 0,
            status: prev.status === "completed" && item.episodesWatched <= prev.episodesWatched
              ? "completed"
              : (prev.status === "watching" ? "watching" : item.status)
          };
        }
        addedCount++;
        return item;
      });
      prof.importedAt = new Intl.DateTimeFormat("de-DE", {
        day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit"
      }).format(new Date());
      saveNfProfiles();
      state.netflixRefreshOpen = false;
      renderActiveView();
      const syncHint = isSyncConfigured() ? " • ☁️ Sync aufs iPhone läuft" : "";
      showToast(`⚡ 10s-Refresh: +${addedCount} neu (${parsed.length} gesamt) für „${prof.name}“${syncHint}`);
    } catch {
      showToast("CSV konnte nicht gelesen werden.");
    }
  }

  root.querySelector("#nf-csv-input")?.addEventListener("change", (e) => {
    handleNetflixCsvFile(e.target.files?.[0]);
  });

  const dropzone = root.querySelector("#nf-dropzone");
  if (dropzone) {
    ["dragenter", "dragover"].forEach((ev) => {
      dropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        dropzone.classList.add("drag-over");
      });
    });
    ["dragleave", "drop"].forEach((ev) => {
      dropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        dropzone.classList.remove("drag-over");
      });
    });
    dropzone.addEventListener("drop", (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) handleNetflixCsvFile(file);
    });
  }

  root.querySelector("#nf-load-demo-btn")?.addEventListener("click", () => {
    const prof = getActiveNfProfile();
    prof.history = getDemoNetflixHistory();
    prof.importedAt = "Demo";
    saveNfProfiles();
    renderActiveView();
    showToast("Beispieldaten geladen – schau dir deine Match-Vorschläge an!");
  });

  root.querySelector("#nf-clear-history-btn")?.addEventListener("click", () => {
    const prof = getActiveNfProfile();
    prof.history = [];
    prof.importedAt = null;
    saveNfProfiles();
    renderActiveView();
    showToast(`Verlauf für „${prof.name}“ geleert`);
  });

  root.querySelector("#nf-manual-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const title = root.querySelector("#nf-manual-title").value.trim();
    const type = root.querySelector("#nf-manual-type").value;
    const status = root.querySelector("#nf-manual-status").value;
    if (!title) return;
    upsertNfHistoryItem({ title, type, status });
    renderActiveView();
    showToast(`„${title}“ gespeichert`);
  });

  root.querySelector("#nf-history-search")?.addEventListener("input", (e) => {
    state.netflixHistoryQuery = e.target.value;
    renderActiveView();
    const el = document.getElementById("nf-history-search");
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  });

  root.querySelectorAll("[data-nf-quick-add]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const title = btn.dataset.nfQuickAdd;
      const type = btn.dataset.nfQuickType || "Serie";
      const status = btn.dataset.nfQuickStatus || "watching";
      upsertNfHistoryItem({ title, type, status });
      renderActiveView();
      showToast(status === "watching" ? `„${title}“ zu Weitersehen hinzugefügt` : `„${title}“ als gesehen markiert`);
    });
  });

  root.querySelectorAll("[data-nf-set-status]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.nfSetStatus;
      const next = btn.dataset.nfNextStatus;
      const prof = getActiveNfProfile();
      const item = prof.history.find((h) => h.id === id);
      if (!item) return;
      item.status = next;
      saveNfProfiles();
      renderActiveView();
      showToast(next === "completed" ? `„${item.title}“ als beendet markiert` : `„${item.title}“ zurück auf Weitersehen`);
    });
  });

  root.querySelectorAll("[data-nf-rate]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.nfRate;
      const val = Number(btn.dataset.nfRateVal);
      const prof = getActiveNfProfile();
      const item = prof.history.find((h) => h.id === id);
      if (!item) return;
      item.rating = item.rating === val ? 0 : val;
      saveNfProfiles();
      renderActiveView();
      showToast(item.rating === 1 ? "👍 Top – Empfehlungen verfeinert!" : item.rating === -1 ? "👎 Weniger davon empfohlen" : "Bewertung entfernt");
    });
  });

  root.querySelectorAll("[data-nf-delete]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.nfDelete;
      const prof = getActiveNfProfile();
      prof.history = prof.history.filter((h) => h.id !== id);
      saveNfProfiles();
      renderActiveView();
      showToast("Titel aus Verlauf entfernt");
    });
  });

  root.querySelectorAll("[data-open-rec]").forEach((el) => {
    el.addEventListener("click", () => {
      const prof = getActiveNfProfile();
      const { recommendations } = generateRecommendations(prof.history || [], state.netflix, state.radarTerms);
      const r = recommendations.find((x) => x.id === el.dataset.openRec);
      if (!r) return;
      openNetflixRecModal(r);
    });
  });

  root.querySelectorAll("[data-save-rec]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const prof = getActiveNfProfile();
      const { recommendations } = generateRecommendations(prof.history || [], state.netflix, state.radarTerms);
      const r = recommendations.find((x) => x.id === btn.dataset.saveRec);
      if (!r) return;
      toggleWatchlist({
        id: r.id,
        title: r.title,
        subtitle: `Netflix Empfehlung (${r.matchPct} % Match) • ${r.type}`,
        desc: r.desc,
        channelName: "Netflix",
        channelColor: "#e50914",
        genre: r.type,
        mediathek: r.url
      });
    });
  });

  // Save & Open program cards
  root.querySelectorAll("[data-save-id]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const prog = findProgram(btn.dataset.saveId, btn.dataset.saveDate);
      if (prog) toggleWatchlist(prog);
    });
  });

  root.querySelectorAll("[data-open-id]").forEach((el) => {
    el.addEventListener("click", () => {
      const prog = findProgram(el.dataset.openId, el.dataset.openDate);
      if (prog) openDetailModal(prog);
    });
  });

  // Football match save & open
  root.querySelectorAll("[data-save-match]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const m = state.football.find((x) => x.id === btn.dataset.saveMatch);
      if (!m) return;
      toggleWatchlist({
        id: m.id,
        title: `${m.team1} – ${m.team2}`,
        subtitle: `${m.competition} • ${m.badgeNote}`,
        desc: `Live auf ${m.broadcaster}. ${m.badgeNote}.`,
        channelName: m.broadcaster,
        channelColor: m.broadcasterColor,
        genre: "Fußball",
        date: m.date,
        start: m.start,
        stop: m.stop,
        startTime: m.startTime,
        endTime: m.endTime,
        durationMin: 120,
        mediathek: m.streamUrl
      });
    });
  });

  root.querySelectorAll("[data-match-id]").forEach((el) => {
    el.addEventListener("click", () => {
      const m = state.football.find((x) => x.id === el.dataset.matchId);
      if (!m) return;
      openDetailModal({
        id: m.id,
        title: `${m.team1} – ${m.team2}`,
        subtitle: `${m.competition}${m.matchday ? ` • ${m.matchday}` : ""}`,
        desc: `${m.badgeNote}. Anstoß am ${formatFullDate(m.date)} um ${m.startTime} Uhr.`,
        channelName: m.broadcaster,
        channelColor: m.broadcasterColor,
        genre: "Fußball",
        date: m.date,
        start: m.start,
        stop: m.stop,
        startTime: m.startTime,
        endTime: m.endTime,
        durationMin: 120,
        mediathek: m.streamUrl
      });
    });
  });

  // Netflix save & open
  const allNf = [...(state.netflix.films || []), ...(state.netflix.series || [])];
  root.querySelectorAll("[data-save-netflix]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const nf = allNf.find((x) => x.id === btn.dataset.saveNetflix);
      if (!nf) return;
      toggleWatchlist({
        id: nf.id,
        title: nf.title,
        subtitle: `Netflix DE Top 10 (#${nf.rank}) • ${nf.subtitle}`,
        desc: `Aktuell auf Platz #${nf.rank} der offiziellen Netflix-Charts in Deutschland (${nf.type}).`,
        channelName: "Netflix",
        channelColor: "#e50914",
        genre: nf.type,
        mediathek: nf.url
      });
    });
  });

  root.querySelectorAll("[data-netflix-id]").forEach((el) => {
    el.addEventListener("click", () => {
      const nf = allNf.find((x) => x.id === el.dataset.netflixId);
      if (!nf) return;
      openDetailModal({
        id: nf.id,
        title: nf.title,
        subtitle: `Netflix Deutschland #${nf.rank} (${nf.type})`,
        desc: `${nf.subtitle}. Jederzeit auf Abruf bei Netflix verfügbar.`,
        channelName: "Netflix",
        channelColor: "#e50914",
        genre: nf.type,
        mediathek: nf.url
      });
    });
  });

  // Watchlist actions
  root.querySelector("#export-all-ics")?.addEventListener("click", () => {
    downloadIcs(state.watchlist, "personal-tv-merkliste.ics");
  });
  root.querySelector("#clear-watchlist-btn")?.addEventListener("click", () => {
    state.watchlist = [];
    saveJson(STORAGE_KEYS.watchlist, []);
    updateWatchlistCounters();
    renderActiveView();
    showToast("Merkliste geleert");
  });
  root.querySelectorAll("[data-remove-saved]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      state.watchlist = state.watchlist.filter((w) => w.id !== btn.dataset.removeSaved);
      saveJson(STORAGE_KEYS.watchlist, state.watchlist);
      updateWatchlistCounters();
      renderActiveView();
    });
  });
  root.querySelectorAll("[data-ics-one]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const it = state.watchlist.find((w) => w.id === btn.dataset.icsOne);
      if (it) downloadIcs([it], `${it.id}.ics`);
    });
  });
  root.querySelectorAll("[data-saved-open]").forEach((el) => {
    el.addEventListener("click", () => {
      const it = state.watchlist.find((w) => w.id === el.dataset.savedOpen);
      if (!it) return;
      if (it.isMediathek || it.streamUrl) {
        openMediathekModal(it, false);
      } else {
        openDetailModal(it);
      }
    });
  });
}

function switchView(view) {
  state.activeView = view;
  document.querySelectorAll("[data-view]").forEach((el) => {
    el.classList.toggle("active", el.dataset.view === view);
  });
  renderActiveView();
  if (view === "mediathek" && !state.mediathek.loadedOnce && !state.mediathek.loading) {
    runMediathekSearch();
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// Global UI wiring
function initEvents() {
  document.querySelectorAll("[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.getElementById("theme-toggle").addEventListener("click", toggleTheme);
  document.getElementById("open-channels-btn").addEventListener("click", openChannelsModal);

  const searchInput = document.getElementById("global-search");
  const clearBtn = document.getElementById("clear-search");
  searchInput.addEventListener("input", () => {
    state.searchQuery = searchInput.value;
    clearBtn.classList.toggle("hidden", !state.searchQuery);
    renderActiveView();
  });
  clearBtn.addEventListener("click", () => {
    searchInput.value = "";
    state.searchQuery = "";
    clearBtn.classList.add("hidden");
    renderActiveView();
  });

  // Modals close
  const detailModal = document.getElementById("detail-modal");
  document.getElementById("modal-close").addEventListener("click", closeDetailModal);
  detailModal.addEventListener("click", (e) => {
    if (e.target === detailModal) closeDetailModal();
  });

  const chModal = document.getElementById("channels-modal");
  const closeCh = () => {
    chModal.classList.add("hidden");
    renderDateStrip();
    renderActiveView();
  };
  document.getElementById("channels-modal-close").addEventListener("click", closeCh);
  document.getElementById("channels-done-btn").addEventListener("click", closeCh);

  document.getElementById("channels-enable-all").addEventListener("click", () => {
    state.enabledChannels = state.meta.channels.map((c) => c.id);
    saveJson(STORAGE_KEYS.enabledChannels, state.enabledChannels);
    renderChannelsManagerList();
    showToast("Alle Sender aktiviert");
  });

  document.getElementById("channels-main-only").addEventListener("click", () => {
    state.enabledChannels = state.meta.channels
      .filter((c) => c.group === "freetv" || c.group === "football")
      .map((c) => c.id);
    saveJson(STORAGE_KEYS.enabledChannels, state.enabledChannels);
    renderChannelsManagerList();
    showToast("Nur Hauptsender + Fußball aktiv");
  });

  document.getElementById("channels-disable-all").addEventListener("click", () => {
    state.enabledChannels = [];
    saveJson(STORAGE_KEYS.enabledChannels, []);
    renderChannelsManagerList();
    showToast("Alle Sender abgewählt");
  });

  document.getElementById("channels-reset-btn").addEventListener("click", () => {
    state.enabledChannels = state.meta.channels.map((c) => c.id);
    state.favoriteChannels = state.meta.channels.filter((c) => c.defaultFav).map((c) => c.id);
    state.channelOrder = state.meta.channels.map((c) => c.id);
    saveJson(STORAGE_KEYS.enabledChannels, state.enabledChannels);
    saveJson(STORAGE_KEYS.favorites, state.favoriteChannels);
    saveJson(STORAGE_KEYS.channelOrder, state.channelOrder);
    renderChannelsManagerList();
    showToast("Standard wiederhergestellt");
  });

  chModal.addEventListener("click", (e) => {
    if (e.target === chModal) closeCh();
  });

  const calModal = document.getElementById("calendar-modal");
  document.getElementById("calendar-modal-close")?.addEventListener("click", () => calModal?.classList.add("hidden"));
  calModal?.addEventListener("click", (e) => {
    if (e.target === calModal) calModal.classList.add("hidden");
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeDetailModal();
      chModal.classList.add("hidden");
      calModal?.classList.add("hidden");
      if (state.netflixRefreshOpen) {
        state.netflixRefreshOpen = false;
        renderActiveView();
      }
    }
  });
}

// Version Badge & Live Update Check (1:1 wie Freizeit-Board)
function initVersionAndUpdateCheck() {
  const badge = document.getElementById("header-version");
  const footerVer = document.getElementById("footer-version");
  const footerBtn = document.getElementById("footer-update-check");
  if (badge) badge.textContent = `v${APP_VERSION}`;
  if (footerVer) footerVer.textContent = `v${APP_VERSION}`;

  async function applyUpdateAndReload() {
    try {
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => {})));
      }
    } catch {}
    const u = new URL(window.location.href);
    u.searchParams.set("_r", String(Date.now()));
    window.location.replace(u.toString());
  }

  async function checkUpdate(manual = false) {
    if (manual) showToast("🔄 Prüfe auf neue Version…");
    try {
      const res = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) {
        if (manual) applyUpdateAndReload();
        return;
      }
      const data = await res.json();
      if (data.version && data.version !== APP_VERSION) {
        const banner = document.getElementById("update-banner");
        const vEl = document.getElementById("update-version-text");
        const nEl = document.getElementById("update-notes-text");
        if (vEl) vEl.textContent = `v${data.version}`;
        if (nEl) nEl.textContent = data.notes || "";
        if (banner) {
          banner.hidden = false;
          banner.onclick = applyUpdateAndReload;
        }
        if (manual) {
          showToast(`Neue Version v${data.version} gefunden – wird geladen…`);
          setTimeout(applyUpdateAndReload, 400);
        }
      } else if (manual) {
        showToast(`Personal-TV v${APP_VERSION} ist aktuell – lade neu…`);
        setTimeout(applyUpdateAndReload, 400);
      }
    } catch {
      if (manual) {
        showToast("🔄 Erzwinge Neuladen…");
        setTimeout(applyUpdateAndReload, 400);
      }
    }
  }

  const triggerCheck = () => checkUpdate(true);
  badge?.addEventListener("click", triggerCheck);
  badge?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); triggerCheck(); }
  });
  footerVer?.addEventListener("click", triggerCheck);
  footerBtn?.addEventListener("click", triggerCheck);

  checkUpdate(false);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkUpdate(false);
  });
}

// Register Service Worker
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

function detectDefaultDeviceName() {
  const ua = navigator.userAgent || "";
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Macintosh|Mac OS X/i.test(ua)) return "Mac";
  if (/Android/i.test(ua)) return "Android";
  return "Gerät";
}

function getDeviceName() {
  const saved = (localStorage.getItem(STORAGE_KEYS.deviceName) || "").trim();
  return saved || detectDefaultDeviceName();
}

function setDeviceName(name) {
  const clean = (name || "").trim();
  if (clean) localStorage.setItem(STORAGE_KEYS.deviceName, clean);
  else localStorage.removeItem(STORAGE_KEYS.deviceName);
  renderDeviceBadge();
}

function renderDeviceBadge() {
  const badge = document.getElementById("header-device-badge");
  const input = document.getElementById("device-name-input");
  const name = getDeviceName();
  const isMobile = /iPhone|iPad|Android/i.test(navigator.userAgent || "");
  if (badge) {
    badge.textContent = `${isMobile ? "📱" : "💻"} ${name}`;
    badge.title = `Aktives Gerät: ${name} (Tippen zum Umbenennen)`;
  }
  if (input && document.activeElement !== input) {
    input.value = localStorage.getItem(STORAGE_KEYS.deviceName) || "";
  }
}

function renderProfileLockSelect() {
  const sel = document.getElementById("device-profile-lock");
  if (!sel) return;
  const locked = getLockedNfProfile();
  const names = Object.keys(state.netflixProfiles);
  sel.innerHTML = [
    `<option value="" ${!locked ? "selected" : ""}>Alle Profile zeigen (Umschalter sichtbar)</option>`,
    ...names.map((n) => `<option value="${esc(n)}" ${locked === n ? "selected" : ""}>Fest binden: Nur „${esc(n)}“</option>`)
  ].join("");
}

function refreshSyncSettingsPane() {
  renderDeviceBadge();
  renderProfileLockSelect();
  const cfg = loadSyncConfig();
  const urlInput = document.getElementById("sync-url-input");
  const keyInput = document.getElementById("sync-key-input");
  const statusBox = document.getElementById("sync-modal-status");
  const copyLinkBtn = document.getElementById("sync-copy-link-btn");
  const shareLinkBtn = document.getElementById("sync-share-link-btn");
  const details = document.getElementById("sync-config-details");

  if (urlInput) urlInput.value = cfg.url || "";
  if (keyInput) keyInput.value = cfg.key || "";

  const configured = isSyncConfigured();
  const ts = getLocalSyncTs();
  const tsText = ts ? new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(ts)) : "noch nie";
  if (statusBox) {
    statusBox.innerHTML = configured
      ? `✅ <strong>Netflix-Sync aktiv</strong> • Schlüssel: <code>${esc(maskSyncKey(cfg.key))}</code> • Stand: ${tsText} Uhr<br><span style="color:var(--text-muted);font-size:0.78rem;">Synchronisiert Netflix-Profile &amp; Verlauf. Sender, Favoriten, Radar, Merkliste &amp; aktives Profil bleiben 100 % individuell pro Gerät.</span>`
      : `ℹ️ <strong>Noch nicht gekoppelt:</strong> Öffne unten „Verbindung & Kopplung bearbeiten“, um Google Apps Script einmalig einzutragen.`;
  }
  copyLinkBtn?.classList.toggle("hidden", !configured);
  shareLinkBtn?.classList.toggle("hidden", !configured);
  if (details && !configured) details.open = true;
}

function switchSettingsTab(tabName = "channels") {
  document.querySelectorAll("[data-settings-tab]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.settingsTab === tabName);
  });
  document.getElementById("settings-pane-channels")?.classList.toggle("hidden", tabName !== "channels");
  document.getElementById("settings-pane-sync")?.classList.toggle("hidden", tabName !== "sync");
  if (tabName === "sync") refreshSyncSettingsPane();
}

function openSyncModal() {
  renderChannelsManagerList();
  switchSettingsTab("sync");
  document.getElementById("channels-modal").classList.remove("hidden");
}

function initSyncModal() {
  renderDeviceBadge();

  document.getElementById("header-device-badge")?.addEventListener("click", () => {
    openSyncModal();
    setTimeout(() => document.getElementById("device-name-input")?.focus(), 80);
  });

  document.getElementById("device-name-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = document.getElementById("device-name-input")?.value || "";
    setDeviceName(val);
    document.getElementById("channels-modal")?.classList.add("hidden");
    showToast(`Gerätename gespeichert: ${getDeviceName()}`);
  });

  document.getElementById("device-profile-lock")?.addEventListener("change", (e) => {
    const val = e.target.value;
    setLockedNfProfile(val);
    renderActiveView();
    showToast(val ? `🔒 Gerät fest an Profil „${val}“ gebunden` : "Profil-Umschalter wieder für alle Profile aktiv");
  });

  document.querySelectorAll("[data-settings-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchSettingsTab(btn.dataset.settingsTab));
  });

  document.getElementById("sync-gen-key-btn")?.addEventListener("click", () => {
    document.getElementById("sync-key-input").value = generateSyncSecret();
  });

  function parsePairingText(raw) {
    try {
      const u = new URL((raw || "").trim());
      const syncUrl = u.searchParams.get("syncUrl");
      const syncKey = u.searchParams.get("syncKey");
      if (syncUrl && syncKey && syncUrl.startsWith("https://") && syncKey.length >= 6) {
        return { url: syncUrl, key: syncKey };
      }
    } catch {}
    return null;
  }

  async function applyPairingFromText(raw) {
    const parsed = parsePairingText(raw);
    if (!parsed) return false;
    saveSyncConfig(parsed);
    document.getElementById("sync-url-input").value = parsed.url;
    document.getElementById("sync-key-input").value = parsed.key;
    await forcePullFromCloud();
    refreshSyncSettingsPane();
    return true;
  }

  document.getElementById("sync-paste-link-btn")?.addEventListener("click", async () => {
    let text = "";
    try {
      text = await navigator.clipboard.readText();
    } catch {}
    if (text && (await applyPairingFromText(text))) return;
    const manual = window.prompt("Kompletten iPhone-Kopplungslink hier einfügen:");
    if (manual) {
      const ok = await applyPairingFromText(manual);
      if (!ok) showToast("Das war kein gültiger Kopplungslink.");
    }
  });

  document.getElementById("sync-url-input")?.addEventListener("input", async (e) => {
    const parsed = parsePairingText(e.target.value);
    if (parsed) {
      document.getElementById("sync-url-input").value = parsed.url;
      document.getElementById("sync-key-input").value = parsed.key;
      showToast("✓ Kopplungslink erkannt – URL & Schlüssel ausgefüllt!");
    }
  });

  document.getElementById("sync-config-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const rawUrl = document.getElementById("sync-url-input").value.trim();
    if (await applyPairingFromText(rawUrl)) return;
    const url = rawUrl;
    const key = document.getElementById("sync-key-input").value.trim();
    if (!url.startsWith("https://") || key.length < 6) {
      showToast("Bitte gültige https://-URL und mind. 6 Zeichen Schlüssel eingeben.");
      return;
    }
    saveSyncConfig({ url, key });
    await syncWithCloud(true);
    refreshSyncSettingsPane();
  });

  document.getElementById("sync-now-btn")?.addEventListener("click", async () => {
    await syncWithCloud(true);
    refreshSyncSettingsPane();
  });

  document.getElementById("sync-pull-btn")?.addEventListener("click", async () => {
    await forcePullFromCloud();
    refreshSyncSettingsPane();
  });

  document.getElementById("sync-push-btn")?.addEventListener("click", async () => {
    await forcePushToCloud();
    refreshSyncSettingsPane();
  });

  document.getElementById("sync-copy-link-btn")?.addEventListener("click", async () => {
    const link = buildPairingLink();
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      showToast("📋 iPhone-Kopplungslink kopiert – einfach ans iPhone senden!");
    } catch {
      window.prompt("Kopplungslink kopieren:", link);
    }
  });

  document.getElementById("sync-share-link-btn")?.addEventListener("click", async () => {
    const link = buildPairingLink();
    if (!link) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Personal-TV Geräte-Sync", text: "Einmal auf dem iPhone öffnen zum Koppeln:", url: link });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(link);
      showToast("📋 Link in Zwischenablage kopiert!");
    } catch {}
  });

  document.getElementById("sync-copy-script-btn")?.addEventListener("click", async () => {
    const keyVal = document.getElementById("sync-key-input")?.value.trim() || loadSyncConfig().key || "";
    const code = buildAppsScriptSnippet(keyVal);
    try {
      await navigator.clipboard.writeText(code);
      showToast("📄 Apps-Script-Code (inkl. deinem Schlüssel) kopiert!");
    } catch {
      window.prompt("Apps-Script-Code kopieren:", code);
    }
  });

  document.getElementById("sync-export-json")?.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ version: APP_VERSION, exportedAt: new Date().toISOString(), state: getFullDeviceBackupPayload() }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `personal-tv-backup-${getBerlinDateOffset(0)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast("💾 Backup heruntergeladen");
  });

  document.getElementById("sync-import-json")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const payload = parsed.state || parsed;
      applySyncPayload(payload, Date.now(), true);
      scheduleCloudPush(Date.now());
      showToast("✓ Backup erfolgreich eingespielt!");
      document.getElementById("channels-modal")?.classList.add("hidden");
    } catch {
      showToast("Backup-Datei konnte nicht gelesen werden.");
    }
  });

  const pairedNow = consumePairingLinkFromUrl();
  updateSyncUi();
  if (pairedNow) {
    showToast("📱 iPhone erfolgreich mit Cloud-Sync gekoppelt – lade Daten…");
  }
}

initTheme();
initEvents();
initSyncModal();
initVersionAndUpdateCheck();
initData().then(() => {
  if (isSyncConfigured()) syncWithCloud(false);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && isSyncConfigured()) syncWithCloud(false);
  });
}).catch((err) => {
  document.getElementById("loading-state").innerHTML =
    `<p style="color:#f87171;">Fehler beim Laden der Programmdaten (${esc(err.message)}). Bitte Seite neu laden.</p>`;
});
