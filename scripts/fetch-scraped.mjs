#!/usr/bin/env node
/**
 * ARCHANGEL — Europol + US Secret Service cache builder
 *
 * Fetches Europol and US Secret Service subject listings from OpenSanctions
 * bulk NDJSON, then enriches each subject by scraping the source page for
 * imagery, poster URLs, and contact information.
 *
 * Output: src/server/data/scraped-subjects.json
 *
 * Usage:
 *   npm run fetch-scraped          — full fetch + enrich (slow, ~2 min)
 *   npm run fetch-scraped -- --no-enrich  — skip scraping, just parse OpenSanctions
 */

import fetch from 'node-fetch';
import * as cheerio from 'cheerio';
import { createInterface } from 'readline';
import { Readable } from 'stream';
import { mkdir, writeFile } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR  = join(__dirname, '../src/server/data');
const OUT_PATH  = join(DATA_DIR, 'scraped-subjects.json');

// ── Config ────────────────────────────────────────────────────

const ENRICH_DELAY_MS   = 800;    // ms between scrape requests (be polite)
const ENRICH_TIMEOUT_MS = 20000;  // ms before giving up on a single page
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// Europol + USSS only (DEA excluded)
const SOURCES = {
  europol: {
    dataset: 'eu_europol_wanted',
    url: 'https://data.opensanctions.org/datasets/latest/eu_europol_wanted/targets.nested.json',
  },
  secret_service: {
    dataset: 'us_ss_wanted',
    url: 'https://data.opensanctions.org/datasets/latest/us_ss_wanted/targets.nested.json',
  },
};

const DATASET_TO_SOURCE = {
  eu_europol_wanted: 'europol',
  us_ss_wanted:      'secret_service',
};

// ── Helpers ───────────────────────────────────────────────────

function asArray(v) {
  if (v == null) return [];
  return Array.isArray(v) ? v.map(String) : [String(v)];
}

function normaliseSex(sex) {
  const s = (sex || '').toLowerCase();
  if (s === 'male'   || s === 'm') return 'male';
  if (s === 'female' || s === 'f') return 'female';
  return '';
}

