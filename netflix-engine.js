/**
 * Personal-TV · Netflix-Modul (v1.2.0)
 * - Offizieller NetflixViewingHistory.csv Parser (Serien- & Film-Gruppierung)
 * - Status-Verwaltung: Weitersehen (in progress) vs. Gesehen (completed) + Daumen-Bewertung
 * - Lokale Geschmacks-DNA & Empfehlungs-Engine (Match-% + Begründung)
 */

export const NETFLIX_CATALOG = [
  // Sci-Fi & Mystery
  { id: "cat_dark", title: "Dark", type: "Serie", year: 2017, genres: ["Sci-Fi", "Mystery", "Thriller", "Deutsch"], mood: ["düster", "komplex", "zeitreise"], similarTo: ["1899", "Stranger Things", "Severance", "Bodies", "Black Mirror"], desc: "Zeitreise-Mystery aus Deutschland über vier Familien in Winden – eines der bestbewerteten Netflix Originals." },
  { id: "cat_1899", title: "1899", type: "Serie", year: 2022, genres: ["Sci-Fi", "Mystery", "Thriller", "Deutsch"], mood: ["düster", "rätselhaft"], similarTo: ["Dark", "Lost", "Bodies"], desc: "Auswandererschiff auf dem Atlantik stößt auf ein verschollenes Schwesterschiff voller Rätsel." },
  { id: "cat_3body", title: "3 Body Problem", type: "Serie", year: 2024, genres: ["Sci-Fi", "Mystery", "Drama"], mood: ["episch", "intellektuell"], similarTo: ["Dark", "Interstellar", "Black Mirror", "Foundation"], desc: "Physiker entdecken eine außerirdische Bedrohung, die die Menschheit in 400 Jahren erreichen wird." },
  { id: "cat_blackmirror", title: "Black Mirror", type: "Serie", year: 2011, genres: ["Sci-Fi", "Thriller", "Dystopie"], mood: ["düster", "gesellschaftskritisch"], similarTo: ["Dark", "3 Body Problem", "Love, Death & Robots"], desc: "Anthologie-Serie über die Abgründe moderner Technologie und naher Zukunft." },
  { id: "cat_stranger", title: "Stranger Things", type: "Serie", year: 2016, genres: ["Sci-Fi", "Mystery", "Abenteuer"], mood: ["spannend", "80er", "kult"], similarTo: ["Dark", "Wednesday", "Locke & Key"], desc: "In Hawkins verschwindet ein Junge – und öffnet das Tor zur Schattenwelt." },
  { id: "cat_bodies", title: "Bodies", type: "Serie", year: 2023, genres: ["Sci-Fi", "Krimi", "Mystery"], mood: ["komplex", "spannend"], similarTo: ["Dark", "1899", "Mindhunter"], desc: "Vier Ermittler in vier verschiedenen Epochen finden dieselbe Leiche in London." },
  { id: "cat_altered", title: "Altered Carbon", type: "Serie", year: 2018, genres: ["Sci-Fi", "Action", "Krimi"], mood: ["cyberpunk", "düster"], similarTo: ["Blade Runner", "Black Mirror", "The Witcher"], desc: "In einer Zukunft ohne Tod ermittelt ein Ex-Elitesoldat in einem rätselhaften Mordfall." },

  // Krimi, Thriller & Spannung
  { id: "cat_mindhunter", title: "Mindhunter", type: "Serie", year: 2017, genres: ["Krimi", "Thriller", "Drama"], mood: ["psychologisch", "düster"], similarTo: ["True Detective", "Ozark", "Dahmer", "Tatort"], desc: "Zwei FBI-Agenten begründen Ende der 70er Jahre das moderne Profiling von Serienmördern." },
  { id: "cat_ozark", title: "Ozark", type: "Serie", year: 2017, genres: ["Krimi", "Thriller", "Drama"], mood: ["spannend", "düster"], similarTo: ["Breaking Bad", "Better Call Saul", "Narcos", "Peaky Blinders"], desc: "Ein Finanzberater muss für ein mexikanisches Kartell Millionen in den Ozarks waschen." },
  { id: "cat_breakingbad", title: "Breaking Bad", type: "Serie", year: 2008, genres: ["Krimi", "Drama", "Thriller"], mood: ["intensiv", "kult"], similarTo: ["Better Call Saul", "Ozark", "Narcos"], desc: "Ein Chemielehrer wird nach einer Krebsdiagnose zum gefürchtetsten Drogenboss New Mexicos." },
  { id: "cat_bcs", title: "Better Call Saul", type: "Serie", year: 2015, genres: ["Krimi", "Drama"], mood: ["clever", "charakterstark"], similarTo: ["Breaking Bad", "Ozark", "Suits"], desc: "Der brillante Aufstieg und Fall des Strafverteidigers Jimmy McGill alias Saul Goodman." },
  { id: "cat_narcos", title: "Narcos", type: "Serie", year: 2015, genres: ["Krimi", "Drama", "Action"], mood: ["packend", "realistisch"], similarTo: ["Ozark", "Breaking Bad", "Peaky Blinders", "Haus des Geldes"], desc: "Der Aufstieg Pablo Escobars und der unerbittliche Kampf der DEA in Kolumbien." },
  { id: "cat_peaky", title: "Peaky Blinders", type: "Serie", year: 2013, genres: ["Krimi", "Historie", "Drama"], mood: ["stilvoll", "intensiv"], similarTo: ["The Gentlemen", "Narcos", "Babylon Berlin", "The Crown"], desc: "Thomas Shelby führt eine berüchtigte Gangsterfamilie im Birmingham der 1920er Jahre." },
  { id: "cat_gentlemen", title: "The Gentlemen", type: "Serie", year: 2024, genres: ["Krimi", "Action", "Comedy"], mood: ["britisch", "cool", "clever"], similarTo: ["Peaky Blinders", "Lupin", "Ozark"], desc: "Guy Ritchies stilvolle Gangster-Serie über ein britisches Adelsgut mit geheimem Cannabis-Imperium." },
  { id: "cat_lupin", title: "Lupin", type: "Serie", year: 2021, genres: ["Krimi", "Thriller", "Abenteuer"], mood: ["elegant", "clever"], similarTo: ["Haus des Geldes", "The Gentlemen", "Sherlock"], desc: "Meisterdieb Assane Diop nutzt die Tricks von Arsène Lupin für einen spektakulären Rachefeldzug in Paris." },
  { id: "cat_lacasa", title: "Haus des Geldes", type: "Serie", year: 2017, genres: ["Krimi", "Thriller", "Action"], mood: ["temporeich", "packend"], similarTo: ["Lupin", "Berlin", "Prison Break", "Squid Game"], desc: "Der Professor plant mit acht Spezialisten den größten Raubüberfall der Geschichte." },
  { id: "cat_nightagent", title: "The Night Agent", type: "Serie", year: 2023, genres: ["Thriller", "Action", "Krimi"], mood: ["temporeich", "verschwörung"], similarTo: ["The Diplomat", "Bodyguard", "Reacher", "Jack Ryan"], desc: "Ein junger FBI-Agent im Keller des Weißen Hauses nimmt einen Notruf entgegen – und deckt eine Verschwörung auf." },
  { id: "cat_diplomat", title: "Diplomatische Beziehungen", type: "Serie", year: 2023, genres: ["Thriller", "Drama", "Politik"], mood: ["smart", "dialogstark"], similarTo: ["House of Cards", "The Night Agent", "The Crown"], desc: "Eine US-Diplomatin landet mitten in einer internationalen Krise in London." },
  { id: "cat_liebeskind", title: "Liebes Kind", type: "Serie", year: 2023, genres: ["Thriller", "Krimi", "Deutsch"], mood: ["beklemmend", "spannend"], similarTo: ["Dark", "Mindhunter", "Tatort"], desc: "Nach der Flucht einer Frau aus jahrelanger Gefangenschaft rollt die Polizei einen 13 Jahre alten Vermisstenfall neu auf." },
  { id: "cat_kleo", title: "Kleo", type: "Serie", year: 2022, genres: ["Thriller", "Action", "Comedy", "Deutsch"], mood: ["schräg", "stilvoll"], similarTo: ["Killing Eve", "Babylon Berlin", "The Gentlemen"], desc: "Nach dem Mauerfall nimmt eine ehemalige DDR-Top-Spionin Rache an ihren Verrätern." },
  { id: "cat_crooks", title: "Crooks", type: "Serie", year: 2024, genres: ["Krimi", "Action", "Deutsch"], mood: ["hart", "temporeich"], similarTo: ["4 Blocks", "Dogs of Berlin", "Haus des Geldes"], desc: "Ein Berliner Safeknacker gerät wegen einer wertvollen Münze zwischen europäische Clans." },
  { id: "cat_squid", title: "Squid Game", type: "Serie", year: 2021, genres: ["Thriller", "Drama", "Dystopie"], mood: ["intensiv", "gesellschaftskritisch"], similarTo: ["Alice in Borderland", "Haus des Geldes", "Black Mirror"], desc: "Hochverschuldete Menschen treten in tödlichen Kinderspielen um ein Milliardenpreisgeld an." },
  { id: "cat_chestnut", title: "Der Kastanienmann", type: "Serie", year: 2021, genres: ["Krimi", "Thriller"], mood: ["nordic-noir", "düster"], similarTo: ["Mindhunter", "Liebes Kind", "Die Brücke", "Tatort"], desc: "Dänischer Nordic-Noir-Krimi: An Tatorten werden kleine Kastanienmännchen mit Fingerabdrücken einer Vermissten gefunden." },

  // Historie, Drama & Epos
  { id: "cat_crown", title: "The Crown", type: "Serie", year: 2016, genres: ["Historie", "Drama"], mood: ["edel", "biografisch"], similarTo: ["Die Kaiserin", "Peaky Blinders", "Downton Abbey"], desc: "Aufwendig inszenierte Chronik der Regentschaft von Queen Elizabeth II." },
  { id: "cat_kaiserin", title: "Die Kaiserin", type: "Serie", year: 2022, genres: ["Historie", "Drama", "Deutsch"], mood: ["opulent", "emotional"], similarTo: ["The Crown", "Bridgerton"], desc: "Moderne deutsche Neuinterpretation der Geschichte von Sisi und Kaiser Franz am Wiener Hof." },
  { id: "cat_queensgambit", title: "Das Damengambit", type: "Serie", year: 2020, genres: ["Drama", "Historie"], mood: ["fesselnd", "stilvoll"], similarTo: ["The Crown", "Ripley", "Suits"], desc: "Ein Waisenmädchen steigt im Amerika der 60er Jahre zur weltbesten Schachspielerin auf." },
  { id: "cat_ripley", title: "Ripley", type: "Serie", year: 2024, genres: ["Thriller", "Drama", "Krimi"], mood: ["kunstvoll", "schwarzweiß"], similarTo: ["Das Damengambit", "Mindhunter", "The Crown"], desc: "Hochkarätig in Schwarz-Weiß gefilmte Miniserie über den gerissenen Hochstapler Tom Ripley in Italien." },
  { id: "cat_lastkingdom", title: "The Last Kingdom", type: "Serie", year: 2015, genres: ["Historie", "Action", "Drama"], mood: ["episch", "schlachten"], similarTo: ["Vikings", "Vikings: Valhalla", "The Witcher"], desc: "Uhtred kämpft im England des 9. Jahrhunderts zwischen Sachsen und Wikingern um sein Erbe." },
  { id: "cat_witcher", title: "The Witcher", type: "Serie", year: 2019, genres: ["Fantasy", "Action", "Abenteuer"], mood: ["episch", "düster"], similarTo: ["The Last Kingdom", "Game of Thrones", "Shadow and Bone"], desc: "Monsterjäger Geralt von Riva ringt in einer von Krieg und Magie geprägten Welt mit seinem Schicksal." },

  // Sport & Doku (perfekt für Fußball-Fans!)
  { id: "cat_dts", title: "Formula 1: Drive to Survive", type: "Serie", year: 2019, genres: ["Doku", "Sport"], mood: ["packend", "hinter-den-kulissen"], similarTo: ["Beckham", "Sunderland 'Til I Die", "Full Swing"], desc: "Exklusive Einblicke hinter die Kulissen der Formel-1-Weltmeisterschaft – Intrigen, Druck und Speed." },
  { id: "cat_beckham", title: "Beckham", type: "Serie", year: 2023, genres: ["Doku", "Sport", "Fußball"], mood: ["persönlich", "fußball"], similarTo: ["Formula 1: Drive to Survive", "Sunderland 'Til I Die", "Captains of the World"], desc: "Vierteilige Doku-Reihe über David Beckhams Karriere von Manchester United bis Real Madrid." },
  { id: "cat_captains", title: "Captains of the World", type: "Serie", year: 2023, genres: ["Doku", "Sport", "Fußball"], mood: ["emotional", "fußball"], similarTo: ["Beckham", "Formula 1: Drive to Survive", "Sunderland 'Til I Die"], desc: "Hautnah bei Messi, Mbappé, Kane & Co. hinter den Kulissen der Fußball-Weltmeisterschaft." },
  { id: "cat_sunderland", title: "Sunderland 'Til I Die", type: "Serie", year: 2018, genres: ["Doku", "Sport", "Fußball"], mood: ["authentisch", "fußball"], similarTo: ["Beckham", "Captains of the World"], desc: "Ungeschönte Kult-Doku über die Höhen und Tiefen eines traditionsreichen englischen Fußballklubs." },
  { id: "cat_ourplanet", title: "Unser Planet", type: "Serie", year: 2019, genres: ["Doku", "Natur"], mood: ["bildgewaltig", "entspannend"], similarTo: ["Terra X", "Arte", "Life on Our Planet"], desc: "Atemberaubende Naturdokumentation über die letzten unberührten Lebensräume der Erde." },

  // Comedy & Feelgood
  { id: "cat_wednesday", title: "Wednesday", type: "Serie", year: 2022, genres: ["Mystery", "Comedy", "Fantasy"], mood: ["schwarzhumorig", "unterhaltsam"], similarTo: ["Stranger Things", "Sherlock"], desc: "Wednesday Addams ermittelt an der Nevermore Academy in einer Reihe rätselhafter Morde." },
  { id: "cat_afterlife", title: "After Life", type: "Serie", year: 2019, genres: ["Comedy", "Drama"], mood: ["herzlich", "schwarzhumorig"], similarTo: ["Ted Lasso", "Derek"], desc: "Ricky Gervais als grummeliger Lokaljournalist, der nach einem Verlust wieder ins Leben findet." },
  { id: "cat_howtosell", title: "How to Sell Drugs Online (Fast)", type: "Serie", year: 2019, genres: ["Comedy", "Krimi", "Deutsch"], mood: ["temporeich", "modern"], similarTo: ["Kleo", "Breaking Bad", "Silicon Valley"], desc: "Ein deutscher Schüler startet aus seinem Kinderzimmer Europas größten Online-Drogenshop." },

  // Top Spielfilme auf Netflix
  { id: "cat_imwesten", title: "Im Westen nichts Neues", type: "Film", year: 2022, genres: ["Krieg", "Drama", "Historie", "Deutsch"], mood: ["wuchtig", "oscarprämiert"], similarTo: ["1917", "Der Soldat James Ryan", "The Crown"], desc: "Vierfach Oscar-prämierte deutsche Neuverfilmung des Anti-Kriegs-Klassikers von Remarque." },
  { id: "cat_glassonion", title: "Glass Onion: A Knives Out Mystery", type: "Film", year: 2022, genres: ["Krimi", "Comedy", "Mystery"], mood: ["clever", "unterhaltsam"], similarTo: ["Knives Out", "Lupin", "The Gentlemen"], desc: "Meisterdetektiv Benoit Blanc löst auf einer griechischen Privatinsel ein raffiniertes Mordspiel." },
  { id: "cat_killer", title: "Der Killer", type: "Film", year: 2023, genres: ["Thriller", "Action", "Krimi"], mood: ["kühl", "präzise"], similarTo: ["Mindhunter", "John Wick", "Ripley"], desc: "David Finchers eiskalter Thriller über einen perfektionistischen Auftragskiller auf Rachefeldzug." },
  { id: "cat_rebelridge", title: "Rebel Ridge", type: "Film", year: 2024, genres: ["Thriller", "Action"], mood: ["spannend", "knackig"], similarTo: ["Reacher", "The Night Agent", "Extraction"], desc: "Ein Ex-Marine legt sich in einer korrupten Kleinstadt mit der örtlichen Polizei an." },
  { id: "cat_extraction", title: "Tyler Rake: Extraction", type: "Film", year: 2020, genres: ["Action", "Thriller"], mood: ["knallhart", "temporeich"], similarTo: ["John Wick", "The Gray Man", "Rebel Ridge"], desc: "Chris Hemsworth als Söldner auf einer gnadenlosen Rettungsmission – berühmt für seine One-Take-Action." },
  { id: "cat_dontlookup", title: "Don't Look Up", type: "Film", year: 2021, genres: ["Comedy", "Sci-Fi", "Drama"], mood: ["satirisch", "starbesetzt"], similarTo: ["Black Mirror", "The Big Short"], desc: "Zwei Astronomen warnen die Welt vor einem Kometeneinschlag – doch niemand hört wirklich zu." },
  { id: "cat_irishman", title: "The Irishman", type: "Film", year: 2019, genres: ["Krimi", "Drama", "Historie"], mood: ["episch", "klassiker"], similarTo: ["GoodFellas", "Peaky Blinders", "Narcos"], desc: "Martin Scorseses Mafia-Epos mit Robert De Niro, Al Pacino und Joe Pesci." },
  { id: "cat_carryon", title: "Carry-On", type: "Film", year: 2024, genres: ["Thriller", "Action"], mood: ["spannend", "temporeich"], similarTo: ["The Night Agent", "Stirb langsam", "Rebel Ridge"], desc: "An Heiligabend wird ein junger Flughafen-Sicherheitsbeamter erpresst, ein gefährliches Paket durchzulassen." },
  { id: "cat_leaveworld", title: "Leave the World Behind", type: "Film", year: 2023, genres: ["Thriller", "Mystery", "Sci-Fi"], mood: ["unheimlich", "aktuell"], similarTo: ["Black Mirror", "3 Body Problem", "Don't Look Up"], desc: "Ein Familienurlaub auf Long Island kippt, als plötzlich weltweit alle Netze ausfallen." },
  { id: "cat_society", title: "Die Schneegesellschaft", type: "Film", year: 2023, genres: ["Drama", "Abenteuer", "Historie"], mood: ["packend", "wahr"], similarTo: ["Im Westen nichts Neues", "The Revenant"], desc: "Erschütternde wahre Geschichte der Überlebenden des Flugzeugabsturzes in den Anden 1972." }
];

