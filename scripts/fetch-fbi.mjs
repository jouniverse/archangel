/**
 * Fetch all FBI Most Wanted entries and save to src/server/data/fbi-wanted.json
 * Usage: node scripts/fetch-fbi.mjs
 */

import { writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR  = path.join(__dirname, '..', 'src', 'server', 'data');
const OUT_FILE = path.join(OUT_DIR, 'fbi-wanted.json');

const FBI_BASE  = 'https://api.fbi.gov/wanted/v1/list';
const PAGE_SIZE = 50;

async function fetchPage(page) {
  const url = `${FBI_BASE}?pageSize=${PAGE_SIZE}&page=${page}`;
  const res  = await fetch(url, {
    headers: { 'Accept': 'application/json', 'User-Agent': 'ArchangelOSINT/1.0' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`FBI API ${res.status}: ${url}`);
  return res.json();
}

async function run() {
  console.log('[fbi] Starting fetch…');
  let page  = 1;
  let total = Infinity;
  const items = [];

  while (items.length < total) {
    process.stdout.write(`  page ${page}…`);
    const data = await fetchPage(page);
    total = data.total ?? 0;
    if (!data.items?.length) break;
    items.push(...data.items);
    console.log(` ${items.length}/${total}`);
    page++;
    // polite delay
    await new Promise(r => setTimeout(r, 300));
  }

  if (!existsSync(OUT_DIR)) await mkdir(OUT_DIR, { recursive: true });
  await writeFile(OUT_FILE, JSON.stringify({ fetched: new Date().toISOString(), total: items.length, items }, null, 2));
  console.log(`[fbi] Saved ${items.length} records → ${OUT_FILE}`);
}

run().catch(err => { console.error('[fbi] ERROR:', err.message); process.exit(1); });
