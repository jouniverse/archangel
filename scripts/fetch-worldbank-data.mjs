/**
 * scripts/fetch-worldbank-data.mjs
 * Fetches World Bank data for all Oracle countries and saves to
 * src/server/data/world-bank.json
 *
 * Usage:
 *   node scripts/fetch-worldbank-data.mjs              # skip already-cached entries
 *   node scripts/fetch-worldbank-data.mjs --force      # refresh all entries
 *   node scripts/fetch-worldbank-data.mjs --country=NOR # refresh one country only
 *
 * Cache is stored per-country, so interrupted runs can be safely resumed.
 * The server serves from this cache with a 30-day freshness window;
 * live API is used as fallback when an entry is missing.
 *
 * Country list is read from COUNTRY_LIST in src/client/views/analytics.js
 * (the same 192 countries shown in the Oracle dropdown) plus 'WLD' (world aggregate).
 *
 * Endpoints cached per country:
 *   security      → GCI (Data360), Life & Security Guarantee (Data360),
 *                   military expenditure / arms trade (5 WB indicators), battle deaths time series (WB)
 *   causeOfDeath  → SH.DTH.{INJR,NCOM,COMM}.ZS (WB, most recent value)
 *   homicide      → VC.IHR.PSRC.{P5,MA.P5,FE.P5} (WB, 1996–2026)
 *
 * 'WLD' is stored as the world-aggregate entry (uses WB code '1W').
 */

import { readFile, writeFile } from 'node:fs/promises';
import { existsSync }          from 'node:fs';
import path                    from 'node:path';
import { fileURLToPath }       from 'node:url';

const __dirname    = path.dirname(fileURLToPath(import.meta.url));
const ANALYTICS_JS = path.join(__dirname, '../src/client/views/analytics.js');
const OUT_FILE     = path.join(__dirname, '../src/server/data/world-bank.json');

const CONCURRENCY   = 4;    // parallel requests (be respectful to WB API)
const TIMEOUT_MS    = 20000; // WB API can be slow

const DATA360_BASE  = 'https://data360api.worldbank.org/data360/data';
const WB_BASE       = 'https://api.worldbank.org/v2/countries';

// ── Fetch helpers ─────────────────────────────────────────────

