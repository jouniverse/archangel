/**
 * ARCHANGEL — Crime Data Routes
 * Serves pre-processed crime stats JSON from:
 *   src/server/data/crime-stats.json
 *   src/server/data/drug-stats.json   ← drug data lives here (separate file)
 *
 * Routes:
 *   GET /api/data/crime-stats          → full JSON (crime datasets only)
 *   GET /api/data/drug-stats           → full JSON (drug datasets only)
 *   GET /api/data/country/:iso3        → single country slice (all categories)
 *   GET /api/data/categories           → list available categories
 */

import { Router }   from 'express';
import { readFile, writeFile, stat } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const router   = Router();
const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_PATH            = join(__dirname, '../data/crime-stats.json');
const DRUG_DATA_PATH       = join(__dirname, '../data/drug-stats.json');
const TRAFFICKING_DATA_PATH = join(__dirname, '../data/trafficking-stats.json');
const CACHE_DIR = join(__dirname, '../data');
const STALE_MS  = 24 * 60 * 60 * 1000; // 24 hours

let crimeData  = null;
let loadError  = null;

let drugData      = null;
let drugLoadError = null;

let traffickingData      = null;
let traffickingLoadError = null;

async function loadData() {
  if (crimeData) return crimeData;
  if (loadError) throw loadError;
  try {
    const raw   = await readFile(DATA_PATH, 'utf8');
    crimeData   = JSON.parse(raw);
    return crimeData;
  } catch (err) {
    loadError = err;
    throw err;
  }
}

async function loadDrugData() {
  if (drugData) return drugData;
  if (drugLoadError) throw drugLoadError;
  try {
    const raw = await readFile(DRUG_DATA_PATH, 'utf8');
    drugData  = JSON.parse(raw);
    return drugData;
  } catch (err) {
    drugLoadError = err;
    throw err;
  }
}

async function loadTraffickingData() {
  if (traffickingData) return traffickingData;
  if (traffickingLoadError) throw traffickingLoadError;
  try {
    const raw    = await readFile(TRAFFICKING_DATA_PATH, 'utf8');
    traffickingData = JSON.parse(raw);
    return traffickingData;
  } catch (err) {
    traffickingLoadError = err;
    throw err;
  }
}

// GET /api/data/crime-stats
router.get('/crime-stats', async (_req, res) => {
  try {
    const data = await loadData();
    // Cache for 1 hour (data changes rarely)
    res.set('Cache-Control', 'public, max-age=3600');
    res.json(data);
  } catch (err) {
    res.status(503).json({
      error: 'Crime stats data not available. Run: npm run convert-crime-data',
      detail: err.message,
    });
  }
});

// GET /api/data/drug-stats
router.get('/drug-stats', async (_req, res) => {
  try {
    const data = await loadDrugData();
    res.set('Cache-Control', 'public, max-age=3600');
    res.json(data);
  } catch (err) {
    res.status(503).json({
      error: 'Drug stats data not available. Run: npm run convert-drug-data',
      detail: err.message,
    });
  }
});

// GET /api/data/trafficking-stats
router.get('/trafficking-stats', async (_req, res) => {
  try {
    const data = await loadTraffickingData();
    res.set('Cache-Control', 'public, max-age=3600');
    res.json(data);
  } catch (err) {
    res.status(503).json({
      error: 'Trafficking stats data not available. Run: npm run convert-trafficking-data',
      detail: err.message,
    });
  }
});

// GET /api/data/categories
router.get('/categories', async (_req, res) => {
  try {
    const data = await loadData();
    res.json({ categories: Object.keys(data) });
  } catch {
    res.json({ categories: [] });
  }
});

// GET /api/data/country/:iso3
router.get('/country/:iso3', async (req, res) => {
  const iso3 = req.params.iso3.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!iso3 || iso3.length < 2) {
    return res.status(400).json({ error: 'Invalid iso3 code' });
  }

  try {
    const data   = await loadData();
    const result = {};

    for (const [category, records] of Object.entries(data)) {
      if (!Array.isArray(records)) continue;
      const filtered = records.filter(r =>
        (r.iso3 && r.iso3.toUpperCase() === iso3) ||
        (r.iso2 && r.iso2.toUpperCase() === iso3.slice(0, 2))
      );
      if (filtered.length) result[category] = filtered;
    }

    if (!Object.keys(result).length) {
      return res.status(404).json({ error: 'No data found for this country', iso3 });
    }

    res.set('Cache-Control', 'public, max-age=3600');
    res.json({ iso3, data: result });
  } catch (err) {
    res.status(503).json({ error: 'Data not available', detail: err.message });
  }
});

