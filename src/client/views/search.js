/**
 * ARCHANGEL — SENTINEL View
 * Search terminal for FBI + Interpol notices
 *
 * Features:
 *   - CLI-style search input with blinking cursor
 *   - Filter panel: source, sex, nationality, age range
 *   - Result card grid with thumbnail, name, charges, tags
 *   - Pagination
 *   - Keyboard: Enter to search, Escape to clear
 */

import { getWanted, normaliseWanted }          from '../services/fbi.js';
import { getRedNotices, getYellowNotices, getUNNotices, normaliseNotice } from '../services/interpol.js';
import { scramble }                             from '../components/scramble.js';

const PAGE_SIZE = 20;             // items per UI grid page (client-side)
const FBI_PAGE_SIZE = 50;         // max items per FBI API call
const INTERPOL_PAGE_SIZE = 160;   // max resultPerPage supported by the Interpol API
const DEFAULT_FETCH_PAGES = 5;    // Interpol pages to prefetch per source on default load

// ── Module-level cache (populated from /api/data/* on first search) ──────────

let _cache        = null;   // { fbi, red, yellow, un } — normalised arrays
let _cachePromise = null;   // in-flight promise so concurrent calls share one fetch
let _fbiTotal     = null;   // total count from FBI cache metadata (exact)
let _natCache     = null;   // { red: { [iso2]: N }, yellow: { [iso2]: N } } — Interpol nationality totals
let _interpolGlobals        = null;  // { red: N|null, yellow: N|null, un: N|null } — global Interpol totals
let _interpolGlobalsPromise = null;

let _scrapedCache = [];  // Europol + US Secret Service subjects (pre-built cache)
const SCRAPED_SOURCES = new Set(['europol', 'secret_service']);

async function loadCache() {
  if (_cache) return _cache;
  if (_cachePromise) return _cachePromise;
  _cachePromise = (async () => {
    try {
      const [fbiRes, interpolRes, natRes, scrapedRes] = await Promise.all([
        fetch('/api/data/fbi-wanted').then(r => r.ok ? r.json() : null).catch(() => null),
        fetch('/api/data/interpol-notices').then(r => r.ok ? r.json() : null).catch(() => null),
        fetch('/api/data/interpol-nationality').then(r => r.ok ? r.json() : null).catch(() => null),
        fetch('/api/scraped').then(r => r.ok ? r.json() : null).catch(() => null),
      ]);
      if (!fbiRes && !interpolRes) return null;
      if (fbiRes?.total != null) _fbiTotal = fbiRes.total;
      if (natRes?.rows?.length) {
        _natCache = { red: {}, yellow: {} };
        for (const row of natRes.rows) {
          if (row.notice_type === 'red')    _natCache.red[row.iso2]    = row.total;
          if (row.notice_type === 'yellow') _natCache.yellow[row.iso2] = row.total;
        }
      }
      const fbi    = (fbiRes?.items    || []).map(normaliseWanted);
      const all    = interpolRes?.notices || [];
      const red    = all.filter(n => n.noticeType === 'red').map(n => normaliseNotice(n, 'red'));
      const yellow = all.filter(n => n.noticeType === 'yellow').map(n => normaliseNotice(n, 'yellow'));
      const un     = all.filter(n => n.noticeType === 'un').map(n => normaliseNotice(n, 'un'));
      _cache = { fbi, red, yellow, un };
      _scrapedCache = scrapedRes?.subjects || [];
      console.log(`[sentinel] Cache: FBI=${fbi.length} Red=${red.length} Yellow=${yellow.length} UN=${un.length} Scraped=${_scrapedCache.length}`);
      return _cache;
    } catch (e) {
      console.warn('[sentinel] Cache load failed, falling back to live API:', e.message);
      return null;
    }
  })();
  return _cachePromise;
}

async function loadInterpolGlobals() {
  if (_interpolGlobals) return _interpolGlobals;
  if (_interpolGlobalsPromise) return _interpolGlobalsPromise;
  _interpolGlobalsPromise = (async () => {
    try {
      const [red, yellow, un] = await Promise.all([
        getRedNotices({ resultPerPage: 1 }).catch(() => null),
        getYellowNotices({ resultPerPage: 1 }).catch(() => null),
        getUNNotices({ resultPerPage: 1 }).catch(() => null),
      ]);
      _interpolGlobals = {
        red:    red?.total    ?? null,
        yellow: yellow?.total ?? null,
        un:     un?.total     ?? null,
      };
    } catch {
      _interpolGlobals = { red: null, yellow: null, un: null };
    }
    return _interpolGlobals;
  })();
  return _interpolGlobalsPromise;
}

function _matchesQuery(subject, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  return (subject.name    || '').toLowerCase().includes(q) ||
         (subject.forename || '').toLowerCase().includes(q) ||
         (subject.surname  || '').toLowerCase().includes(q) ||
         (subject.aliases  || []).some(a => String(a).toLowerCase().includes(q));
}

function _matchesSex(subject, sex) {
  if (!sex) return true;
  const s = (subject.sex || '').toLowerCase();
  if (sex === 'male')    return s === 'm' || s === 'male';
  if (sex === 'female')  return s === 'f' || s === 'female';
  if (sex === 'unknown') return !s || s === 'u';
  return true;
}

