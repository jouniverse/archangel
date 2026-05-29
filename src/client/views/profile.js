/**
 * ARCHANGEL — WRAITH View
 * Deep-dive intelligence dossier for a single subject
 *
 * Route: #/profile/:source/:id
 * Sources: 'fbi' | 'interpol_red' | 'interpol_yellow' | 'interpol_un'
 *
 * Sections:
 *   - Biometric scanning frame (image cycling)
 *   - Identity panel: aliases, dob, nationality, physical description
 *   - Charges / warrants panel
 *   - Country context: flag, crime stats sparklines
 *   - Back button
 */

import { getWantedById, normaliseWanted }                         from '../services/fbi.js';
import {
  getRedNoticeById, getRedNoticeImages,
  getYellowNoticeById, getYellowNoticeImages,
  getUNNoticeById,
  getRedNotices, getYellowNotices,
  normaliseNotice,
}                                                                  from '../services/interpol.js';
import { getCountryCrimeData, getTimeSeries }                      from '../services/crime-data.js';
import { mountBiometric }                                          from '../components/biometric.js';
import { scramble }                                                from '../components/scramble.js';
import { countUp }                                                 from '../components/sequencer.js';

// ── D3 lazy-loader + chart helper ─────────────────────────────

let _d3 = null;
async function d3() {
  if (_d3) return _d3;
  _d3 = await import('https://cdn.jsdelivr.net/npm/d3@7/+esm');
  return _d3;
}

const CHART_CYAN  = '#00dbe9';
const CHART_MUTED = '#4a5568';
const CHART_PAL   = [CHART_CYAN, '#4a9caa', '#ff6b8a', '#f0a500', '#a855f7'];

async function drawLine(mountEl, series, { yLabel = '', curve = 'linear' } = {}) {
  if (!series.length || !mountEl) return;
  const D3 = await d3();
  const allPts   = series.flatMap(s => s.data);
  const allYears = [...new Set(allPts.map(d => d.year))].sort((a, b) => a - b);
  const xDomain  = [allYears[0], allYears[allYears.length - 1]];
  const yMax     = D3.max(allPts, d => d.value) || 1;
  const curveType = D3.curveLinear;
  const legendRows = Math.ceil(series.length / 2);
  const legendH  = legendRows * 16 + 8;
  const H = 240 + legendH;
  const margin = { top: 12, right: 16, bottom: 36, left: 40 };

  function doRender(W) {
    mountEl.innerHTML = '';
    const innerW = W - margin.left - margin.right;
    const innerH = H - margin.top - margin.bottom - legendH;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.style.width = '100%'; svg.style.height = `${H}px`;
    svg.style.overflow = 'visible'; svg.style.display = 'block';
    mountEl.appendChild(svg);
    const g = D3.select(svg).append('g').attr('transform', `translate(${margin.left},${margin.top})`);
    const x = D3.scaleLinear().domain(xDomain).range([0, innerW]);
    const y = D3.scaleLinear().domain([0, yMax]).range([innerH, 0]).nice();
    const line = D3.line().x(d => x(d.year)).y(d => y(d.value)).curve(curveType);
    g.append('g').call(D3.axisLeft(y).ticks(5).tickSize(-innerW).tickFormat(D3.format('.2s')))
      .selectAll('text').attr('fill', '#9ca3af').attr('font-size', 10);
    g.selectAll('.tick line').attr('stroke', '#2d3748').attr('stroke-dasharray', '3,3');
    const maxTicks = Math.max(3, Math.floor(innerW / 60));
    const tickStep = Math.max(1, Math.ceil(allYears.length / maxTicks));
    const xTicks = allYears.filter((_, i) => i % tickStep === 0);
    g.append('g').attr('transform', `translate(0,${innerH})`)
      .call(D3.axisBottom(x).tickValues(xTicks).tickFormat(D3.format('d')))
      .selectAll('text').attr('fill', '#9ca3af').attr('font-size', 10);
    g.selectAll('.domain').attr('stroke', CHART_MUTED);
    series.forEach((s, i) => {
      const col = s.color || CHART_PAL[i % CHART_PAL.length];
      g.append('path').datum(s.data).attr('fill', 'none').attr('stroke', col).attr('stroke-width', 1.5).attr('d', line);
    });
    const lg = D3.select(svg).append('g').attr('transform', `translate(${margin.left},${margin.top + innerH + margin.bottom})`);
    series.forEach((s, i) => {
      const col  = s.color || CHART_PAL[i % CHART_PAL.length];
      const col2 = i % 2; const row2 = Math.floor(i / 2);
      const lx = col2 * (innerW / 2); const ly = row2 * 16;
      lg.append('rect').attr('x', lx).attr('y', ly + 2).attr('width', 10).attr('height', 3).attr('fill', col);
      lg.append('text').attr('x', lx + 14).attr('y', ly + 8).attr('fill', '#9ca3af').attr('font-size', 10).attr('font-family', 'monospace').text(s.label);
    });
  }

  const ro = new ResizeObserver(entries => { for (const e of entries) doRender(e.contentRect.width || 400); });
  ro.observe(mountEl);
  doRender(mountEl.clientWidth || 400);
}

// ── API fetch helpers (country context) ──────────────────────

