/**
 * ARCHANGEL — Interpol API Proxy Routes
 * Proxies requests to https://ws-public.interpol.int
 *
 * Routes:
 *   GET /api/interpol/red                       → /notices/v1/red
 *   GET /api/interpol/red/:id                   → /notices/v1/red/:id
 *   GET /api/interpol/red/:id/images            → /notices/v1/red/:id/images
 *   GET /api/interpol/yellow                    → /notices/v1/yellow
 *   GET /api/interpol/yellow/:id                → /notices/v1/yellow/:id
 *   GET /api/interpol/yellow/:id/images         → /notices/v1/yellow/:id/images
 *   GET /api/interpol/un                        → /notices/v1/un
 *   GET /api/interpol/un/:type/:id              → /notices/v1/un/:type/:id  (type = persons|entities)
 *   GET /api/interpol/un/:type/:id/images       → /notices/v1/un/:type/:id/images
 */

import { Router } from 'express';

const router        = Router();
const INTERPOL_BASE = 'https://ws-public.interpol.int';

// Allowed params per notice type
const LIST_PARAMS = new Set([
  'forename', 'name', 'nationality', 'ageMin', 'ageMax', 'sexId',
  'arrestWarrantCountryId', 'freeText', 'page', 'resultPerPage',
]);
const UN_LIST_PARAMS = new Set([
  'name', 'unReference', 'unResolution', 'page', 'resultPerPage',
]);

function buildQuery(rawQuery, allowedSet) {
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(rawQuery)) {
    if (allowedSet.has(key) && val !== undefined && val !== '') {
      params.set(key, val);
    }
  }
  return params.toString();
}

async function proxyFetch(res, url) {
  try {
    const upstream = await fetch(url, {
      headers: {
        'Accept':     'application/json',
        'User-Agent': 'ArchangelOSINT/1.0',
      },
      signal: AbortSignal.timeout(15000),
    });

    const contentType = upstream.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      const text = await upstream.text();
      console.error('[interpol proxy] unexpected content-type:', contentType, text.slice(0, 200));
      return res.status(502).json({ error: 'Upstream returned non-JSON response' });
    }

    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch (err) {
    console.error('[interpol proxy] fetch error:', err.message);
    res.status(502).json({ error: 'Interpol API unreachable', detail: err.message });
  }
}

// ── Red Notices ───────────────────────────────────────────────

router.get('/red', async (req, res) => {
  const qs  = buildQuery(req.query, LIST_PARAMS);
  const url = `${INTERPOL_BASE}/notices/v1/red${qs ? '?' + qs : ''}`;
  await proxyFetch(res, url);
});

router.get('/red/:id/images', async (req, res) => {
  // Notice IDs from Interpol contain '/' encoded as %2F — decode and re-encode
  const id  = req.params.id.replace(/%2F/gi, '/');
  const enc = id.split('/').map(encodeURIComponent).join('%2F');
  await proxyFetch(res, `${INTERPOL_BASE}/notices/v1/red/${enc}/images`);
});

router.get('/red/:id', async (req, res) => {
  const id  = req.params.id.replace(/%2F/gi, '/');
  const enc = id.split('/').map(encodeURIComponent).join('%2F');
  await proxyFetch(res, `${INTERPOL_BASE}/notices/v1/red/${enc}`);
});

// ── Yellow Notices ────────────────────────────────────────────

router.get('/yellow', async (req, res) => {
  const qs  = buildQuery(req.query, LIST_PARAMS);
  const url = `${INTERPOL_BASE}/notices/v1/yellow${qs ? '?' + qs : ''}`;
  await proxyFetch(res, url);
});

router.get('/yellow/:id/images', async (req, res) => {
  const id  = req.params.id.replace(/%2F/gi, '/');
  const enc = id.split('/').map(encodeURIComponent).join('%2F');
  await proxyFetch(res, `${INTERPOL_BASE}/notices/v1/yellow/${enc}/images`);
});

router.get('/yellow/:id', async (req, res) => {
  const id  = req.params.id.replace(/%2F/gi, '/');
  const enc = id.split('/').map(encodeURIComponent).join('%2F');
  await proxyFetch(res, `${INTERPOL_BASE}/notices/v1/yellow/${enc}`);
});

// ── UN Notices ────────────────────────────────────────────────

router.get('/un', async (req, res) => {
  const qs  = buildQuery(req.query, UN_LIST_PARAMS);
  const url = `${INTERPOL_BASE}/notices/v1/un${qs ? '?' + qs : ''}`;
  await proxyFetch(res, url);
});

router.get('/un/:type/:id/images', async (req, res) => {
  const type = ['persons', 'entities'].includes(req.params.type) ? req.params.type : 'persons';
  const id   = req.params.id.replace(/%2F/gi, '/');
  const enc  = id.split('/').map(encodeURIComponent).join('%2F');
  await proxyFetch(res, `${INTERPOL_BASE}/notices/v1/un/${type}/${enc}/images`);
});

router.get('/un/:type/:id', async (req, res) => {
  const type = ['persons', 'entities'].includes(req.params.type) ? req.params.type : 'persons';
  const id   = req.params.id.replace(/%2F/gi, '/');
  const enc  = id.split('/').map(encodeURIComponent).join('%2F');
  await proxyFetch(res, `${INTERPOL_BASE}/notices/v1/un/${type}/${enc}`);
});

export default router;
