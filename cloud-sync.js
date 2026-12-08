/**
 * Personal-TV · Geräte-Sync Client (Mac ↔ iPhone)
 * Synchronisiert Netflix-Profile, Merkliste, Stichwort-Radar & Sender-Einstellungen
 * über eine private Google Apps Script Web-App (POST/GET) + 1-Klick-iPhone-Kopplungslink.
 */

const SYNC_CFG_KEY = "tvk_cloud_sync_cfg_v1";
const SYNC_TS_KEY = "tvk_cloud_sync_ts_v1";

export const APPS_SCRIPT_SNIPPET = `const FILE_NAME = "personal-tv-cloud-sync.json";
const PROP_KEY = "PERSONAL_TV_SYNC_SECRET";

function getOrCreateFile() {
  const files = DriveApp.getFilesByName(FILE_NAME);
  if (files.hasNext()) return files.next();
  return DriveApp.createFile(FILE_NAME, JSON.stringify({ updatedAt: 0, state: null }), MimeType.PLAIN_TEXT);
}
function checkSecret(provided) {
  if (!provided || String(provided).length < 6) return false;
  const props = PropertiesService.getScriptProperties();
  const saved = props.getProperty(PROP_KEY);
  if (!saved) { props.setProperty(PROP_KEY, String(provided)); return true; }
  return saved === String(provided);
}
function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function doGet(e) {
  const key = (e && e.parameter && e.parameter.key) || "";
  if (!checkSecret(key)) return jsonOut({ ok: false, error: "unauthorized" });
  const data = JSON.parse(getOrCreateFile().getBlob().getDataAsString() || "{}");
  return jsonOut({ ok: true, updatedAt: data.updatedAt || 0, state: data.state || null });
}
function doPost(e) {
  const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  if (!checkSecret(body.key)) return jsonOut({ ok: false, error: "unauthorized" });
  const record = { updatedAt: Number(body.updatedAt || Date.now()), state: body.state || null };
  getOrCreateFile().setContent(JSON.stringify(record));
  return jsonOut({ ok: true, updatedAt: record.updatedAt });
}`;

export function loadSyncConfig() {
  try {
    const raw = localStorage.getItem(SYNC_CFG_KEY);
    return raw ? JSON.parse(raw) : { url: "", key: "" };
  } catch {
    return { url: "", key: "" };
  }
}

export function saveSyncConfig(cfg) {
  localStorage.setItem(SYNC_CFG_KEY, JSON.stringify({
    url: (cfg.url || "").trim(),
    key: (cfg.key || "").trim()
  }));
}

export function getLocalSyncTs() {
  return Number(localStorage.getItem(SYNC_TS_KEY) || 0);
}

export function setLocalSyncTs(ts) {
  localStorage.setItem(SYNC_TS_KEY, String(ts));
}

export function isSyncConfigured() {
  const cfg = loadSyncConfig();
  return Boolean(cfg.url && cfg.url.startsWith("https://") && cfg.key && cfg.key.length >= 6);
}

export function generateSyncSecret() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let out = "PTV-";
  for (let i = 0; i < 16; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function buildPairingLink() {
  const cfg = loadSyncConfig();
  if (!cfg.url || !cfg.key) return "";
  const u = new URL(window.location.origin + window.location.pathname);
  u.searchParams.set("syncUrl", cfg.url);
  u.searchParams.set("syncKey", cfg.key);
  return u.toString();
}

/**
 * Checks URL for ?syncUrl=...&syncKey=... (1-Click iPhone Pairing),
 * saves it locally, and strips credentials from the browser address bar.
 */
export function consumePairingLinkFromUrl() {
  try {
    const u = new URL(window.location.href);
    const syncUrl = u.searchParams.get("syncUrl");
    const syncKey = u.searchParams.get("syncKey");
    if (syncUrl && syncKey && syncUrl.startsWith("https://") && syncKey.length >= 6) {
      saveSyncConfig({ url: syncUrl, key: syncKey });
      u.searchParams.delete("syncUrl");
      u.searchParams.delete("syncKey");
      window.history.replaceState({}, "", u.toString());
      return true;
    }
  } catch {}
  return false;
}

export async function pullCloudState() {
  const cfg = loadSyncConfig();
  if (!isSyncConfigured()) return { ok: false, reason: "not_configured" };
  const sep = cfg.url.includes("?") ? "&" : "?";
  const url = `${cfg.url}${sep}key=${encodeURIComponent(cfg.key)}&t=${Date.now()}`;
  const res = await fetch(url, { cache: "no-store", redirect: "follow" });
  if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
  return await res.json();
}

export async function pushCloudState(payloadState, updatedAt = Date.now()) {
  const cfg = loadSyncConfig();
  if (!isSyncConfigured()) return { ok: false, reason: "not_configured" };
  // Use text/plain to avoid CORS preflight with Google Apps Script Web Apps
  const res = await fetch(cfg.url, {
    method: "POST",
    redirect: "follow",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ key: cfg.key, updatedAt, state: payloadState })
  });
  if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
  const data = await res.json();
  if (data && data.ok) setLocalSyncTs(data.updatedAt || updatedAt);
  return data;
}