// ── Prefetched data cache ─────────────────────────────────────

async function readCache(filename) {
  try {
    const filePath = join(CACHE_DIR, filename);
    const fileStat = await stat(filePath);
    const raw      = await readFile(filePath, 'utf8');
    const data     = JSON.parse(raw);
    return { data, ageMs: Date.now() - fileStat.mtimeMs };
  } catch {
    return null;
  }
}

// GET /api/data/cache-status
router.get('/cache-status', async (_req, res) => {
  const [fbi, interpol] = await Promise.all([
    readCache('fbi-wanted.json'),
    readCache('interpol-notices.json'),
  ]);
  res.json({
    fbi:      fbi      ? { available: true,  count: fbi.data.total      || 0, ageMs: fbi.ageMs,      stale: fbi.ageMs      > STALE_MS } : { available: false },
    interpol: interpol ? { available: true,  count: interpol.data.total  || 0, ageMs: interpol.ageMs, stale: interpol.ageMs > STALE_MS } : { available: false },
  });
});

// GET /api/data/fbi-wanted — full cached dataset (all pages)
router.get('/fbi-wanted', async (_req, res) => {
  const cached = await readCache('fbi-wanted.json');
  if (!cached) {
    return res.status(503).json({ error: 'FBI cache not available. Run: npm run fetch-fbi' });
  }
  res.set('Cache-Control', 'public, max-age=3600');
  res.json({
    total:   cached.data.total   || cached.data.items?.length || 0,
    fetched: cached.data.fetched,
    stale:   cached.ageMs > STALE_MS,
    items:   cached.data.items   || [],
  });
});

// GET /api/data/interpol-notices[?type=red|yellow|un] — full cached dataset
router.get('/interpol-notices', async (req, res) => {
  const cached = await readCache('interpol-notices.json');
  if (!cached) {
    return res.status(503).json({ error: 'Interpol cache not available. Run: npm run fetch-interpol' });
  }
  const type    = req.query.type ? String(req.query.type).replace(/[^a-z]/g, '') : null;
  let notices   = cached.data.notices || [];
  if (type) notices = notices.filter(n => n.noticeType === type);

  res.set('Cache-Control', 'public, max-age=3600');
  res.json({
    total:   notices.length,
    fetched: cached.data.fetched,
    stale:   cached.ageMs > STALE_MS,
    notices,
  });
});

// ── Fragility map from archangel-countries.csv ───────────────
//   Returns { iso2: 'CONFLICT'|'FRAGILITY', ... } for all countries
//   that have a value in the world-bank-fragility column.
//   Update the CSV and restart the server to cascade changes.
const CSV_PATH = join(__dirname, '../../../static-data/countries/archangel-countries.csv');

function parseCSVLine(line) {
  const fields = [];
  let field = '', inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"')                  { inQuotes = !inQuotes; }
    else if (line[i] === ',' && !inQuotes){ fields.push(field); field = ''; }
    else                                  { field += line[i]; }
  }
  fields.push(field);
  return fields;
}

router.get('/fragility', async (_req, res) => {
  try {
    const raw     = await readFile(CSV_PATH, 'utf8');
    const lines   = raw.split('\n').filter(l => l.trim());
    const headers = parseCSVLine(lines[0]);
    const iso2Idx = headers.indexOf('iso2');
    const fragIdx = headers.indexOf('world-bank-fragility');
    if (iso2Idx === -1 || fragIdx === -1)
      return res.status(500).json({ error: 'CSV column not found' });
    const map = {};
    for (let i = 1; i < lines.length; i++) {
      const fields = parseCSVLine(lines[i]);
      const iso2   = (fields[iso2Idx] || '').trim().toUpperCase();
      const frag   = (fields[fragIdx] || '').trim();
      if (iso2 && frag) map[iso2] = frag;
    }
    res.set('Cache-Control', 'no-cache'); // always reflect latest CSV
    return res.json(map);
  } catch (err) {
    console.error('[data/fragility]', err.message);
    return res.status(500).json({ error: 'Failed to read fragility data' });
  }
});

