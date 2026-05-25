/**
 * Fetch all Interpol notices (Red, Yellow, UN) and save to src/server/data/interpol-notices.json
 * Usage:
 *   node scripts/fetch-interpol.mjs                # list pages only (fast, ~100 calls)
 *   node scripts/fetch-interpol.mjs --with-details # also fetch each notice detail (slow, ~18 000 calls)
 */

import { writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname    = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR      = path.join(__dirname, '..', 'src', 'server', 'data');
const OUT_FILE     = path.join(OUT_DIR, 'interpol-notices.json');
const WITH_DETAILS = process.argv.includes('--with-details');

const INTERPOL_BASE = 'https://ws-public.interpol.int/notices/v1';
const PAGE_SIZE     = 160;
const NOTICE_TYPES  = ['red', 'yellow', 'un'];

const HEADERS = { 'Accept': 'application/json', 'User-Agent': 'ArchangelOSINT/1.0' };

async function fetchList(type, page) {
  const url = `${INTERPOL_BASE}/${type}?page=${page}&resultPerPage=${PAGE_SIZE}`;
  const res  = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Interpol list API ${res.status} for ${type} p${page}`);
  return res.json();
}

async function fetchDetail(type, entityId) {
  const url = `${INTERPOL_BASE}/${type}/${encodeURIComponent(entityId)}`;
  const res  = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
  if (!res.ok) return null;
  return res.json();
}

async function fetchAllOfType(type) {
  console.log(`\n[interpol] Fetching ${type} notices…`);

  // The Interpol list endpoint does not support real pagination — every page returns
  // the same first 160 results regardless of the `page` parameter.
  // Fetch page 1 only; the full dataset requires server-side filters (nationality, name, etc.)
  process.stdout.write(`  list page 1…`);
  const data     = await fetchList(type, 1);
  const embedded = data._embedded?.notices || data._embedded?.[`${type}Notices`] || [];
  const total    = data.total ?? data.query?.total ?? embedded.length;
  const listItems = [...embedded];
  console.log(` ${listItems.length} (API total: ${total})`);

  if (!WITH_DETAILS) {
    // Tag each item with its notice type and return as-is
    return listItems.map(e => ({ ...e, noticeType: type }));
  }

  // Step 2 (optional): fetch detail page for each notice
  console.log(`[interpol] ${type}: fetching details for ${listItems.length} notices…`);
  const details    = [];
  const CONCURRENT = 5;
  for (let i = 0; i < listItems.length; i += CONCURRENT) {
    const batch   = listItems.slice(i, i + CONCURRENT);
    const results = await Promise.all(batch.map(e => {
      const href     = e._links?.self?.href || '';
      const entityId = href.split('/').at(-1) || e.entity_id;
      return fetchDetail(type, entityId).catch(() => null);
    }));
    results.forEach(r => r && details.push({ ...r, noticeType: type }));
    process.stdout.write(`  details ${Math.min(i + CONCURRENT, listItems.length)}/${listItems.length}\r`);
    await new Promise(r => setTimeout(r, 150));
  }
  process.stdout.write('\n');
  console.log(`[interpol] ${type}: ${details.length} detail records`);
  return details;
}

async function run() {
  console.log(`[interpol] Mode: ${WITH_DETAILS ? 'list + details' : 'list only'}`);
  const allNotices = [];

  for (const type of NOTICE_TYPES) {
    const notices = await fetchAllOfType(type);
    allNotices.push(...notices);
  }

  if (!existsSync(OUT_DIR)) await mkdir(OUT_DIR, { recursive: true });
  await writeFile(OUT_FILE, JSON.stringify({
    fetched:      new Date().toISOString(),
    withDetails:  WITH_DETAILS,
    total:        allNotices.length,
    notices:      allNotices,
  }, null, 2));

  console.log(`\n[interpol] Saved ${allNotices.length} total records → ${OUT_FILE}`);
}

run().catch(err => { console.error('[interpol] ERROR:', err.message); process.exit(1); });
