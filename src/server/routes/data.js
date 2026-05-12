/**
 * ARCHANGEL — Crime Data Routes
 * Serves pre-processed crime stats JSON from:
 *   src/server/data/crime-stats.json
 *
 * Routes:
 *   GET /api/data/crime-stats          → full JSON
 *   GET /api/data/country/:iso3        → single country slice (all categories)
 *   GET /api/data/categories           → list available categories
 */

import { Router }   from 'express';
import { readFile } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const router   = Router();
const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_PATH = join(__dirname, '../data/crime-stats.json');

let crimeData  = null;
let loadError  = null;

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

// GET /api/data/crime-stats
router.get('/crime-stats', async (_req, res) => {
  try {
    const data = await loadData();
    // Cache for 1 hour (data changes rarely)
    res.set('Cache-Control', 'public, max-age=3600');
    res.json(data);
  } catch (err) {
    res.status(503).json({
      error: 'Crime stats data not available. Run: npm run convert-data',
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

export default router;
