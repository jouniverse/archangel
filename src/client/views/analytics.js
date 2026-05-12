/**
 * ARCHANGEL — ORACLE View
 * Analytics Engine — charts for FBI + Interpol data + UNODC crime statistics
 *
 * Sections:
 *   - Fugitive Intelligence (FBI/Interpol category/sex/nationality breakdowns)
 *   - UNODC Crime Landscape (homicide, drug, trafficking line charts)
 *
 * Uses D3 v7 for all charts (loaded dynamically to keep initial bundle small).
 */

import { getWanted }        from '../services/fbi.js';
import { getRedNotices }    from '../services/interpol.js';
import { getCrimeStats }    from '../services/crime-data.js';
import { scramble }          from '../components/scramble.js';
import { countUp }           from '../components/sequencer.js';

// ── D3 lazy loader ────────────────────────────────────────────

let _d3 = null;
async function d3() {
  if (_d3) return _d3;
  _d3 = await import('https://cdn.jsdelivr.net/npm/d3@7/+esm');
  return _d3;
}

// ── Colour palette ────────────────────────────────────────────

const CYAN    = '#00dbe9';
const GREEN   = '#2ff801';
const RED     = '#c0002b';
const MUTED   = '#4a5568';
const PALETTE = [CYAN, GREEN, '#f0a500', RED, '#a855f7', '#0ea5e9', '#f472b6'];

// ── Shell HTML ────────────────────────────────────────────────

function renderShell() {
  return `
<div class="oracle-layout">
  <div class="oracle-header">
    <div class="module">
      <div class="module__header">
        <span class="module__id">ORC-00</span>
        <span class="module__title" data-scramble="ORACLE — ANALYTICS ENGINE">ORACLE — ANALYTICS ENGINE</span>
        <span class="module__status pulse-cyan">PROCESSING</span>
      </div>
    </div>
  </div>

  <!-- Stat counters row -->
  <div class="oracle-stats grid-4">
    <div class="stat module"><div class="module__body"><p class="stat__label uppercase-label text-muted">FBI WANTED</p><p class="stat__value" id="stat-fbi">—</p></div></div>
    <div class="stat module"><div class="module__body"><p class="stat__label uppercase-label text-muted">INTERPOL RED</p><p class="stat__value" id="stat-red">—</p></div></div>
    <div class="stat module"><div class="module__body"><p class="stat__label uppercase-label text-muted">COUNTRIES TRACKED</p><p class="stat__value" id="stat-countries">—</p></div></div>
    <div class="stat module"><div class="module__body"><p class="stat__label uppercase-label text-muted">DATA POINTS</p><p class="stat__value" id="stat-points">—</p></div></div>
  </div>

  <!-- Fugitive charts -->
  <div class="oracle-section">
    <h2 class="uppercase-label text-primary oracle-section__title">FUGITIVE INTELLIGENCE</h2>
    <div class="grid-2">
      <div class="module" id="chart-sex-wrap">
        <div class="module__header"><span class="module__id">ORC-01</span><span class="module__title">SEX DISTRIBUTION</span></div>
        <div class="module__body chart-body" id="chart-sex"></div>
      </div>
      <div class="module" id="chart-classification-wrap">
        <div class="module__header"><span class="module__id">ORC-02</span><span class="module__title">CLASSIFICATION</span></div>
        <div class="module__body chart-body" id="chart-classification"></div>
      </div>
    </div>
    <div class="module" id="chart-nationality-wrap">
      <div class="module__header"><span class="module__id">ORC-03</span><span class="module__title">TOP NATIONALITIES — FBI WANTED</span></div>
      <div class="module__body chart-body chart-body--tall" id="chart-nationality"></div>
    </div>
  </div>

  <!-- UNODC charts -->
  <div class="oracle-section">
    <h2 class="uppercase-label text-primary oracle-section__title">GLOBAL CRIME LANDSCAPE — UNODC / WORLD BANK</h2>
    <div class="grid-2">
      <div class="module">
        <div class="module__header"><span class="module__id">ORC-04</span><span class="module__title">INTENTIONAL HOMICIDE RATE — TOP COUNTRIES</span></div>
        <div class="module__body chart-body chart-body--tall" id="chart-homicide"></div>
      </div>
      <div class="module">
        <div class="module__header"><span class="module__id">ORC-05</span><span class="module__title">HUMAN TRAFFICKING INDICATORS</span></div>
        <div class="module__body chart-body chart-body--tall" id="chart-trafficking"></div>
      </div>
    </div>
    <div class="module">
      <div class="module__header"><span class="module__id">ORC-06</span><span class="module__title">DRUG-RELATED CRIMES — REGIONAL TREND</span></div>
      <div class="module__body chart-body chart-body--tall" id="chart-drugs"></div>
    </div>
  </div>
</div>`;
}