function _matchesAge(subject, ageMin, ageMax) {
  if (!ageMin && !ageMax) return true;
  const age = calcAge(subject.dob);
  if (age === null) return true;  // don't exclude unknowns
  if (ageMin && age < Number(ageMin)) return false;
  if (ageMax && age > Number(ageMax)) return false;
  return true;
}

function filterFromCache(cache, query, filters) {
  const { sources, sex, nationality, ageMin, ageMax } = filters;
  const sourceMap = {
    fbi:             cache.fbi,
    interpol_red:    cache.red,
    interpol_yellow: cache.yellow,
    interpol_un:     cache.un,
  };
  let items = [];
  sources.forEach(src => { if (sourceMap[src]) items.push(...sourceMap[src]); });

  // Deduplicate by id
  const seen = new Set();
  items = items.filter(s => { if (seen.has(s.id)) return false; seen.add(s.id); return true; });

  // Apply all filters client-side
  if (query)      items = items.filter(s => _matchesQuery(s, query));
  if (nationality) items = items.filter(s => matchesFbiNationality(s, nationality));
  if (sex)        items = items.filter(s => _matchesSex(s, sex));
  if (ageMin || ageMax) items = items.filter(s => _matchesAge(s, ageMin, ageMax));

  return items;
}

/**
 * Compute structured total-info for the result count label.
 * Only attaches notes where the number is grounded in real data.
 * Returns { notes: string[] }.
 */
function buildTotalLabel(filters, allResults) {
  const { sources, nationality, sex, ageMin, ageMax } = filters;
  const hasInterpol    = sources.some(s => s.startsWith('interpol_'));
  const hasNat         = !!nationality;
  const hasSex         = !!sex;
  const hasAge         = !!(ageMin || ageMax);
  const hasQuery       = !!state.query;
  const isActiveSearch = hasQuery || hasNat;
  const notes          = [];

  if (hasNat && hasInterpol) {
    // Nationality cache has exact Interpol Red/Yellow totals per ISO2
    if (_natCache) {
      if (sources.includes('interpol_red')) {
        const total = _natCache.red[nationality.toUpperCase()] ?? null;
        if (total != null) notes.push(`INTERPOL RED: ${total.toLocaleString()} TOTAL FOR ${nationality.toUpperCase()} IN DATABASE`);
      }
      if (sources.includes('interpol_yellow')) {
        const total = _natCache.yellow[nationality.toUpperCase()] ?? null;
        if (total != null) notes.push(`INTERPOL YELLOW: ${total.toLocaleString()} TOTAL FOR ${nationality.toUpperCase()} IN DATABASE`);
      }
    }
    if (sources.includes('interpol_un')) {
      notes.push('NATIONALITY FILTER UNAVAILABLE FOR UN SANCTIONS — ALL UN RESULTS SHOWN');
    }

  } else if (!isActiveSearch && !hasSex && !hasAge && hasInterpol && _interpolGlobals) {
    // Browse mode (no filters) — show real global totals from cheap live API calls
    const parts = [];
    if (sources.includes('interpol_red') && _interpolGlobals.red != null) {
      const n = allResults.filter(s => s.noticeType === 'red').length;
      parts.push(`RED: ${n.toLocaleString()} OF ${_interpolGlobals.red.toLocaleString()}`);
    }
    if (sources.includes('interpol_yellow') && _interpolGlobals.yellow != null) {
      const n = allResults.filter(s => s.noticeType === 'yellow').length;
      parts.push(`YELLOW: ${n.toLocaleString()} OF ${_interpolGlobals.yellow.toLocaleString()}`);
    }
    if (sources.includes('interpol_un') && _interpolGlobals.un != null) {
      const n = allResults.filter(s => s.noticeType === 'un').length;
      parts.push(`UN: ${n.toLocaleString()} OF ${_interpolGlobals.un.toLocaleString()}`);
    }
    if (parts.length) notes.push(`INTERPOL DATABASE — ${parts.join('  ·  ')} TOTAL`);

  } else if (!isActiveSearch && hasInterpol && hasAge && !hasSex) {
    // Age-only filter on cached Interpol sample — DOB may be missing for some notices
    notes.push('INTERPOL RESULTS ARE FROM A CACHED SAMPLE — FULL DATABASE NOT SEARCHED');

  } else if (hasInterpol && (hasQuery || hasSex)) {
    // Text query — Interpol results may be capped at INTERPOL_PAGE_SIZE per type
    const cappedSrcs = [];
    if (sources.includes('interpol_red')    && allResults.filter(s => s.noticeType === 'red').length    >= INTERPOL_PAGE_SIZE) cappedSrcs.push('RED');
    if (sources.includes('interpol_yellow') && allResults.filter(s => s.noticeType === 'yellow').length >= INTERPOL_PAGE_SIZE) cappedSrcs.push('YELLOW');
    if (sources.includes('interpol_un')     && allResults.filter(s => s.noticeType === 'un').length     >= INTERPOL_PAGE_SIZE) cappedSrcs.push('UN SANCTIONS');
    if (cappedSrcs.length) {
      notes.push(`${cappedSrcs.join(' · ')} RESULTS CAPPED AT ${INTERPOL_PAGE_SIZE} — MORE MAY EXIST`);
    }
  }

  // Scraped sources (europol, secret_service) always use cached data — show exact counts
  const scrapedSrcs = sources.filter(s => SCRAPED_SOURCES.has(s));
  if (scrapedSrcs.length) {
    for (const src of scrapedSrcs) {
      const n = allResults.filter(s => s.source === src).length;
      const label = src === 'europol' ? 'EUROPOL' : 'US SECRET SERVICE';
      if (n > 0) notes.push(`${label}: ${n.toLocaleString()} SUBJECTS (CACHED DATA)`);
    }
  }

  if (hasAge) {
    notes.push('AGE FILTER — SUBJECTS WITHOUT DATE OF BIRTH DATA ARE INCLUDED IN RESULTS');
  }

  return { notes };
}

