/**
 * ARCHANGEL — GHOST View
 * Command Dashboard — full-width tactical map + intel feed + stat counters
 *
 * Sections:
 *   - MapLibre GL map with fugitive markers
 *   - Real-time intel ticker (latest notices)
 *   - Stat counters (total FBI, Interpol Red/Yellow, UN)
 *   - Data stream hexadecimal overlay
 */

import { getWanted, normaliseWanted }                   from '../services/fbi.js';
import { getRedNotices, getYellowNotices, getUNNotices, getUNNoticeById, normaliseNotice } from '../services/interpol.js';
import { mountMap, addFugitiveMarkers }                 from '../components/map.js';
import { scramble }                                      from '../components/scramble.js';
import { countUp, startDataStream }                      from '../components/sequencer.js';

// Country → rough [lng, lat] centre lookup (small representative set)
// Used to place map markers when exact coordinates aren't in the data
const COUNTRY_COORDS = {
  US: [-98.5, 39.8], MX: [-102, 24], BR: [-51, -14], CO: [-74, 4], VE: [-66, 8],
  AR: [-64, -34], PE: [-76, -10], NG: [8, 9], ZA: [25, -29], EG: [30, 26],
  RU: [60, 60], CN: [104, 35], IN: [78, 20], PK: [69, 30], AF: [67, 33],
  IQ: [44, 33], IR: [53, 32], SY: [38, 35], LB: [35, 34], LY: [17, 27],
  MA: [-5, 32], TN: [9, 34], DZ: [3, 28], SD: [30, 16], SO: [46, 6],
  KE: [37, 0], ET: [40, 8], TD: [18, 15], ML: [-2, 17], SN: [-14, 14],
  DE: [10, 51], FR: [2, 46], GB: [-1, 52], IT: [12, 43], ES: [-4, 40],
  UA: [32, 49], PL: [20, 52], RO: [25, 46], TR: [35, 39], GR: [22, 39],
  MK: [21.7, 41.6], RS: [21, 44], AL: [20, 41], HR: [16, 45],
  KP: [127, 40], KR: [128, 36], JP: [138, 36], PH: [122, 13], VN: [108, 16],
  TH: [100, 15], MM: [96, 17], ID: [118, -2], MY: [110, 4], AU: [134, -26],
  CA: [-96, 56], CU: [-79, 22], DO: [-70, 19], HT: [-73, 19], JM: [-77, 18],
  GT: [-90, 15], HN: [-87, 15], SV: [-89, 14], NI: [-85, 13], CR: [-84, 10],
  PA: [-80, 9], EC: [-78, -2], BO: [-65, -17], PY: [-58, -23], UY: [-56, -33],
  CL: [-71, -30], GY: [-59, 5], SR: [-56, 4], UZ: [63, 42], KZ: [66, 48],
  GE: [43, 42], AZ: [47, 40], AM: [45, 40],
  SA: [45, 24], AE: [54, 24], JO: [36, 31], YE: [48, 16], OM: [57, 23],
  LB: [35, 34], KW: [47, 29], QA: [51, 25], BH: [50, 26],
  GH: [-1, 8], CI: [-6, 7], CM: [12, 4], TZ: [35, -6], MZ: [35, -18],
  ZM: [28, -15], ZW: [30, -20], RW: [30, -2], UG: [32, 1], AO: [18, -12],
  MG: [47, -20], MW: [34, -14], CD: [24, -3], CG: [15, -1], CF: [21, 6],
  NE: [8, 17], BF: [-2, 13], SL: [-12, 8], LR: [-9, 7], TG: [1, 9],
  BJ: [2, 10], GM: [-15, 13], GN: [-11, 11], GW: [-15, 12], MR: [-11, 20],
  NL: [5, 52], BE: [4, 51], PT: [-8, 39], AT: [14, 47], CH: [8, 47],
  SE: [18, 62], NO: [10, 60], DK: [10, 56], FI: [26, 64],
  HU: [19, 47], CZ: [15, 50], SK: [19, 48], BA: [17, 44], SI: [15, 46],
  BG: [25, 43], LT: [24, 56], LV: [25, 57], EE: [25, 59],
  MN: [103, 47], KG: [75, 42], TJ: [71, 39], TM: [59, 40],
  BD: [90, 24], LK: [81, 8], NP: [84, 28],
  NG: [8, 9], SL: [-12, 8],
};

