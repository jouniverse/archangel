/**
 * ARCHANGEL — Express Backend
 * Serves as:
 *   1. API proxy for FBI and Interpol (CORS bypass)
 *   2. Static crime data JSON endpoint
 * Port: 3001
 */

import express   from 'express';
import cors      from 'cors';
import helmet    from 'helmet';
import compress  from 'compression';
import dotenv    from 'dotenv';
import { fileURLToPath } from 'url';
import { join, dirname } from 'path';

import fbirouter      from './routes/fbi.js';
import interpolrouter from './routes/interpol.js';
import datarouter     from './routes/data.js';
import countriesrouter from './routes/countries.js';
import hapirouter      from './routes/hapi.js';
import wbrouter        from './routes/worldbank.js';
import scrapedrouter   from './routes/scraped.js';

dotenv.config({ path: join(dirname(fileURLToPath(import.meta.url)), '../../.env') });

const app  = express();
const PORT = process.env.PORT || 3001;

// ── Security & middleware ─────────────────────────────────────
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

app.use(cors({
  origin: process.env.NODE_ENV === 'production'
    ? process.env.CLIENT_ORIGIN || 'http://localhost:5173'
    : true,
  methods: ['GET'],
}));

app.use(compress());
app.use(express.json());

// ── Routes ────────────────────────────────────────────────────
app.use('/api/fbi',       fbirouter);
app.use('/api/interpol',  interpolrouter);
app.use('/api/data',      datarouter);
app.use('/api/countries', countriesrouter);
app.use('/api/hapi',      hapirouter);
app.use('/api/worldbank', wbrouter);
app.use('/api/scraped',   scrapedrouter);

// ── Health check ──────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', ts: new Date().toISOString() });
});

// ── 404 ───────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// ── Error handler ────────────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error('[server]', err.message);
  res.status(500).json({ error: 'Internal server error' });
});

// ── Start ────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`[archangel] server listening on http://localhost:${PORT}`);
});
