/**
 * Personal-TV · Privater Cloud-Sync für Google Apps Script (Mac ↔ iPhone)
 * Speichert deine Netflix-Profile, Merkliste, Radar & Sender privat in deinem eigenen Google Drive
 * als Datei "personal-tv-cloud-sync.json".
 *
 * Einrichtung (einmalig, ~1 Minute):
 * 1. Öffne https://script.google.com → "Neues Projekt"
 * 2. Diesen gesamten Code einfügen & speichern
 * 3. Rechts oben: "Bereitstellen" → "Neue Bereitstellung" → Typ: "Web-App"
 *    - Ausführen als: "Ich"
 *    - Zugriff: "Jeder" (Zugriff ist durch deinen persönlichen Sync-Schlüssel geschützt)
 * 4. Die Web-App-URL kopieren und in Personal-TV unter "☁️ Sync" eintragen.
 */

const FILE_NAME = "personal-tv-cloud-sync.json";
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
  if (!saved) {
    // Beim allerersten Aufruf wird dein persönlicher Schlüssel fest hinterlegt
    props.setProperty(PROP_KEY, String(provided));
    return true;
  }
  return saved === String(provided);
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  const key = (e && e.parameter && e.parameter.key) || "";
  if (!checkSecret(key)) return jsonOut({ ok: false, error: "unauthorized" });
  const file = getOrCreateFile();
  try {
    const data = JSON.parse(file.getBlob().getDataAsString() || "{}");
    return jsonOut({ ok: true, updatedAt: data.updatedAt || 0, state: data.state || null });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!checkSecret(body.key)) return jsonOut({ ok: false, error: "unauthorized" });
    const file = getOrCreateFile();
    const record = {
      updatedAt: Number(body.updatedAt || Date.now()),
      state: body.state || null
    };
    file.setContent(JSON.stringify(record));
    return jsonOut({ ok: true, updatedAt: record.updatedAt });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}