// Keyword → Genre inference for any arbitrary title from user's Netflix CSV
const TITLE_GENRE_HINTS = [
  { rx: /tatort|krimi|mord|killer|detektiv|sherlock|polizei|fbi|narcos|ozark|breaking bad|saul|peaky|lupin|geld|heist|mafia|gang|crooks|mindhunter|kastanien|ripley|knives|gentlemen|dahmer|criminal|ncis/i, genres: ["Krimi", "Thriller"] },
  { rx: /dark|1899|stranger|black mirror|body problem|sci-fi|space|star|trek|wars|matrix|dune|interstellar|altered|cyber|alien|future|time|zeit|bodies|lost/i, genres: ["Sci-Fi", "Mystery"] },
  { rx: /bundesliga|champions|fußball|football|soccer|beckham|sunderland|drive to survive|formula|f1|sport|tour de france|tennis|golf|nba|nfl|quarterback|captains/i, genres: ["Sport", "Doku", "Fußball"] },
  { rx: /doku|planet|natur|erde|geschichte|history|krieg|war|world|inside|unser|terra|geheimnis|secret|true/i, genres: ["Doku"] },
  { rx: /crown|kaiserin|sisi|vikings|kingdom|bridgerton|downton|westen|1917|histor|empire|rome|tudor|babylon/i, genres: ["Historie", "Drama"] },
  { rx: /action|extraction|wick|bond|mission|agent|reacher|rebel|carry-on|gray man|fast|furious|die hard|stirb|sniper/i, genres: ["Action", "Thriller"] },
  { rx: /comedy|funny|office|friends|seinfeld|brooklyn|after life|ted lasso|modern family|big bang|how to sell|stand-up|kabarett/i, genres: ["Comedy"] },
  { rx: /witcher|dragon|ring|fantasy|magic|shadow|wednesday|sandman|arcane/i, genres: ["Fantasy", "Mystery"] }
];