function absoluteUrl(base, href) {
  if (!href) return '';
  if (href.startsWith('http')) return href;
  try { return new URL(href, base).href; } catch { return href; }
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function extractPdfUrls(notes) {
  const urls = [];
  const re = /https?:\/\/[^\s)"']+/gi;
  for (const n of notes) {
    let m;
    while ((m = re.exec(n)) !== null) {
      const u = m[0].replace(/[.,;]+$/, '');
      if (/\.pdf($|\?)/i.test(u)) urls.push(u);
    }
  }
  return [...new Set(urls)];
}

// ── OpenSanctions entity → subject ───────────────────────────

function mapEntity(row) {
  if (!row || row.target !== true) return null;

  const datasets = asArray(row.datasets);
  const dataset  = datasets.find(d => DATASET_TO_SOURCE[d]);
  if (!dataset) return null;

  const source = DATASET_TO_SOURCE[dataset];
  const props  = row.properties || {};
  const notes  = asArray(props.notes).filter(
    n => !n.startsWith('Relevant links') && n !== 'Jurisdiction:',
  );
  const nats = asArray(props.nationality);

  return {
    id:               row.id || row.caption || '',
    source,
    dataset,
    name:             asArray(props.name)[0] || row.caption || 'UNKNOWN',
    aliases:          asArray(props.alias).concat(asArray(props.weakAlias)),
    dob:              asArray(props.birthDate)[0] || '',
    sex:              normaliseSex(asArray(props.gender)[0]),
    nationality:      nats.join(', ').toUpperCase(),
    countries:        nats.map(c => c.toUpperCase()),
    charges:          notes.join('; '),
    summary:          asArray(props.summary)[0] || '',
    notes,
    reward:           '',
    rewardMax:        0,
    images:           [],
    thumbnail:        '',
    posterUrl:        '',
    contact:          {},
    sourceUrl:        asArray(props.sourceUrl)[0] || '',
    referents:        asArray(row.referents),
    lastSeen:         row.last_seen || '',
    enrichedAt:       null,
    enrichmentStatus: 'pending',
    hair:             '',
    eyes:             '',
    height:           '',
    weight:           '',
    address:          '',
    files:            extractPdfUrls(notes),
  };
}

// ── NDJSON parser ─────────────────────────────────────────────

async function parseNdjsonStream(nodeStream) {
  const subjects = [];
  const seen = new Set();

  const rl = createInterface({ input: nodeStream, crlfDelay: Infinity });
  for await (const line of rl) {
    const t = line.trim();
    if (!t) continue;
    try {
      const row = JSON.parse(t);
      const s   = mapEntity(row);
      if (!s || !s.id) continue;
      const key = `${s.source}:${s.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      subjects.push(s);
    } catch {
      // skip malformed lines
    }
  }
  return subjects;
}

// ── HTML fetcher ──────────────────────────────────────────────

async function fetchHtml(url, opts = {}) {
  const headers = {
    'User-Agent': UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Cache-Control': 'no-cache',
    ...(opts.referer ? { Referer: opts.referer } : {}),
  };
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(ENRICH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

// ── Europol enricher ──────────────────────────────────────────

async function enrichEuropol(subject) {
  if (!subject.sourceUrl) return { enrichmentStatus: 'failed' };

  const url  = subject.sourceUrl;
  const html = await fetchHtml(url);
  const $    = cheerio.load(html);
  const base = url;

  // Wanted poster PDF link
  const posterLink = $('a[href*="/print/pdf/"]').first().attr('href');
  const posterUrl  = absoluteUrl(base, posterLink);

  // Photo
  let thumbnail = '';
  const og = $('meta[property="og:image"]').attr('content');
  if (og) thumbnail = absoluteUrl(base, og);
  if (!thumbnail) {
    const img = $(
      '.wanted_top img, .field--name-field-wanted-picture img, img[src*="wanted_pictures"]',
    ).first().attr('src');
    if (img) thumbnail = absoluteUrl(base, img);
  }

  // Contact (ENFAST agency name + email)
  const contact = { ...subject.contact };
  const fastGroup = $('.enfast_contact_group');
  if (fastGroup.length) {
    const text = fastGroup.text().replace(/\s+/g, ' ').trim();
    const m = text.match(/FAST\s+[\w]+/i) || text.match(/FAST[\w\s]*/i);
    if (m) contact.agency = m[0].trim();
  }

  const bodyBlock = $('.wanted_bottom_right .field--name-body, .field--node-body');
  bodyBlock.find('a[href^="mailto:"]').each((_, el) => {
    const href = $(el).attr('href') || '';
    if (!contact.email) contact.email = href.replace('mailto:', '').split('?')[0];
  });
  if (!contact.email) {
    $('a[href^="mailto:"]').each((_, el) => {
      const href = $(el).attr('href') || '';
      if (href.includes('police') || href.includes('fast')) {
        contact.email = href.replace('mailto:', '').split('?')[0];
        return false;
      }
    });
  }

  // Extra summary text from body block
  let extraSummary = '';
  if (bodyBlock.length) {
    extraSummary = bodyBlock.text().replace(/\s+/g, ' ').replace(/\s{3,}/g, '  ').trim();
    // Strip cookie boilerplate
    extraSummary = extraSummary
      .replace(/The website's content is managed and published by national ENFAST teams[\s\S]*/i, '')
      .replace(/This website optimises your browsing experience[\s\S]*/i, '')
      .trim();
  }

  return {
    thumbnail:        thumbnail || subject.thumbnail,
    images:           thumbnail ? [thumbnail] : subject.images,
    posterUrl:        posterUrl || subject.posterUrl,
    summary:          extraSummary || subject.summary,
    contact,
    enrichmentStatus: 'ok',
    enrichedAt:       new Date().toISOString(),
  };
}

// ── Secret Service enricher ───────────────────────────────────

async function enrichSecretService(subject) {
  if (!subject.sourceUrl) return { enrichmentStatus: 'failed' };

  const url  = subject.sourceUrl;
  const html = await fetchHtml(url, {
    referer: 'https://www.secretservice.gov/investigations/mostwanted',
  });
  const $    = cheerio.load(html);
  const base = url;

  // Photo
  let thumbnail = '';
  const img =
    $('.field--name-field-most-wanted-photo img, img[src*="mostwanted"]').first().attr('src') ||
    $('main img, article img').first().attr('src');
  if (img) thumbnail = absoluteUrl(base, img);

  // Contact info
  const contact = { ...subject.contact };

  $('main a[href^="mailto:"], article a[href^="mailto:"], .field--name-body a[href^="mailto:"]')
    .each((_, el) => {
      const href  = $(el).attr('href') || '';
      const email = href.replace('mailto:', '').split('?')[0];
      if (email && /usss|MostWanted/i.test(email)) {
        contact.email = email;
        return false;
      }
    });

  if (!contact.email) {
    const m = html.match(/MostWanted@usss\.dhs\.gov/i);
    if (m) contact.email = 'MostWanted@usss.dhs.gov';
  }

  const signalMatch = html.match(/USSSMostWanted\.\d+/);
  if (signalMatch) contact.signal = signalMatch[0];

  // PDF poster links
  const pdfLinks = [];
  $('main a[href$=".pdf"], main a[href*=".pdf"], article a[href*=".pdf"]').each((_, el) => {
    const href = $(el).attr('href');
    if (href) pdfLinks.push(absoluteUrl(base, href));
  });
  const files = [...new Set([...(subject.files || []), ...pdfLinks])];

  return {
    thumbnail:        thumbnail || subject.thumbnail,
    images:           thumbnail ? [thumbnail] : subject.images,
    contact,
    files,
    posterUrl:        pdfLinks[0] || subject.posterUrl,
    enrichmentStatus: 'ok',
    enrichedAt:       new Date().toISOString(),
  };
}

// ── Enrich dispatcher ─────────────────────────────────────────

async function enrichSubject(subject) {
  try {
    const updates = subject.source === 'europol'
      ? await enrichEuropol(subject)
      : await enrichSecretService(subject);
    return { ...subject, ...updates };
  } catch (err) {
    console.warn(`  [enrich] FAILED ${subject.source}/${subject.id}: ${err.message}`);
    return { ...subject, enrichmentStatus: 'failed', enrichedAt: new Date().toISOString() };
  }
}

// ── Main ──────────────────────────────────────────────────────

const args    = process.argv.slice(2);
const noEnrich = args.includes('--no-enrich');

console.log('[fetch-scraped] Starting...');

const allSubjects = [];
const counts      = {};

for (const [key, cfg] of Object.entries(SOURCES)) {
  console.log(`[fetch-scraped] Fetching ${key} from OpenSanctions...`);
  try {
    const res = await fetch(cfg.url, {
      headers: { 'User-Agent': 'ArchangelOSINT/1.0' },
      signal:  AbortSignal.timeout(300_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    // node-fetch body is a Node stream — wrap for readline
    const subjects = await parseNdjsonStream(Readable.from(res.body));
    counts[key]    = subjects.length;
    allSubjects.push(...subjects);
    console.log(`[fetch-scraped] ${key}: ${subjects.length} subjects`);
  } catch (err) {
    console.error(`[fetch-scraped] Failed to fetch ${key}: ${err.message}`);
    counts[key] = 0;
  }
}

let finalSubjects = allSubjects;

if (!noEnrich && allSubjects.length > 0) {
  console.log(`\n[fetch-scraped] Enriching ${allSubjects.length} subjects (scraping source pages)...`);
  finalSubjects = [];
  for (let i = 0; i < allSubjects.length; i++) {
    const s = allSubjects[i];
    process.stdout.write(`  [${i + 1}/${allSubjects.length}] ${s.source}: ${s.name}\n`);
    const enriched = await enrichSubject(s);
    finalSubjects.push(enriched);
    if (i < allSubjects.length - 1) await sleep(ENRICH_DELAY_MS);
  }
  const ok    = finalSubjects.filter(s => s.enrichmentStatus === 'ok').length;
  const fails = finalSubjects.filter(s => s.enrichmentStatus !== 'ok').length;
  console.log(`\n[fetch-scraped] Enrichment complete: ${ok} ok, ${fails} failed/pending`);
} else if (noEnrich) {
  console.log('[fetch-scraped] Skipping enrichment (--no-enrich flag set)');
}

const store = {
  meta: {
    fetchedAt:      new Date().toISOString(),
    counts,
    total:          finalSubjects.length,
    enriched:       !noEnrich,
    enrichedOk:     finalSubjects.filter(s => s.enrichmentStatus === 'ok').length,
    enrichedFailed: finalSubjects.filter(s => s.enrichmentStatus === 'failed').length,
  },
  subjects: finalSubjects,
};

await mkdir(DATA_DIR, { recursive: true });
await writeFile(OUT_PATH, JSON.stringify(store, null, 2));
console.log(`\n[fetch-scraped] Done. ${finalSubjects.length} subjects saved to ${OUT_PATH}`);
