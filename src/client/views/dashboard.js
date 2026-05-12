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
import { getRedNotices, getYellowNotices, getUNNotices, normaliseNotice } from '../services/interpol.js';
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
};

function getCoords(subject) {
  const countries = subject.countries || [];
  const nat = subject.nationality;
  const codes = [...countries, nat].filter(Boolean).map(c => c.slice(0, 2).toUpperCase());
  for (const code of codes) {
    if (COUNTRY_COORDS[code]) return COUNTRY_COORDS[code];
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
        <p class="stat__sub text-dim">ACTIVE FUGITIVES</p>
      </div>
    </div>
    <div class="stat module">
      <div class="module__body">
        <p class="stat__label uppercase-label text-muted">INTERPOL RED</p>
        <p class="stat__value" id="stat-red">—</p>
        <p class="stat__sub text-dim">RED NOTICES</p>
      </div>
    </div>
    <div class="stat module">
      <div class="module__body">
        <p class="stat__label uppercase-label text-muted">YELLOW NOTICE</p>
        <p class="stat__value" id="stat-yellow">—</p>
        <p class="stat__sub text-dim">MISSING PERSONS</p>
      </div>
    </div>
    <div class="stat module">
      <div class="module__body">
        <p class="stat__label uppercase-label text-muted">UN SANCTIONS</p>
        <p class="stat__value" id="stat-un">—</p>
        <p class="stat__sub text-dim">LISTED ENTITIES</p>
      </div>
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

function renderFeedItem(subject, index) {
  const time = new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z';
  const typeTag = subject.source === 'fbi'
    ? `<span class="tag tag--danger">FBI</span>`
    : `<span class="tag tag--outline">INTERPOL</span>`;
  return `
<a class="intel-item" href="#/profile/${subject.source}/${encodeURIComponent(subject.id)}">
  <div class="intel-item__header">
    <span class="mono text-dim" style="font-size:10px">${time}</span>
    ${typeTag}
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

  // Load data in parallel
  const [fbiData, redData, yellowData, unData] = await Promise.all([
    getWanted({ pageSize: 50 }).catch(() => ({ items: [], total: 0 })),
    getRedNotices({ resultPerPage: 50 }).catch(() => ({ _embedded: { notices: [] }, total: 0 })),
    getYellowNotices({ resultPerPage: 20 }).catch(() => ({ _embedded: { notices: [] }, total: 0 })),
    getUNNotices({ resultPerPage: 20 }).catch(() => ({ _embedded: { notices: [] }, total: 0 })),
  ]);

  const fbiItems    = (fbiData.items || []).map(normaliseWanted);
  const redItems    = (redData._embedded?.notices   || []).map(n => normaliseNotice(n, 'red'));
  const yellowItems = (yellowData._embedded?.notices || []).map(n => normaliseNotice(n, 'yellow'));
  const unItems     = (unData._embedded?.notices     || []).map(n => normaliseNotice(n, 'un'));

  const allFugitives = [...fbiItems, ...redItems];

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
  if (statEls.un)     countUp(statEls.un,     unData.total     || unItems.length,     { duration: 2000 });

  // Map markers
  if (mapObj) {
    mapObj.once('load', () => {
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
    });
  }

  // Intel feed — show latest 20 subjects
  const intelFeed = container.querySelector('#intel-feed');
  if (intelFeed && allFugitives.length) {
    intelFeed.innerHTML = allFugitives.slice(0, 20).map(renderFeedItem).join('');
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