/**
 * Parse official NetflixViewingHistory.csv
 * Handles standard CSV quoting ("Title","Date") and both DE (DD.MM.YY / DD.MM.YYYY) & US (MM/DD/YY) dates.
 */
export function parseNetflixCsv(csvText) {
  const lines = csvText.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];

  const entries = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Skip header row
    if (i === 0 && /^"?(title|titel)"?\s*[,;]/i.test(line)) continue;

    // Parse 2 CSV columns (supporting quoted commas)
    const match = /^"((?:[^"]|"")*)"\s*[,;]\s*"?([^"]*)"?$/.exec(line) || /^([^,;]+)[,;](.+)$/.exec(line);
    if (!match) continue;

    const rawTitle = match[1].replace(/""/g, '"').trim();
    const rawDate = match[2].replace(/^"|"$/g, "").trim();
    if (!rawTitle) continue;

    const isoDate = parseFlexibleDate(rawDate);
    entries.push({ rawTitle, rawDate, isoDate });
  }

  return groupViewingEntries(entries);
}

function parseFlexibleDate(str) {
  if (!str) return "";
  // ISO: 2026-12-01
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  // German: DD.MM.YY or DD.MM.YYYY
  const de = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/.exec(str);
  if (de) {
    const y = de[3].length === 2 ? `20${de[3]}` : de[3];
    return `${y}-${de[2].padStart(2, "0")}-${de[1].padStart(2, "0")}`;
  }
  // US: MM/DD/YY or MM/DD/YYYY
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(str);
  if (us) {
    const y = us[3].length === 2 ? `20${us[3]}` : us[3];
    return `${y}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  }
  return str;
}

// Movie franchises where "Prefix: Subtitle" are distinct films, NOT episodes of a series
const FILM_FRANCHISE_PREFIXES = new Set([
  "der herr der ringe", "the lord of the rings", "der hobbit", "the hobbit",
  "harry potter", "star wars", "indiana jones", "mission", "fluch der karibik",
  "pirates of the caribbean", "die tribute von panem", "the hunger games",
  "jurassic park", "jurassic world", "spider-man", "batman", "avengers",
  "captain america", "iron man", "thor", "guardians of the galaxy", "john wick",
  "matrix", "fast & furious", "the fast and the furious", "bad boys",
  "beverly hills cop", "stirb langsam", "die hard", "james bond", "007",
  "ice age", "shrek", "madagascar", "ich - einfach unverbesserlich",
  "phantastische tierwesen", "fantastic beasts", "glass onion", "knives out",
  "enola holmes", "tyler rake", "extraction", "rebel moon", "dune",
  "the equalizer", "taken", "transformers", "x-men", "deadpool", "venom",
  "kung fu panda", "drachenzähmen leicht gemacht", "toy story", "cars"
]);

/**
 * Group raw Netflix rows into deduplicated Series & Movies with smart 2-pass detection
 */
function groupViewingEntries(entries) {
  // Pass 1: count occurrences of single-colon prefixes ("Show Name: Episode Title")
  const prefixCounts = new Map();
  for (const row of entries) {
    const idx = row.rawTitle.indexOf(":");
    if (idx > 1) {
      const prefix = row.rawTitle.slice(0, idx).trim().toLowerCase();
      if (!FILM_FRANCHISE_PREFIXES.has(prefix)) {
        prefixCounts.set(prefix, (prefixCounts.get(prefix) || 0) + 1);
      }
    }
  }

  const map = new Map();

  for (const row of entries) {
    const parsed = splitNetflixTitle(row.rawTitle, prefixCounts);
    const key = parsed.baseTitle.toLowerCase();

    if (!map.has(key)) {
      map.set(key, {
        id: `nf_hist_${slugify(parsed.baseTitle)}`,
        title: parsed.baseTitle,
        type: parsed.isSeries ? "Serie" : "Film",
        episodesWatched: parsed.isSeries ? 1 : 0,
        lastEpisode: parsed.episodeLabel || "",
        lastSeason: parsed.seasonLabel || "",
        lastWatched: row.isoDate || "",
        firstWatched: row.isoDate || "",
        status: "completed",
        rating: 0
      });
    } else {
      const item = map.get(key);
      if (parsed.isSeries) {
        item.type = "Serie";
        item.episodesWatched += 1;
      }
      if (row.isoDate && (!item.lastWatched || row.isoDate > item.lastWatched)) {
        item.lastWatched = row.isoDate;
        if (parsed.episodeLabel) item.lastEpisode = parsed.episodeLabel;
        if (parsed.seasonLabel) item.lastSeason = parsed.seasonLabel;
      }
      if (row.isoDate && (!item.firstWatched || row.isoDate < item.firstWatched)) {
        item.firstWatched = row.isoDate;
      }
    }
  }

  const now = Date.now();
  const list = [...map.values()];

  for (const item of list) {
    if (item.type === "Serie" && item.lastWatched) {
      const ageDays = (now - new Date(item.lastWatched).getTime()) / 86400000;
      if (ageDays <= 35 && item.episodesWatched <= 7) {
        item.status = "watching";
      }
    }
  }

  return list.sort((a, b) => (b.lastWatched || "").localeCompare(a.lastWatched || ""));
}

/**
 * Regroups already-imported legacy history items where single-colon episodes
 * (e.g. "The Hunting Wives: Folge 1", "The Hunting Wives: Folge 2") were stored as separate Films.
 */
export function normalizeNetflixHistory(history = []) {
  if (!Array.isArray(history) || history.length === 0) return { list: history, changed: false };

  const prefixCounts = new Map();
  for (const item of history) {
    if (item.type === "Film" && item.title.includes(":")) {
      const prefix = item.title.slice(0, item.title.indexOf(":")).trim().toLowerCase();
      if (prefix.length > 1 && !FILM_FRANCHISE_PREFIXES.has(prefix)) {
        prefixCounts.set(prefix, (prefixCounts.get(prefix) || 0) + 1);
      }
    }
  }

  const multiPrefixes = new Set([...prefixCounts.entries()].filter(([, cnt]) => cnt >= 2).map(([p]) => p));
  if (multiPrefixes.size === 0) return { list: history, changed: false };

  const map = new Map();
  for (const item of history) {
    let baseTitle = item.title;
    let isGroupedEp = false;
    let epLabel = item.lastEpisode || "";

    if (item.type === "Film" && item.title.includes(":")) {
      const idx = item.title.indexOf(":");
      const prefix = item.title.slice(0, idx).trim();
      if (multiPrefixes.has(prefix.toLowerCase())) {
        baseTitle = prefix;
        epLabel = item.title.slice(idx + 1).trim();
        isGroupedEp = true;
      }
    }

    const key = baseTitle.toLowerCase();
    if (!map.has(key)) {
      map.set(key, {
        ...item,
        id: isGroupedEp ? `nf_hist_${slugify(baseTitle)}` : item.id,
        title: baseTitle,
        type: isGroupedEp ? "Serie" : item.type,
        episodesWatched: isGroupedEp ? Math.max(1, item.episodesWatched || 1) : (item.episodesWatched || 0),
        lastEpisode: epLabel
      });
    } else {
      const existing = map.get(key);
      existing.type = "Serie";
      existing.episodesWatched = (existing.episodesWatched || 1) + (isGroupedEp ? 1 : (item.episodesWatched || 1));
      if (item.lastWatched && (!existing.lastWatched || item.lastWatched > existing.lastWatched)) {
        existing.lastWatched = item.lastWatched;
        if (epLabel) existing.lastEpisode = epLabel;
      }
      if (item.rating && !existing.rating) existing.rating = item.rating;
      if (item.status === "watching") existing.status = "watching";
    }
  }

  const merged = [...map.values()].sort((a, b) => (b.lastWatched || "").localeCompare(a.lastWatched || ""));
  return { list: merged, changed: merged.length !== history.length };
}

function splitNetflixTitle(raw, prefixCounts = null) {
  // Netflix series format: "Show Name: Staffel 2: Episode Name" or "Show Name: Season 1: Ep" or "Show Name: Miniserie: Ep"
  const seasonRx = /^(.+?):\s*((?:Staffel|Season|Teil|Part|Buch|Book|Volume|Miniserie|Limited Series)\s*[^:]*):?\s*(.*)$/i;
  const m = seasonRx.exec(raw);
  if (m) {
    return {
      baseTitle: m[1].trim(),
      isSeries: true,
      seasonLabel: m[2].trim(),
      episodeLabel: m[3]?.trim() || m[2].trim()
    };
  }
  // Two colons usually also indicates Series: Sub-arc: Episode
  const parts = raw.split(":").map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 3) {
    return {
      baseTitle: parts[0],
      isSeries: true,
      seasonLabel: parts[1],
      episodeLabel: parts.slice(2).join(": ")
    };
  }
  // Single colon where the same prefix appears 2+ times in history (e.g. "The Hunting Wives: Folge X")
  if (parts.length === 2 && prefixCounts) {
    const prefLow = parts[0].toLowerCase();
    if ((prefixCounts.get(prefLow) || 0) >= 2 && !FILM_FRANCHISE_PREFIXES.has(prefLow)) {
      return {
        baseTitle: parts[0],
        isSeries: true,
        seasonLabel: "",
        episodeLabel: parts[1]
      };
    }
  }
  return { baseTitle: raw.trim(), isSeries: false, seasonLabel: "", episodeLabel: "" };
}

function slugify(str) {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "item";
}

/**
 * Analyze user's viewing history + ratings + radar terms into a Taste Profile (DNA)
 */
export function buildTasteProfile(history = [], radarTerms = []) {
  const genreScores = new Map();
  const watchedTitleSet = new Set();
  const likedTitles = [];

  const addScore = (genre, weight) => {
    genreScores.set(genre, (genreScores.get(genre) || 0) + weight);
  };

  for (const item of history) {
    const low = item.title.toLowerCase();
    watchedTitleSet.add(low);

    const multiplier = item.rating === 1 ? 2.4 : item.rating === -1 ? -1.5 : 1.0;
    if (item.rating >= 0) likedTitles.push(item.title);

    // 1. Exact catalog match
    const catMatch = NETFLIX_CATALOG.find((c) => c.title.toLowerCase() === low || low.includes(c.title.toLowerCase()));
    if (catMatch) {
      for (const g of catMatch.genres) addScore(g, 3 * multiplier);
    }

    // 2. Keyword inference
    for (const hint of TITLE_GENRE_HINTS) {
      if (hint.rx.test(item.title)) {
        for (const g of hint.genres) addScore(g, 2 * multiplier);
      }
    }

    // Series vs Film affinity
    addScore(item.type === "Serie" ? "_serie" : "_film", 0.5 * Math.max(0, multiplier));
  }

  // Also gently factor in Personal-TV Stichwort-Radar terms!
  for (const term of radarTerms) {
    for (const hint of TITLE_GENRE_HINTS) {
      if (hint.rx.test(term)) {
        for (const g of hint.genres) addScore(g, 1.2);
      }
    }
  }

  const topGenres = [...genreScores.entries()]
    .filter(([g, sc]) => !g.startsWith("_") && sc > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([genre, score]) => ({ genre, score }));

  return { genreScores, topGenres, watchedTitleSet, likedTitles };
}

/**
 * Generate personalized Netflix recommendations combining:
 * 1. Curated Netflix Catalog
 * 2. Live Netflix Germany Top 10 (unwatched titles)
 */
export function generateRecommendations(history = [], liveTop10 = { films: [], series: [] }, radarTerms = []) {
  const profile = buildTasteProfile(history, radarTerms);
  const { genreScores, topGenres, watchedTitleSet } = profile;
  const maxGenreScore = topGenres[0]?.score || 1;

  // Merge catalog + live Top 10 DE (avoiding duplicates & already-watched)
  const candidates = [];
  const seen = new Set();

  for (const c of NETFLIX_CATALOG) {
    const low = c.title.toLowerCase();
    if (watchedTitleSet.has(low)) continue;
    seen.add(low);
    candidates.push({ ...c, isTop10: false });
  }

  for (const t of [...(liveTop10.films || []), ...(liveTop10.series || [])]) {
    const low = t.title.toLowerCase();
    if (watchedTitleSet.has(low)) continue;
    if (seen.has(low)) {
      const existing = candidates.find((x) => x.title.toLowerCase() === low);
      if (existing) existing.isTop10 = true;
      continue;
    }
    const inferredGenres = [];
    for (const hint of TITLE_GENRE_HINTS) {
      if (hint.rx.test(t.title)) inferredGenres.push(...hint.genres);
    }
    candidates.push({
      id: `rec_${t.id}`,
      title: t.title,
      type: t.type,
      year: 2026,
      genres: inferredGenres.length ? [...new Set(inferredGenres)] : ["Trend DE"],
      mood: ["aktuell"],
      similarTo: [],
      desc: `Aktuell Platz #${t.rank} der Netflix-Charts in Deutschland (${t.subtitle}).`,
      isTop10: true,
      top10Rank: t.rank
    });
  }

  const scored = candidates.map((c) => {
    let raw = 0;
    const matchedReasons = [];

    // Direct "similarTo" match against user's watched/liked titles
    for (const sim of c.similarTo || []) {
      const found = history.find((h) => h.rating >= 0 && h.title.toLowerCase().includes(sim.toLowerCase()));
      if (found) {
        raw += found.rating === 1 ? 45 : 32;
        matchedReasons.push(`ähnlich wie „${found.title}“`);
      }
    }

    // Genre affinity match
    const matchedGenres = [];
    for (const g of c.genres) {
      const gs = genreScores.get(g) || 0;
      if (gs > 0) {
        raw += (gs / maxGenreScore) * 22;
        matchedGenres.push(g);
      }
    }

    if (c.isTop10) {
      raw += 14;
      matchedReasons.push(`Aktuell Top 10 in DE`);
    }

    // Convert raw score to an intuitive 72%..98% match score
    const matchPct = history.length === 0
      ? (c.isTop10 ? 92 : 85)
      : Math.max(70, Math.min(98, Math.round(68 + Math.min(30, raw * 0.42))));

    let reason = "";
    if (matchedReasons.length) {
      reason = matchedReasons.slice(0, 2).join(" • ");
    } else if (matchedGenres.length) {
      reason = `Passt zu deinem Geschmack: ${matchedGenres.slice(0, 2).join(" & ")}`;
    } else {
      reason = `Beliebtes Netflix-${c.type} (${c.genres.slice(0, 2).join(", ")})`;
    }

    return {
      ...c,
      matchPct,
      reason,
      url: `https://www.netflix.com/search?q=${encodeURIComponent(c.title)}`
    };
  });

  scored.sort((a, b) => b.matchPct - a.matchPct || (b.isTop10 ? 1 : 0) - (a.isTop10 ? 1 : 0));
  return { profile, recommendations: scored };
}