// ── Country name / nationality adjective → ISO2 (for FBI place_of_birth matching) ──

const COUNTRY_TO_ISO2 = {
  // Country names (from FBI place_of_birth field)
  'afghanistan':'AF','albania':'AL','algeria':'DZ','angola':'AO','argentina':'AR',
  'armenia':'AM','australia':'AU','austria':'AT','azerbaijan':'AZ','bahamas':'BS',
  'bahrain':'BH','bangladesh':'BD','belarus':'BY','belgium':'BE','belize':'BZ',
  'benin':'BJ','bolivia':'BO','bosnia':'BA','botswana':'BW','brazil':'BR',
  'bulgaria':'BG','cambodia':'KH','cameroon':'CM','canada':'CA','chile':'CL',
  'china':'CN','colombia':'CO','costa rica':'CR','croatia':'HR','cuba':'CU',
  'czech republic':'CZ','czechia':'CZ','democratic republic of the congo':'CD',
  'dr congo':'CD','drc':'CD','denmark':'DK','dominican republic':'DO',
  'ecuador':'EC','egypt':'EG','el salvador':'SV','eritrea':'ER','ethiopia':'ET',
  'finland':'FI','france':'FR','georgia':'GE','germany':'DE','ghana':'GH',
  'greece':'GR','guatemala':'GT','guinea':'GN','guyana':'GY','haiti':'HT',
  'honduras':'HN','hungary':'HU','india':'IN','indonesia':'ID','iran':'IR',
  'iraq':'IQ','ireland':'IE','israel':'IL','italy':'IT','ivory coast':'CI',
  'jamaica':'JM','japan':'JP','jordan':'JO','kazakhstan':'KZ','kenya':'KE',
  'kuwait':'KW','kyrgyzstan':'KG','laos':'LA','latvia':'LV','lebanon':'LB',
  'liberia':'LR','libya':'LY','lithuania':'LT','malaysia':'MY','mali':'ML',
  'mauritania':'MR','mexico':'MX','moldova':'MD','morocco':'MA','mozambique':'MZ',
  'myanmar':'MM','nepal':'NP','netherlands':'NL','nicaragua':'NI','nigeria':'NG',
  'north korea':'KP','pakistan':'PK','panama':'PA','paraguay':'PY','peru':'PE',
  'philippines':'PH','poland':'PL','portugal':'PT','qatar':'QA','romania':'RO',
  'russia':'RU','russian federation':'RU','rwanda':'RW','saudi arabia':'SA',
  'senegal':'SN','serbia':'RS','sierra leone':'SL','somalia':'SO',
  'south africa':'ZA','south korea':'KR','spain':'ES','sri lanka':'LK',
  'sudan':'SD','sweden':'SE','switzerland':'CH','syria':'SY','taiwan':'TW',
  'tajikistan':'TJ','tanzania':'TZ','thailand':'TH','togo':'TG',
  'trinidad':'TT','trinidad and tobago':'TT','turkey':'TR','turkmenistan':'TM',
  'ukraine':'UA','united arab emirates':'AE','uae':'AE',
  'united kingdom':'GB','uk':'GB','england':'GB',
  'united states':'US','usa':'US','uzbekistan':'UZ','venezuela':'VE',
  'vietnam':'VN','yemen':'YE','zambia':'ZM','zimbabwe':'ZW',
  // Nationality adjectives (from FBI nationality field)
  'american':'US','british':'GB','canadian':'CA','mexican':'MX',
  'chinese':'CN','russian':'RU','french':'FR','german':'DE',
  'italian':'IT','spanish':'ES','japanese':'JP','south korean':'KR','korean':'KR',
  'indian':'IN','brazilian':'BR','australian':'AU','filipino':'PH','philippine':'PH',
  'honduran':'HN','guatemalan':'GT','salvadoran':'SV','salvadorian':'SV',
  'cuban':'CU','haitian':'HT','colombian':'CO','venezuelan':'VE',
  'peruvian':'PE','ecuadorian':'EC','bolivian':'BO','dominican':'DO',
  'jamaican':'JM','trinidadian':'TT','nicaraguan':'NI','panamanian':'PA',
  'afghan':'AF','albanian':'AL','algerian':'DZ','angolan':'AO','armenian':'AM',
  'azerbaijani':'AZ','bangladeshi':'BD','belarusian':'BY','bolivian':'BO',
  'bosnian':'BA','bulgarian':'BG','cambodian':'KH','cameroonian':'CM',
  'chilean':'CL','congolese':'CD','croatian':'HR','czech':'CZ','danish':'DK',
  'egyptian':'EG','eritrean':'ER','ethiopian':'ET','ghanaian':'GH','greek':'GR',
  'guinean':'GN','hungarian':'HU','indonesian':'ID','iranian':'IR','iraqi':'IQ',
  'irish':'IE','israeli':'IL','jordanian':'JO','kazakh':'KZ','kenyan':'KE',
  'kuwaiti':'KW','laotian':'LA','latvian':'LV','lebanese':'LB','liberian':'LR',
  'libyan':'LY','lithuanian':'LT','malaysian':'MY','malian':'ML','mauritanian':'MR',
  'moldovan':'MD','moroccan':'MA','mozambican':'MZ','burmese':'MM','nepali':'NP',
  'dutch':'NL','nigerian':'NG','north korean':'KP','pakistani':'PK',
  'paraguayan':'PY','polish':'PL','portuguese':'PT','qatari':'QA',
  'romanian':'RO','rwandan':'RW','saudi':'SA','senegalese':'SN','serbian':'RS',
  'sierra leonean':'SL','somali':'SO','south african':'ZA','sri lankan':'LK',
  'sudanese':'SD','swedish':'SE','swiss':'CH','syrian':'SY','taiwanese':'TW',
  'tajik':'TJ','tanzanian':'TZ','thai':'TH','togolese':'TG','turkish':'TR',
  'turkmen':'TM','ukrainian':'UA','emirati':'AE','uzbek':'UZ',
  'vietnamese':'VN','yemeni':'YE','zambian':'ZM','zimbabwean':'ZW',
};