// ── UNODC region map from archangel-countries.csv ─────────────
//   Returns { iso3: { region, subregion, intermediateRegion } }
router.get('/unodc-regions', async (_req, res) => {
  try {
    const raw     = await readFile(CSV_PATH, 'utf8');
    const lines   = raw.split(/\r?\n/).filter(l => l.trim());
    const headers = parseCSVLine(lines[0]).map(h => h.trim());
    const iso3Idx = headers.indexOf('iso3');
    const regIdx  = headers.indexOf('unodc-region');
    const subIdx  = headers.indexOf('unodc-subregion');
    const intIdx  = headers.indexOf('unodc-intermediate-region');
    if (iso3Idx === -1 || regIdx === -1)
      return res.status(500).json({ error: 'CSV column not found' });
    const map = {};
    for (let i = 1; i < lines.length; i++) {
      const fields = parseCSVLine(lines[i]);
      const iso3   = (fields[iso3Idx] || '').trim().toUpperCase();
      const region = (fields[regIdx]  || '').trim();
      const sub    = subIdx >= 0 ? (fields[subIdx]  || '').trim() : '';
      const inter  = intIdx >= 0 ? (fields[intIdx] || '').trim() : '';
      if (iso3 && region) map[iso3] = { region, subregion: sub, intermediateRegion: inter };
    }
    res.set('Cache-Control', 'public, max-age=3600');
    return res.json(map);
  } catch (err) {
    console.error('[data/unodc-regions]', err.message);
    return res.status(500).json({ error: 'Failed to read UNODC region data' });
  }
});

// ── National drug prevalence from pre-processed JSON ──────────
//   Returns { cannabis: [...], opioids: [...], ... }
const NAT_PREV_PATH = join(__dirname, '../data/drug-prevalence-national.json');
let natPrevData = null;

router.get('/drug-prevalence-national', async (_req, res) => {
  try {
    if (!natPrevData) {
      const raw = await readFile(NAT_PREV_PATH, 'utf8');
      natPrevData = JSON.parse(raw);
    }
    res.set('Cache-Control', 'public, max-age=3600');
    return res.json(natPrevData);
  } catch (err) {
    console.error('[data/drug-prevalence-national]', err.message);
    return res.status(500).json({ error: 'National prevalence data not available' });
  }
});

// ── OpenSanctions — Warrants & Criminal Entities ───────────────
//   Returns { total, byNationality: { ISO2: count }, fetchedAt, date }
//   Run: npm run fetch-opensanctions  to refresh the cache
const OPENSANCTIONS_PATH = join(__dirname, '../data/opensanctions.json');
let openSanctionsData = null;

router.get('/opensanctions', async (_req, res) => {
  try {
    if (!openSanctionsData) {
      const raw = await readFile(OPENSANCTIONS_PATH, 'utf8');
      openSanctionsData = JSON.parse(raw);
    }
    res.set('Cache-Control', 'public, max-age=3600');
    return res.json(openSanctionsData);
  } catch (err) {
    console.error('[data/opensanctions]', err.message);
    return res.status(503).json({
      error: 'OpenSanctions data not available. Run: npm run fetch-opensanctions',
      detail: err.message,
    });
  }
});

// ── Corruption Perceptions Index — Transparency International ──
//   Returns { byIso3: { ISO3: score }, worldAvg, latestYear, fetchedAt }
//   Run: npm run fetch-cpi  to refresh the cache
const CPI_PATH = join(__dirname, '../data/cpi.json');
let cpiData = null;

router.get('/cpi', async (_req, res) => {
  try {
    if (!cpiData) {
      const raw = await readFile(CPI_PATH, 'utf8');
      cpiData = JSON.parse(raw);
    }
    res.set('Cache-Control', 'public, max-age=86400'); // 24 h
    return res.json(cpiData);
  } catch (err) {
    console.error('[data/cpi]', err.message);
    return res.status(503).json({
      error: 'CPI data not available. Run: npm run fetch-cpi',
      detail: err.message,
    });
  }
});

export default router;

// ── Interpol by-nationality cache (48-hour TTL) ───────────────