async function fetchWithTimeout(url, ms = TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, {
      headers: { 'Accept': 'application/json' },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchData360(database, indicator, iso3) {
  const url = `${DATA360_BASE}?DATABASE_ID=${encodeURIComponent(database)}`
            + `&INDICATOR=${encodeURIComponent(indicator)}`
            + `&REF_AREA=${encodeURIComponent(iso3.toUpperCase())}`
            + `&LATEST_DATA=true&skip=0&format=json`;
  try {
    const res  = await fetchWithTimeout(url);
    if (!res || !res.ok) return null;
    const data = await res.json();
    const latest = (data.value || []).find(v => v.LATEST_DATA === true);
    if (!latest) return null;
    return { score: parseFloat(latest.OBS_VALUE), year: String(latest.TIME_PERIOD) };
  } catch {
    return null;
  }
}

async function fetchWBIndicators(wbCode, indicators, options = {}) {
  const { mrv, dateRange, perPage } = options;
  const indicatorStr = Array.isArray(indicators) ? indicators.join(';') : indicators;
  let url = `${WB_BASE}/${encodeURIComponent(wbCode.toLowerCase())}/indicators/${indicatorStr}?format=json&source=2`;
  if (mrv)       url += `&mrv=${mrv}`;
  if (dateRange) url += `&date=${encodeURIComponent(dateRange)}`;
  if (perPage)   url += `&per_page=${perPage}`;
  try {
    const res  = await fetchWithTimeout(url);
    if (!res || !res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data) || data.length < 2) return null;
    return data[1] || [];
  } catch {
    return null;
  }
}

// ── Per-endpoint fetchers (return the full response shape) ─────

const MILITARY_INDICATORS = [
  'ms.mil.xpnd.gd.zs', 'ms.mil.xprt.kd', 'ms.mil.mprt.kd',
  'ms.mil.xpnd.zs',    'ms.mil.xpnd.cd',
];

async function fetchSecurity(iso3) {
  const isWorld = iso3.toUpperCase() === 'WLD';
  const wbCode  = isWorld ? '1W' : iso3;
  const [gci, lsg, military, battleDeaths] = await Promise.allSettled([
    isWorld ? Promise.resolve(null) : fetchData360('ITU_GCI',  'ITU_GCI_GCI_OVRL_SCRE',            iso3),
    isWorld ? Promise.resolve(null) : fetchData360('WB_SSGD',  'WB_SSGD_LIFE_SECURITY_GUARANTEE',  iso3),
    fetchWBIndicators(wbCode, MILITARY_INDICATORS, { mrv: 1 }),
    fetchWBIndicators(wbCode, 'vc.btl.deth', { dateRange: '1996:2026' }),
  ]);
  return {
    gci:          gci.status          === 'fulfilled' ? gci.value          : null,
    lsg:          lsg.status          === 'fulfilled' ? lsg.value          : null,
    military:     military.status     === 'fulfilled' ? military.value     : null,
    battleDeaths: battleDeaths.status === 'fulfilled' ? battleDeaths.value : null,
  };
}

async function fetchCauseOfDeath(iso3) {
  const wbCode = iso3.toUpperCase() === 'WLD' ? '1W' : iso3;
  const data = await fetchWBIndicators(
    wbCode, ['sh.dth.injr.zs', 'sh.dth.ncom.zs', 'sh.dth.comm.zs'], { mrv: 1 }
  );
  return { data: data || [] };
}

async function fetchHomicide(iso3) {
  const wbCode = iso3.toUpperCase() === 'WLD' ? '1W' : iso3;
  const data = await fetchWBIndicators(
    wbCode, ['VC.IHR.PSRC.P5', 'VC.IHR.PSRC.MA.P5', 'VC.IHR.PSRC.FE.P5'],
    { dateRange: '1996:2026', perPage: 100 }
  );
  return { data: data || [] };
}

// ── Country list ─────────────────────────────────────────────
// Read the 192 iso3 codes from COUNTRY_LIST in analytics.js so the fetch
// script stays in sync with what the Oracle dropdown actually shows.

async function readCountries() {
  const src = await readFile(ANALYTICS_JS, 'utf8');
  const m   = src.match(/const COUNTRY_LIST = \[([\s\S]*?)\];/);
  if (!m) throw new Error('COUNTRY_LIST not found in src/client/views/analytics.js');
  const codes = [];
  const re    = /\['([A-Z]{3})'/g;
  let match;
  while ((match = re.exec(m[1])) !== null) codes.push(match[1]);
  if (codes.length === 0) throw new Error('No ISO3 codes found in COUNTRY_LIST');
  return codes;
}

// ── Batch processor ───────────────────────────────────────────

async function processBatch(items, fn, concurrency) {
  for (let i = 0; i < items.length; i += concurrency) {
    await Promise.all(items.slice(i, i + concurrency).map(fn));
  }
}

// ── Main ──────────────────────────────────────────────────────

async function run() {
  const force      = process.argv.includes('--force');
  const singleArg  = process.argv.find(a => a.startsWith('--country='));
  const singleCode = singleArg ? singleArg.split('=')[1].toUpperCase() : null;

  // Load existing cache (so incremental runs preserve already-fetched data)
  let cache = { _meta: { refreshedAt: null, count: 0 }, data: {} };
  if (existsSync(OUT_FILE)) {
    try {
      cache = JSON.parse(await readFile(OUT_FILE, 'utf8'));
    } catch {
      console.warn('[worldbank] Could not parse existing cache — starting fresh.');
    }
  }

  // Build work list
  const countryCodes = await readCountries();
  const allCodes = singleCode ? [singleCode] : ['WLD', ...countryCodes];
  const total    = allCodes.length;

  let fetched = 0, skipped = 0, failed = 0;
  let lastSave = Date.now();

  async function saveCache() {
    cache._meta.refreshedAt = new Date().toISOString();
    cache._meta.count = Object.keys(cache.data).length;
    await writeFile(OUT_FILE, JSON.stringify(cache));
  }

  async function processOne(iso3) {
    const key = iso3.toUpperCase();

    // Skip if already cached (unless forcing or targeting a single country)
    if (!force && !singleCode && key in cache.data) {
      skipped++;
      return;
    }

    try {
      const [security, causeOfDeath, homicide] = await Promise.allSettled([
        fetchSecurity(iso3),
        fetchCauseOfDeath(iso3),
        fetchHomicide(iso3),
      ]);

      cache.data[key] = {
        security:     security.status     === 'fulfilled' ? security.value     : null,
        causeOfDeath: causeOfDeath.status === 'fulfilled' ? causeOfDeath.value : null,
        homicide:     homicide.status     === 'fulfilled' ? homicide.value     : null,
      };
      fetched++;
      const done = fetched + skipped;
      process.stdout.write(`  [${done}/${total}] ${key}\n`);
    } catch (err) {
      failed++;
      process.stderr.write(`  [FAIL] ${key}: ${err.message}\n`);
    }

    // Periodic save so progress isn't lost if interrupted
    if (Date.now() - lastSave > 8000) {
      await saveCache();
      lastSave = Date.now();
    }
  }

  console.log(`[worldbank] Fetching data for ${total} entries (concurrency=${CONCURRENCY})…`);
  if (!force && !singleCode)
    console.log('[worldbank] Already-cached entries will be skipped. Use --force to refresh all.');

  await processBatch(allCodes, processOne, CONCURRENCY);
  await saveCache();

  console.log(`[worldbank] Done — fetched=${fetched}, skipped=${skipped}, failed=${failed}`);
  console.log(`[worldbank] Cache has ${Object.keys(cache.data).length} entries → ${OUT_FILE}`);
}

run().catch(err => { console.error(err); process.exit(1); });
