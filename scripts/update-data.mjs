/**
 * Orchestrator: check if data is stale (>24h) and re-fetch as needed.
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
const STALE_MS   = 24 * 60 * 60 * 1000; // 24 hours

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

function runScript(script) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], { stdio: 'inherit' });
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`${script} exited with code ${code}`)));
  });
}

async function run() {
  const force = process.argv.includes('--force');
  const stamp = await readStamp();
  const now   = Date.now();

  const fbiScript     = path.join(__dirname, 'fetch-fbi.mjs');
  const interpolScript = path.join(__dirname, 'fetch-interpol.mjs');

  const fbiStale     = force || !stamp.fbi     || (now - new Date(stamp.fbi).getTime())     > STALE_MS;
  const interpolStale = force || !stamp.interpol || (now - new Date(stamp.interpol).getTime()) > STALE_MS;

  if (!fbiStale && !interpolStale) {
    console.log('[update-data] Data is fresh — nothing to do. Use --force to refresh anyway.');
    return;
  }

  if (fbiStale) {
    console.log('[update-data] FBI data is stale — fetching…');
    await runScript(fbiScript);
    stamp.fbi = new Date().toISOString();
    await writeStamp(stamp);
  }

  if (interpolStale) {
    console.log('[update-data] Interpol data is stale — fetching…');
    await runScript(interpolScript);
    stamp.interpol = new Date().toISOString();
    await writeStamp(stamp);
  }

  console.log('[update-data] Done.');
}

run().catch(err => { console.error('[update-data] ERROR:', err.message); process.exit(1); });