async function fetchHapiNationalRisk(iso3) {
  try {
    const res = await fetch(`/api/hapi/national-risk/${encodeURIComponent(iso3)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

async function fetchHapiConflictEvents(iso3) {
  try {
    const res = await fetch(`/api/hapi/conflict-events/${encodeURIComponent(iso3)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

async function fetchWorldBankSecurity(iso3) {
  try {
    const res = await fetch(`/api/worldbank/security/${encodeURIComponent(iso3)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

async function fetchWorldBankHomicide(iso3) {
  try {
    const res = await fetch(`/api/worldbank/homicide/${encodeURIComponent(iso3)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

async function fetchCpiData() {
  try {
    const res = await fetch('/api/data/cpi');
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

async function fetchFbiWanted() {
  try {
    const res = await fetch('/api/data/fbi-wanted');
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

async function fetchOpenSanctions() {
  try {
    const res = await fetch('/api/data/opensanctions');
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

// ── Helpers ───────────────────────────────────────────────────

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function stripHtml(str) {
  if (!str) return '';
  return String(str).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

// ── ISO2 resolver for flags ───────────────────────────────────

const ISO3_TO_ISO2 = {
  'AFG':'AF','ALB':'AL','DZA':'DZ','AND':'AD','AGO':'AO','ATG':'AG','ARG':'AR',
  'ARM':'AM','AUS':'AU','AUT':'AT','AZE':'AZ','BHS':'BS','BHR':'BH','BGD':'BD',
  'BRB':'BB','BLR':'BY','BEL':'BE','BLZ':'BZ','BEN':'BJ','BTN':'BT','BOL':'BO',
  'BIH':'BA','BWA':'BW','BRA':'BR','BRN':'BN','BGR':'BG','BFA':'BF','BDI':'BI',
  'CPV':'CV','KHM':'KH','CMR':'CM','CAN':'CA','CAF':'CF','TCD':'TD','CHL':'CL',
  'CHN':'CN','COL':'CO','COM':'KM','COD':'CD','COG':'CG','CRI':'CR','CIV':'CI',
  'HRV':'HR','CUB':'CU','CYP':'CY','CZE':'CZ','DNK':'DK','DJI':'DJ','DOM':'DO',
  'ECU':'EC','EGY':'EG','SLV':'SV','GNQ':'GQ','ERI':'ER','EST':'EE','SWZ':'SZ',
  'ETH':'ET','FJI':'FJ','FIN':'FI','FRA':'FR','GAB':'GA','GMB':'GM','GEO':'GE',
  'DEU':'DE','GHA':'GH','GRC':'GR','GRD':'GD','GTM':'GT','GIN':'GN','GNB':'GW',
  'GUY':'GY','HTI':'HT','HND':'HN','HUN':'HU','ISL':'IS','IND':'IN','IDN':'ID',
  'IRN':'IR','IRQ':'IQ','IRL':'IE','ISR':'IL','ITA':'IT','JAM':'JM','JPN':'JP',
  'JOR':'JO','KAZ':'KZ','KEN':'KE','KIR':'KI','PRK':'KP','KOR':'KR','KWT':'KW',
  'KGZ':'KG','LAO':'LA','LVA':'LV','LBN':'LB','LSO':'LS','LBR':'LR','LBY':'LY',
  'LIE':'LI','LTU':'LT','LUX':'LU','MDG':'MG','MWI':'MW','MYS':'MY','MDV':'MV',
  'MLI':'ML','MLT':'MT','MHL':'MH','MRT':'MR','MUS':'MU','MEX':'MX','MDA':'MD',
  'MCO':'MC','MNG':'MN','MNE':'ME','MAR':'MA','MOZ':'MZ','MMR':'MM','NAM':'NA',
  'NRU':'NR','NPL':'NP','NLD':'NL','NZL':'NZ','NIC':'NI','NER':'NE','NGA':'NG',
  'MKD':'MK','NOR':'NO','OMN':'OM','PAK':'PK','PLW':'PW','PAN':'PA','PNG':'PG',
  'PRY':'PY','PER':'PE','PHL':'PH','POL':'PL','PRT':'PT','QAT':'QA','ROU':'RO',
  'RUS':'RU','RWA':'RW','KNA':'KN','LCA':'LC','VCT':'VC','WSM':'WS','SMR':'SM',
  'STP':'ST','SAU':'SA','SEN':'SN','SRB':'RS','SYC':'SC','SLE':'SL','SGP':'SG',
  'SVK':'SK','SVN':'SI','SLB':'SB','SOM':'SO','ZAF':'ZA','SSD':'SS','ESP':'ES',
  'LKA':'LK','SDN':'SD','SUR':'SR','SWE':'SE','CHE':'CH','SYR':'SY','TWN':'TW',
  'TJK':'TJ','TZA':'TZ','THA':'TH','TLS':'TL','TGO':'TG','TON':'TO','TTO':'TT',
  'TUN':'TN','TUR':'TR','TKM':'TM','TUV':'TV','UGA':'UG','UKR':'UA','ARE':'AE',
  'GBR':'GB','USA':'US','URY':'UY','UZB':'UZ','VUT':'VU','VEN':'VE','VNM':'VN',
  'YEM':'YE','ZMB':'ZM','ZWE':'ZW',
};

// Reverse map for API calls that need ISO3
const ISO2_TO_ISO3 = Object.fromEntries(Object.entries(ISO3_TO_ISO2).map(([k, v]) => [v, k]));

const NATIONALITY_TO_ISO2 = {
  'afghan':'AF','albanian':'AL','algerian':'DZ','american':'US','us citizen':'US',
  'angolan':'AO','argentinian':'AR','argentine':'AR','armenian':'AM',
  'australian':'AU','austrian':'AT','azerbaijani':'AZ','azerbaijani':'AZ',
  'bahraini':'BH','bangladeshi':'BD','belarusian':'BY','belgian':'BE',
  'belizean':'BZ','beninese':'BJ','bhutanese':'BT','bolivian':'BO',
  'bosnian':'BA','botswanan':'BW','brazilian':'BR','british':'GB','bruneian':'BN',
  'bulgarian':'BG','burkinabe':'BF','burundian':'BI','cambodian':'KH',
  'cameroonian':'CM','canadian':'CA','cape verdean':'CV','central african':'CF',
  'chadian':'TD','chilean':'CL','chinese':'CN','colombian':'CO','congolese':'CG',
  'costa rican':'CR','croatian':'HR','cuban':'CU','cypriot':'CY','czech':'CZ',
  'danish':'DK','djiboutian':'DJ','dominican':'DO','dutch':'NL',
  'ecuadorian':'EC','egyptian':'EG','emirati':'AE','eritrean':'ER',
  'estonian':'EE','ethiopian':'ET','fijian':'FJ','filipino':'PH','finnish':'FI',
  'pilipino':'PH','philippine':'PH','french':'FR','gabonese':'GA','gambian':'GM',
  'georgian':'GE','german':'DE','ghanaian':'GH','greek':'GR','guatemalan':'GT',
  'guinean':'GN','guyanese':'GY','haitian':'HT','honduran':'HN','hungarian':'HU',
  'icelandic':'IS','indian':'IN','indonesian':'ID','iranian':'IR','iraqi':'IQ',
  'irish':'IE','israeli':'IL','italian':'IT','ivorian':'CI','jamaican':'JM',
  'japanese':'JP','jordanian':'JO','kazakhstani':'KZ','kenyan':'KE','kuwaiti':'KW',
  'kyrgyzstani':'KG','laotian':'LA','latvian':'LV','lebanese':'LB','liberian':'LR',
  'libyan':'LY','liechtenstein':'LI','lithuanian':'LT','luxembourgish':'LU',
  'macedonian':'MK','malagasy':'MG','malawian':'MW','malaysian':'MY','maldivian':'MV',
  'malian':'ML','maltese':'MT','mauritanian':'MR','mauritian':'MU','mexican':'MX',
  'moldovan':'MD','mongolian':'MN','montenegrin':'ME','moroccan':'MA',
  'mozambican':'MZ','myanmar':'MM','namibian':'NA','nepalese':'NP','nepali':'NP',
  'nicaraguan':'NI','nigerien':'NE','nigerian':'NG','norwegian':'NO','omani':'OM',
  'pakistani':'PK','panamanian':'PA','paraguayan':'PY','peruvian':'PE',
  'polish':'PL','portuguese':'PT','qatari':'QA','romanian':'RO','russian':'RU',
  'rwandan':'RW','salvadoran':'SV','saudi':'SA','saudi arabian':'SA',
  'senegalese':'SN','serbian':'RS','singaporean':'SG','slovak':'SK',
  'slovenian':'SI','somali':'SO','south african':'ZA','south sudanese':'SS',
  'spanish':'ES','sri lankan':'LK','sudanese':'SD','surinamese':'SR',
  'swedish':'SE','swiss':'CH','syrian':'SY','taiwanese':'TW','tajik':'TJ',
  'tanzanian':'TZ','thai':'TH','togolese':'TG','tunisian':'TN','turkish':'TR',
  'turkmen':'TM','ugandan':'UG','ukrainian':'UA','uruguayan':'UY',
  'uzbekistani':'UZ','uzbek':'UZ','venezuelan':'VE','vietnamese':'VN',
  'yemeni':'YE','zambian':'ZM','zimbabwean':'ZW',
  // Common full country names
  'united states':'US','united kingdom':'GB','south korea':'KR','north korea':'KP',
  'new zealand':'NZ','netherlands':'NL','ivory coast':'CI','el salvador':'SV',
  'costa rica':'CR','saudi arabia':'SA','united arab emirates':'AE',
  'trinidad and tobago':'TT','papua new guinea':'PG','sri lanka':'LK',
  'burkina faso':'BF','south africa':'ZA','south sudan':'SS',
  'dominican republic':'DO','congo':'CG','democratic republic of congo':'CD',
};

/**
 * Resolve any country/nationality string to a 2-letter ISO code for flags.
 * Handles ISO2 pass-through, ISO3 lookup, and nationality-word lookup.
 */
function resolveISO2(input) {
  if (!input) return '';
  const s = String(input).trim();
  if (!s) return '';
  // Already ISO2
  if (s.length === 2) return s.toUpperCase();
  // ISO3 lookup
  if (s.length === 3) {
    const fromISO3 = ISO3_TO_ISO2[s.toUpperCase()];
    if (fromISO3) return fromISO3;
  }
  // Nationality word lookup (case-insensitive)
  const fromNat = NATIONALITY_TO_ISO2[s.toLowerCase()];
  if (fromNat) return fromNat;
  // Fallback: return empty (avoid wrong flags)
  return '';
}

/**
 * Pick the best ISO2 code from a subject for flag display.
 */
function subjectISO2(subject) {
  // Try possible_countries first (usually ISO2 already)
  if (subject.countries?.length) {
    const iso2 = resolveISO2(subject.countries[0]);
    if (iso2) return iso2;
  }
  // Try nationality field
  if (subject.nationality) {
    const iso2 = resolveISO2(subject.nationality);
    if (iso2) return iso2;
  }
  // Try first warrant issuing country
  if (subject.warrants?.length) {
    const iso2 = resolveISO2(subject.warrants[0].issuing_country_id);
    if (iso2) return iso2;
  }
  return '';
}

// ── FBI Field Offices data ────────────────────────────────────

const FIELD_OFFICES = {"birmingham":{"state":"Alabama","name":"Birmingham Field Office","address":"1000 18th Street North Birmingham, AL 35203"},"mobile":{"state":"Alabama","name":"Mobile Field Office","address":"200 North Royal Street Mobile, AL 36602"},"anchorage":{"state":"Alaska","name":"Anchorage Field Office","address":"101 East Sixth Avenue Anchorage, AK 99501"},"phoenix":{"state":"Arizona","name":"Phoenix Field Office","address":"21711 N. 7th Street Phoenix, AZ 85024"},"littlerock":{"state":"Arkansas","name":"Little Rock Field Office","address":"24 Shackleford West Boulevard Little Rock, AR 72211"},"losangeles":{"state":"California","name":"Los Angeles Field Office","address":"11000 Wilshire Boulevard, Suite 1700, Los Angeles, CA 90024"},"sacramento":{"state":"California","name":"Sacramento Field Office","address":"2001 Freedom Way Roseville, CA 95678"},"sandiego":{"state":"California","name":"San Diego Field Office","address":"10385 Vista Sorrento Parkway, San Diego, CA 92121"},"sanfrancisco":{"state":"California","name":"San Francisco Field Office","address":"450 Golden Gate Avenue, 13th Floor, San Francisco, CA 94102"},"denver":{"state":"Colorado","name":"Denver Field Office","address":"8000 East 36th Avenue, Denver, CO 80238"},"newhaven":{"state":"Connecticut","name":"New Haven Field Office","address":"600 State Street, New Haven, CT 06511"},"baltimore":{"state":"Delaware","name":"Baltimore Field Office","address":"2600 Lord Baltimore Drive, Baltimore, MD 21244"},"jacksonville":{"state":"Florida","name":"Jacksonville Field Office","address":"6061 Gate Parkway, Jacksonville, FL 32256"},"miami":{"state":"Florida","name":"Miami Field Office","address":"2030 SW 145th Avenue, Miramar, FL 33027"},"tampa":{"state":"Florida","name":"Tampa Field Office","address":"5525 West Gray Street, Tampa, FL 33609"},"atlanta":{"state":"Georgia","name":"Atlanta Field Office","address":"3000 Flowers Road S, Atlanta, GA 30341"},"honolulu":{"state":"Hawaii","name":"Honolulu Field Office","address":"91-1300 Enterprise Street, Kapolei, HI 96707"},"saltlakecity":{"state":"Idaho","name":"Salt Lake City Field Office","address":"5425 West Amelia Earhart Drive, Salt Lake City, UT 84116"},"chicago":{"state":"Illinois","name":"Chicago Field Office","address":"2111 W. Roosevelt Road, Chicago, IL 60608"},"indianapolis":{"state":"Indiana","name":"Indianapolis Field Office","address":"8825 Nelson B Klein Parkway, Indianapolis, IN 46250"},"omaha":{"state":"Iowa","name":"Omaha Field Office","address":"4411 S 121 Court, Omaha, NE 68137"},"kansascity":{"state":"Kansas","name":"Kansas City Field Office","address":"1300 Summit Street, Kansas City, MO 64105"},"louisville":{"state":"Kentucky","name":"Louisville Field Office","address":"12401 Sycamore Station Place, Louisville, KY 40299-6198"},"neworleans":{"state":"Louisiana","name":"New Orleans Field Office","address":"2901 Leon C. Simon Boulevard, New Orleans, LA 70126"},"boston":{"state":"Maine","name":"Boston Field Office","address":"201 Maple Street, Chelsea, MA 02150"},"detroit":{"state":"Michigan","name":"Detroit Field Office","address":"477 Michigan Avenue, 26th Floor, Detroit, MI 48226"},"minneapolis":{"state":"Minnesota","name":"Minneapolis Field Office","address":"1501 Freeway Boulevard, Brooklyn Center, MN 55430"},"jackson":{"state":"Mississippi","name":"Jackson Field Office","address":"1220 Echelon Parkway, Jackson, MS 39213"},"stlouis":{"state":"Missouri","name":"St. Louis Field Office","address":"2222 Market Street, St. Louis, MO 63103"},"lasvegas":{"state":"Nevada","name":"Las Vegas Field Office","address":"1787 West Lake Mead Boulevard, Las Vegas, NV 89106-2135"},"newark":{"state":"New Jersey","name":"Newark Field Office","address":"Claremont Tower, 11 Centre Place, Newark, NJ 07102"},"philadelphia":{"state":"New Jersey","name":"Philadelphia Field Office","address":"William J. Green, Jr. Building, 600 Arch Street, 8th Floor, Philadelphia, PA 19106"},"albuquerque":{"state":"New Mexico","name":"Albuquerque Field Office","address":"4200 Luecking Park Avenue, NE, Albuquerque, NM 87107"},"albany":{"state":"New York","name":"Albany Field Office","address":"200 McCarty Avenue, Albany, NY 12209"},"buffalo":{"state":"New York","name":"Buffalo Field Office","address":"One FBI Plaza, Buffalo, NY 14202"},"newyork":{"state":"New York","name":"New York Field Office","address":"26 Federal Plaza, 23rd Floor, New York, NY 10278"},"charlotte":{"state":"North Carolina","name":"Charlotte Field Office","address":"7915 Microsoft Way, Charlotte, NC 28273"},"cincinnati":{"state":"Ohio","name":"Cincinnati Field Office","address":"2012 Ronald Reagan Drive, Cincinnati, OH 45236"},"cleveland":{"state":"Ohio","name":"Cleveland Field Office","address":"1501 Lakeside Avenue, Cleveland, OH 44114"},"oklahomacity":{"state":"Oklahoma","name":"Oklahoma City Field Office","address":"3301 West Memorial Road, Oklahoma City, OK 73134"},"portland":{"state":"Oregon","name":"Portland Field Office","address":"9109 NE Cascades Parkway, Portland, OR 97220"},"pittsburgh":{"state":"Pennsylvania","name":"Pittsburgh Field Office","address":"3311 East Carson Street, Pittsburgh, PA 15203"},"sanjuan":{"state":"Puerto Rico","name":"San Juan Field Office","address":"140 Carlos Chardon Avenue, Hato Rey, PR 00918"},"columbia":{"state":"South Carolina","name":"Columbia Field Office","address":"151 Westpark Boulevard, Columbia, SC 29210"},"nashville":{"state":"Tennessee","name":"Nashville Field Office","address":"2868 Elm Hill Pike, Nashville, TN 37214"},"dallas":{"state":"Texas","name":"Dallas Field Office","address":"One Justice Way, Dallas, TX 75220"},"elpaso":{"state":"Texas","name":"El Paso Field Office","address":"El Paso Federal Justice Center, 660 South Mesa Hills Drive, El Paso, TX 79912"},"houston":{"state":"Texas","name":"Houston Field Office","address":"1 Justice Park Drive, Houston, TX 77092"},"sanantonio":{"state":"Texas","name":"San Antonio Field Office","address":"5740 University Heights Boulevard, San Antonio, TX 78249"},"norfolk":{"state":"Virginia","name":"Norfolk Field Office","address":"509 Resource Row, Chesapeake, VA 23320"},"richmond":{"state":"Virginia","name":"Richmond Field Office","address":"1970 East Parham Road, Richmond, VA 23228"},"washington":{"state":"Virginia","name":"Washington, D.C. Field Office","address":"601 4th Street NW, Washington, D.C. 20535"},"seattle":{"state":"Washington","name":"Seattle Field Office","address":"1110 3rd Avenue, Seattle, WA 98101"},"washingtondc":{"state":"Washington, D.C.","name":"Washington, D.C. Field Office","address":"601 4th Street NW, Washington, D.C. 20535"},"milwaukee":{"state":"Wisconsin","name":"Milwaukee Field Office","address":"3600 S. Lake Drive, St. Francis, WI 53235"}};

function renderField(label, value) {
  if (!value) return '';
  return `
<div class="dossier-field">
  <span class="dossier-field__label uppercase-label text-muted">${escapeHtml(label)}</span>
  <span class="dossier-field__value data-value">${escapeHtml(value)}</span>
</div>`;
}

function renderSparkline(series, label) {
  if (!series.length) return '';
  const vals   = series.map(d => d.value);
  const maxVal = Math.max(...vals, 0.001);
  const w = 120, h = 36;
  const pts = series.map((d, i) => {
    const x = (i / Math.max(series.length - 1, 1)) * w;
    const y = h - (d.value / maxVal) * h;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  const latest = vals[vals.length - 1];

  return `
<div class="sparkline-block">
  <span class="uppercase-label text-muted">${escapeHtml(label)}</span>
  <svg class="sparkline" viewBox="0 0 ${w} ${h}" aria-label="${escapeHtml(label)} trend">
    <polyline points="${pts}" fill="none" stroke="var(--color-primary)" stroke-width="1.5" />
  </svg>
  <span class="sparkline__val mono text-primary">${typeof latest === 'number' ? latest.toFixed(2) : latest}</span>
</div>`;
}

function renderCountrySection(iso2, crimeData, countryInfo, extraData = {}) {
  const flagUrl = iso2
    ? `https://flagsapi.com/${iso2}/flat/64.png`
    : '';

  const homicideSeries   = crimeData ? getTimeSeries(crimeData, 'homicide', iso2) : [];
  const corruptionSeries = crimeData ? getTimeSeries(crimeData, 'corruption', iso2) : [];
  const trafficSeries    = crimeData ? getTimeSeries(crimeData, 'human_trafficking', iso2) : [];

  const { wbData, hapiRisk, hapiConflict, cpiData, homicideData, homicideWorldData, fbiCount, redCount, yellowCount, osCount } = extraData;

  const iso3 = iso2 ? (ISO2_TO_ISO3[iso2.toUpperCase()] || '') : '';

  // ── Economic indicators ────────────────────────────────────
  let economicHtml = '';
  if (countryInfo) {
    const ci = countryInfo;
    const fmt = (v) => v != null ? Number(v).toLocaleString('en-US') : '—';
    const fmtPct = v => v != null ? `${v}%` : '—';
    economicHtml = `
<div class="" style="margin-top:var(--space-3)"></div>
<p class="uppercase-label text-muted" style="font-size:9px;margin-bottom:var(--space-2)">ECONOMIC INDICATORS</p>
<div class="dossier-fields dossier-fields--3col">
  ${ci.population     ? renderField('POPULATION',      parseInt(ci.population).toLocaleString('en-US')) : ''}
  ${ci.gdp            ? renderField('GDP (USD BN)',     `$${fmt(ci.gdp)}`) : ''}
  ${ci.gdpPerCapita   ? renderField('GDP / CAPITA',    `$${fmt(ci.gdpPerCapita)}`) : ''}
  ${ci.gdpGrowth      != null ? renderField('GDP GROWTH',    fmtPct(ci.gdpGrowth)) : ''}
  ${ci.inflation      != null ? renderField('INFLATION',      fmtPct(ci.inflation)) : ''}
  ${ci.unemployment   != null ? renderField('UNEMPLOYMENT',   fmtPct(ci.unemployment)) : ''}
  ${ci.lifeExpectancy != null ? renderField('LIFE EXPECTANCY', `${ci.lifeExpectancy} yrs`) : ''}
  ${ci.publicDebt     != null ? renderField('PUBLIC DEBT',    fmtPct(ci.publicDebt)) : ''}
  ${ci.corruptionIndex != null ? renderField('CORRUPTION IDX', String(ci.corruptionIndex)) : ''}
</div>`;
  }

  // ── Most Wanted table ─────────────────────────────────────
  let mwHtml = '';
  if (fbiCount != null || redCount != null || yellowCount != null || osCount != null) {
    const rows = [
      fbiCount    != null ? `<tr><td style="font-size:10px;font-weight:600;padding:4px 8px;font-family:'Courier New',monospace">FBI MOST WANTED</td><td style="font-size:10px;font-weight:600;text-align:right;padding:4px 8px;font-family:'Courier New',monospace">${fbiCount.toLocaleString('en-US')}</td></tr>` : '',
      redCount    != null ? `<tr><td style="font-size:10px;font-weight:600;padding:4px 8px;font-family:'Courier New',monospace">INTERPOL RED NOTICE</td><td style="font-size:10px;font-weight:600;text-align:right;padding:4px 8px;font-family:'Courier New',monospace">${redCount.toLocaleString('en-US')}</td></tr>` : '',
      yellowCount != null ? `<tr><td style="font-size:10px;font-weight:600;padding:4px 8px;font-family:'Courier New',monospace">INTERPOL YELLOW NOTICE</td><td style="font-size:10px;font-weight:600;text-align:right;padding:4px 8px;font-family:'Courier New',monospace">${yellowCount.toLocaleString('en-US')}</td></tr>` : '',
      osCount     != null ? `<tr><td style="font-size:10px;font-weight:600;padding:4px 8px;font-family:'Courier New',monospace">OPENSANCTIONS</td><td style="font-size:10px;font-weight:600;text-align:right;padding:4px 8px;font-family:'Courier New',monospace">${osCount.toLocaleString('en-US')}</td></tr>` : '',
    ].join('');
    mwHtml = `
<div class="divider" style="margin-top:var(--space-3)"></div>
<p class="uppercase-label text-muted" style="font-size:9px;margin-bottom:var(--space-2)">MOST WANTED LISTINGS</p>
<table class="security-table" style="width:100%;border-collapse:collapse;margin-bottom:var(--space-2)">
  <thead><tr>
    <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">SOURCE</th>
    <th style="font-size:9px;color:#6b7a99;text-align:right;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">COUNT</th>
  </tr></thead>
  <tbody>${rows}</tbody>
</table>`;
  }

  // ── Security scores (GCI, LSG, CPI) ──────────────────────
  const scoreColor = v => v >= 70 ? '#4caf50' : v >= 40 ? '#ffc107' : '#f44336';
  const scoreBar   = (v, year) => {
    if (v == null || isNaN(v)) return '<p class="text-dim" style="font-size:10px;text-transform:uppercase">NO DATA</p>';
    const pct = Math.min(Math.max(v, 0), 100);
    const clr = scoreColor(pct);
    return `<div style="margin-bottom:2px;font-size:12px;color:${clr}">${pct.toFixed(1)}<span style="font-size:9px;color:#6b7a99;margin-left:2px">/ 100${year ? ' &nbsp;·&nbsp; ' + year : ''}</span></div>
      <div style="background:#1a2035;border-radius:2px;height:6px;overflow:hidden"><div style="background:${clr};width:${pct}%;height:100%;border-radius:2px"></div></div>`;
  };

  const gci      = wbData?.gci;
  const lsg      = wbData?.lsg;
  const cpiScore = cpiData && iso3 ? cpiData.byIso3?.[iso3.toUpperCase()] : null;
  const cpiYear  = cpiData?.latestYear;

  let scoresHtml = '';
  if (gci || lsg || cpiScore != null) {
    scoresHtml = `
<div class="divider" style="margin-top:var(--space-3)"></div>
<div class="ni-scores-grid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:var(--space-4);margin-bottom:var(--space-2)">
  <div>
    <p class="uppercase-label text-muted" style="font-size:9px;margin-bottom:var(--space-2)">GLOBAL CYBERSECURITY INDEX</p>
    ${scoreBar(gci?.score, gci?.year)}
  </div>
  <div>
    <p class="uppercase-label text-muted" style="font-size:9px;margin-bottom:var(--space-2)">LIFE &amp; SECURITY GUARANTEE</p>
    ${scoreBar(lsg?.score, lsg?.year)}
  </div>
  <div>
    <p class="uppercase-label text-muted" style="font-size:9px;margin-bottom:var(--space-2)">CORRUPTION PERCEPTIONS INDEX</p>
    ${scoreBar(cpiScore, cpiYear)}
  </div>
</div>`;
  }

  // ── National Risk Index ────────────────────────────────────
  const RISK_LABEL = { 1: 'VERY LOW', 2: 'LOW', 3: 'MEDIUM', 4: 'HIGH', 5: 'VERY HIGH' };
  const RISK_COLOR = { 1: '#4caf50', 2: '#8bc34a', 3: '#ffc107', 4: '#ff9800', 5: '#f44336' };
  let riskHtml = '';
  const nr = hapiRisk?.data?.[0];
  if (nr) {
    const clsNum = parseInt(nr.risk_class, 10);
    const clrStr = RISK_COLOR[clsNum] || '#888';
    const lblStr = RISK_LABEL[clsNum] || String(nr.risk_class);
    riskHtml = `
<div class="divider" style="margin-top:var(--space-3)"></div>
<p class="uppercase-label text-muted" style="font-size:9px;margin-bottom:var(--space-2)">NATIONAL RISK INDEX &nbsp;·&nbsp; HDX HAPI</p>
<div class="ni-risk-grid" style="display:grid;grid-template-columns:repeat(4,1fr);gap:var(--space-3);margin-bottom:var(--space-2)">
  <div>
    <span class="uppercase-label text-muted" style="font-size:9px">RISK CLASS</span><br>
    <span class="data-value" style="font-size:20px;color:${clrStr}">${escapeHtml(String(nr.risk_class ?? '—'))}</span>
    <span style="font-size:9px;color:${clrStr};display:block">${lblStr}</span>
  </div>
  <div>
    <span class="uppercase-label text-muted" style="font-size:9px">GLOBAL RANK</span><br>
    <span class="data-value" style="font-size:20px">#${escapeHtml(String(nr.global_rank ?? '—'))}</span>
  </div>
  <div>
    <span class="uppercase-label text-muted" style="font-size:9px">OVERALL RISK</span><br>
    <span class="data-value" style="font-size:18px">${escapeHtml(String(nr.overall_risk ?? '—'))}<span style="font-size:10px;color:#6b7a99">&thinsp;/10</span></span>
  </div>
  <div>
    <span class="uppercase-label text-muted" style="font-size:9px">VULNERABILITY</span><br>
    <span class="data-value" style="font-size:18px">${escapeHtml(String(nr.vulnerability_risk ?? '—'))}<span style="font-size:10px;color:#6b7a99">&thinsp;/10</span></span>
  </div>
</div>`;
  }

  // ── Homicide rate (latest values) ─────────────────────────
  let homRateHtml = '';
  const SERIES_META = [
    { id: 'vc.ihr.psrc.p5',    label: 'TOTAL',  color: '#00dbe9' },
    { id: 'vc.ihr.psrc.ma.p5', label: 'MALE',   color: '#4a9caa' },
    { id: 'vc.ihr.psrc.fe.p5', label: 'FEMALE', color: '#ff6b8a' },
  ];
  const homItems = homicideData?.data || [];
  if (homItems.length > 0) {
    const latestByKey = {};
    for (const item of homItems) {
      const indId = item.indicator?.id?.toLowerCase();
      const meta  = SERIES_META.find(m => m.id === indId);
      if (!meta || item.value == null) continue;
      const existing = latestByKey[meta.id];
      if (!existing || parseInt(item.date) > existing.year) {
        latestByKey[meta.id] = { value: item.value, year: parseInt(item.date), color: meta.color, label: meta.label };
      }
    }
    // Build world comparison lookup
    const worldLatestByKey = {};
    for (const item of (homicideWorldData?.data || [])) {
      const indId = item.indicator?.id?.toLowerCase();
      const meta  = SERIES_META.find(m => m.id === indId);
      if (!meta || item.value == null) continue;
      const existing = worldLatestByKey[meta.id];
      if (!existing || parseInt(item.date) > existing.year) {
        worldLatestByKey[meta.id] = { value: item.value, year: parseInt(item.date) };
      }
    }
    const latestCells = SERIES_META.map(m => {
      const d = latestByKey[m.id];
      if (!d) return '';
      const wd = worldLatestByKey[m.id];
      const worldLine = wd
        ? `<span style="font-size:9px;color:#e3e1e9;display:block;margin-top:2px">WORLD&nbsp;${wd.value.toFixed(2)} <span style="font-size:8px;color:#6b7a99">${wd.year}</span></span>`
        : '';
      return `<div>
        <span class="uppercase-label text-muted" style="font-size:9px">${m.label}</span><br>
        <span class="data-value" style="font-size:18px;color:${m.color}">${d.value.toFixed(2)}</span>
        <span style="font-size:9px;color:#6b7a99;margin-left:3px">${d.year}</span>
        ${worldLine}
      </div>`;
    }).join('');
    if (latestCells) {
      homRateHtml = `
<div class="divider" style="margin-top:var(--space-3)"></div>
<p class="uppercase-label text-muted" style="font-size:9px;margin-bottom:var(--space-2)">INTENTIONAL HOMICIDE RATE / 100K &nbsp;·&nbsp; WORLD BANK</p>
<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:var(--space-3);margin-bottom:var(--space-2)">${latestCells}</div>`;
    }
  }

  // ── Conflict events table ─────────────────────────────────
  let conflictHtml = '';
  const conflictRows   = hapiConflict?.data || [];
  const conflictPeriod = hapiConflict?._period;
  if (conflictRows.length > 0) {
    const TYPE_LABEL = {
      civilian_targeting: 'CIVILIAN TARGETING',
      demonstration:      'DEMONSTRATIONS',
      political_violence: 'POLITICAL VIOLENCE',
    };
    const totals = {};
    for (const r of conflictRows) {
      const et = r.event_type;
      if (!totals[et]) totals[et] = { events: 0, fatalities: 0 };
      totals[et].events     += r.events     ?? 0;
      totals[et].fatalities += r.fatalities ?? 0;
    }
    let totalEvents = 0, totalFatalities = 0, tableRows = '';
    for (const [type, label] of Object.entries(TYPE_LABEL)) {
      const t = totals[type] || { events: 0, fatalities: 0 };
      totalEvents     += t.events;
      totalFatalities += t.fatalities;
      tableRows += `<tr><td style="font-size:10px;padding:4px 8px;font-family:'Courier New',monospace">${label}</td><td style="font-size:10px;font-weight:600;text-align:right;padding:4px 8px;font-family:'Courier New',monospace">${t.events.toLocaleString('en-US')}</td><td style="font-size:10px;font-weight:600;text-align:right;padding:4px 8px;font-family:'Courier New',monospace">${t.fatalities.toLocaleString('en-US')}</td></tr>`;
    }
    const periodLabel = conflictPeriod ? `${conflictPeriod.startDate} — ${conflictPeriod.endDate}` : '';
    conflictHtml = `
<div class="divider" style="margin-top:var(--space-3)"></div>
<p class="uppercase-label text-muted" style="font-size:9px;margin-bottom:var(--space-2)">CONFLICT EVENTS${periodLabel ? ' &nbsp;·&nbsp; ' + periodLabel : ''} &nbsp;·&nbsp; ACLED / HDX HAPI</p>
<table class="security-table" style="width:100%;border-collapse:collapse;margin-bottom:var(--space-2)">
  <thead><tr>
    <th style="font-size:9px;color:#6b7a99;text-align:left;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">EVENT TYPE</th>
    <th style="font-size:9px;color:#6b7a99;text-align:right;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">EVENTS</th>
    <th style="font-size:9px;color:#6b7a99;text-align:right;padding:4px 8px;letter-spacing:.08em;font-family:'Courier New',monospace">FATALITIES</th>
  </tr></thead>
  <tbody>
    ${tableRows}
    <tr style="border-top:1px solid #2d3748">
      <td style="font-size:10px;font-weight:600;padding:4px 8px;font-family:'Courier New',monospace">TOTAL</td>
      <td style="font-size:10px;font-weight:600;text-align:right;padding:4px 8px;font-family:'Courier New',monospace">${totalEvents.toLocaleString('en-US')}</td>
      <td style="font-size:10px;font-weight:600;text-align:right;padding:4px 8px;font-family:'Courier New',monospace">${totalFatalities.toLocaleString('en-US')}</td>
    </tr>
  </tbody>
</table>`;
  }

  // ── Battle deaths chart placeholder (rendered post-insert) ──
  const bdRaw = (wbData?.battleDeaths || [])
    .map(d => ({ year: parseInt(d.date, 10), value: d.value }))
    .filter(d => !isNaN(d.year))
    .sort((a, b) => a.year - b.year);
  const hasBattleDeaths = bdRaw.some(d => d.value != null && d.value > 0);
  const battleDeathsHtml = hasBattleDeaths
    ? `<div class="divider" style="margin-top:var(--space-3)"></div>
<p class="uppercase-label text-muted" style="font-size:9px;margin-bottom:var(--space-2)">BATTLE DEATHS &nbsp;·&nbsp; WORLD BANK / UCDP (1996–2026)</p>
<div class="chart-body" id="ctx-battle-deaths-chart" style="min-height:240px"></div>` : '';

  // ── Sparklines ────────────────────────────────────────────
  const sparkHtml = (homicideSeries.length || corruptionSeries.length || trafficSeries.length) ? `
<div class="divider" style="margin-top:var(--space-3)"></div>
<div class="sparkline-row" style="margin-top:var(--space-3)">
  ${renderSparkline(homicideSeries,   'HOMICIDE RATE / 100K')}
  ${renderSparkline(corruptionSeries, 'CORRUPTION INDEX')}
  ${renderSparkline(trafficSeries,    'HUMAN TRAFFICKING')}
</div>` : '';

  // ── Determine if there is any intelligence content ────────
  const hasContent = countryInfo || mwHtml || scoresHtml || riskHtml || homRateHtml || conflictHtml || hasBattleDeaths || sparkHtml;

  // ── Collapsible National Intelligence section ─────────────
  const natIntelHtml = hasContent ? `
<div class="divider"></div>
<div class="collapsible-section">
  <button class="collapsible-header" id="ctx-collapse-natintel" aria-expanded="true" aria-controls="ctx-body-natintel" style="width:100%;text-align:left">
    <span class="oracle-section__title" style="font-size:14px;letter-spacing:.1em"><< NATIONAL INTELLIGENCE</span>
  </button>
  <div id="ctx-body-natintel">
    ${economicHtml}
    ${mwHtml}
    ${scoresHtml}
    ${riskHtml}
    ${homRateHtml}
    ${conflictHtml}
    ${battleDeathsHtml}
    ${sparkHtml}
  </div>
</div>` : '';

  return `
<div class="module country-context" id="country-module">
  <div class="module__header">
    <span class="module__id">CTX-04</span>
    <span class="module__title">COUNTRY CONTEXT</span>
    ${iso2 ? `<button id="ctx-oracle-btn" class="btn btn--ghost btn--sm" style="margin-left:auto;font-size:9px;padding:2px 10px" title="Open this country in Oracle Analytics">OPEN IN ORACLE ↗</button>` : ''}
  </div>
  <div class="module__body">
    <div class="country-header">
      ${flagUrl ? `<img class="country-flag" src="${escapeHtml(flagUrl)}" alt="${escapeHtml(iso2)} flag" loading="lazy" onerror="this.onerror=null;this.style.display='none'" />` : ''}
      <span class="data-value text-primary" id="country-code-label">${escapeHtml(iso2)}${countryInfo?.name ? ` — ${escapeHtml(countryInfo.name)}` : ''}</span>
    </div>
    ${natIntelHtml}
    ${!hasContent ? '<p class="text-dim" style="font-size:var(--text-sm)">NO COUNTRY DATA AVAILABLE</p>' : ''}
  </div>
</div>`;
}

// ── Passport cover cycling animation ────────────────────────

/**
 * Cycle through random passport covers then settle on the correct one.
 * Mirrors the biometric scan animation for a consistent "database lookup" feel.
 */
function mountPassportCycle(imgEl, finalSrc) {
  if (!imgEl || !finalSrc) return () => {};

  const allSrcs = Object.values(ISO2_TO_PASSPORT);
  // Pick 5 unique random decoys (excluding the correct one)
  const decoys = allSrcs
    .filter(s => s !== finalSrc)
    .sort(() => Math.random() - 0.5)
    .slice(0, 5);

  let idx = 0;

  // Start dim & desaturated
  imgEl.style.opacity = '0.45';
  imgEl.style.filter  = 'grayscale(70%) contrast(1.1)';
  imgEl.style.transition = '';
  imgEl.src = decoys[0] || finalSrc;

  const cycleTimer = setInterval(() => {
    idx++;
    imgEl.src = decoys[idx % decoys.length];
  }, 130);

  const lockTimer = setTimeout(() => {
    clearInterval(cycleTimer);
    imgEl.src = finalSrc;
    imgEl.style.transition = 'opacity .4s ease, filter .4s ease';
    imgEl.style.opacity    = '0.85';
    imgEl.style.filter     = 'none';
    imgEl.onerror = () => { imgEl.style.display = 'none'; imgEl.onerror = null; };
  }, 1800);

  return function teardown() {
    clearInterval(cycleTimer);
    clearTimeout(lockTimer);
  };
}

// ── Main render ───────────────────────────────────────────────

function renderProfile(subject, images, crimeData, countryInfo, extraData = {}) {
  const iso2 = subjectISO2(subject);
  const passportSrc = iso2 ? (ISO2_TO_PASSPORT[iso2.toUpperCase()] || '') : '';

  const physFields = [
    ['HAIR',        subject.hair],
    ['EYES',        subject.eyes],
    ['HEIGHT',      subject.height],
    ['WEIGHT',      subject.weight],
    subject.source === 'fbi' ? ['BUILD',        subject.classification] : null,
    subject.source === 'fbi' ? ['SCARS & MARKS', subject.scarsAndMarks]  : null,
  ].filter(Boolean).filter(([, v]) => v);

  const idFields = [
    ['DATE OF BIRTH',   subject.dob],
    ['PLACE OF BIRTH',  subject.placeOfBirth],
    ['NATIONALITY',     subject.nationality],
    ['SEX',             subject.sex],
    ['STATUS',          subject.status?.toUpperCase()],
  ];

  // Extra fields for Yellow (missing person)
  const yellowFields = subject.noticeType === 'yellow' ? [
    ['DATE OF DISAPPEARANCE', subject.dateOfEvent],
    ['PLACE OF DISAPPEARANCE', subject.placeOfEvent],
    ['BIRTH NAME', subject.birthName],
    ['ISSUING COUNTRY', subject.issuingCountry],
  ].filter(([, v]) => v) : [];

  // UN-specific fields
  const unFields = subject.noticeType === 'un' ? [
    ['PROFESSION / ROLE', subject.profession],
    ['UN REFERENCE', subject.unReference],
    ['UN RESOLUTION', subject.unResolution],
  ].filter(([, v]) => v) : [];

  // FBI extra fields
  const fbiExtraFields = subject.source === 'fbi' ? [
    ['SUBJECTS', (subject.subjects || []).join(', ')],
    ['ALIASES',  (subject.aliases || []).join(', ')],
    ['WARNING',  subject.warningMessage],
  ].filter(([, v]) => v) : [];

  // Red Notice: languages spoken
  const redLanguages = subject.noticeType === 'red' && subject.languages?.length
    ? [['LANGUAGES', (subject.languages || []).join(', ')]] : [];

  // Aliases: for UN, each alias is an object {forename, name, qualification};
  // for Red/Yellow they may be strings.
  let interpolAliases = [];
  if (subject.source === 'interpol' && subject.aliases?.length) {
    const firstAlias = subject.aliases[0];
    if (typeof firstAlias === 'object' && firstAlias !== null) {
      const formatted = subject.aliases.map(a => {
        const n = [a.forename, a.name].filter(Boolean).join(' ');
        return a.qualification ? `${n} (${a.qualification})` : n;
      }).filter(Boolean).join('; ');
      if (formatted) interpolAliases = [['ALIASES', formatted]];
    } else {
      interpolAliases = [['ALIASES', subject.aliases.join(', ')]];
    }
  }

  // UN Sanctions: associates array
  const unAssociates = subject.noticeType === 'un' ? (subject.associates || []) : [];

  // UN Sanctions: known addresses (API typo 'adresses')
  const unAdresses = subject.noticeType === 'un'
    ? (subject.adresses || []).filter(a => a && String(a).trim())
    : [];

  // UN Sanctions: identity documents
  const unIdDocs = subject.noticeType === 'un' ? (subject.identityDocuments || []) : [];

  // Pre-render UN associates HTML
  const unAssociatesHtml = unAssociates.length ? `
<div class="divider"></div>
<p class="uppercase-label text-muted" style="margin-bottom:var(--space-2)">ASSOCIATES</p>
<ul class="warrant-list" style="list-style:none;padding:0;margin:0">
  ${unAssociates.map(a => {
    const nm = [a.forename, a.name].filter(Boolean).join(' ') || 'UNKNOWN';
    const ref = a.reference_number || '';
    return `<li class="warrant-item">
      ${ref ? `<span class="tag tag--outline">${escapeHtml(ref)}</span>` : ''}
      <span class="text-dim">${escapeHtml(nm)}</span>
    </li>`;
  }).join('')}
</ul>` : '';

  // Pre-render UN identity documents HTML
  const unIdDocsHtml = unIdDocs.length ? `
<div class="divider"></div>
<p class="uppercase-label text-muted" style="margin-bottom:var(--space-2)">IDENTITY DOCUMENTS</p>
<div class="dossier-fields dossier-fields--2col">
  ${unIdDocs.map(doc => `<div class="dossier-field">
    <span class="dossier-field__label uppercase-label text-muted">${escapeHtml(doc.type || 'DOCUMENT')}</span>
    <span class="dossier-field__value data-value">${escapeHtml(doc.nr || '—')}${doc.citizenship_id ? ` (${escapeHtml(doc.citizenship_id)})` : ''}${doc.expiry_date ? ` exp. ${escapeHtml(doc.expiry_date)}` : ''}</span>
  </div>`).join('')}
</div>` : '';

  const warrantItems = (subject.warrants || []).map(w =>
    `<li class="warrant-item">
      <span class="tag tag--danger">WARRANT</span>
      ${w.issuing_country_id ? `<span class="text-muted uppercase-label">${escapeHtml(w.issuing_country_id)}</span>` : ''}
      ${w.charge ? `<span class="text-dim">${escapeHtml(stripHtml(w.charge))}</span>` : ''}
    </li>`
  ).join('');

  const chargesText = stripHtml(subject.charges);
  const cautionText = stripHtml(subject.caution);
  const detailsText = stripHtml(subject.details);
  const remarksText = stripHtml(subject.remarks);
  const summaryText = stripHtml(subject.summary);
  const distinguishingText = subject.distinguishingMarks || '';

  // Determine module framing by notice type
  let chargesModuleId, chargesModuleTitle;
  if (subject.noticeType === 'yellow') {
    chargesModuleId    = 'CHG-02';
    chargesModuleTitle = 'SUBJECT NOTICE';
  } else if (subject.noticeType === 'un') {
    chargesModuleId    = 'CHG-02';
    chargesModuleTitle = 'SANCTIONS SUMMARY';
  } else {
    chargesModuleId    = 'CHG-02';
    chargesModuleTitle = 'CHARGES / CAUTION';
  }

  // Field offices with enriched data
  const fieldOfficeChips = (subject.fieldOffices || []).map(fo => {
    const key  = fo.toLowerCase().replace(/\s+/g, '');
    const info = FIELD_OFFICES[key];
    if (info) {
      return `<div class="field-office-card">
        <span class="tag tag--outline">${escapeHtml(fo.toUpperCase())}</span>
        <span class="field-office-name text-primary">${escapeHtml(info.name)}</span>
        <span class="field-office-state uppercase-label text-muted">${escapeHtml(info.state)}</span>
        <span class="field-office-address text-dim">${escapeHtml(info.address)}</span>
      </div>`;
    }
    // Unknown field office — show placeholder
    return `<div class="field-office-card">
      <span class="tag tag--outline">${escapeHtml(fo.toUpperCase())}</span>
      <span class="field-office-name text-muted">RESIDENT AGENCY</span>
    </div>`;
  }).join('');

  // FBI PDF download links — English only (unless it's the only file)
  const allFiles = subject.files || [];
  const englishFiles = allFiles.filter(f => {
    const nameLower = (f.name || '').toLowerCase();
    return !nameLower.includes('span') && !nameLower.includes('español') &&
           !nameLower.includes('espanol') && nameLower !== 'es';
  });
  const filesToShow = englishFiles.length > 0 ? englishFiles : allFiles;
  const pdfLinks = filesToShow
    .filter(f => f.url)
    .map(f => `<a class="btn btn--ghost btn--sm" href="${escapeHtml(f.url)}" target="_blank" rel="noopener noreferrer" download>
      ↓ DOWNLOAD POSTER${f.name ? ` (${escapeHtml(f.name)})` : ''}
    </a>`)
    .join('');

  // Countries likely to visit (Yellow)
  const countriesLikelyHtml = subject.countriesLikely?.length
    ? `<div class="dossier-field">
        <span class="dossier-field__label uppercase-label text-muted">LIKELY IN</span>
        <span class="dossier-field__value data-value">${subject.countriesLikely.map(c => escapeHtml(c)).join(', ')}</span>
      </div>` : '';

  // Show charges module? (distinguishingText is rendered in the identity module, not here)
  const showChargesModule = chargesText || cautionText || summaryText || warrantItems || pdfLinks ||
    detailsText || remarksText;

  // Source badge colour
  let sourceBadgeClass = 'pulse-cyan';
  if (subject.source === 'fbi')                 sourceBadgeClass = 'pulse-danger';
  else if (subject.source === 'secret_service') sourceBadgeClass = 'pulse-danger';
  else if (subject.noticeType === 'yellow')     sourceBadgeClass = 'pulse-warning';

  // Source label
  let sourceLabel = (subject.source || '').toUpperCase();
  if (subject.noticeType)                    sourceLabel = subject.noticeType.toUpperCase() + ' NOTICE';
  if (subject.source === 'fbi')              sourceLabel = 'FBI WANTED';
  if (subject.source === 'europol')          sourceLabel = 'EUROPOL WANTED';
  if (subject.source === 'secret_service')   sourceLabel = 'US SECRET SERVICE';
  if (subject.enrichmentStatus === 'failed') sourceLabel += ' [PARTIAL DATA]';

  return `
<div class="wraith-layout">

  <div class="wraith-back-row">
    <a class="btn btn--ghost" href="#/search" aria-label="Back to search">◀ BACK TO SENTINEL</a>
    <span class="uppercase-label text-dim" id="subject-id-label">${escapeHtml(subject.id)}</span>
  </div>

  <div class="wraith-grid">

    <!-- LEFT sidebar: biometric + passport -->
    <div class="wraith-sidebar">
      <div class="wraith-biometric" id="biometric-mount"></div>
      ${passportSrc ? `
      <div class="passport-frame" id="passport-frame">
        <img id="passport-cycle-img" src="" data-final="${escapeHtml(passportSrc)}" alt="Passport" />
        <div class="passport-corner passport-corner--tl"></div>
        <div class="passport-corner passport-corner--tr"></div>
        <div class="passport-corner passport-corner--bl"></div>
        <div class="passport-corner passport-corner--br"></div>
        <div class="passport-shader"></div>
      </div>` : ''}
    </div>

    <!-- RIGHT: Identity dossier -->
    <div class="wraith-dossier">

      <div class="module" id="identity-module">
        <div class="module__header">
          <span class="module__id">ID-01</span>
          <span class="module__title">SUBJECT IDENTITY</span>
          <span class="module__status ${sourceBadgeClass}">${escapeHtml(sourceLabel)}</span>
        </div>
        <div class="module__body">
          <h1 class="dossier__name" id="subject-name">${escapeHtml(subject.name)}</h1>
          <div class="dossier-fields dossier-fields--2col">
            ${idFields.map(([l, v]) => renderField(l, v)).join('')}
            ${yellowFields.map(([l, v]) => renderField(l, v)).join('')}
            ${unFields.map(([l, v]) => renderField(l, v)).join('')}
            ${fbiExtraFields.map(([l, v]) => renderField(l, v)).join('')}
            ${interpolAliases.map(([l, v]) => renderField(l, v)).join('')}
            ${redLanguages.map(([l, v]) => renderField(l, v)).join('')}
            ${unAdresses.length ? renderField('KNOWN ADDRESSES', unAdresses.join('; ')) : ''}
          </div>
          ${countriesLikelyHtml}
          ${unAssociatesHtml}
          ${unIdDocsHtml}
          ${physFields.length ? `
          <div class="divider"></div>
          <p class="uppercase-label text-muted" style="margin-bottom:var(--space-2)">PHYSICAL DESCRIPTION</p>
          <div class="dossier-fields dossier-fields--3col">
            ${physFields.map(([l, v]) => renderField(l, v)).join('')}
            ${distinguishingText ? renderField('DISTINGUISHING MARKS', distinguishingText) : ''}
          </div>` : (distinguishingText ? `
          <div class="divider"></div>
          ${renderField('DISTINGUISHING MARKS', distinguishingText)}` : '')}
        </div>
      </div>

      ${showChargesModule ? `
      <div class="module" id="charges-module">
        <div class="module__header">
          <span class="module__id">${chargesModuleId}</span>
          <span class="module__title">${chargesModuleTitle}</span>
        </div>
        <div class="module__body">
          ${chargesText && subject.source === 'fbi' ? `<p class="text-muted dossier-text" style="margin-bottom:var(--space-3)">${escapeHtml(chargesText)}</p>` : ''}
          ${cautionText ? `<p class="text-danger-bright dossier-text"><strong>CAUTION:</strong> ${escapeHtml(cautionText)}</p>` : ''}
          ${summaryText ? `<p class="text-dim dossier-text">${escapeHtml(summaryText)}</p>` : ''}
          ${detailsText ? `<div class="divider"></div><p class="uppercase-label text-muted" style="margin-bottom:var(--space-1);font-size:10px">DETAILS</p><p class="text-dim dossier-text">${escapeHtml(detailsText)}</p>` : ''}
          ${remarksText ? `<div class="divider"></div><p class="uppercase-label text-muted" style="margin-bottom:var(--space-1);font-size:10px">REMARKS</p><p class="text-dim dossier-text">${escapeHtml(remarksText)}</p>` : ''}
          ${(subject.rewardMax > 0 || subject.reward) ? `
          <div class="reward-banner">
            <span class="tag tag--success">REWARD OFFERED</span>
            ${subject.rewardMax > 0 ? `<span class="data-value text-primary" id="reward-val">$0</span>` : ''}
            ${subject.reward ? `<p class="text-dim dossier-text" style="">${escapeHtml(subject.reward)}</p>` : ''}
          </div>` : ''}
          ${warrantItems ? `<ul class="warrant-list">${warrantItems}</ul>` : ''}
          ${pdfLinks ? `<div class="pdf-links">${pdfLinks}</div>` : ''}
        </div>
      </div>` : ''}

      ${(subject.source === 'europol' || subject.source === 'secret_service') && (subject.contact?.email || subject.contact?.signal || subject.contact?.agency || subject.sourceUrl) ? `
      <div class="module" id="contact-module">
        <div class="module__header">
          <span class="module__id">CTG-03</span>
          <span class="module__title">CONTACT INFORMATION</span>
        </div>
        <div class="module__body">
          <div class="dossier-fields dossier-fields--2col">
            ${subject.contact?.agency ? renderField('AGENCY', subject.contact.agency) : ''}
            ${subject.contact?.email  ? renderField('EMAIL',  subject.contact.email)  : ''}
            ${subject.contact?.signal ? renderField('SIGNAL', subject.contact.signal) : ''}
          </div>
          ${subject.sourceUrl ? `<div class="pdf-links">
            <a class="btn btn--ghost btn--sm" href="${escapeHtml(subject.sourceUrl)}" target="_blank" rel="noopener noreferrer">↗ VIEW ORIGINAL LISTING</a>
          </div>` : ''}
        </div>
      </div>` : ''}

      ${subject.fieldOffices?.length ? `
      <div class="module">
        <div class="module__header">
          <span class="module__id">FO-03</span>
          <span class="module__title">FIELD OFFICES</span>
        </div>
        <div class="module__body">
          <div class="field-offices-grid">
            ${fieldOfficeChips}
          </div>
        </div>
      </div>` : ''}

      ${iso2 ? renderCountrySection(iso2, crimeData, countryInfo, extraData) : ''}

    </div>
  </div>

</div>`;
}

function renderError(message) {
  return `
<div class="page__inner">
  <div class="state-error">
    <span class="text-danger uppercase-label">SUBJECT NOT FOUND</span>
    <p class="text-dim">${escapeHtml(message)}</p>
    <a class="btn btn--ghost" href="#/search">◀ RETURN TO SENTINEL</a>
  </div>
</div>`;
}

function renderLoader() {
  return `
<div class="page__inner">
  <div class="state-loading">
    <div class="loading-bar" style="width:100%;max-width:400px"></div>
    <p class="text-dim uppercase-label" style="margin-top:var(--space-4)">RETRIEVING SUBJECT FILE…</p>
  </div>
</div>`;
}

// ── ISO2 → passport cover image path ─────────────────────────

const ISO2_TO_PASSPORT = {
  'AD':'/assets/passports/AD_AND.png','AE':'/assets/passports/AE_ARE.png',
  'AF':'/assets/passports/AF_AFG.png','AG':'/assets/passports/AG_ATG.png',
  'AL':'/assets/passports/AL_ALB.png','AM':'/assets/passports/AM_ARM.png',
  'AO':'/assets/passports/AO_AGO.jpeg','AR':'/assets/passports/AR_ARG.jpeg',
  'AT':'/assets/passports/AT_AUT.png','AU':'/assets/passports/AU_AUS.jpeg',
  'AZ':'/assets/passports/AZ_AZE.png','BA':'/assets/passports/BA_BIH.jpeg',
  'BB':'/assets/passports/BB_BRB.png','BD':'/assets/passports/BD_BGD.png',
  'BE':'/assets/passports/BE_BEL.jpeg','BF':'/assets/passports/BF_BFA.png',
  'BG':'/assets/passports/BG_BGR.jpeg','BH':'/assets/passports/BH_BHR.png',
  'BI':'/assets/passports/BI_BDI.png','BJ':'/assets/passports/BJ_BEN.png',
  'BN':'/assets/passports/BN_BRN.png','BO':'/assets/passports/BO_BOL.jpeg',
  'BR':'/assets/passports/BR_BRA.jpeg','BS':'/assets/passports/BS_BHS.png',
  'BT':'/assets/passports/BT_BTN.png','BW':'/assets/passports/BW_BWA.jpeg',
  'BY':'/assets/passports/BY_BLR.png','BZ':'/assets/passports/BZ_BLZ.png',
  'CA':'/assets/passports/CA_CAN.jpeg','CD':'/assets/passports/CD_COD.png',
  'CF':'/assets/passports/CF_CAF.png','CG':'/assets/passports/CG_COG.png',
  'CH':'/assets/passports/CH_CHE.png','CI':'/assets/passports/CI_CIV.png',
  'CL':'/assets/passports/CL_CHL.png','CM':'/assets/passports/CM_CMR.png',
  'CN':'/assets/passports/CN_CHN.jpeg','CO':'/assets/passports/CO_COL.jpeg',
  'CR':'/assets/passports/CR_CRI.png','CU':'/assets/passports/CU_CUB.png',
  'CV':'/assets/passports/CV_CPV.png','CY':'/assets/passports/CY_CYP.png',
  'CZ':'/assets/passports/CZ_CZE.png','DE':'/assets/passports/DE_DEU.jpeg',
  'DJ':'/assets/passports/DJ_DJI.png','DK':'/assets/passports/DK_DNK.png',
  'DM':'/assets/passports/DM_DMA.png','DO':'/assets/passports/DO_DOM.jpeg',
  'DZ':'/assets/passports/DZ_DZA.png','EC':'/assets/passports/EC_ECU.png',
  'EE':'/assets/passports/EE_EST.png','EG':'/assets/passports/EG_EGY.jpeg',
  'ER':'/assets/passports/ER_ERI.png','ES':'/assets/passports/ES_ESP.jpeg',
  'ET':'/assets/passports/ET_ETH.png','FI':'/assets/passports/FI_FIN.jpeg',
  'FJ':'/assets/passports/FJ_FJI.png','FM':'/assets/passports/FM_FSM.png',
  'FR':'/assets/passports/FR_FRA.jpeg','GA':'/assets/passports/GA_GAB.png',
  'GB':'/assets/passports/GB_GBR.jpeg','GD':'/assets/passports/GD_GRD.png',
  'GE':'/assets/passports/GE_GEO.png','GH':'/assets/passports/GH_GHA.png',
  'GM':'/assets/passports/GM_GMB.png','GN':'/assets/passports/GN_GIN.png',
  'GQ':'/assets/passports/GQ_GNQ.png','GR':'/assets/passports/GR_GRC.png',
  'GT':'/assets/passports/GT_GTM.jpeg','GW':'/assets/passports/GW_GNB.png',
  'GY':'/assets/passports/GY_GUY.png','HK':'/assets/passports/HK_HKG.png',
  'HN':'/assets/passports/HN_HND.png','HR':'/assets/passports/HR_HRV.jpeg',
  'HT':'/assets/passports/HT_HTI.png','HU':'/assets/passports/HU_HUN.png',
  'ID':'/assets/passports/ID_IDN.jpeg','IE':'/assets/passports/IE_IRL.jpeg',
  'IL':'/assets/passports/IL_ISR.png','IN':'/assets/passports/IN_IND.png',
  'IQ':'/assets/passports/IQ_IRQ.png','IR':'/assets/passports/IR_IRN.jpeg',
  'IS':'/assets/passports/IS_ISL.png','IT':'/assets/passports/IT_ITA.jpeg',
  'JM':'/assets/passports/JM_JAM.png','JO':'/assets/passports/JO_JOR.png',
  'JP':'/assets/passports/JP_JPN.png','KE':'/assets/passports/KE_KEN.png',
  'KG':'/assets/passports/KG_KGZ.png','KH':'/assets/passports/KH_KHM.png',
  'KI':'/assets/passports/KI_KIR.png','KM':'/assets/passports/KM_COM.png',
  'KN':'/assets/passports/KN_KNA.png','KP':'/assets/passports/KP_PRK.jpeg',
  'KR':'/assets/passports/KR_KOR.png','KW':'/assets/passports/KW_KWT.png',
  'KZ':'/assets/passports/KZ_KAZ.png','LA':'/assets/passports/LA_LAO.png',
  'LB':'/assets/passports/LB_LBN.png','LC':'/assets/passports/LC_LCA.png',
  'LI':'/assets/passports/LI_LIE.png','LK':'/assets/passports/LK_LKA.png',
  'LR':'/assets/passports/LR_LBR.png','LS':'/assets/passports/LS_LSO.png',
  'LT':'/assets/passports/LT_LTU.png','LU':'/assets/passports/LU_LUX.jpeg',
  'LV':'/assets/passports/LV_LVA.png','LY':'/assets/passports/LY_LBY.png',
  'MA':'/assets/passports/MA_MAR.png','MC':'/assets/passports/MC_MCO.png',
  'MD':'/assets/passports/MD_MDA.png','ME':'/assets/passports/ME_MNE.png',
  'MG':'/assets/passports/MG_MDG.png','MH':'/assets/passports/MH_MHL.png',
  'MK':'/assets/passports/MK_MKD.png','ML':'/assets/passports/ML_MLI.png',
  'MM':'/assets/passports/MM_MMR.png','MN':'/assets/passports/MN_MNG.png',
  'MO':'/assets/passports/MO_MAC.png','MR':'/assets/passports/MR_MRT.png',
  'MT':'/assets/passports/MT_MLT.png','MU':'/assets/passports/MU_MUS.png',
  'MV':'/assets/passports/MV_MDV.png','MW':'/assets/passports/MW_MWI.png',
  'MX':'/assets/passports/MX_MEX.jpeg','MY':'/assets/passports/MY_MYS.jpeg',
  'MZ':'/assets/passports/MZ_MOZ.png','NA':'/assets/passports/NA_NAM.png',
  'NE':'/assets/passports/NE_NER.png','NG':'/assets/passports/NG_NGA.jpeg',
  'NI':'/assets/passports/NI_NIC.jpeg','NL':'/assets/passports/NL_NLD.jpeg',
  'NO':'/assets/passports/NO_NOR.jpeg','NP':'/assets/passports/NP_NPL.jpeg',
  'NR':'/assets/passports/NR_NRU.png','NZ':'/assets/passports/NZ_NZL.png',
  'OM':'/assets/passports/OM_OMN.png','PA':'/assets/passports/PA_PAN.jpeg',
  'PE':'/assets/passports/PE_PER.jpeg','PG':'/assets/passports/PG_PNG.png',
  'PH':'/assets/passports/PH_PHL.png','PK':'/assets/passports/PK_PAK.jpeg',
  'PL':'/assets/passports/PL_POL.jpeg','PS':'/assets/passports/PS_PSE.png',
  'PT':'/assets/passports/PT_PRT.jpeg','PW':'/assets/passports/PW_PLW.png',
  'PY':'/assets/passports/PY_PRY.png','QA':'/assets/passports/QA_QAT.png',
  'RO':'/assets/passports/RO_ROU.jpeg','RS':'/assets/passports/RS_SRB.jpeg',
  'RU':'/assets/passports/RU_RUS.jpeg','RW':'/assets/passports/RW_RWA.png',
  'SA':'/assets/passports/SA_SAU.jpeg','SB':'/assets/passports/SB_SLB.png',
  'SC':'/assets/passports/SC_SYC.png','SD':'/assets/passports/SD_SDN.png',
  'SE':'/assets/passports/SE_SWE.png','SG':'/assets/passports/SG_SGP.png',
  'SI':'/assets/passports/SI_SVN.png','SK':'/assets/passports/SK_SVK.png',
  'SL':'/assets/passports/SL_SLE.png','SM':'/assets/passports/SM_SMR.png',
  'SN':'/assets/passports/SN_SEN.png','SO':'/assets/passports/SO_SOM.png',
  'SR':'/assets/passports/SR_SUR.png','SS':'/assets/passports/SS_SSD.png',
  'ST':'/assets/passports/ST_STP.png','SV':'/assets/passports/SV_SLV.png',
  'SY':'/assets/passports/SY_SYR.jpeg','SZ':'/assets/passports/SZ_SWZ.png',
  'TD':'/assets/passports/TD_TCD.png','TG':'/assets/passports/TG_TGO.png',
  'TH':'/assets/passports/TH_THA.jpeg','TJ':'/assets/passports/TJ_TJK.png',
  'TL':'/assets/passports/TL_TLS.png','TM':'/assets/passports/TM_TKM.png',
  'TN':'/assets/passports/TN_TUN.png','TO':'/assets/passports/TO_TON.png',
  'TR':'/assets/passports/TR_TUR.jpeg','TT':'/assets/passports/TT_TTO.png',
  'TV':'/assets/passports/TV_TUV.png','TW':'/assets/passports/TW_TWN.png',
  'TZ':'/assets/passports/TZ_TZA.jpeg','UA':'/assets/passports/UA_UKR.png',
  'UG':'/assets/passports/UG_UGA.png','US':'/assets/passports/US_USA.png',
  'UY':'/assets/passports/UY_URY.png','UZ':'/assets/passports/UZ_UZB.png',
  'VA':'/assets/passports/VA_VAT.png','VC':'/assets/passports/VC_VCT.png',
  'VE':'/assets/passports/VE_VEN.png','VN':'/assets/passports/VN_VNM.png',
  'VU':'/assets/passports/VU_VUT.png','WS':'/assets/passports/WS_WSM.png',
  'XK':'/assets/passports/XK_XKX.png','YE':'/assets/passports/YE_YEM.jpeg',
  'ZA':'/assets/passports/ZA_ZAF.jpeg','ZM':'/assets/passports/ZM_ZMB.png',
  'ZW':'/assets/passports/ZW_ZWE.png',
};

// ── ISO2 → worldfactbook.io slug mapping ─────────────────────

const ISO2_TO_WF_SLUG = {
  'AF':'afghanistan','AL':'albania','DZ':'algeria','AD':'andorra','AO':'angola',
  'AR':'argentina','AM':'armenia','AU':'australia','AT':'austria','AZ':'azerbaijan',
  'BS':'bahamas','BH':'bahrain','BD':'bangladesh','BY':'belarus','BE':'belgium',
  'BZ':'belize','BJ':'benin','BO':'bolivia','BA':'bosnia-and-herzegovina','BW':'botswana',
  'BR':'brazil','BN':'brunei','BG':'bulgaria','BF':'burkina-faso','BI':'burundi',
  'CV':'cabo-verde','KH':'cambodia','CM':'cameroon','CA':'canada','CF':'central-african-republic',
  'TD':'chad','CL':'chile','CN':'china','CO':'colombia','CG':'congo-republic-of-the',
  'CD':'congo-democratic-republic-of-the','CR':'costa-rica','CI':'cote-d-ivoire',
  'HR':'croatia','CU':'cuba','CY':'cyprus','CZ':'czechia','DK':'denmark',
  'DJ':'djibouti','DO':'dominican-republic','EC':'ecuador','EG':'egypt',
  'SV':'el-salvador','GQ':'equatorial-guinea','ER':'eritrea','EE':'estonia',
  'ET':'ethiopia','FJ':'fiji','FI':'finland','FR':'france','GA':'gabon',
  'GM':'gambia-the','GE':'georgia','DE':'germany','GH':'ghana','GR':'greece',
  'GT':'guatemala','GN':'guinea','GY':'guyana','HT':'haiti','HN':'honduras',
  'HU':'hungary','IS':'iceland','IN':'india','ID':'indonesia','IR':'iran',
  'IQ':'iraq','IE':'ireland','IL':'israel','IT':'italy','JM':'jamaica',
  'JP':'japan','JO':'jordan','KZ':'kazakhstan','KE':'kenya','KP':'korea-north',
  'KR':'korea-south','KW':'kuwait','KG':'kyrgyzstan','LA':'laos','LV':'latvia',
  'LB':'lebanon','LS':'lesotho','LR':'liberia','LY':'libya','LI':'liechtenstein',
  'LT':'lithuania','LU':'luxembourg','MG':'madagascar','MW':'malawi','MY':'malaysia',
  'MV':'maldives','ML':'mali','MT':'malta','MR':'mauritania','MU':'mauritius',
  'MX':'mexico','MD':'moldova','MC':'monaco','MN':'mongolia','ME':'montenegro',
  'MA':'morocco','MZ':'mozambique','MM':'burma','NA':'namibia','NP':'nepal',
  'NL':'netherlands','NZ':'new-zealand','NI':'nicaragua','NE':'niger','NG':'nigeria',
  'MK':'north-macedonia','NO':'norway','OM':'oman','PK':'pakistan','PA':'panama',
  'PG':'papua-new-guinea','PY':'paraguay','PE':'peru','PH':'philippines',
  'PL':'poland','PT':'portugal','QA':'qatar','RO':'romania','RU':'russia',
  'RW':'rwanda','SA':'saudi-arabia','SN':'senegal','RS':'serbia','SL':'sierra-leone',
  'SG':'singapore','SK':'slovakia','SI':'slovenia','SO':'somalia','ZA':'south-africa',
  'SS':'south-sudan','ES':'spain','LK':'sri-lanka','SD':'sudan','SR':'suriname',
  'SE':'sweden','CH':'switzerland','SY':'syria','TW':'taiwan','TJ':'tajikistan',
  'TZ':'tanzania','TH':'thailand','TL':'timor-leste','TG':'togo','TT':'trinidad-and-tobago',
  'TN':'tunisia','TR':'turkey','TM':'turkmenistan','UG':'uganda','UA':'ukraine',
  'AE':'united-arab-emirates','GB':'united-kingdom','US':'united-states',
  'UY':'uruguay','UZ':'uzbekistan','VE':'venezuela','VN':'vietnam',
  'YE':'yemen','ZM':'zambia','ZW':'zimbabwe',
  'XK':'kosovo','HK':'hong-kong','PS':'west-bank',
};

async function fetchCountryInfo(iso2) {
  const slug = ISO2_TO_WF_SLUG[iso2?.toUpperCase()];
  if (!slug) return null;
  try {
    const res = await fetch(`/api/countries/${encodeURIComponent(slug)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// ── Data loading ──────────────────────────────────────────────

async function loadSubject(source, id) {
  if (source === 'fbi') {
    const data = await getWantedById(id);
    return normaliseWanted(data);
  }
  if (source === 'interpol_red' || source === 'interpol') {
    const data = await getRedNoticeById(id);
    return normaliseNotice(data, 'red');
  }
  if (source === 'interpol_yellow') {
    const data = await getYellowNoticeById(id);
    return normaliseNotice(data, 'yellow');
  }
  if (source === 'interpol_un') {
    // Try persons first, fall back to entities
    let data;
    try {
      data = await getUNNoticeById('persons', id);
    } catch {
      data = await getUNNoticeById('entities', id);
    }
    return normaliseNotice(data, 'un');
  }
  if (source === 'europol' || source === 'secret_service') {
    const res = await fetch(`/api/scraped/${encodeURIComponent(source)}/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(`Scraped subject not found (${res.status})`);
    const data = await res.json();
    // Normalize files: enrichment stores file URLs as plain strings;
    // renderProfile expects { url, name } objects.
    data.files = (data.files || []).map(f => typeof f === 'string' ? { url: f, name: '' } : f);
    return data;
  }
  throw new Error(`Unknown source: ${source}`);
}

async function loadImages(source, id) {
  if (source === 'fbi') return [];
  if (source === 'interpol_red' || source === 'interpol') {
    const res = await getRedNoticeImages(id);
    return (res._embedded?.images || []).map(img => img._links?.self?.href || '').filter(Boolean);
  }
  if (source === 'interpol_yellow') {
    const res = await getYellowNoticeImages(id);
    return (res._embedded?.images || []).map(img => img._links?.self?.href || '').filter(Boolean);
  }
  // UN notices don't have a separate images endpoint
  return [];
}

// ── Mount / teardown ──────────────────────────────────────────

export async function mount(container, params = {}) {
  const { source, id } = params;
  if (!source || !id) {
    container.innerHTML = renderError('Missing source or subject ID');
    return () => {};
  }

  container.innerHTML = renderLoader();

  let biometricTeardown  = null;
  let passportTeardown   = null;

  try {
    const decodedId = decodeURIComponent(id);

    // Load subject first so we know iso2
    const [subject, extraImages] = await Promise.all([
      loadSubject(source, decodedId),
      loadImages(source, decodedId).catch(() => []),
    ]);

    // Determine iso2 / iso3 for country data
    const iso2 = subjectISO2(subject);
    const iso3 = iso2 ? (ISO2_TO_ISO3[iso2.toUpperCase()] || '') : '';

    // Load all country data in parallel
    const [
      countryData,
      countryInfo,
      wbData,
      hapiRisk,
      hapiConflict,
      cpiData,
      fbiCache,
      osData,
      redData,
      yellowData,
      homicideData,
      homicideWorldData,
    ] = await Promise.all([
      iso2 ? getCountryCrimeData(iso2).catch(() => null) : Promise.resolve(null),
      iso2 ? fetchCountryInfo(iso2) : Promise.resolve(null),
      iso3 ? fetchWorldBankSecurity(iso3) : Promise.resolve(null),
      iso3 ? fetchHapiNationalRisk(iso3) : Promise.resolve(null),
      iso3 ? fetchHapiConflictEvents(iso3) : Promise.resolve(null),
      fetchCpiData().catch(() => null),
      fetchFbiWanted().catch(() => null),
      fetchOpenSanctions().catch(() => null),
      iso2 ? getRedNotices({ nationality: iso2, resultPerPage: 1 }).catch(() => ({ total: null })) : Promise.resolve({ total: null }),
      iso2 ? getYellowNotices({ nationality: iso2, resultPerPage: 1 }).catch(() => ({ total: null })) : Promise.resolve({ total: null }),
      iso3 ? fetchWorldBankHomicide(iso3) : Promise.resolve(null),
      fetchWorldBankHomicide('WLD').catch(() => null),
    ]);

    // Build Most Wanted counts
    let fbiCount = null;
    if (iso2 && fbiCache?.items) {
      fbiCount = fbiCache.items.filter(item => {
        const natStr = (item.nationality || '').trim().toLowerCase();
        if (!natStr || natStr === 'unknown') return false;
        if ((item.possible_countries || []).some(c =>
          NATIONALITY_TO_ISO2[c.toLowerCase()] === iso2 || c.toUpperCase() === iso2
        )) return true;
        return NATIONALITY_TO_ISO2[natStr] === iso2;
      }).length;
    }

    const extraData = {
      wbData,
      hapiRisk,
      hapiConflict,
      cpiData,
      homicideData,
      homicideWorldData,
      fbiCount,
      redCount:    redData?.total    ?? null,
      yellowCount: yellowData?.total ?? null,
      osCount:     iso2 ? (osData?.byNationality?.[iso2.toUpperCase()] ?? null) : null,
    };

    container.innerHTML = renderProfile(subject, extraImages, countryData, countryInfo, extraData);

    // Scramble container titles (staggered)
    let _titleIdx = 0;
    container.querySelectorAll('.module__title').forEach(el => {
      const txt = el.textContent;
      const delay = _titleIdx++ * 80;
      setTimeout(() => scramble(el, txt, { duration: 600 }), delay);
    });

    // Scramble subject name
    const nameEl = container.querySelector('#subject-name');
    if (nameEl) scramble(nameEl, subject.name, { duration: 1200 });

    // Reward counter
    if (subject.rewardMax > 0) {
      const rewardEl = container.querySelector('#reward-val');
      if (rewardEl) countUp(rewardEl, subject.rewardMax, { prefix: '$', suffix: '', duration: 2000 });
    }

    // Mount biometric
    const biometricMount = container.querySelector('#biometric-mount');
    if (biometricMount) {
      const allImages  = [...(subject.images || []), ...extraImages];
      const finalImage = allImages[0] || '';
      const cycleImages = allImages.length > 1 ? allImages : ['', '', finalImage];
      biometricTeardown = mountBiometric(biometricMount, cycleImages, finalImage);
    }

    // Mount passport cycling
    const passportImg = container.querySelector('#passport-cycle-img');
    if (passportImg) {
      passportTeardown = mountPassportCycle(passportImg, passportImg.dataset.final);
    }

    // Battle deaths chart
    const bdRaw = (wbData?.battleDeaths || [])
      .map(d => ({ year: parseInt(d.date, 10), value: d.value }))
      .filter(d => !isNaN(d.year))
      .sort((a, b) => a.year - b.year);
    const hasBd = bdRaw.some(d => d.value != null && d.value > 0);
    if (hasBd) {
      const bdEl = container.querySelector('#ctx-battle-deaths-chart');
      if (bdEl) drawLine(bdEl, [{ label: 'BATTLE DEATHS', data: bdRaw.map(d => ({ year: d.year, value: d.value ?? 0 })), color: CHART_CYAN }], { yLabel: 'deaths', curve: 'linear' });
    }

    // Oracle preselect — store iso2 in sessionStorage so Oracle can pre-select it on load
    const oracleBtn = container.querySelector('#ctx-oracle-btn');
    if (oracleBtn && iso2) {
      oracleBtn.addEventListener('click', () => {
        sessionStorage.setItem('oracle-preselect-iso2', iso2);
        window.location.hash = '#/analytics';
      });
    }

    function toggleCollapsibleAnimated(body, expand) {
      if (!body) return;

      const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
      if (prefersReducedMotion) {
        body.classList.toggle('hidden', !expand);
        return;
      }

      body.classList.add('is-animating');
      body.style.overflow = 'hidden';
      body.style.display = 'block';

      if (expand) {
        body.classList.remove('hidden');
        body.style.maxHeight = '0px';
        body.style.opacity = '0';
        body.style.transform = 'translateY(-4px)';
        void body.offsetHeight;
        body.style.transition = 'max-height 220ms ease, opacity 160ms ease, transform 180ms ease';
        body.style.maxHeight = `${body.scrollHeight}px`;
        body.style.opacity = '1';
        body.style.transform = 'translateY(0)';

        const onEnd = () => {
          body.style.transition = '';
          body.style.maxHeight = '';
          body.style.opacity = '';
          body.style.transform = '';
          body.style.overflow = '';
          body.style.display = '';
          body.classList.remove('is-animating');
        };
        body.addEventListener('transitionend', onEnd, { once: true });
        return;
      }

      body.style.maxHeight = `${body.scrollHeight}px`;
      body.style.opacity = '1';
      body.style.transform = 'translateY(0)';
      void body.offsetHeight;
      body.style.transition = 'max-height 220ms ease, opacity 140ms ease, transform 160ms ease';
      body.style.maxHeight = '0px';
      body.style.opacity = '0';
      body.style.transform = 'translateY(-4px)';

      const onEnd = () => {
        body.classList.add('hidden');
        body.style.transition = '';
        body.style.maxHeight = '';
        body.style.opacity = '';
        body.style.transform = '';
        body.style.overflow = '';
        body.style.display = '';
        body.classList.remove('is-animating');
      };
      body.addEventListener('transitionend', onEnd, { once: true });
    }

    // Collapsible sections
    container.querySelectorAll('.collapsible-header').forEach(header => {
      header.addEventListener('click', () => {
        const expanded = header.getAttribute('aria-expanded') === 'true';
        const bodyId   = header.getAttribute('aria-controls');
        const body     = container.querySelector(`#${bodyId}`);
        if (body) toggleCollapsibleAnimated(body, !expanded);
        header.setAttribute('aria-expanded', expanded ? 'false' : 'true');
        const titleSpan = header.querySelector('.oracle-section__title');
        if (titleSpan) {
          titleSpan.textContent = titleSpan.textContent.startsWith('<<')
            ? titleSpan.textContent.replace('<<', '>>')
            : titleSpan.textContent.replace('>>', '<<');
        }
      });
    });

  } catch (err) {
    console.error('[wraith]', err);
    container.innerHTML = renderError(err.message);
  }

  return () => {
    if (biometricTeardown) biometricTeardown();
    if (passportTeardown)  passportTeardown();
  };
}

export const mountWraith = mount;
export default { mount };
