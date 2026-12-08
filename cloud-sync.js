/**
 * Personal-TV · Geräte-Sync Client (Mac ↔ iPhone)
 * Mit JSONP-Fallback (GET), verifiziertem no-cors-Fallback (POST) & festem SYNC_KEY-Generator.
 */

const SYNC_CFG_KEY = "tvk_cloud_sync_cfg_v1";
const SYNC_TS_KEY = "tvk_cloud_sync_ts_v1";

export function buildAppsScriptSnippet(syncKey = "") {
  const safeKey = (syncKey || "DEIN-SYNC-SCHLUESSEL").replace(/["\\]/g, "");
  return `const FILE_NAME = "personal-tv-cloud-sync.json";
const SYNC_KEY = "${safeKey}";

function getOrCreateFile() {
  const files = DriveApp.getFilesByName(FILE_NAME);
  if (files.hasNext()) return files.next();
  return DriveApp.createFile(FILE_NAME, JSON.stringify({ updatedAt: 0, state: null }), MimeType.PLAIN_TEXT);
}
function checkSecret(provided) {
  const p = String(provided || "").trim();
  if (p.length < 6) return false;
  if (SYNC_KEY && SYNC_KEY !== "DEIN-SYNC-SCHLUESSEL") return p === SYNC_KEY;
  return true;
}
function out(obj, cb) {
  const json = JSON.stringify(obj);
  if (cb && /^[a-zA-Z0-9_$.]+$/.test(cb)) {
    return ContentService.createTextOutput(cb + "(" + json + ");").setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (!checkSecret(p.key || "")) return out({ ok: false, error: "unauthorized" }, p.callback);
  const data = JSON.parse(getOrCreateFile().getBlob().getDataAsString() || "{}");
  return out({ ok: true, updatedAt: data.updatedAt || 0, state: data.state || null }, p.callback);
}
function doPost(e) {
  const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  if (!checkSecret(body.key)) return out({ ok: false, error: "unauthorized" });
  const record = { updatedAt: Number(body.updatedAt || Date.now()), state: body.state || null };
  getOrCreateFile().setContent(JSON.stringify(record));
  return out({ ok: true, updatedAt: record.updatedAt });
}`;
}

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

export function maskSyncKey(key = "") {
  if (!key || key.length < 6) return "—";
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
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

function jsonpRequest(url, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    const cbName = `__ptvSyncCb_${Date.now()}_${Math.floor(Math.random() * 1e5)}`;
    const script = document.createElement("script");
    const cleanup = () => {
      clearTimeout(timer);
      delete window[cbName];
      if (script.parentNode) script.parentNode.removeChild(script);
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Zeitüberschreitung (JSONP)"));
    }, timeoutMs);
    window[cbName] = (data) => {
      cleanup();
      resolve(data);
    };
    script.onerror = () => {
      cleanup();
      reject(new Error("Script-Abruf blockiert (URL/Zugriff prüfen)"));
    };
    const sep = url.includes("?") ? "&" : "?";
    script.src = `${url}${sep}callback=${encodeURIComponent(cbName)}`;
    document.head.appendChild(script);
  });
}

export async function pullCloudState() {
  const cfg = loadSyncConfig();
  if (!isSyncConfigured()) return { ok: false, reason: "not_configured" };
  const sep = cfg.url.includes("?") ? "&" : "?";
  const url = `${cfg.url}${sep}key=${encodeURIComponent(cfg.key)}&t=${Date.now()}`;

  try {
    const res = await fetch(url, { cache: "no-store", redirect: "follow" });
    if (res.ok) {
      const text = await res.text();
      if (text.trim().startsWith("{")) return JSON.parse(text);
    }
  } catch {}

  try {
    return await jsonpRequest(url);
  } catch (err) {
    return { ok: false, reason: err.message || "Abruf fehlgeschlagen" };
  }
}

export async function pushCloudState(payloadState, updatedAt = Date.now()) {
  const cfg = loadSyncConfig();
  if (!isSyncConfigured()) return { ok: false, reason: "not_configured" };
  const body = JSON.stringify({ key: cfg.key, updatedAt, state: payloadState });

  // 1. Standard CORS POST
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body
    });
    if (res.ok) {
      const text = await res.text();
      if (text.trim().startsWith("{")) {
        const data = JSON.parse(text);
        if (data && data.ok) setLocalSyncTs(data.updatedAt || updatedAt);
        return data;
      }
    }
  } catch {}

  // 2. Safari Fallback: no-cors POST + JSONP-Verifikation
  try {
    await fetch(cfg.url, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body
    });
    await new Promise((r) => setTimeout(r, 700));
    const verify = await pullCloudState();
    if (verify && verify.ok) {
      setLocalSyncTs(verify.updatedAt || updatedAt);
      return { ok: true, updatedAt: verify.updatedAt || updatedAt, via: "no-cors-verified" };
    }
    return verify || { ok: false, reason: "Upload nicht bestätigt" };
  } catch (err) {
    return { ok: false, reason: err.message || "Upload fehlgeschlagen" };
  }
}