// Compact nationality-word → ISO2 lookup
// Used to resolve strings like "American" → "US" instead of slicing to "AM" (Armenia)
const NAT_TO_ISO2 = {
  'american':'US', 'us citizen':'US', 'u.s. citizen':'US', 'united states':'US',
  'mexican':'MX', 'canadian':'CA', 'british':'GB', 'english':'GB',
  'french':'FR', 'german':'DE', 'russian':'RU', 'chinese':'CN', 'japanese':'JP',
  'australian':'AU', 'brazilian':'BR', 'argentinian':'AR', 'colombian':'CO',
  'venezuelan':'VE', 'peruvian':'PE', 'chilean':'CL', 'ecuadorian':'EC',
  'bolivian':'BO', 'paraguayan':'PY', 'uruguayan':'UY', 'cuban':'CU',
  'dominican':'DO', 'haitian':'HT', 'guatemalan':'GT', 'honduran':'HN',
  'salvadoran':'SV', 'nicaraguan':'NI', 'costa rican':'CR', 'panamanian':'PA',
  'nigerian':'NG', 'south african':'ZA', 'egyptian':'EG', 'moroccan':'MA',
  'kenyan':'KE', 'ethiopian':'ET', 'somali':'SO', 'sudanese':'SD',
  'libyan':'LY', 'algerian':'DZ', 'tunisian':'TN', 'ghanaian':'GH',
  'indian':'IN', 'pakistani':'PK', 'bangladeshi':'BD', 'afghani':'AF',
  'afghan':'AF', 'iraqi':'IQ', 'iranian':'IR', 'syrian':'SY', 'turkish':'TR',
  'lebanese':'LB', 'jordanian':'JO', 'saudi':'SA', 'saudi arabian':'SA',
  'emirati':'AE', 'yemeni':'YE', 'ukrainian':'UA', 'polish':'PL',
  'romanian':'RO', 'hungarian':'HU', 'bulgarian':'BG', 'serbian':'RS',
  'greek':'GR', 'italian':'IT', 'spanish':'ES', 'portuguese':'PT',
  'dutch':'NL', 'belgian':'BE', 'swiss':'CH', 'austrian':'AT',
  'swedish':'SE', 'norwegian':'NO', 'danish':'DK', 'finnish':'FI',
  'filipino':'PH', 'pilipino':'PH', 'philippine':'PH', 'vietnamese':'VN',
  'thai':'TH', 'indonesian':'ID', 'malaysian':'MY', 'korean':'KR',
  'south korean':'KR', 'north korean':'KP',
  'united kingdom':'GB', 'south korea':'KR', 'north korea':'KP',
};

// Compact ISO3 → ISO2 lookup for cases where Interpol provides ISO3 codes
const ISO3_TO_ISO2 = {
  'AFG':'AF','ARG':'AR','ARM':'AM','AUS':'AU','AUT':'AT','BEL':'BE','BRA':'BR',
  'CAN':'CA','CHN':'CN','COL':'CO','DEU':'DE','EGY':'EG','ESP':'ES','ETH':'ET',
  'FRA':'FR','GBR':'GB','GHA':'GH','GRC':'GR','GTM':'GT','IDN':'ID','IND':'IN',
  'IRN':'IR','IRQ':'IQ','ITA':'IT','JAM':'JM','JPN':'JP','KEN':'KE','KOR':'KR',
  'LBN':'LB','LBY':'LY','MAR':'MA','MEX':'MX','NGA':'NG','NLD':'NL','NOR':'NO',
  'PAK':'PK','PER':'PE','PHL':'PH','POL':'PL','PRY':'PY','ROU':'RO','RUS':'RU',
  'SAU':'SA','SOM':'SO','SYR':'SY','THA':'TH','TUR':'TR','UKR':'UA','URY':'UY',
  'USA':'US','VEN':'VE','VNM':'VN','ZAF':'ZA','SDN':'SD','DZA':'DZ','TUN':'TN',
};

