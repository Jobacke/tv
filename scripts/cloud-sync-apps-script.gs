/**
 * Personal-TV · Privater Cloud-Sync für Google Apps Script (Mac ↔ iPhone)
 * Stabiler, fester SYNC_KEY direkt hier im Script (keine PropertiesService-Falle mehr!).
 * Unterstützt JSON + JSONP-Fallback (für Safari auf Mac & iPhone) sowie große POST-Payloads.
 */

const FILE_NAME = "personal-tv-cloud-sync.json";
// Trage hier genau denselben Schlüssel ein wie in Personal-TV unter "⚙ Einstellungen → Geräte-Sync":
const SYNC_KEY = "DEIN-SYNC-SCHLUESSEL";

function getOrCreateFile() {
  const files = DriveApp.getFilesByName(FILE_NAME);
  if (files.hasNext()) return files.next();
  return DriveApp.createFile(FILE_NAME, JSON.stringify({ updatedAt: 0, state: null }), MimeType.PLAIN_TEXT);
}

function checkSecret(provided) {
  const p = String(provided || "").trim();
  if (p.length < 6) return false;
  if (SYNC_KEY && SYNC_KEY !== "DEIN-SYNC-SCHLUESSEL") {
    return p === SYNC_KEY;
  }
  return true;
}

function out(obj, callback) {
  const json = JSON.stringify(obj);
  if (callback && /^[a-zA-Z0-9_$.]+$/.test(callback)) {
    return ContentService.createTextOutput(callback + "(" + json + ");").setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  const cb = p.callback || "";
  if (!checkSecret(p.key || "")) return out({ ok: false, error: "unauthorized" }, cb);
  try {
    const data = JSON.parse(getOrCreateFile().getBlob().getDataAsString() || "{}");
    return out({ ok: true, updatedAt: data.updatedAt || 0, state: data.state || null }, cb);
  } catch (err) {
    return out({ ok: false, error: String(err) }, cb);
  }
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!checkSecret(body.key)) return out({ ok: false, error: "unauthorized" });
    const record = {
      updatedAt: Number(body.updatedAt || Date.now()),
      state: body.state || null
    };
    getOrCreateFile().setContent(JSON.stringify(record));
    return out({ ok: true, updatedAt: record.updatedAt });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}