/**
 * Check whether a normalised FBI subject matches the entered ISO2 nationality filter.
 * FBI API doesn't support nationality filtering, so we do it client-side.
 */
function matchesFbiNationality(subject, iso2Filter) {
  if (!iso2Filter) return true;
  const iso2 = iso2Filter.toUpperCase().trim();
  // Check countries array first — handles Interpol multi-nationality (e.g. ["FR","DE"])
  // and FBI possible_countries when present
  if (subject.countries && subject.countries.some(c => String(c).toUpperCase() === iso2)) return true;
  // Direct ISO2 match on nationality string field
  if (subject.nationality && subject.nationality.toUpperCase() === iso2) return true;
  // Resolve nationality text (e.g., "American") to ISO2
  if (subject.nationality) {
    const mapped = COUNTRY_TO_ISO2[subject.nationality.toLowerCase().trim()];
    if (mapped === iso2) return true;
  }
  // Resolve place_of_birth country name to ISO2 (e.g., "Cambodia" → "KH")
  if (subject.placeOfBirth) {
    const mapped = COUNTRY_TO_ISO2[subject.placeOfBirth.toLowerCase().trim()];
    if (mapped === iso2) return true;
  }
  return false;
}

/**
 * Filter scraped subjects (Europol / US Secret Service) from the pre-built cache.
 * Always uses client-side filtering — no live API calls.
 */
function filterScraped(scrapedSrcs, query, filters) {
  const { sex, nationality, ageMin, ageMax } = filters;
  let items = _scrapedCache.filter(s => scrapedSrcs.includes(s.source));
  if (query)       items = items.filter(s => _matchesQuery(s, query));
  if (sex)         items = items.filter(s => _matchesSex(s, sex));
  if (nationality) items = items.filter(s => matchesFbiNationality(s, nationality));
  if (ageMin || ageMax) items = items.filter(s => _matchesAge(s, ageMin, ageMax));
  return items;
}

// ── Template ──────────────────────────────────────────────────

