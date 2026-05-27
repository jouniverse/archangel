/**
 * Orchestrator: check non-static cache freshness and re-fetch as needed.
 * Usage: node scripts/update-data.mjs [--force]
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const __dirname  = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR   = path.join(__dirname, '..', 'src', 'server', 'data');
const STAMP_FILE = path.join(DATA_DIR, 'last-update.json');

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const SOURCES = [
  {
    key: 'fbi',
    script: 'fetch-fbi.mjs',
    staleMs: DAY_MS,
    args: [],
  },
  {
    key: 'interpol',
    script: 'fetch-interpol.mjs',
    staleMs: DAY_MS,
    args: [],
  },
  {
    key: 'worldbank',
    script: 'fetch-worldbank-data.mjs',
    staleMs: 30 * DAY_MS,
    args: ['--force'],
  },
  {
    key: 'cpi',
    script: 'fetch-cpi.mjs',
    staleMs: 30 * DAY_MS,
    args: ['--force'],
  },
  {
    key: 'opensanctions',
    script: 'fetch-opensanctions.mjs',
    staleMs: 7 * DAY_MS,
    args: ['--force'],
  },
  {
    key: 'scraped',
    script: 'fetch-scraped.mjs',
    staleMs: 2 * DAY_MS,
    args: ['--no-enrich'],
  },
];

async function readStamp() {
  try {
    const raw = await readFile(STAMP_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function writeStamp(data) {
  if (!existsSync(DATA_DIR)) await mkdir(DATA_DIR, { recursive: true });
  await writeFile(STAMP_FILE, JSON.stringify(data, null, 2));
}

function runScript(script, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], { stdio: 'inherit' });
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`${script} exited with code ${code}`)));
  });
}

function isStale(stampValue, staleMs, now) {
  if (!stampValue) return true;
  const ts = new Date(stampValue).getTime();
  if (Number.isNaN(ts)) return true;
  return (now - ts) > staleMs;
}

async function run() {
  const force = process.argv.includes('--force');
  const stamp = await readStamp();
  const now   = Date.now();

  const staleSources = SOURCES.filter(src => force || isStale(stamp[src.key], src.staleMs, now));

  if (!staleSources.length) {
    console.log('[update-data] Data is fresh — nothing to do. Use --force to refresh anyway.');
    return;
  }

  for (const source of staleSources) {
    const scriptPath = path.join(__dirname, source.script);
    const logName = source.key.replace(/_/g, ' ');
    console.log(`[update-data] ${logName} cache is stale — fetching...`);
    await runScript(scriptPath, source.args);
    stamp[source.key] = new Date().toISOString();
    await writeStamp(stamp);
  }

  console.log('[update-data] Done.');
}

run().catch(err => { console.error('[update-data] ERROR:', err.message); process.exit(1); });
