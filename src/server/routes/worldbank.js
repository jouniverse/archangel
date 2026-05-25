/**
 * ARCHANGEL — World Bank proxy routes
 * Proxies requests to the World Bank APIs to avoid CORS issues.
 *
 * GET /api/worldbank/security/:iso3
 *   → returns GCI score, Life & Security Guarantee score,
 *     military spending (5 indicators), and battle deaths time series.
 */

import { Router }                      from 'express';
import { readFile }                    from 'node:fs/promises';
import { existsSync }                  from 'node:fs';
import { join, dirname }               from 'node:path';
import { fileURLToPath }               from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);

const router = Router();

const CACHE_FILE      = join(__dirname, '../data/world-bank.json');
const CACHE_MAX_AGE   = 30 * 24 * 60 * 60 * 1000; // 30 days

// Lazy-loaded in-memory cache (populated on first request)
let _cache       = undefined; // undefined = not yet attempted; null = file absent/invalid
let _cacheLoaded = false;

async function _loadCache() {
  if (_cacheLoaded) return _cache;
  _cacheLoaded = true;
  try {
    if (!existsSync(CACHE_FILE)) return (_cache = null);
    const raw  = await readFile(CACHE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    // Treat as stale if older than CACHE_MAX_AGE — fall through to live API
    const age = Date.now() - new Date(parsed?._meta?.refreshedAt ?? 0).getTime();
    if (age > CACHE_MAX_AGE) {
      console.warn('[worldbank] Cache is older than 30 days — serving stale data, live API used as fallback');
    }
    _cache = parsed;
  } catch (err) {
    console.error('[worldbank] Failed to load world-bank.json:', err.message);
    _cache = null;
  }
  return _cache;
}

// Returns the cached endpoint value (an object/array), or undefined if not cached.
// null means the fetch script tried but the API had no data — still a valid cached result.
function _getCached(cache, key, type) {
  const entry = cache?.data?.[key.toUpperCase()];
  if (!entry) return undefined; // country not in cache
  if (!(type in entry)) return undefined; // endpoint not stored
  return entry[type];
}

const DATA360_BASE = 'https://data360api.worldbank.org/data360/data';
const WB_BASE      = 'https://api.worldbank.org/v2/countries';

function validIso3(code) {
  // Accept ISO-3 alpha codes plus 'WLD' world aggregate
  return /^[A-Za-z]{3}$/.test(code) || /^[A-Za-z0-9]{2,4}$/.test(code);
}

// Fetch with a manual AbortController so the timer is always cleared,
// avoiding dangling AbortSignal.timeout() timers that can cause unhandled rejections.
async function fetchWithTimeout(url, ms = 10000) {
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
  const url = `${DATA360_BASE}?DATABASE_ID=${encodeURIComponent(database)}&INDICATOR=${encodeURIComponent(indicator)}&REF_AREA=${encodeURIComponent(iso3.toUpperCase())}&LATEST_DATA=true&skip=0&format=json`;
  const res = await fetchWithTimeout(url);
  if (!res || !res.ok) return null;
  const data = await res.json();
  const latest = (data.value || []).find(v => v.LATEST_DATA === true);
  if (!latest) return null;
  return {
    score: parseFloat(latest.OBS_VALUE),
    year:  String(latest.TIME_PERIOD),
  };
}

async function fetchWBIndicators(iso3, indicators, options = {}) {
  const { mrv, dateRange, perPage } = options;
  const indicatorStr = Array.isArray(indicators) ? indicators.join(';') : indicators;
  let url = `${WB_BASE}/${encodeURIComponent(iso3.toLowerCase())}/indicators/${indicatorStr}?format=json&source=2`;
  if (mrv)       url += `&mrv=${mrv}`;
  if (dateRange) url += `&date=${encodeURIComponent(dateRange)}`;
  if (perPage)   url += `&per_page=${perPage}`;
  const res = await fetchWithTimeout(url);
  if (!res || !res.ok) return null;
  const data = await res.json();
  // WB Indicators response is [metadata, data[]]
  if (!Array.isArray(data) || data.length < 2) return null;
  return data[1] || [];
}

// ── Combined security data endpoint ────────────────────────────
router.get('/security/:iso3', async (req, res) => {
  const iso3 = req.params.iso3;
  if (!validIso3(iso3)) return res.status(400).json({ error: 'Invalid ISO3 code' });
  try {
    // Check cache first
    const cache  = await _loadCache();
    const cached = _getCached(cache, iso3, 'security');
    if (cached !== undefined) {
      res.set('Cache-Control', 'public, max-age=86400');
      return res.json(cached ?? { gci: null, lsg: null, military: null, battleDeaths: null });
    }

    // 'WLD' is the world aggregate — use '1W' for WB Indicators API, skip Data360
    const isWorld = iso3.toUpperCase() === 'WLD';
    const wbCode  = isWorld ? '1W' : iso3;

    const MILITARY_INDICATORS = [
      'ms.mil.xpnd.gd.zs',
      'ms.mil.xprt.kd',
      'ms.mil.mprt.kd',
      'ms.mil.xpnd.zs',
      'ms.mil.xpnd.cd',
    ];

    const [gci, lsg, military, battleDeaths] = await Promise.allSettled([
      isWorld ? Promise.resolve(null) : fetchData360('ITU_GCI', 'ITU_GCI_GCI_OVRL_SCRE', iso3),
      isWorld ? Promise.resolve(null) : fetchData360('WB_SSGD', 'WB_SSGD_LIFE_SECURITY_GUARANTEE', iso3),
      fetchWBIndicators(wbCode, MILITARY_INDICATORS, { mrv: 1 }),
      fetchWBIndicators(wbCode, 'vc.btl.deth', { dateRange: '1996:2026' }),
    ]);

    res.set('Cache-Control', 'public, max-age=86400');
    return res.json({
      gci:          gci.status          === 'fulfilled' ? gci.value          : null,
      lsg:          lsg.status          === 'fulfilled' ? lsg.value          : null,
      military:     military.status     === 'fulfilled' ? military.value     : null,
      battleDeaths: battleDeaths.status === 'fulfilled' ? battleDeaths.value : null,
    });
  } catch (err) {
    console.error('[worldbank/security] error:', err.message);
    return res.status(503).json({ error: 'World Bank unavailable', gci: null, lsg: null, military: null, battleDeaths: null });
  }
});

// ── Cause of death indicators ─────────────────────────────────
// GET /api/worldbank/cause-of-death/:iso3
//   SH.DTH.INJR.ZS  Injury
//   SH.DTH.NCOM.ZS  Non-communicable diseases
//   SH.DTH.COMM.ZS  Communicable, maternal, prenatal, nutrition
router.get('/cause-of-death/:iso3', async (req, res) => {
  const iso3 = req.params.iso3;
  if (!validIso3(iso3)) return res.status(400).json({ error: 'Invalid ISO3 code' });
  try {
    const cache  = await _loadCache();
    const cached = _getCached(cache, iso3, 'causeOfDeath');
    if (cached !== undefined) {
      res.set('Cache-Control', 'public, max-age=86400');
      return res.json(cached ?? { data: [] });
    }
    const wbCode = iso3.toUpperCase() === 'WLD' ? '1W' : iso3;
    const COD_INDICATORS = ['sh.dth.injr.zs', 'sh.dth.ncom.zs', 'sh.dth.comm.zs'];
    const data = await fetchWBIndicators(wbCode, COD_INDICATORS, { mrv: 1 });
    res.set('Cache-Control', 'public, max-age=86400');
    return res.json({ data: data || [] });
  } catch (err) {
    console.error('[worldbank/cause-of-death] error:', err.message);
    return res.status(503).json({ data: [] });
  }
});

// ── Intentional homicide indicators ──────────────────────────
// GET /api/worldbank/homicide/:iso3
//   VC.IHR.PSRC.P5     Total intentional homicide rate per 100k
//   VC.IHR.PSRC.MA.P5  Male intentional homicide rate per 100k
//   VC.IHR.PSRC.FE.P5  Female intentional homicide rate per 100k
router.get('/homicide/:iso3', async (req, res) => {
  const iso3 = req.params.iso3;
  if (!validIso3(iso3)) return res.status(400).json({ error: 'Invalid ISO3 code' });
  try {
    const cache  = await _loadCache();
    const cached = _getCached(cache, iso3, 'homicide');
    if (cached !== undefined) {
      res.set('Cache-Control', 'public, max-age=86400');
      return res.json(cached ?? { data: [] });
    }
    const wbCode = iso3.toUpperCase() === 'WLD' ? '1W' : iso3;
    const HOM_INDICATORS = ['VC.IHR.PSRC.P5', 'VC.IHR.PSRC.MA.P5', 'VC.IHR.PSRC.FE.P5'];
    const data = await fetchWBIndicators(wbCode, HOM_INDICATORS, { dateRange: '1996:2026', perPage: 100 });
    res.set('Cache-Control', 'public, max-age=86400');
    return res.json({ data: data || [] });
  } catch (err) {
    console.error('[worldbank/homicide] error:', err.message);
    return res.status(503).json({ data: [] });
  }
});

export default router;