export function getDemoNetflixHistory() {
  const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  return [
    { id: "nf_hist_dark", title: "Dark", type: "Serie", episodesWatched: 26, lastSeason: "Staffel 3", lastEpisode: "Das Paradies", lastWatched: daysAgo(45), status: "completed", rating: 1 },
    { id: "nf_hist_ozark", title: "Ozark", type: "Serie", episodesWatched: 14, lastSeason: "Staffel 2", lastEpisode: "Folge 4", lastWatched: daysAgo(3), status: "watching", rating: 1 },
    { id: "nf_hist_gentlemen", title: "The Gentlemen", type: "Serie", episodesWatched: 4, lastSeason: "Staffel 1", lastEpisode: "Folge 4", lastWatched: daysAgo(1), status: "watching", rating: 0 },
    { id: "nf_hist_beckham", title: "Beckham", type: "Serie", episodesWatched: 4, lastSeason: "Miniserie", lastEpisode: "Folge 4", lastWatched: daysAgo(20), status: "completed", rating: 1 },
    { id: "nf_hist_imwesten", title: "Im Westen nichts Neues", type: "Film", episodesWatched: 0, lastSeason: "", lastEpisode: "", lastWatched: daysAgo(60), status: "completed", rating: 1 },
    { id: "nf_hist_glassonion", title: "Glass Onion: A Knives Out Mystery", type: "Film", episodesWatched: 0, lastSeason: "", lastEpisode: "", lastWatched: daysAgo(14), status: "completed", rating: 0 }
  ];
}
