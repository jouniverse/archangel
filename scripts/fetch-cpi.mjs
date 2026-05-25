/**
 * scripts/fetch-cpi.mjs
 * Fetches the Corruption Perceptions Index (CPI) from Our World in Data
 * and saves a compact JSON cache to src/server/data/cpi.json.
 *
 * Source: https://ourworldindata.org/grapher/ti-corruption-perception-index
 * CSV URL: https://ourworldindata.org/grapher/ti-corruption-perception-index.csv?v=1&csvType=full&useColumnShortNames=false
 *
 * Usage:
 *   node scripts/fetch-cpi.mjs          # skip if fresh (< 30 days)
 *   node scripts/fetch-cpi.mjs --force  # always refresh
 *
 * Cache schema:
 *   { byIso3: { "AFG": 17, ... }, worldAvg: 43.2, latestYear: 2024, fetchedAt }
 *
 * CPI scale: 0 (highly corrupt) to 100 (very clean)
 */

import { writeFile, readFile } from 'node:fs/promises';
import { existsSync }          from 'node:fs';
import path                    from 'node:path';
import { fileURLToPath }       from 'node:url';
import { parse }               from 'csv-parse/sync';

const __dirname  = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE   = path.join(__dirname, '../src/server/data/cpi.json');
const STALE_DAYS = 30;
const CSV_URL    = 'https://ourworldindata.org/grapher/ti-corruption-perception-index.csv'
                 + '?v=1&csvType=full&useColumnShortNames=false';

async function isStale() {
  if (!existsSync(OUT_FILE)) return true;
  try {
    const raw  = await readFile(OUT_FILE, 'utf8');
    const data = JSON.parse(raw);
    if (!data.fetchedAt) return true;
    const age = Date.now() - new Date(data.fetchedAt).getTime();
    return age > STALE_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return true;
  }
}

async function run() {
  const force = process.argv.includes('--force');
  if (!force && !(await isStale())) {
    console.log('[cpi] Cache is fresh — skipping. Use --force to refresh.');
    return;
  }

  console.log('[cpi] Fetching CPI data from Our World in Data…');
  let csvText;
  try {
    const res = await fetch(CSV_URL, { headers: { Accept: 'text/csv' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    csvText = await res.text();
  } catch (err) {
    console.error('[cpi] Fetch error:', err.message);
    process.exit(1);
  }

  let rows;
  try {
    rows = parse(csvText, { columns: true, skip_empty_lines: true });
  } catch (err) {
    console.error('[cpi] CSV parse error:', err.message);
    process.exit(1);
  }

  // Locate the CPI value column (header includes 'Corruption Perceptions Index')
  const firstRow = rows[0] || {};
  const cpiCol   = Object.keys(firstRow).find(k => k.includes('Corruption Perceptions Index'));
  if (!cpiCol) {
    console.error('[cpi] Cannot find CPI column. Available columns:', Object.keys(firstRow).join(', '));
    process.exit(1);
  }

  // For each country (3-letter Code), keep the latest year's value
  const byIso3 = {};   // { iso3 → { score, year } }
  let latestYear = 0;

  for (const row of rows) {
    const iso3  = (row.Code || '').trim();
    const year  = parseInt(row.Year, 10);
    const score = parseFloat(row[cpiCol]);
    if (!iso3 || iso3.length !== 3 || isNaN(year) || isNaN(score)) continue;
    if (!byIso3[iso3] || year > byIso3[iso3].year) {
      byIso3[iso3] = { score, year };
      if (year > latestYear) latestYear = year;
    }
  }

  // World average — mean of all countries' latest-year scores
  const latestScores = Object.values(byIso3)
    .filter(v => v.year === latestYear)
    .map(v => v.score);
  const worldAvg = latestScores.length
    ? Math.round(latestScores.reduce((a, b) => a + b, 0) / latestScores.length * 10) / 10
    : null;

  // Flatten to { iso3 → score } for compact storage
  const scores = {};
  for (const [iso3, { score }] of Object.entries(byIso3)) scores[iso3] = score;

  const out = { byIso3: scores, worldAvg, latestYear, fetchedAt: new Date().toISOString() };
  await writeFile(OUT_FILE, JSON.stringify(out));
  console.log(
    `[cpi] Done. ${Object.keys(scores).length} countries cached.`
    + ` Latest year: ${latestYear}. World avg: ${worldAvg}.`
  );
}

run().catch(err => {
  console.error('[cpi] ERROR:', err.message);
  process.exit(1);
});