function renderShell() {
  return `
<div class="sentinel-layout">
  <div class="sentinel-top">
    <div class="module">
      <div class="module__header">
        <span class="module__id">SEN-01</span>
        <span class="module__title" data-scramble="SUBJECT SEARCH TERMINAL">SUBJECT SEARCH TERMINAL</span>
        <span class="module__status pulse-cyan">ONLINE</span>
      </div>
      <div class="module__body">
        <div class="cli-input-wrap" id="cli-wrap">
          <span class="cli-input-wrap__prompt">ARCHANGEL://SENTINEL &gt;</span>
          <input
            class="cli-input-wrap__input"
            id="search-input"
            type="text"
            spellcheck="false"
            autocomplete="off"
            placeholder="ENTER SUBJECT NAME, ALIAS, OR CHARGE..."
            aria-label="Search subjects"
          />
        </div>
      </div>
    </div>
  </div>

  <div class="sentinel-filters" id="sentinel-filters">
    <div class="filter-group">
      <label class="filter-select__label uppercase-label">SOURCE</label>
      <div class="filter-select-row">
        <label class="filter-tag-toggle"><input type="checkbox" name="source" value="fbi" checked /><span>FBI</span></label>
        <label class="filter-tag-toggle"><input type="checkbox" name="source" value="interpol_red" checked /><span>INTERPOL RED</span></label>
        <label class="filter-tag-toggle"><input type="checkbox" name="source" value="interpol_yellow" /><span>YELLOW NOTICE</span></label>
        <label class="filter-tag-toggle"><input type="checkbox" name="source" value="interpol_un" /><span>UN SANCTIONS</span></label>
        <label class="filter-tag-toggle"><input type="checkbox" name="source" value="europol" /><span>EUROPOL</span></label>
        <label class="filter-tag-toggle"><input type="checkbox" name="source" value="secret_service" /><span>US SECRET SERVICE</span></label>
      </div>
    </div>
    <div class="filter-group">
      <label class="filter-select__label uppercase-label">SEX</label>
      <select class="filter-select" id="filter-sex" aria-label="Filter by sex">
        <option value="">ALL</option>
        <option value="male">MALE</option>
        <option value="female">FEMALE</option>
        <option value="unknown">UNKNOWN</option>
      </select>
    </div>
    <div class="filter-group">
      <label class="filter-select__label uppercase-label">NATIONALITY</label>
      <input class="filter-select" id="filter-nationality" type="text" placeholder="ISO CODE e.g. US" maxlength="3" aria-label="Filter by nationality" />
    </div>
    <div class="filter-group filter-group--age">
      <label class="filter-select__label uppercase-label">AGE RANGE</label>
      <input class="filter-select filter-select--short" id="filter-age-min" type="number" min="1" max="120" placeholder="MIN" aria-label="Min age" />
      <span class="text-dim">—</span>
      <input class="filter-select filter-select--short" id="filter-age-max" type="number" min="1" max="120" placeholder="MAX" aria-label="Max age" />
    </div>
    <button class="btn btn--primary" id="btn-search">EXECUTE</button>
    <button class="btn btn--ghost" id="btn-clear">CLEAR</button>
  </div>

  <div class="sentinel-results-header" id="results-header" hidden>
    <div style="margin-left: 10px">
      <span class="uppercase-label text-muted" id="results-count-label">0 SUBJECTS</span>
      <span class="sentinel-count-note" id="results-count-note" hidden></span>
    </div>
    <div class="pagination" id="pagination-top"></div>
  </div>

  <div class="sentinel-grid" id="results-grid">
    <div class="state-empty" id="empty-state">
      <span class="text-dim cli-cursor">AWAITING QUERY INPUT</span>
    </div>
  </div>

  <div class="pagination-bottom" id="pagination-bottom"></div>
</div>
`;
}

function renderCard(subject) {
  // Correct route key
  const srcKey = subject.noticeType ? `${subject.source}_${subject.noticeType}` : subject.source;
  const encId  = encodeURIComponent(subject.id);
  const link   = `#/profile/${srcKey}/${encId}`;

  // Source tag with color coding
  let sourceTagClass, sourceLabel;
  if (subject.source === 'fbi') {
    sourceTagClass = 'tag--fbi';    sourceLabel = 'FBI';
  } else if (subject.noticeType === 'red') {
    sourceTagClass = 'tag--red';    sourceLabel = 'RED NOTICE';
  } else if (subject.noticeType === 'yellow') {
    sourceTagClass = 'tag--yellow'; sourceLabel = 'YELLOW NOTICE';
  } else if (subject.noticeType === 'un') {
    sourceTagClass = 'tag--un';     sourceLabel = 'UN SANCTIONS';
  } else if (subject.source === 'europol') {
    sourceTagClass = 'tag--europol'; sourceLabel = 'EUROPOL';
  } else if (subject.source === 'secret_service') {
    sourceTagClass = 'tag--usss';    sourceLabel = 'US SECRET SERVICE';
  } else {
    sourceTagClass = 'tag--outline'; sourceLabel = 'INTERPOL';
  }
  const sourceTag = `<span class="tag ${sourceTagClass}">${sourceLabel}</span>`;
  const sexTag    = subject.sex ? `<span class="tag tag--muted">${subject.sex.toUpperCase()}</span>` : '';

  // Flag + nationality
  const iso2 = subject.countries?.[0] || '';
  const flagHtml = iso2
    ? `<img src="https://flagsapi.com/${escapeHtml(iso2)}/flat/32.png" alt="${escapeHtml(iso2)}" width="20" height="14" loading="lazy" onerror="this.onerror=null;this.style.display='none'" />`
    : '';
  const natLabel = subject.nationality || iso2 || '';

  const thumbSrc = subject.thumbnail || '/assets/anonymous-mask.jpeg';

  return `
<a class="card" href="${link}" aria-label="View profile: ${escapeHtml(subject.name)}">
  <div class="card__photo">
    <img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(subject.name)}" loading="lazy" onerror="this.onerror=null;this.src='/assets/anonymous-mask.jpeg'" />
  </div>
  <div class="card__info">
    <p class="card__name" data-scramble="${escapeHtml(subject.name)}">${escapeHtml(subject.name)}</p>
    ${natLabel ? `<p class="card__nationality">${flagHtml}<span>${escapeHtml(natLabel)}</span></p>` : ''}
    <div class="card__footer">
      ${sourceTag}${sexTag}
    </div>
  </div>
</a>
`;
}