// ── D3 Chart helpers ──────────────────────────────────────────

function svgContainer(mountEl, { width = 400, height = 220, margin = { top: 12, right: 20, bottom: 36, left: 56 } } = {}) {
  const W = mountEl.clientWidth || width;
  const H = height;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.style.width  = '100%';
  svg.style.height = `${H}px`;
  svg.style.overflow = 'visible';
  mountEl.appendChild(svg);
  return { svg, W, H, margin };
}

async function drawDonut(mountEl, data, { title = '' } = {}) {
  if (!data.length) return;
  const D3 = await d3();

  const W = 240, H = 240, R = 90;
  const { svg } = svgContainer(mountEl, { width: W, height: H, margin: {} });
  const g = D3.select(svg).append('g').attr('transform', `translate(${W / 2},${H / 2})`);

  const pie   = D3.pie().value(d => d.value).sort(null);
  const arc   = D3.arc().innerRadius(R * 0.55).outerRadius(R);
  const color = D3.scaleOrdinal(PALETTE);

  pie(data).forEach((d, i) => {
    g.append('path')
      .attr('d', arc(d))
      .attr('fill', color(i))
      .attr('stroke', '#121318')
      .attr('stroke-width', 2);

    // Label if slice is big enough
    if (d.endAngle - d.startAngle > 0.3) {
      const c = arc.centroid(d);
      g.append('text')
        .attr('transform', `translate(${c})`)
        .attr('text-anchor', 'middle')
        .attr('font-size', '10')
        .attr('font-family', 'var(--font-body)')
        .attr('fill', '#fff')
        .text(d.data.label.slice(0, 10).toUpperCase());
    }
  });

  // Legend
  data.forEach((d, i) => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:6px;margin:2px 0;font-size:11px;color:#9ca3af';
    row.innerHTML = `<span style="width:10px;height:10px;border-radius:2px;background:${PALETTE[i % PALETTE.length]};flex-shrink:0"></span>${escapeHtml(d.label)} <span style="color:#00dbe9;margin-left:auto">${d.value}</span>`;
    mountEl.appendChild(row);
  });
}

async function drawBar(mountEl, data, { xLabel = '', yLabel = '', horizontal = false } = {}) {
  if (!data.length) return;
  const D3 = await d3();

  const W = mountEl.clientWidth || 500;
  const H = horizontal ? Math.max(180, data.length * 26) : 220;
  const margin = { top: 12, right: 20, bottom: horizontal ? 28 : 40, left: horizontal ? 140 : 40 };
  const innerW = W - margin.left - margin.right;
  const innerH = H - margin.top - margin.bottom;

  const { svg } = svgContainer(mountEl, { width: W, height: H });
  const g = D3.select(svg)
    .append('g')
    .attr('transform', `translate(${margin.left},${margin.top})`);

  if (horizontal) {
    const y = D3.scaleBand().domain(data.map(d => d.label)).range([0, innerH]).padding(0.25);
    const x = D3.scaleLinear().domain([0, D3.max(data, d => d.value)]).range([0, innerW]).nice();

    g.append('g').call(D3.axisLeft(y).tickSize(0))
      .selectAll('text').attr('fill', '#9ca3af').attr('font-size', 11);
    g.append('g').attr('transform', `translate(0,${innerH})`).call(D3.axisBottom(x).ticks(5).tickFormat(D3.format('.2s')))
      .selectAll('text').attr('fill', '#9ca3af').attr('font-size', 10);

    g.selectAll('.bar').data(data).enter().append('rect')
      .attr('class', 'bar')
      .attr('x', 0)
      .attr('y', d => y(d.label))
      .attr('width', d => x(d.value))
      .attr('height', y.bandwidth())
      .attr('fill', CYAN);
  } else {
    const x = D3.scaleBand().domain(data.map(d => d.label)).range([0, innerW]).padding(0.2);
    const y = D3.scaleLinear().domain([0, D3.max(data, d => d.value)]).range([innerH, 0]).nice();

    g.append('g').attr('transform', `translate(0,${innerH})`).call(D3.axisBottom(x).tickSize(0))
      .selectAll('text').attr('fill', '#9ca3af').attr('font-size', 10).attr('transform', 'rotate(-30)').attr('text-anchor', 'end');
    g.append('g').call(D3.axisLeft(y).ticks(5).tickFormat(D3.format('.2s')))
      .selectAll('text').attr('fill', '#9ca3af').attr('font-size', 10);

    g.selectAll('.bar').data(data).enter().append('rect')
      .attr('x', d => x(d.label))
      .attr('y', d => y(d.value))
      .attr('width', x.bandwidth())
      .attr('height', d => innerH - y(d.value))
      .attr('fill', CYAN);
  }

  // Remove domain lines
  g.selectAll('.domain').attr('stroke', MUTED);
  g.selectAll('.tick line').attr('stroke', MUTED);
}

