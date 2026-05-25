/**
 * scripts/fetch-opensanctions.mjs
 * Downloads and processes the OpenSanctions 'Warrants and Criminal Entities'
 * dataset, saves a compact JSON cache to src/server/data/opensanctions.json.
 *
 * The CSV URL is date-specific:
 *   https://data.opensanctions.org/datasets/YYYYMMDD/crime/targets.simple.csv
 *
 * Usage:
 *   node scripts/fetch-opensanctions.mjs          # skip if fresh (< 7 days)
 *   node scripts/fetch-opensanctions.mjs --force  # always refresh
 *
 * Cache schema:
 *   { total, byNationality: { "RU": 1234, ... }, fetchedAt, date }
 */

import { writeFile, readFile } from 'node:fs/promises';
import { existsSync }          from 'node:fs';
import path                    from 'node:path';
import { fileURLToPath }       from 'node:url';
import { parse }               from 'csv-parse';
import { Readable }            from 'node:stream';

const __dirname  = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE   = path.join(__dirname, '../src/server/data/opensanctions.json');
const STALE_DAYS = 7;

function dateStr(d = new Date()) {
  return d.getFullYear().toString()
    + String(d.getMonth() + 1).padStart(2, '0')
    + String(d.getDate()).padStart(2, '0');
}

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

async function tryFetch(date) {
  const url = `https://data.opensanctions.org/datasets/${date}/crime/targets.simple.csv`;
  console.log(`[opensanctions] Trying ${url}…`);
  const res = await fetch(url, { headers: { Accept: 'text/csv' } });
  if (!res.ok) {
    console.log(`[opensanctions] HTTP ${res.status} for ${date}`);
    return null;
  }
  return res;
}

async function run() {
  const force = process.argv.includes('--force');
  if (!force && !(await isStale())) {
    console.log('[opensanctions] Cache is fresh — skipping. Use --force to refresh.');
    return;
  }

  const today     = dateStr();
  const yesterday = dateStr(new Date(Date.now() - 86400000));

  let response = await tryFetch(today);
  if (!response) response = await tryFetch(yesterday);
  if (!response) {
    console.error('[opensanctions] Could not fetch dataset for today or yesterday. Giving up.');
    process.exit(1);
  }

  console.log('[opensanctions] Streaming and parsing CSV…');

  let total = 0;
  const byNationality = {};

  // Stream-parse the CSV to avoid loading the full file (~100 MB+) into memory
  const nodeStream = Readable.fromWeb(response.body);
  const parser = nodeStream.pipe(
    parse({ columns: true, skip_empty_lines: true, relax_column_count: true })
  );

  for await (const row of parser) {
    if (row.schema !== 'Person') continue;
    total++;
    const countries = (row.countries || '').trim();
    if (countries) {
      for (const c of countries.split(';')) {
        const iso2 = c.trim().toUpperCase();
        if (iso2 && /^[A-Z]{2}$/.test(iso2)) {
          byNationality[iso2] = (byNationality[iso2] || 0) + 1;
        }
      }
    }
  }

  const out = { total, byNationality, fetchedAt: new Date().toISOString(), date: today };
  await writeFile(OUT_FILE, JSON.stringify(out));
  console.log(`[opensanctions] Done. ${total.toLocaleString()} persons, ${Object.keys(byNationality).length} nationalities cached.`);
}

run().catch(err => {
  console.error('[opensanctions] ERROR:', err.message);
  process.exit(1);
});
