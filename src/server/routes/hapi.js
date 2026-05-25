/**
 * ARCHANGEL — HDX HAPI proxy route
 * Proxies requests to hapi.humdata.org to avoid CORS issues.
 *
 * GET /api/hapi/national-risk/:iso3
 *   → returns the latest national risk entry for the country.
 *
 * GET /api/hapi/conflict-events/:iso3
 *   → walks backwards month-by-month (up to 18 months) and returns
 *     the most recent month that has data, plus a _period metadata key.
 */

import { Router } from 'express';

const router = Router();

const APP_ID = 'YXJjaGFuZ2VsOmpvdW5pLmRldkBnbWFpbC5jb20=';
const BASE   = 'https://hapi.humdata.org/api/v2/coordination-context';

function validIso3(code) {
  return /^[A-Z]{3}$/.test(code);
}

function fmtMonth(year, month /* 1-indexed */) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

// ── National risk for a country ───────────────────────────────
router.get('/national-risk/:iso3', async (req, res) => {
  const iso3 = req.params.iso3.toUpperCase();
  if (!validIso3(iso3)) return res.status(400).json({ error: 'Invalid ISO3 code' });

  // Set end_date well into the future to always get the latest available period
  const endDate = fmtMonth(new Date().getFullYear() + 2, 1);

  try {
    const url = `${BASE}/national-risk?app_identifier=${APP_ID}&location_code=${iso3}&end_date=${endDate}&output_format=json&limit=1&offset=0`;
    const upstream = await fetch(url, {
      headers: { 'Accept': 'application/json' },
      signal: AbortSignal.timeout(10000),
    });

    if (!upstream.ok) return res.status(upstream.status).json({ error: 'HAPI national-risk error' });

    const data = await upstream.json();
    res.set('Cache-Control', 'public, max-age=86400'); // 24h — data updates annually
    return res.json(data);
  } catch (err) {
    console.error('[hapi/national-risk]', err.message);
    return res.status(502).json({ error: 'Failed to fetch national risk data' });
  }
});

// ── Conflict events — walks backwards month by month ──────────
router.get('/conflict-events/:iso3', async (req, res) => {
  const iso3 = req.params.iso3.toUpperCase();
  if (!validIso3(iso3)) return res.status(400).json({ error: 'Invalid ISO3 code' });

  const now       = new Date();
  const MAX_MONTHS = 18;

  for (let i = 1; i <= MAX_MONTHS; i++) {
    // d = first day of the month we're trying (i months before current)
    const d   = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const mon = d.getMonth() + 1; // 1-indexed

    const startDate = fmtMonth(d.getFullYear(), mon);
    const endDate   = mon === 12
      ? fmtMonth(d.getFullYear() + 1, 1)
      : fmtMonth(d.getFullYear(), mon + 1);

    try {
      const url = `${BASE}/conflict-events?app_identifier=${APP_ID}&start_date=${startDate}&end_date=${endDate}&location_code=${iso3}&output_format=json&limit=10000&offset=0`;
      const upstream = await fetch(url, {
        headers: { 'Accept': 'application/json' },
        signal: AbortSignal.timeout(10000),
      });

      if (!upstream.ok) continue;

      const data = await upstream.json();
      if (data.data && data.data.length > 0) {
        res.set('Cache-Control', 'public, max-age=3600'); // 1h
        return res.json({ ...data, _period: { startDate, endDate } });
      }
    } catch (_) {
      continue;
    }
  }

  // No data found within the search window
  return res.json({ data: [], _period: null });
});

// ── Global national risk averages (for world/default view) ───
router.get('/national-risk-global', async (req, res) => {
  const endDate = fmtMonth(new Date().getFullYear() + 2, 1);
  try {
    const url = `${BASE}/national-risk?app_identifier=${APP_ID}&end_date=${endDate}&output_format=json&limit=1000&offset=0`;
    const upstream = await fetch(url, {
      headers: { 'Accept': 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    if (!upstream.ok) return res.status(upstream.status).json({ error: 'HAPI error' });
    const json = await upstream.json();
    const items = json.data || [];
    const avg = key => {
      const vals = items.map(d => d[key]).filter(v => v != null);
      return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    };
    res.set('Cache-Control', 'public, max-age=86400');
    return res.json({
      data: [{
        _global:                     true,
        count:                       items.length,
        overall_risk:                avg('overall_risk'),
        hazard_exposure_risk:        avg('hazard_exposure_risk'),
        vulnerability_risk:          avg('vulnerability_risk'),
        coping_capacity_risk:        avg('coping_capacity_risk'),
        meta_missing_indicators_pct: avg('meta_missing_indicators_pct'),
        meta_avg_recentness_years:   avg('meta_avg_recentness_years'),
      }],
    });
  } catch (err) {
    console.error('[hapi/national-risk-global]', err.message);
    return res.status(502).json({ error: 'Failed to fetch global risk data' });
  }
});

export default router;
