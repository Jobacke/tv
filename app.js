const APP_VERSION = "v1.0.3";
const STORAGE_KEYS = {
  theme: "tvk_theme",
  watchlist: "tvk_watchlist_v1",
  radar: "tvk_radar_v1",
  favorites: "tvk_favorites_v1",
  viewMode: "tvk_viewmode_v1"
};

const DEFAULT_RADAR = ["Tatort", "Bayern", "Champions League", "Doku", "Krimi", "Thriller"];

const state = {
  meta: null,
  football: [],
  netflix: { week: "", films: [], series: [] },
  daysCache: new Map(),
  allDaysLoaded: false,
  selectedDate: "",
  activeView: "foryou",
  searchQuery: "",
  tvFilter: "all",
  tvChannelFilter: "all",
  tvViewMode: localStorage.getItem(STORAGE_KEYS.viewMode) || "cards",
  footballFilter: "all",
  netflixFilter: "all",
  watchlist: loadJson(STORAGE_KEYS.watchlist, []),
  radarTerms: loadJson(STORAGE_KEYS.radar, DEFAULT_RADAR),
  favoriteChannels: loadJson(STORAGE_KEYS.favorites, null)
};

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, val) {
  localStorage.setItem(key, JSON.stringify(val));
}

function esc(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDayLabel(dateStr, index) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const wd = new Intl.DateTimeFormat("de-DE", { weekday: "short" }).format(dt).replace(".", "");
  const num = `${d}.${m}.`;
  if (index === 0) return { top: "Heute", num };
  if (index === 1) return { top: "Morgen", num };
  return { top: wd, num };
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

async function preloadAllDays() {
  if (state.allDaysLoaded || !state.meta) return;
  await Promise.all(state.meta.dates.map((d) => loadDay(d.date)));
  state.allDaysLoaded = true;
  renderDateStrip();
  if (state.activeView === "foryou" || state.searchQuery) renderActiveView();
}

async function initData() {
  const [metaRes, fbRes, nfRes, verRes] = await Promise.all([
    fetch("./data/meta.json"),
    fetch("./data/football.json"),
    fetch("./data/netflix.json"),
    fetch("./version.json").catch(() => null)
  ]);

  state.meta = await metaRes.json();
  const fbJson = await fbRes.json();
  state.football = fbJson.matches || [];
  state.netflix = await nfRes.json();

  if (verRes && verRes.ok) {
    const vj = await verRes.json();
    const vText = `v${vj.version}`;
    document.getElementById("header-version").textContent = vText;
    document.getElementById("footer-version").textContent = vText;
  }

  if (!state.favoriteChannels) {
    state.favoriteChannels = state.meta.channels.filter((c) => c.defaultFav).map((c) => c.id);
  }

  state.selectedDate = state.meta.dates[0]?.date || "";
  await loadDay(state.selectedDate);

  // Update counters & freshness
  const updated = new Date(state.meta.updatedAt);
  const fmtUpd = new Intl.DateTimeFormat("de-DE", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
  }).format(updated);
  document.getElementById("data-freshness").textContent =
    `Heute + 14 Tage • Stand ${fmtUpd} Uhr`;
  document.getElementById("footer-meta").textContent =
    `Aktualisiert: ${fmtUpd} Uhr • ${state.meta.stats.tvDaysWithData} Tage Free-TV EPG • ${state.football.length} Spiele`;

  document.getElementById("nav-football-count").textContent = state.football.length;
  document.getElementById("nav-netflix-count").textContent =
    (state.netflix.films?.length || 0) + (state.netflix.series?.length || 0);
  updateWatchlistCounters();

  document.getElementById("loading-state").classList.add("hidden");
  renderDateStrip();
  renderActiveView();

  // Preload remaining 14 days in background for instant radar & 15-day search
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

// Radar Matching across all loaded days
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
  for (const d of state.meta?.dates || []) {
    const dayData = state.daysCache.get(d.date);
    if (!dayData) continue;
    for (const p of dayData.programmes) {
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

// Date Strip
function renderDateStrip() {
  const wrap = document.getElementById("date-strip");
  if (!state.meta) return;

  const primeDates = new Set(state.football.filter((m) => m.isPrimeExclusive).map((m) => m.date));
  const radarDates = new Set();
  if (state.allDaysLoaded) {
    for (const hit of getAllRadarHits()) radarDates.add(hit.date);
  }

  wrap.innerHTML = state.meta.dates.map((d, i) => {
    const { top, num } = formatDayLabel(d.date, i);
    const active = d.date === state.selectedDate ? "active" : "";
    const dots = [
      d.footballCount > 0 ? `<span class="day-dot fb" title="${d.footballCount} Fußballspiele"></span>` : "",
      primeDates.has(d.date) ? `<span class="day-dot prime" title="Amazon Prime Fußball-Topspiel"></span>` : "",
      radarDates.has(d.date) ? `<span class="day-dot radar" title="Radar-Treffer"></span>` : ""
    ].join("");
    return `
      <button class="day-pill ${active}" data-date="${d.date}" role="tab" aria-selected="${d.date === state.selectedDate}">
        <span class="day-top">${top}</span>
        <span class="day-num">${num}</span>
        <span class="day-dots">${dots}</span>
      </button>
    `;
  }).join("");

  wrap.querySelectorAll(".day-pill").forEach((btn) => {
    btn.addEventListener("click", async () => {
      state.selectedDate = btn.dataset.date;
      await loadDay(state.selectedDate);
      renderDateStrip();
      renderActiveView();
    });
  });
}

// Program Card Renderer
function renderProgramCard(p, showDateBadge = false) {
  const live = getLiveStatus(p.start, p.stop);
  const saved = isSaved(p.id);
  const darkText = p.channelColor === "#facc15" || p.channelColor === "#eab308" ? "dark-text" : "";
  const isPrimeFb = p.channelId === "prime-football";
  const datePrefix = showDateBadge ? `${formatDayLabel(p.date || p.start.slice(0, 10), -1).top} ${formatDayLabel(p.date || p.start.slice(0, 10), -1).num} • ` : "";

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

function renderNetflixCard(item) {
  const saved = isSaved(item.id);
  return `
    <article class="netflix-card" data-netflix-id="${esc(item.id)}">
      <div class="nf-rank">#${item.rank}</div>
      <div class="nf-body">
        <div class="section-sub" style="color:#f87171;font-weight:700;">NETFLIX DE • ${esc(item.type.toUpperCase())}</div>
        <h3 class="nf-title">${esc(item.title)}</h3>
        <p class="nf-sub">${esc(item.subtitle)}</p>
        <div class="card-mini-actions">
          <button class="mini-btn ${saved ? "saved" : ""}" data-save-netflix="${esc(item.id)}">
            ${saved ? "★ Gemerkt" : "☆ Merken"}
          </button>
          <a class="mini-btn" href="${esc(item.url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">Auf Netflix ↗</a>
        </div>
      </div>
    </article>
  `;
}

// Views
function renderSearchView() {
  const q = state.searchQuery.trim().toLowerCase();
  const tvResults = [];
  for (const d of state.meta.dates) {
    const dayData = state.daysCache.get(d.date);
    if (!dayData) continue;
    for (const p of dayData.programmes) {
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
        <span class="section-sub">${tvResults.length} TV-/Fußball-Treffer • ${nfResults.length} Netflix-Treffer (über alle 15 Tage)</span>
      </div>
      ${nfResults.length ? `<div class="netflix-grid" style="margin-bottom:18px;">${nfResults.map(renderNetflixCard).join("")}</div>` : ""}
      ${tvResults.length
        ? `<div class="cards-grid">${tvResults.slice(0, 60).map((p) => renderProgramCard(p, true)).join("")}</div>`
        : (!nfResults.length ? `<div class="empty-state">Keine Treffer für „${esc(state.searchQuery)}“ in den nächsten 15 Tagen gefunden.</div>` : "")}
    </section>
  `;
}

function renderForYouView() {
  const todayStr = state.meta.dates[0]?.date;
  const todayData = state.daysCache.get(todayStr) || { programmes: [] };
  const selectedData = state.daysCache.get(state.selectedDate) || { programmes: [] };
  const favSet = new Set(state.favoriteChannels);

  // 1. Live Now (favorites first)
  const liveNow = todayData.programmes
    .filter((p) => getLiveStatus(p.start, p.stop).isLive && favSet.has(p.channelId))
    .slice(0, 6);

  // 2. Prime Time 20:15 for selected date
  const primeTime = selectedData.programmes
    .filter((p) => p.isPrimeTime && favSet.has(p.channelId))
    .slice(0, 8);

  // 3. Radar Hits across 15 days
  const radarHits = getAllRadarHits().slice(0, 9);

  // 4. Upcoming Football highlights (next 4)
  const upcomingFb = state.football
    .filter((m) => new Date(m.stop).getTime() >= Date.now())
    .slice(0, 4);

  // 5. Netflix Top Picks (Top 3 Films + Top 3 Series)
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
        <h2 class="section-title">🎬 Netflix Top-Picks Deutschland</h2>
        <button class="pill-btn" data-switch-view="netflix">Alle Top 10 →</button>
      </div>
      ${nfPicks.length
        ? `<div class="netflix-grid">${nfPicks.map(renderNetflixCard).join("")}</div>`
        : `<div class="empty-state">Netflix-Daten werden beim nächsten Update geladen.</div>`}
    </section>
  `;
}

function renderTvView() {
  const dayData = state.daysCache.get(state.selectedDate) || { programmes: [], tvCount: 0 };
  const favSet = new Set(state.favoriteChannels);
  const filters = [
    { id: "all", label: "Alle" },
    { id: "favs", label: "★ Favoriten" },
    { id: "now", label: "● Jetzt" },
    { id: "primetime", label: "20:15 Prime" },
    { id: "late", label: "Ab 22:00" },
    { id: "Spielfilm", label: "Spielfilm" },
    { id: "Krimi", label: "Krimi" },
    { id: "Doku", label: "Doku" },
    { id: "Show", label: "Show" },
    { id: "Fußball", label: "Fußball" }
  ];

  let list = dayData.programmes.slice();
  if (state.tvChannelFilter !== "all") {
    list = list.filter((p) => p.channelId === state.tvChannelFilter);
  }
  if (state.tvFilter === "favs") list = list.filter((p) => favSet.has(p.channelId));
  else if (state.tvFilter === "now") list = list.filter((p) => getLiveStatus(p.start, p.stop).isLive);
  else if (state.tvFilter === "primetime") list = list.filter((p) => p.isPrimeTime);
  else if (state.tvFilter === "late") list = list.filter((p) => p.startTime >= "22:00");
  else if (state.tvFilter !== "all") list = list.filter((p) => p.genre === state.tvFilter);

  const channelChips = state.meta.channels.filter((c) => c.group !== "football" || favSet.has(c.id));

  return `
    <div class="section-head">
      <h2 class="section-title">📺 Programm • ${esc(formatFullDate(state.selectedDate))}</h2>
      <span class="section-sub">${list.length} Sendungen angezeigt</span>
    </div>

    <div class="toolbar">
      <div class="filter-pills">
        ${filters.map((f) => `
          <button class="pill-btn ${state.tvFilter === f.id ? "active" : ""}" data-tv-filter="${f.id}">${f.label}</button>
        `).join("")}
      </div>
      <div class="view-switch">
        <button class="${state.tvViewMode === "cards" ? "active" : ""}" data-viewmode="cards">Karten</button>
        <button class="${state.tvViewMode === "list" ? "active" : ""}" data-viewmode="list">Zeitliste</button>
      </div>
    </div>

    <div class="filter-pills" style="margin-bottom:16px;">
      <button class="pill-btn ${state.tvChannelFilter === "all" ? "active" : ""}" data-ch-filter="all">Alle Sender</button>
      ${channelChips.map((c) => `
        <button class="pill-btn ${state.tvChannelFilter === c.id ? "active" : ""}" data-ch-filter="${c.id}">
          ${favSet.has(c.id) ? "★ " : ""}${esc(c.short)}
        </button>
      `).join("")}
    </div>

    ${dayData.tvCount === 0 ? `
      <div class="info-banner">
        <strong>Hinweis zum 14-Tage-Vorlauf:</strong> Für ${esc(formatFullDate(state.selectedDate))} sind die Free-TV-XMLTV-Daten noch nicht veröffentlicht (Aktualisierung erfolgt automatisch ca. 8–10 Tage im Voraus). Unten siehst du bereits die terminierten Fußball-Spiele dieses Tages.
      </div>
    ` : ""}

    ${list.length === 0
      ? `<div class="empty-state">Keine Sendungen für den gewählten Filter gefunden.</div>`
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

function renderFootballView() {
  const skyCount = state.football.filter((m) => m.broadcasterId === "sky-bl").length;
  const clCount = state.football.filter((m) => m.leagueKey === "ucl").length;
  const primeCount = state.football.filter((m) => m.isPrimeExclusive).length;

  let matches = state.football.slice();
  if (state.footballFilter === "sky") matches = matches.filter((m) => m.broadcasterId === "sky-bl");
  else if (state.footballFilter === "ucl") matches = matches.filter((m) => m.leagueKey === "ucl");
  else if (state.footballFilter === "prime") matches = matches.filter((m) => m.isPrimeExclusive);
  else if (state.footballFilter === "bl") matches = matches.filter((m) => m.leagueKey === "bl1");

  const dayData = state.daysCache.get(state.selectedDate) || { programmes: [] };
  const linearSports = dayData.programmes.filter(
    (p) => !p.isFootballMatch && ["sky-bl", "sky-bl1", "sky-top", "dazn1", "dazn2"].includes(p.channelId)
  ).slice(0, 12);

  return `
    <div class="section-head">
      <h2 class="section-title">⚽ Fußball-Zentrale (Heute + 14 Tage)</h2>
      <span class="section-sub">Sky Bundesliga • UEFA Champions League • Amazon Prime (nur Fußball)</span>
    </div>

    <div class="toolbar">
      <div class="filter-pills">
        <button class="pill-btn ${state.footballFilter === "all" ? "active" : ""}" data-fb-filter="all">Alle Spiele (${state.football.length})</button>
        <button class="pill-btn sky ${state.footballFilter === "sky" ? "active" : ""}" data-fb-filter="sky">Sky Bundesliga (${skyCount})</button>
        <button class="pill-btn ${state.footballFilter === "ucl" ? "active" : ""}" data-fb-filter="ucl">Champions League (${clCount})</button>
        <button class="pill-btn prime ${state.footballFilter === "prime" ? "active" : ""}" data-fb-filter="prime">Amazon Prime Fußball (${primeCount})</button>
        <button class="pill-btn ${state.footballFilter === "bl" ? "active" : ""}" data-fb-filter="bl">Alle 1. Bundesliga</button>
      </div>
    </div>

    ${matches.length
      ? `<div class="football-grid" style="margin-bottom:32px;">${matches.map(renderMatchCard).join("")}</div>`
      : `<div class="empty-state" style="margin-bottom:28px;">Keine Spiele für diesen Filter im 15-Tage-Fenster.</div>`}

    ${linearSports.length ? `
      <section class="section-block">
        <div class="section-head">
          <h2 class="section-title">📡 Sky Sport Bundesliga &amp; DAZN TV-Programm • ${esc(formatFullDate(state.selectedDate))}</h2>
        </div>
        <div class="cards-grid">${linearSports.map((p) => renderProgramCard({ ...p, date: state.selectedDate })).join("")}</div>
      </section>
    ` : ""}
  `;
}

function renderNetflixView() {
  const films = state.netflix.films || [];
  const series = state.netflix.series || [];
  const weekText = state.netflix.week ? `Offizielle Netflix-Charts Deutschland (Woche ${state.netflix.week})` : "Netflix Deutschland Top 10";

  return `
    <div class="section-head">
      <h2 class="section-title">🎬 Netflix Deutschland • Top 10 Kurator</h2>
      <span class="section-sub">${esc(weekText)} • Jederzeit auf Abruf</span>
    </div>

    <div class="toolbar">
      <div class="filter-pills">
        <button class="pill-btn netflix ${state.netflixFilter === "all" ? "active" : ""}" data-nf-filter="all">Alle Top 10 (${films.length + series.length})</button>
        <button class="pill-btn netflix ${state.netflixFilter === "films" ? "active" : ""}" data-nf-filter="films">Top 10 Filme (${films.length})</button>
        <button class="pill-btn netflix ${state.netflixFilter === "series" ? "active" : ""}" data-nf-filter="series">Top 10 Serien (${series.length})</button>
      </div>
    </div>

    ${(state.netflixFilter === "all" || state.netflixFilter === "films") ? `
      <section class="section-block">
        <h3 class="section-title" style="margin-bottom:12px;">🍿 Top 10 Filme in Deutschland</h3>
        ${films.length
          ? `<div class="netflix-grid">${films.map(renderNetflixCard).join("")}</div>`
          : `<div class="empty-state">Noch keine Netflix-Film-Daten vorhanden.</div>`}
      </section>
    ` : ""}

    ${(state.netflixFilter === "all" || state.netflixFilter === "series") ? `
      <section class="section-block">
        <h3 class="section-title" style="margin-bottom:12px;">📺 Top 10 Serien in Deutschland</h3>
        ${series.length
          ? `<div class="netflix-grid">${series.map(renderNetflixCard).join("")}</div>`
          : `<div class="empty-state">Noch keine Netflix-Serien-Daten vorhanden.</div>`}
      </section>
    ` : ""}
  `;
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
              <span class="time-label">${it.startTime ? `${esc(it.date || "")} • ${esc(it.startTime)}` : "On Demand"}</span>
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

  // Show date strip on ForYou, TV, Football (hide only when searching or on Netflix/Watchlist)
  const showDateStrip = !state.searchQuery.trim() && ["foryou", "tv", "football"].includes(state.activeView);
  dateStripWrap.classList.toggle("hidden", !showDateStrip);

  if (state.searchQuery.trim()) {
    root.innerHTML = renderSearchView();
  } else if (state.activeView === "foryou") {
    root.innerHTML = renderForYouView();
  } else if (state.activeView === "tv") {
    root.innerHTML = renderTvView();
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

function openChannelsModal() {
  const modal = document.getElementById("channels-modal");
  const listEl = document.getElementById("channels-manager-list");
  const favSet = new Set(state.favoriteChannels);

  listEl.innerHTML = state.meta.channels.map((ch) => `
    <button type="button" class="channel-toggle ${favSet.has(ch.id) ? "active" : ""}" data-toggle-ch="${ch.id}">
      <span class="channel-dot" style="background:${ch.color}"></span>
      <span>${esc(ch.name)}</span>
    </button>
  `).join("");

  listEl.querySelectorAll("[data-toggle-ch]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.toggleCh;
      if (favSet.has(id)) favSet.delete(id);
      else favSet.add(id);
      state.favoriteChannels = [...favSet];
      saveJson(STORAGE_KEYS.favorites, state.favoriteChannels);
      btn.classList.toggle("active");
    });
  });

  modal.classList.remove("hidden");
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
      state.tvFilter = btn.dataset.jumpTv;
      switchView("tv");
    });
  });

  root.querySelectorAll("[data-switch-view]").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.switchView));
  });

  // TV Filters
  root.querySelectorAll("[data-tv-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tvFilter = btn.dataset.tvFilter;
      renderActiveView();
    });
  });
  root.querySelectorAll("[data-ch-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tvChannelFilter = btn.dataset.chFilter;
      renderActiveView();
    });
  });
  root.querySelectorAll("[data-viewmode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tvViewMode = btn.dataset.viewmode;
      localStorage.setItem(STORAGE_KEYS.viewMode, state.tvViewMode);
      renderActiveView();
    });
  });

  // Football & Netflix filters
  root.querySelectorAll("[data-fb-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.footballFilter = btn.dataset.fbFilter;
      renderActiveView();
    });
  });
  root.querySelectorAll("[data-nf-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.netflixFilter = btn.dataset.nfFilter;
      renderActiveView();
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
      if (it) openDetailModal(it);
    });
  });
}

function switchView(view) {
  state.activeView = view;
  document.querySelectorAll("[data-view]").forEach((el) => {
    el.classList.toggle("active", el.dataset.view === view);
  });
  renderActiveView();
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
  document.getElementById("modal-close").addEventListener("click", () => detailModal.classList.add("hidden"));
  detailModal.addEventListener("click", (e) => {
    if (e.target === detailModal) detailModal.classList.add("hidden");
  });

  const chModal = document.getElementById("channels-modal");
  const closeCh = () => {
    chModal.classList.add("hidden");
    renderActiveView();
  };
  document.getElementById("channels-modal-close").addEventListener("click", closeCh);
  document.getElementById("channels-done-btn").addEventListener("click", closeCh);
  document.getElementById("channels-reset-btn").addEventListener("click", () => {
    state.favoriteChannels = state.meta.channels.filter((c) => c.defaultFav).map((c) => c.id);
    saveJson(STORAGE_KEYS.favorites, state.favoriteChannels);
    openChannelsModal();
    showToast("Standard-Lieblingssender wiederhergestellt");
  });
  chModal.addEventListener("click", (e) => {
    if (e.target === chModal) closeCh();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      detailModal.classList.add("hidden");
      chModal.classList.add("hidden");
    }
  });
}

// Register Service Worker
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

initTheme();
initEvents();
initData().catch((err) => {
  document.getElementById("loading-state").innerHTML =
    `<p style="color:#f87171;">Fehler beim Laden der Programmdaten (${esc(err.message)}). Bitte Seite neu laden.</p>`;
});