const ORACLE_ISO2 = [
  'AF','AL','DZ','AO','AG','AR','AM','AU','AT','AZ','BS','BH','BD','BB','BY',
  'BE','BZ','BJ','BT','BO','BA','BW','BR','BN','BG','BF','BI','CV','KH','CM',
  'CA','CF','TD','CL','CN','CO','KM','CG','CR','CI','HR','CU','CY','CZ','KP',
  'CD','DK','DJ','DM','DO','EC','EG','SV','GQ','ER','EE','SZ','ET','FJ','FI',
  'FR','GA','GM','GE','DE','GH','GR','GD','GT','GN','GW','GY','HT','HN','HU',
  'IS','IN','ID','IR','IQ','IE','IL','IT','JM','JP','JO','KZ','KE','KI','KR',
  'KW','KG','LA','LV','LB','LS','LR','LY','LI','LT','LU','MG','MW','MY','MV',
  'ML','MT','MH','MR','MU','MX','FM','MD','MC','MN','ME','MA','MZ','MM','NA',
  'NR','NP','NL','NZ','NI','NE','NG','MK','NO','OM','PK','PW','PA','PG','PY',
  'PE','PH','PL','PT','QA','RO','RU','RW','KN','LC','VC','WS','SM','ST','SA',
  'SN','RS','SC','SL','SG','SK','SI','SB','SO','ZA','SS','ES','LK','SD','SR',
  'SE','CH','SY','TJ','TZ','TH','TL','TG','TO','TT','TN','TR','TM','TV','UG',
  'UA','AE','GB','US','UY','UZ','VU','VE','VN','YE','ZM','ZW',
];

const INTERPOL_NOTICES_BASE = 'https://ws-public.interpol.int/notices/v1';
const NAT_CACHE_FILE        = join(CACHE_DIR, 'interpol-nationality-cache.json');
const NAT_STALE_MS          = 48 * 60 * 60 * 1000; // 48 hours
let   natBuildInProgress    = false;

async function buildInterpolNatCache() {
  if (natBuildInProgress) return;
  natBuildInProgress = true;
  console.log('[interpol-nat] starting cache build for', ORACLE_ISO2.length, 'countries…');
  const rows = [];
  for (const noticeType of ['red', 'yellow']) {
    for (const iso2 of ORACLE_ISO2) {
      const url = `${INTERPOL_NOTICES_BASE}/${noticeType}?nationality=${iso2}&resultPerPage=160`;
      try {
        const res = await fetch(url, {
          headers: { 'Accept': 'application/json', 'User-Agent': 'ArchangelOSINT/1.0' },
          signal: AbortSignal.timeout(20000),
        });
        if (!res.ok) {
          rows.push({ iso2, notice_type: noticeType, total: 0, error: `HTTP ${res.status}` });
        } else {
          const data  = await res.json();
          rows.push({ iso2, notice_type: noticeType, total: data.total || 0, error: null });
        }
      } catch (err) {
        rows.push({ iso2, notice_type: noticeType, total: 0, error: err.message });
      }
      await new Promise(r => setTimeout(r, 300)); // 300 ms polite delay
    }
  }
  const payload = { built: new Date().toISOString(), rows };
  await writeFile(NAT_CACHE_FILE, JSON.stringify(payload, null, 2), 'utf8');
  console.log('[interpol-nat] cache built —', rows.length, 'rows');
  natBuildInProgress = false;
}

// GET /api/data/interpol-nationality
router.get('/interpol-nationality', async (_req, res) => {
  try {
    const fileStat = await stat(NAT_CACHE_FILE).catch(() => null);
    if (!fileStat) {
      if (!natBuildInProgress) buildInterpolNatCache().catch(console.error);
      return res.status(202).json({ built: null, rows: [], building: true });
    }
    const ageMs = Date.now() - fileStat.mtimeMs;
    const raw   = await readFile(NAT_CACHE_FILE, 'utf8');
    const data  = JSON.parse(raw);
    if (ageMs > NAT_STALE_MS && !natBuildInProgress) buildInterpolNatCache().catch(console.error);
    res.set('Cache-Control', 'public, max-age=3600');
    res.json({ ...data, stale: ageMs > NAT_STALE_MS });
  } catch (err) {
    console.error('[interpol-nat]', err.message);
    res.status(500).json({ error: 'Interpol nationality data not available' });
  }
});

// Startup: rebuild nationality cache if missing or stale
(async () => {
  try {
    const fileStat = await stat(NAT_CACHE_FILE).catch(() => null);
    const ageMs    = fileStat ? Date.now() - fileStat.mtimeMs : Infinity;
    if (ageMs > NAT_STALE_MS) {
      console.log('[interpol-nat] cache missing or stale — scheduling rebuild in 8 s');
      setTimeout(() => buildInterpolNatCache().catch(console.error), 8000);
    }
  } catch { /* ignore */ }
})();
