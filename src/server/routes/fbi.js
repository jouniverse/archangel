/**
 * ARCHANGEL — FBI API Proxy Routes
 * Proxies requests to https://api.fbi.gov
 *
 * Routes:
 *   GET /api/fbi/wanted          → /@wanted
 *   GET /api/fbi/wanted/:id      → /@wanted-person/:id
 *   GET /api/fbi/artcrimes       → /@artcrimes
 *   GET /api/fbi/artcrimes/:id   → /@artcrimes/:id
 */

import { Router } from 'express';

const router  = Router();
const FBI_BASE = 'https://api.fbi.gov';

// Allowed query params for /@wanted (whitelist to prevent injection)
const WANTED_PARAMS = new Set([
  'title', 'field_offices', 'person_classification', 'poster_classification',
  'status', 'possible_countries', 'possible_states', 'sex', 'race', 'build',
  'eyes', 'hair', 'height_min', 'height_max', 'weight_min', 'weight_max',
  'age_min', 'age_max', 'reward_min', 'reward_max', 'page', 'pageSize',
  'sort_on', 'sort_order',
]);

const ART_PARAMS = new Set([
  'title', 'crimeCategory', 'maker', 'materials', 'measurements',
  'period', 'additionalData', 'idInAgency', 'referenceNumber',
  'page', 'pageSize', 'sort_on', 'sort_order',
]);

async function proxyFetch(res, url) {
  try {
    const upstream = await fetch(url, {
      headers: { 'Accept': 'application/json', 'User-Agent': 'ArchangelOSINT/1.0' },
      signal: AbortSignal.timeout(15000),
    });

    const contentType = upstream.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      const text = await upstream.text();
      console.error('[fbi proxy] unexpected content-type:', contentType, text.slice(0, 200));
      return res.status(502).json({ error: 'Upstream returned non-JSON response' });
    }

    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch (err) {
    console.error('[fbi proxy] fetch error:', err.message);
    res.status(502).json({ error: 'FBI API unreachable', detail: err.message });
  }
}

function buildQuery(rawQuery, allowedSet) {
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(rawQuery)) {
    if (allowedSet.has(key) && val) {
      params.set(key, val);
    }
  }
  return params.toString();
}

// GET /api/fbi/wanted
router.get('/wanted', async (req, res) => {
  const qs  = buildQuery(req.query, WANTED_PARAMS);
  const url = `${FBI_BASE}/@wanted${qs ? '?' + qs : ''}`;
  await proxyFetch(res, url);
});

// GET /api/fbi/wanted/:id
router.get('/wanted/:id', async (req, res) => {
  const id = encodeURIComponent(req.params.id);
  await proxyFetch(res, `${FBI_BASE}/@wanted-person/${id}`);
});

// GET /api/fbi/artcrimes
router.get('/artcrimes', async (req, res) => {
  const qs  = buildQuery(req.query, ART_PARAMS);
  const url = `${FBI_BASE}/@artcrimes${qs ? '?' + qs : ''}`;
  await proxyFetch(res, url);
});

// GET /api/fbi/artcrimes/:id
router.get('/artcrimes/:id', async (req, res) => {
  const id = encodeURIComponent(req.params.id);
  await proxyFetch(res, `${FBI_BASE}/@artcrimes/${id}`);
});

export default router;