function resolveISO2(val) {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;
  if (s.length === 2) return s.toUpperCase();
  if (s.length === 3) return ISO3_TO_ISO2[s.toUpperCase()] || null;
  return NAT_TO_ISO2[s.toLowerCase()] || null;
}

function getCoords(subject) {
  const candidates = [...(subject.countries || []), subject.nationality].filter(Boolean);
  for (const c of candidates) {
    const iso2 = resolveISO2(c);
    if (iso2 && COUNTRY_COORDS[iso2]) return COUNTRY_COORDS[iso2];
  }
  return null;
}

// ── Shell HTML ────────────────────────────────────────────────

function renderShell() {
  return `
<div class="ghost-layout">

  <!-- Map full-width -->
  <div class="ghost-map-section">
    <div class="ghost-map-container" id="ghost-map"></div>
    <div class="ghost-map-hud">
      <div class="ghost-map-hud__corner tl">
        <span class="mono text-dim" id="map-label" data-scramble="GLOBAL SURVEILLANCE GRID">GLOBAL SURVEILLANCE GRID</span>
      </div>
      <div class="ghost-map-hud__corner tr">
        <span class="mono text-dim" id="map-count">LOADING…</span>
      </div>
      <div class="ghost-map-hud__corner bl">
        <span class="mono text-dim" style="font-size:9px">OSM / MAPLIBRE GL</span>
      </div>
      <div class="ghost-map-hud__corner br">
        <span class="tag tag--danger pulse-danger" id="map-status">SCANNING</span>
      </div>
    </div>
  </div>

  <!-- Stat counters -->
  <div class="ghost-stats grid-4">
    <div class="stat module scan-beam">
      <div class="module__body">
        <p class="stat__label uppercase-label text-muted">FBI WANTED</p>
        <p class="stat__value" id="stat-fbi">—</p>
        <p class="stat__sub text-dim">ACTIVE MOST WANTED</p>
      </div>
      <img class="stat__alert-stripe" src="/assets/alert-primary.svg" aria-hidden="true" alt="">
    </div>
    <div class="stat module">
      <div class="module__body">
        <p class="stat__label uppercase-label text-muted">RED NOTICE</p>
        <p class="stat__value" id="stat-red">—</p>
        <p class="stat__sub text-dim">INTERPOL WANTED</p>
      </div>
      <img class="stat__alert-stripe" src="/assets/alert-primary.svg" aria-hidden="true" alt="">
    </div>
    <div class="stat module">
      <div class="module__body">
        <p class="stat__label uppercase-label text-muted">YELLOW NOTICE</p>
        <p class="stat__value" id="stat-yellow">—</p>
        <p class="stat__sub text-dim">MISSING PERSONS</p>
      </div>
      <img class="stat__alert-stripe" src="/assets/alert-primary.svg" aria-hidden="true" alt="">
    </div>
    <div class="stat module">
      <div class="module__body">
        <p class="stat__label uppercase-label text-muted">UN SANCTIONS</p>
        <p class="stat__value" id="stat-un">—</p>
        <p class="stat__sub text-dim">LISTED SUBJECTS</p>
      </div>
      <img class="stat__alert-stripe" src="/assets/alert-primary.svg" aria-hidden="true" alt="">
    </div>
  </div>

  <!-- Intel feed + data stream -->
  <div class="ghost-lower grid-2">

    <div class="module scrollable" id="intel-feed-module">
      <div class="module__header">
        <span class="module__id">INTEL-01</span>
        <span class="module__title">LATEST INTELLIGENCE</span>
        <span class="module__status pulse-cyan">LIVE FEED</span>
      </div>
      <div class="module__body" id="intel-feed">
        <p class="text-dim uppercase-label">LOADING FEED…</p>
      </div>
    </div>

    <div class="module" id="data-stream-module">
      <div class="module__header">
        <span class="module__id">SYS-02</span>
        <span class="module__title">DATA STREAM</span>
      </div>
      <div class="module__body" id="data-stream"></div>
    </div>

  </div>

</div>`;
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderFeedItem(subject) {
  const time = new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z';
  // Build correct route key (same logic as search.js)
  const srcKey = subject.noticeType ? `${subject.source}_${subject.noticeType}` : subject.source;

  let tagClass, tagLabel;
  if (subject.source === 'fbi') {
    tagClass = 'tag--fbi'; tagLabel = 'FBI';
  } else if (subject.noticeType === 'red') {
    tagClass = 'tag--red'; tagLabel = 'RED';
  } else if (subject.noticeType === 'yellow') {
    tagClass = 'tag--yellow'; tagLabel = 'YELLOW';
  } else if (subject.noticeType === 'un') {
    tagClass = 'tag--un'; tagLabel = 'UN';
  } else {
    tagClass = 'tag--outline'; tagLabel = 'INTERPOL';
  }

  return `
<a class="intel-item" href="#/profile/${srcKey}/${encodeURIComponent(subject.id)}">
  <div class="intel-item__header">
    <span class="mono text-dim" style="font-size:10px">${time}</span>
    <span class="tag ${tagClass}">${tagLabel}</span>
  </div>
  <p class="intel-item__name mono">${escapeHtml(subject.name)}</p>
  ${subject.nationality ? `<span class="text-muted uppercase-label" style="font-size:10px">${escapeHtml(subject.nationality)}</span>` : ''}
</a>`;
}

// ── Mount / teardown ──────────────────────────────────────────

export async function mount(container) {
  container.innerHTML = renderShell();

  // Start data stream immediately (visual effect, no real data needed)
  const dataStreamEl = container.querySelector('#data-stream');
  let stopStream = null;
  if (dataStreamEl) {
    stopStream = startDataStream(dataStreamEl, { rows: 18, interval: 80 });
  }

  // Scramble map label
  const mapLabel = container.querySelector('[data-scramble]');
  if (mapLabel) scramble(mapLabel, mapLabel.dataset.scramble, { duration: 1200 });

  // Mount map
  const mapContainer = container.querySelector('#ghost-map');
  let mapTeardown    = () => {};
  let mapObj         = null;

  if (mapContainer) {
    const { map, teardown } = mountMap(mapContainer);
    mapTeardown = teardown;
    mapObj      = map;
  }

  // Fetch UN notices then enrich first 12 with detail (nationality data)
  async function fetchUNEnriched() {
    const unData = await getUNNotices({ resultPerPage: 25 }).catch(() => ({ _embedded: { notices: [] }, total: 0 }));
    const rawNotices = unData._embedded?.notices || [];
    const UN_ENRICH = 12;
    const enrichResults = await Promise.allSettled(
      rawNotices.slice(0, UN_ENRICH).map(async notice => {
        const selfHref = notice._links?.self?.href || '';
        const type = selfHref.includes('/un/entities/') ? 'entities' : 'persons';
        try {
          const detail = await getUNNoticeById(type, notice.entity_id);
          return normaliseNotice({ ...notice, ...detail }, 'un');
        } catch {
          return normaliseNotice(notice, 'un');
        }
      })
    );
    const items = [
      ...enrichResults.filter(r => r.status === 'fulfilled').map(r => r.value),
      ...rawNotices.slice(UN_ENRICH).map(n => normaliseNotice(n, 'un')),
    ];
    return { items, total: unData.total || rawNotices.length };
  }

  // Load all data in parallel (UN enrichment runs its detail fetches in parallel internally)
  const [fbiData, redData, yellowData, unEnriched] = await Promise.all([
    getWanted({ pageSize: 50 }).catch(() => ({ items: [], total: 0 })),
    getRedNotices({ resultPerPage: 50 }).catch(() => ({ _embedded: { notices: [] }, total: 0 })),
    getYellowNotices({ resultPerPage: 50 }).catch(() => ({ _embedded: { notices: [] }, total: 0 })),
    fetchUNEnriched(),
  ]);

  const fbiItems    = (fbiData.items || []).map(normaliseWanted);
  const redItems    = (redData._embedded?.notices   || []).map(n => normaliseNotice(n, 'red'));
  const yellowItems = (yellowData._embedded?.notices || []).map(n => normaliseNotice(n, 'yellow'));
  const unItems     = unEnriched.items;

  const allFugitives = [...fbiItems, ...redItems, ...yellowItems, ...unItems];

  // Stat counters
  const statEls = {
    fbi:    container.querySelector('#stat-fbi'),
    red:    container.querySelector('#stat-red'),
    yellow: container.querySelector('#stat-yellow'),
    un:     container.querySelector('#stat-un'),
  };
  if (statEls.fbi)    countUp(statEls.fbi,    fbiData.total    || fbiItems.length,    { duration: 2000 });
  if (statEls.red)    countUp(statEls.red,    redData.total    || redItems.length,    { duration: 2000 });
  if (statEls.yellow) countUp(statEls.yellow, yellowData.total || yellowItems.length, { duration: 2000 });
  if (statEls.un)     countUp(statEls.un,     unEnriched.total || unItems.length,     { duration: 2000 });

  // Map markers — use isStyleLoaded() to handle the case where the map
  // loaded during data fetching (once('load') would never fire in that case)
  if (mapObj) {
    const doAddMarkers = () => {
      const locations = allFugitives
        .map(s => {
          const coords = getCoords(s);
          if (!coords) return null;
          // Small random jitter to avoid stacking at same country centre
          const jitter = (Math.random() - 0.5) * 3;
          return { subject: s, lng: coords[0] + jitter, lat: coords[1] + jitter };
        })
        .filter(Boolean)
        .slice(0, 200); // cap to 200 markers for performance

      addFugitiveMarkers(mapObj, locations);

      const mapCount = container.querySelector('#map-count');
      if (mapCount) mapCount.textContent = `${locations.length} MARKERS ACTIVE`;

      const mapStatus = container.querySelector('#map-status');
      if (mapStatus) { mapStatus.textContent = 'ACTIVE'; mapStatus.className = 'tag tag--success'; }
    };

    if (mapObj.isStyleLoaded()) {
      doAddMarkers();
    } else {
      mapObj.once('load', doAddMarkers);
    }
  }

  // Intel feed — sort all sources alphabetically by last name, show top 50
  const intelFeed = container.querySelector('#intel-feed');
  if (intelFeed && allFugitives.length) {
    const getLastName = s => {
      const parts = (s.name || '').trim().split(/\s+/);
      return parts[parts.length - 1].toLowerCase();
    };
    const sortedFugitives = allFugitives
      .slice()
      .sort((a, b) => getLastName(a).localeCompare(getLastName(b)));
    intelFeed.innerHTML = sortedFugitives.slice(0, 100).map(renderFeedItem).join('');
  } else if (intelFeed) {
    intelFeed.innerHTML = '<p class="text-dim">No intelligence data available</p>';
  }

  return () => {
    if (stopStream)  stopStream();
    if (mapTeardown) mapTeardown();
  };
}

export const mountGhost = mount;
export default { mount };
