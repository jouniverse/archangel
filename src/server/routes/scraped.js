/**
 * ARCHANGEL — Scraped Subjects API Route
 *
 * Serves Europol + US Secret Service subjects from the pre-built cache file.
 * Returns empty arrays gracefully if the cache hasn't been built yet —
 * the feature silently degrades without affecting other sources.
 *
 * Routes:
 *   GET /api/scraped                 — all subjects
 *   GET /api/scraped?source=europol  — filter by source
 *   GET /api/scraped/:source/:id     — single subject for dossier
 *
 * Build the cache first:
 *   npm run fetch-scraped
 */

import { Router }        from 'express';
import { readFile }      from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname  = dirname(fileURLToPath(import.meta.url));
const CACHE_PATH = join(__dirname, '../data/scraped-subjects.json');

const ALLOWED_SOURCES = new Set(['europol', 'secret_service']);

// Module-level in-memory cache
let _store        = null;
let _loadPromise  = null;

async function loadStore() {
  if (_store) return _store;
  if (_loadPromise) return _loadPromise;

  _loadPromise = (async () => {
    try {
      const raw  = await readFile(CACHE_PATH, 'utf8');
      _store     = JSON.parse(raw);
      console.log(`[scraped] Loaded ${_store.subjects?.length ?? 0} subjects from cache`);
      return _store;
    } catch {
      // Cache not built yet — silent empty response
      return null;
    }
  })();

  return _loadPromise;
}

const router = Router();

// ── GET /api/scraped ─────────────────────────────────────────
router.get('/', async (req, res) => {
  const store = await loadStore();

  // No cache yet — return empty response (not an error)
  if (!store) {
    return res.json({ total: 0, subjects: [], meta: null });
  }

  let subjects = store.subjects || [];

  // Optional ?source= filter
  const rawSource = req.query.source ? String(req.query.source) : null;
  if (rawSource) {
    // Sanitise: only allow known source keys
    const source = rawSource.replace(/[^a-z_]/g, '');
    if (!ALLOWED_SOURCES.has(source)) {
      return res.status(400).json({ error: 'Invalid source value' });
    }
    subjects = subjects.filter(s => s.source === source);
  }

  res.set('Cache-Control', 'public, max-age=3600');
  res.json({ total: subjects.length, subjects, meta: store.meta || null });
});

// ── GET /api/scraped/:source/:id ─────────────────────────────
router.get('/:source/:id', async (req, res) => {
  // Sanitise source
  const source = req.params.source.replace(/[^a-z_]/g, '');
  if (!ALLOWED_SOURCES.has(source)) {
    return res.status(400).json({ error: 'Invalid source' });
  }

  // Decode and sanitise id (OpenSanctions IDs look like "NK-1a2b3c4d...")
  let id;
  try {
    id = decodeURIComponent(req.params.id);
  } catch {
    return res.status(400).json({ error: 'Invalid subject id encoding' });
  }
  // Strip any characters that could be path-traversal attempts
  if (id.includes('/') || id.includes('..') || id.length > 256) {
    return res.status(400).json({ error: 'Invalid subject id' });
  }

  const store = await loadStore();
  if (!store) {
    return res.status(404).json({ error: 'Subject not found — cache not available' });
  }

  const subject = (store.subjects || []).find(
    s => s.source === source && s.id === id,
  );
  if (!subject) {
    return res.status(404).json({ error: 'Subject not found' });
  }

  res.set('Cache-Control', 'public, max-age=3600');
  res.json(subject);
});

export default router;
