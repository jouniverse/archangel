#!/usr/bin/env node
/**
 * ARCHANGEL — National drug prevalence CSV -> JSON converter
 *
 * Input:  static-data/crime-data/prevalence/prevalence-*.csv
 * Output: src/server/data/drug-prevalence-national.json
 *
 * Usage:
 *   npm run convert-drug-prevalence-national
 */

import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'csv-parse/sync';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INPUT_DIR = path.join(__dirname, '../static-data/crime-data/prevalence');
const OUTPUT_DIR = path.join(__dirname, '../src/server/data');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'drug-prevalence-national.json');

function toNumberOrNull(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function toIntOrNull(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : null;
}

function keyFromFilename(filename) {
  const base = filename.replace(/^prevalence-/, '').replace(/\.csv$/i, '');
  return base.replace(/-/g, '_');
}

function mapRow(row) {
  return {
    country: String(row['Country/Territory'] ?? '').trim(),
    region: String(row['Region'] ?? '').trim(),
    subregion: String(row['Sub-region'] ?? '').trim(),
    year: toIntOrNull(row['Year']),
    age: String(row['Age'] ?? '').trim(),
    best: toNumberOrNull(row['Best']),
    low: toNumberOrNull(row['Low']),
    high: toNumberOrNull(row['High']),
    male: toNumberOrNull(row['Male']),
    female: toNumberOrNull(row['Female']),
  };
}

async function readPrevalenceFile(filePath) {
  const csvText = await readFile(filePath, 'utf8');
  const rows = parse(csvText, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
  });

  return rows
    .map(mapRow)
    .filter(row => row.country && row.year != null)
    .sort((a, b) => {
      if (a.country === b.country) return (b.year ?? 0) - (a.year ?? 0);
      return a.country.localeCompare(b.country);
    });
}

async function main() {
  console.log('[prevalence] Building national prevalence cache...');
  const files = (await readdir(INPUT_DIR))
    .filter(name => /^prevalence-.*\.csv$/i.test(name))
    .sort();

  if (!files.length) {
    throw new Error(`No prevalence CSV files found in ${INPUT_DIR}`);
  }

  const out = {};
  for (const file of files) {
    const key = keyFromFilename(file);
    const filePath = path.join(INPUT_DIR, file);
    const records = await readPrevalenceFile(filePath);
    out[key] = records;
    console.log(`[prevalence] ${key}: ${records.length.toLocaleString()} rows`);
  }

  await mkdir(OUTPUT_DIR, { recursive: true });
  await writeFile(OUTPUT_FILE, JSON.stringify(out, null, 2), 'utf8');
  console.log(`[prevalence] Wrote ${Object.keys(out).length} datasets -> ${OUTPUT_FILE}`);
}

main().catch(err => {
  console.error('[prevalence] ERROR:', err.message);
  process.exit(1);
});