async function drawLine(mountEl, series, { yLabel = '' } = {}) {
  // series: [{ label, data: [{year, value}] }]
  if (!series.length) return;
  const D3 = await d3();

  const W = mountEl.clientWidth || 500;
  const H = 240;
  const margin = { top: 12, right: 80, bottom: 36, left: 56 };
  const innerW = W - margin.left - margin.right;
  const innerH = H - margin.top - margin.bottom;

  const allPts = series.flatMap(s => s.data);
  const xDomain = D3.extent(allPts, d => d.year);
  const yMax    = D3.max(allPts, d => d.value) || 1;

  const { svg } = svgContainer(mountEl, { width: W, height: H });
  const g = D3.select(svg).append('g').attr('transform', `translate(${margin.left},${margin.top})`);

  const x = D3.scaleLinear().domain(xDomain).range([0, innerW]);
  const y = D3.scaleLinear().domain([0, yMax]).range([innerH, 0]).nice();

  const line = D3.line().x(d => x(d.year)).y(d => y(d.value)).curve(D3.curveMonotoneX);

  // Grid
  g.append('g').call(D3.axisLeft(y).ticks(5).tickSize(-innerW).tickFormat(D3.format('.2s')))
    .selectAll('text').attr('fill', '#9ca3af').attr('font-size', 10);
  g.selectAll('.tick line').attr('stroke', '#2d3748').attr('stroke-dasharray', '3,3');

  g.append('g').attr('transform', `translate(0,${innerH})`).call(D3.axisBottom(x).ticks(6).tickFormat(D3.format('d')))
    .selectAll('text').attr('fill', '#9ca3af').attr('font-size', 10);

  g.selectAll('.domain').attr('stroke', MUTED);

  series.forEach((s, i) => {
    const col = PALETTE[i % PALETTE.length];
    g.append('path')
      .datum(s.data)
      .attr('fill', 'none')
      .attr('stroke', col)
      .attr('stroke-width', 1.5)
      .attr('d', line);

    // End label
    const last = s.data[s.data.length - 1];
    if (last) {
      g.append('text')
        .attr('x', x(last.year) + 4)
        .attr('y', y(last.value))
        .attr('fill', col)
        .attr('font-size', 10)
        .attr('dominant-baseline', 'middle')
        .text(s.label.slice(0, 14));
    }
  });
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ── Data processing helpers ───────────────────────────────────

function countByKey(items, key) {
  const map = {};
  items.forEach(item => {
    const v = item[key] || 'UNKNOWN';
    map[v] = (map[v] || 0) + 1;
  });
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .map(([label, value]) => ({ label, value }));
}

function topN(arr, n = 10) {
  return arr.slice(0, n);
}

// ── Build charts ──────────────────────────────────────────────

async function buildFugitiveCharts(container, fbiItems, redItems) {
  const allItems = [...fbiItems, ...redItems];

  // Sex donut
  const sexMount = container.querySelector('#chart-sex');
  if (sexMount) {
    const sexData = countByKey(allItems, 'sex').filter(d => d.label && d.label !== 'UNKNOWN');
    await drawDonut(sexMount, sexData.length ? sexData : [{ label: 'Unknown', value: allItems.length }]);
  }

  // Classification bar
  const classMount = container.querySelector('#chart-classification');
  if (classMount) {
    const classData = topN(countByKey(fbiItems, 'classification').filter(d => d.label !== 'UNKNOWN'), 8);
    if (classData.length) await drawBar(classMount, classData);
    else classMount.innerHTML = '<p class="text-dim">No classification data</p>';
  }

  // Nationality bar (horizontal)
  const natMount = container.querySelector('#chart-nationality');
  if (natMount) {
    const natData = topN(countByKey(fbiItems.filter(d => d.nationality), 'nationality'), 15);
    if (natData.length) await drawBar(natMount, natData, { horizontal: true });
    else natMount.innerHTML = '<p class="text-dim">No nationality data</p>';
  }
}

async function buildCrimeCharts(container, crimeStats) {
  if (!crimeStats) {
    ['#chart-homicide', '#chart-trafficking', '#chart-drugs'].forEach(id => {
      const el = container.querySelector(id);
      if (el) el.innerHTML = '<p class="text-dim">Crime stats data not available. Run: npm run convert-data</p>';
    });
    return;
  }

  // Homicide line chart — top 8 countries by latest value
  const homicideMount = container.querySelector('#chart-homicide');
  if (homicideMount) {
    const homicideRecords = crimeStats.homicide || [];
    // Group by country (iso2), get latest, pick top N
    const byCountry = {};
    homicideRecords.forEach(r => {
      if (!r.country || !r.year || !r.value) return;
      const key = r.iso2 || r.country;
      if (!byCountry[key]) byCountry[key] = { label: r.country, data: [] };
      byCountry[key].data.push({ year: r.year, value: r.value });
    });
    const allSeries = Object.values(byCountry).map(s => ({
      ...s,
      data: s.data.sort((a, b) => a.year - b.year),
      latest: s.data[s.data.length - 1]?.value || 0,
    }));
    const top = allSeries.sort((a, b) => b.latest - a.latest).slice(0, 8);
    if (top.length) await drawLine(homicideMount, top, { yLabel: 'per 100k' });
    else homicideMount.innerHTML = '<p class="text-dim">No homicide data loaded</p>';
  }

  // Human trafficking bar
  const traffMount = container.querySelector('#chart-trafficking');
  if (traffMount) {
    const records = crimeStats.human_trafficking || [];
    const byCountry = {};
    records.forEach(r => {
      if (!r.country || !r.value) return;
      const key = r.iso3 || r.country;
      if (!byCountry[key] || byCountry[key].value < r.value) {
        byCountry[key] = { label: r.country, value: r.value };
      }
    });
    const sorted = Object.values(byCountry).sort((a, b) => b.value - a.value).slice(0, 15);
    if (sorted.length) await drawBar(traffMount, sorted, { horizontal: true });
    else traffMount.innerHTML = '<p class="text-dim">No trafficking data loaded</p>';
  }

  // Drug crimes — regional line
  const drugsMount = container.querySelector('#chart-drugs');
  if (drugsMount) {
    const records = crimeStats.drug_crimes || [];
    const byRegion = {};
    records.forEach(r => {
      const region = r.region || r.subregion || r.country;
      const year   = r.year;
      if (!region || !year || !r.value) return;
      if (!byRegion[region]) byRegion[region] = { label: region, data: [] };
      byRegion[region].data.push({ year, value: r.value });
    });
    const series = Object.values(byRegion)
      .map(s => ({ ...s, data: s.data.sort((a, b) => a.year - b.year) }))
      .filter(s => s.data.length > 1)
      .slice(0, 8);
    if (series.length) await drawLine(drugsMount, series, { yLabel: 'cases' });
    else drugsMount.innerHTML = '<p class="text-dim">No drug crime data loaded</p>';
  }
}

// ── Mount / teardown ──────────────────────────────────────────

export async function mount(container) {
  container.innerHTML = renderShell();

  // Scramble title
  const titleEl = container.querySelector('[data-scramble]');
  if (titleEl) scramble(titleEl, titleEl.dataset.scramble, { duration: 1000 });

  // Load all data in parallel
  const [fbiData, redData, crimeStats] = await Promise.all([
    getWanted({ pageSize: 100 }).catch(() => ({ items: [], total: 0 })),
    getRedNotices({ resultPerPage: 100 }).catch(() => ({ _embedded: { notices: [] }, total: 0 })),
    getCrimeStats().catch(() => null),
  ]);

  const fbiItems = fbiData.items || [];
  const redItems = (redData._embedded?.notices || []);

  // Stat counters
  const statFbi    = container.querySelector('#stat-fbi');
  const statRed    = container.querySelector('#stat-red');
  const statCountries = container.querySelector('#stat-countries');
  const statPoints = container.querySelector('#stat-points');

  if (statFbi)    countUp(statFbi,    fbiData.total || fbiItems.length, { duration: 1500 });
  if (statRed)    countUp(statRed,    redData.total || redItems.length, { duration: 1500 });

  if (crimeStats) {
    const countries = new Set();
    Object.values(crimeStats).forEach(arr => {
      if (Array.isArray(arr)) arr.forEach(r => { if (r.iso3) countries.add(r.iso3); });
    });
    const totalPoints = Object.values(crimeStats).reduce((s, arr) => s + (Array.isArray(arr) ? arr.length : 0), 0);
    if (statCountries) countUp(statCountries, countries.size, { duration: 1500 });
    if (statPoints)    countUp(statPoints, totalPoints, { duration: 2000 });
  } else {
    if (statCountries) statCountries.textContent = '—';
    if (statPoints)    statPoints.textContent    = '—';
  }

  // Draw charts
  await buildFugitiveCharts(container, fbiItems, redItems);
  await buildCrimeCharts(container, crimeStats);

  // Update status to done
  const statusEl = container.querySelector('.module__status');
  if (statusEl) { statusEl.textContent = 'COMPLETE'; statusEl.className = 'module__status pulse-cyan'; }

  return () => {};
}

export const mountOracle = mount;
export default { mount };