function renderPagination(page, totalPages, targetId) {
  if (totalPages <= 1) return '';
  const prev = page > 1
    ? `<button class="pagination__btn" data-page="${page - 1}" aria-label="Previous page">◀ PREV</button>`
    : `<button class="pagination__btn" disabled>◀ PREV</button>`;
  const next = page < totalPages
    ? `<button class="pagination__btn" data-page="${page + 1}" aria-label="Next page">NEXT ▶</button>`
    : `<button class="pagination__btn" disabled>NEXT ▶</button>`;
  return `${prev}<span class="pagination__info mono">${page} / ${totalPages}</span>${next}`;
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ── State ─────────────────────────────────────────────────────

let state = {
  allResults:  [],   // full client-side result buffer
  results:     [],   // current page slice (rendered in grid)
  total:       0,
  page:        1,
  totalPages:  1,
  loading:     false,
  query:       '',
  filters:     { sources: ['fbi', 'interpol_red'], sex: '', nationality: '', ageMin: '', ageMax: '' },
  totalInfo:   null,
};

// ── Fetch helpers ─────────────────────────────────────────────

/**
 * Split a name query for Interpol Red/Yellow search.
 * Interpol API uses separate `forename` (first) and `name` (surname) params.
 * Passing a full name as `name` works for single-word surnames.
 */
function splitNameQuery(query) {
  if (!query) return { name: undefined, forename: undefined };
  const parts = query.trim().split(/\s+/);
  if (parts.length === 1) return { name: parts[0], forename: undefined };
  return { name: parts[parts.length - 1], forename: parts.slice(0, -1).join(' ') };
}

/**
 * Fetch a single page from all enabled sources and merge results.
 * Used for name/filter searches.
 */
async function fetchAll(query, filters, page) {
  const { sources, sex, nationality, ageMin, ageMax } = filters;
  const tasks = [];

  if (sources.includes('fbi')) {
    tasks.push(
      getWanted({
        title:    query || undefined,
        // FBI API only accepts 'male'/'female'; 'unknown' is filtered client-side below
        sex:      (sex === 'male' || sex === 'female') ? sex : undefined,
        // NOTE: FBI API has no nationality filter — we filter client-side below
        age_min:  ageMin || undefined,
        age_max:  ageMax || undefined,
        page,
        pageSize: FBI_PAGE_SIZE,
      })
      .then(res => {
        let items = (res.items || []).map(normaliseWanted);
        // Client-side unknown sex filter (FBI API has no sexId=U parameter)
        if (sex === 'unknown') items = items.filter(s => !s.sex || s.sex.toLowerCase() === 'u');
        // Client-side nationality filter (FBI API doesn't support it natively)
        if (nationality) items = items.filter(s => matchesFbiNationality(s, nationality));
        return items;
      })
      .catch(() => [])
    );
  }

  if (sources.includes('interpol_red')) {
    const { name: qName, forename: qForename } = splitNameQuery(query);
    tasks.push(
      getRedNotices({
        name:        qName       || undefined,
        forename:    qForename   || undefined,
        sexId:       sex === 'male' ? 'M' : sex === 'female' ? 'F' : sex === 'unknown' ? 'U' : undefined,
        nationality: nationality || undefined,
        ageMin:      ageMin || undefined,
        ageMax:      ageMax || undefined,
        page,
        resultPerPage: INTERPOL_PAGE_SIZE,
      })
      .then(res => (res._embedded?.notices || []).map(n => normaliseNotice(n, 'red')))
      .catch(() => [])
    );
  }

  if (sources.includes('interpol_yellow')) {
    const { name: qName, forename: qForename } = splitNameQuery(query);
    tasks.push(
      getYellowNotices({
        name:        qName       || undefined,
        forename:    qForename   || undefined,
        sexId:       sex === 'male' ? 'M' : sex === 'female' ? 'F' : sex === 'unknown' ? 'U' : undefined,
        nationality: nationality || undefined,
        page,
        resultPerPage: INTERPOL_PAGE_SIZE,
      })
      .then(res => (res._embedded?.notices || []).map(n => normaliseNotice(n, 'yellow')))
      .catch(() => [])
    );
  }

  if (sources.includes('interpol_un') && !nationality) {
    // UN Notices API does not support nationality filtering — skip when nationality is set
    tasks.push(
      getUNNotices({
        name: query || undefined,
        page,
        resultPerPage: 20,
      })
      .then(res => (res._embedded?.notices || []).map(n => normaliseNotice(n, 'un')))
      .catch(() => [])
    );
  }

  const chunks = await Promise.all(tasks);
  const results = [];
  chunks.forEach(c => results.push(...c));
  return results;
}

/**
 * Prefetch multiple pages per source for the default (no query) browsing state.
 * Returns a large client-side buffer of subjects from all enabled sources.
 */
async function fetchDefault(sources, sex, ageMin, ageMax) {
  const tasks = [];

  if (sources.includes('fbi')) {
    // FBI: two pages at max page size
    tasks.push(
      getWanted({ pageSize: FBI_PAGE_SIZE, page: 1 })
        .then(res => (res.items || []).map(normaliseWanted))
        .catch(() => [])
    );
    tasks.push(
      getWanted({ pageSize: FBI_PAGE_SIZE, page: 2 })
        .then(res => (res.items || []).map(normaliseWanted))
        .catch(() => [])
    );
  }

  // Interpol sources: fetch DEFAULT_FETCH_PAGES pages in parallel
  for (let p = 1; p <= DEFAULT_FETCH_PAGES; p++) {
    if (sources.includes('interpol_red')) {
      tasks.push(
        getRedNotices({ resultPerPage: 20, page: p })
          .then(res => (res._embedded?.notices || []).map(n => normaliseNotice(n, 'red')))
          .catch(() => [])
      );
    }
    if (sources.includes('interpol_yellow')) {
      tasks.push(
        getYellowNotices({ resultPerPage: 20, page: p })
          .then(res => (res._embedded?.notices || []).map(n => normaliseNotice(n, 'yellow')))
          .catch(() => [])
      );
    }
    if (sources.includes('interpol_un')) {
      tasks.push(
        getUNNotices({ resultPerPage: 20, page: p })
          .then(res => (res._embedded?.notices || []).map(n => normaliseNotice(n, 'un')))
          .catch(() => [])
      );
    }
  }

  const chunks = await Promise.all(tasks);
  let all = [];
  chunks.forEach(c => all.push(...c));

  // Deduplicate by id
  const seen = new Set();
  all = all.filter(s => { if (seen.has(s.id)) return false; seen.add(s.id); return true; });

  // Apply sex / age client-side filters if set
  if (sex) all = all.filter(s => s.sex && s.sex.toLowerCase() === sex.toLowerCase());
  if (ageMin) all = all.filter(s => s.dob && calcAge(s.dob) >= Number(ageMin));
  if (ageMax) all = all.filter(s => s.dob && calcAge(s.dob) <= Number(ageMax));

  return all;
}

function calcAge(dob) {
  if (!dob) return null;
  const year = parseInt(String(dob).slice(0, 4), 10);
  if (!year) return null;
  return new Date().getFullYear() - year;
}

// ── Render ────────────────────────────────────────────────────

function updateGrid(container) {
  const grid = container.querySelector('#results-grid');
  if (!grid) return;

  if (state.loading) {
    grid.innerHTML = `<div class="state-loading"><span class="loading-bar" style="width:100%"></span></div>`;
    return;
  }

  if (!state.results.length) {
    const { sources: activeSrcs = [], nationality: activeNat } = state.filters || {};
    const unNatHint = activeNat && activeSrcs.includes('interpol_un')
      ? `<span class="text-dim" style="display:block;font-size:10px;margin-top:var(--space-2);letter-spacing:.05em">NATIONALITY FILTER NOT AVAILABLE FOR UN SANCTIONS NOTICES</span>`
      : '';
    grid.innerHTML = `<div class="state-empty"><span class="text-dim cli-cursor">NO SUBJECTS FOUND</span>${unNatHint}</div>`;
    return;
  }

  grid.innerHTML = state.results.map(renderCard).join('');
  // Trigger scramble on newly rendered names
  grid.querySelectorAll('[data-scramble]').forEach(el => {
    const text = el.dataset.scramble;
    scramble(el, text, { duration: 600 });
  });
}

function updatePagination(container) {
  const header = container.querySelector('#results-header');
  const topPag = container.querySelector('#pagination-top');
  const botPag = container.querySelector('#pagination-bottom');
  const label  = container.querySelector('#results-count-label');

  if (!state.allResults.length && !state.loading) {
    header.hidden = true;
    botPag.innerHTML = '';
    return;
  }

  header.hidden = false;
  if (label) label.textContent = `${state.allResults.length.toLocaleString()} SUBJECTS FOUND`;
  const noteEl = container.querySelector('#results-count-note');
  if (noteEl) {
    const { notes = [] } = state.totalInfo || {};
    if (notes.length) {
      noteEl.innerHTML = notes.map(n => `<span>${escapeHtml(n)}</span>`).join('');
      noteEl.hidden = false;
    } else {
      noteEl.innerHTML = '';
      noteEl.hidden = true;
    }
  }
  const html = renderPagination(state.page, state.totalPages, 'pag');
  if (topPag) topPag.innerHTML = html;
  if (botPag) botPag.innerHTML = html;
}

// ── Event wiring ──────────────────────────────────────────────

function getFilters(container) {
  const sources = [...container.querySelectorAll('input[name="source"]:checked')]
    .map(el => el.value);
  return {
    sources,
    sex:         container.querySelector('#filter-sex')?.value || '',
    nationality: container.querySelector('#filter-nationality')?.value.toUpperCase().trim() || '',
    ageMin:      container.querySelector('#filter-age-min')?.value || '',
    ageMax:      container.querySelector('#filter-age-max')?.value || '',
  };
}

async function doSearch(container) {
  if (state.loading) return;
  state.query   = container.querySelector('#search-input')?.value.trim() || '';
  state.filters = getFilters(container);
  state.page    = 1;
  state.loading = true;
  updateGrid(container);

  const { sources, sex, nationality, ageMin, ageMax } = state.filters;
  const isDefaultBrowse  = !state.query && !nationality;
  // Scraped sources (europol, secret_service) are always read from the pre-built cache —
  // they have no live API. Exclude them from the routing logic so they never force a
  // live API call path, and never affect isActiveSearch.
  const nonScrapedSrcs   = sources.filter(s => !SCRAPED_SOURCES.has(s));
  const hasInterpolSrcs  = nonScrapedSrcs.some(s => s.startsWith('interpol_'));
  const hasFbi           = nonScrapedSrcs.includes('fbi');
  // An active search is any query, nationality, or sex filter on Interpol sources.
  // The Interpol API does not support real pagination — the cached list-endpoint data is
  // capped at 160 unique items per type. For active searches on Interpol sources we must
  // call the live API (which supports server-side filtering).
  // NOTE: sex is included because cached Interpol list items lack sex_id — the live API
  // supports sexId=M/F and returns correct results, so we always route sex+Interpol live.
  const isActiveSearch   = !!(state.query || nationality || (sex && hasInterpolSrcs));

  let allResults;

  // Try the local cache first (fast, full dataset, client-side filtering)
  const cache = await loadCache();

  if (cache && !(hasInterpolSrcs && isActiveSearch)) {
    // Cache is sufficient: either no Interpol sources, or no active filter.
    // FBI cache holds the full ~990-item dataset and can be filtered client-side.
    // Interpol cache holds only 160 unique items (API limitation) and is used for browsing.
    allResults = filterFromCache(cache, state.query, state.filters);

  } else if (cache && hasFbi && hasInterpolSrcs && isActiveSearch) {
    // Mixed: FBI from cache (full dataset), Interpol from live API (correct filtering).
    const interpolSources = sources.filter(s => s.startsWith('interpol_'));
    const [interpolResults, fbiCacheResults] = await Promise.all([
      fetchAll(state.query, { ...state.filters, sources: interpolSources }, 1),
      Promise.resolve(filterFromCache(cache, state.query, { ...state.filters, sources: ['fbi'] })),
    ]);
    const seen = new Set();
    allResults = [...fbiCacheResults, ...interpolResults].filter(s => {
      if (seen.has(s.id)) return false; seen.add(s.id); return true;
    });

  } else if (isActiveSearch) {
    // Interpol-only active search, or no cache — use live API.
    allResults = await fetchAll(state.query, state.filters, 1);

  } else if (isDefaultBrowse) {
    // No query: prefetch many pages for browsing
    allResults = await fetchDefault(sources, sex, ageMin, ageMax);
  } else {
    // Active search: fetch from APIs with query/filters
    allResults = await fetchAll(state.query, state.filters, 1);
  }

  // Append scraped source results (Europol, Secret Service) independently.
  // These always come from the pre-built cache, regardless of search mode.
  const scrapedSrcs = sources.filter(s => SCRAPED_SOURCES.has(s));
  if (scrapedSrcs.length && _scrapedCache.length) {
    const scrapedResults = filterScraped(scrapedSrcs, state.query, state.filters);
    const seenIds = new Set(allResults.map(s => s.id));
    scrapedResults.forEach(s => { if (!seenIds.has(s.id)) { seenIds.add(s.id); allResults.push(s); } });
  }

  // Load Interpol global totals (once per session, cheap 1-item calls)
  if (!isActiveSearch && !state.filters.sex && !(state.filters.ageMin || state.filters.ageMax) && hasInterpolSrcs) {
    await loadInterpolGlobals();
  }
  state.totalInfo  = buildTotalLabel(state.filters, allResults);
  state.allResults = allResults;
  state.total      = allResults.length;
  state.totalPages = Math.max(1, Math.ceil(allResults.length / PAGE_SIZE));
  state.results    = allResults.slice(0, PAGE_SIZE);
  state.loading    = false;

  updateGrid(container);
  updatePagination(container);
}

function changePage(container, newPage) {
  if (newPage < 1 || newPage > state.totalPages) return;
  state.page    = newPage;
  const start   = (newPage - 1) * PAGE_SIZE;
  // Client-side pagination — slice from the already-loaded buffer
  state.results = state.allResults.slice(start, start + PAGE_SIZE);
  updateGrid(container);
  updatePagination(container);
  container.querySelector('#results-grid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── Mount / teardown ──────────────────────────────────────────

export function mount(container) {
  container.innerHTML = renderShell();

  const input   = container.querySelector('#search-input');
  const btnSearch = container.querySelector('#btn-search');
  const btnClear  = container.querySelector('#btn-clear');

  // Auto-focus search input
  input?.focus();

  // Scramble the module title
  const title = container.querySelector('[data-scramble]');
  if (title) scramble(title, title.dataset.scramble, { duration: 1000 });

  // Enter to search
  input?.addEventListener('keydown', e => {
    if (e.key === 'Enter') doSearch(container);
    if (e.key === 'Escape') {
      input.value = '';
      container.querySelector('#results-grid').innerHTML =
        `<div class="state-empty"><span class="text-dim cli-cursor">AWAITING QUERY INPUT</span></div>`;
      container.querySelector('#results-header').hidden = true;
    }
  });

  btnSearch?.addEventListener('click', () => doSearch(container));
  btnClear?.addEventListener('click', () => {
    input.value = '';
    container.querySelector('#filter-sex').value = '';
    container.querySelector('#filter-nationality').value = '';
    container.querySelector('#filter-age-min').value = '';
    container.querySelector('#filter-age-max').value = '';
    container.querySelectorAll('input[name="source"]').forEach((cb, i) => {
      cb.checked = i < 2; // reset to FBI + Interpol Red
    });
    state.results    = [];
    state.allResults = [];
    state.total      = 0;
    updateGrid(container);
    container.querySelector('#results-header').hidden = true;
    container.querySelector('#pagination-bottom').innerHTML = '';
  });

  // Pagination delegation
  container.addEventListener('click', e => {
    const btn = e.target.closest('.pagination__btn[data-page]');
    if (btn) changePage(container, parseInt(btn.dataset.page));
  });

  // Run an initial empty search to show most-wanted by default
  doSearch(container);

  // Teardown: nothing async to cancel
  return () => {};
}

export const mountSentinel = mount;
export default { mount };
