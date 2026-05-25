#!/usr/bin/env node
/**
 * ARCHANGEL — Crime Data CSV → JSON Converter
 * Run once: npm run convert-crime-data
 *
 * Produces: src/server/data/crime-stats.json
 *
 * ╔══════════════════════════════════════════════════════════════════════╗
 * ║  CRIME DATA — SEPARATE FROM DRUG & TRAFFICKING DATA                 ║
 * ║                                                                      ║
 * ║  Do NOT add drug or trafficking CSVs to FILE_CATEGORIES here.       ║
 * ║  Drug files   → convert-drug-data.js       → drug-stats.json        ║
 * ║  Trafficking  → convert-trafficking-data.js → trafficking-stats.json ║
 * ╚══════════════════════════════════════════════════════════════════════╝
 *
 * Handles CSV schemas:
 *   A) UNODC long format: Iso3_code, Country, Region, Subregion, Indicator,
 *      Dimension, Category, Sex, Age, Year, Unit of measurement, VALUE
 *   B) World Bank wide format: Year, Indicator Code, Indicator, [Country (ISO2)]...
 */

import { createReadStream } from 'fs';
import { readdir, writeFile, mkdir } from 'fs/promises';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { parse } from 'csv-parse';

const __dirname    = fileURLToPath(new URL('.', import.meta.url));
const CRIME_DIR    = join(__dirname, '../static-data/crime-data');
const OUTPUT_DIR   = join(__dirname, '../src/server/data');
const OUTPUT_FILE  = join(OUTPUT_DIR, 'crime-stats.json');

// ── File → category mapping ───────────────────────────────────
//
// ⚠  CRIME files ONLY — do NOT add drug or trafficking CSVs here.
//    Drug files       → convert-drug-data.js       → drug-stats.json
//    Trafficking files → convert-trafficking-data.js → trafficking-stats.json
//
const FILE_CATEGORIES = {
  'world-bank-intentional-homicide-rate.csv':  'homicide',
  'unodc-violent-and-sexual-crime.csv':         'violent_crime',
  'unodc-corruption-and-economic-crime.csv':    'corruption',
  'unodc-access-and-functioning-of-justice.csv':'justice',
};

// ── Parsers ───────────────────────────────────────────────────

async function parseCSV(filePath) {
  return new Promise((resolve, reject) => {
    const records = [];
    createReadStream(filePath)
      .pipe(parse({ columns: true, skip_empty_lines: true, trim: true, relax_quotes: true, relax_column_count: true }))
      .on('data', row => records.push(row))
      .on('end', () => resolve(records))
      .on('error', reject);
  });
}

/**
 * UNODC standard long format:
 * Iso3_code, Country, Region, Subregion, Indicator, Dimension, Category, Sex, Age, Year, "Unit of measurement", VALUE
 */
function parseUNODCLong(records) {
  return records
    .filter(r => {
      const val = r['VALUE'] ?? r['txtVALUE'];
      return val && val !== '' && val !== 'NA' && !isNaN(parseFloat(val));
    })
    .map(r => ({
      iso3:       r['Iso3_code'] || r['iso3_code'] || '',
      country:    r['Country'] || r['country'] || '',
      region:     r['Region'] || r['region'] || '',
      subregion:  r['Subregion'] || r['subregion'] || '',
      indicator:  r['Indicator'] || r['indicator'] || '',
      dimension:  r['Dimension'] || r['dimension'] || '',
      category:   r['Category'] || r['category'] || '',
      sex:        r['Sex'] || r['sex'] || '',
      age:        r['Age'] || r['age'] || '',
      year:       parseInt(r['Year'] || r['year']) || null,
      unit:       r['Unit of measurement'] || r['unit'] || '',
      value:      parseFloat(r['VALUE'] ?? r['txtVALUE']) || 0,
      source:     r['Source'] || r['source'] || 'UNODC',
    }));
}

/**
 * World Bank wide format:
 * Year, Indicator Code, Indicator, CountryName (ISO2), ...
 */
function parseWorldBankWide(records) {
  const output = [];
  // Column names after the first 3 are "Country Name (ISO2)" pairs
  const headerRow = records[0];
  const countryCols = Object.keys(headerRow).slice(3); // everything after Year, Indicator Code, Indicator

  for (const row of records) {
    const year = parseInt(row['Year']);
    const indicator = row['Indicator'] || row['Indicator Code'];
    if (!year) continue;

    for (const col of countryCols) {
      const val = row[col];
      if (!val || val === '' || val === '..') continue;

      // Parse "Country Name (ISO2)" → extract name and ISO2
      const match = col.match(/^(.+?)\s*\(([A-Z0-9]{2,3})\)$/);
      const countryName = match ? match[1].trim() : col;
      const iso2        = match ? match[2]         : '';

      const numVal = parseFloat(val);
      if (isNaN(numVal)) continue;

      output.push({
        iso2,
        country:   countryName,
        year,
        indicator,
        value:     numVal,
        unit:      'per 100k',
        source:    'World Bank',
      });
    }
  }
  return output;
}

// ── Dispatcher ────────────────────────────────────────────────

function processRecords(filename, records) {
  if (!records.length) return [];
  const keys = Object.keys(records[0]).map(k => k.toLowerCase());

  // World Bank wide format
  if (keys.includes('indicator code') || (keys.includes('year') && keys.includes('indicator') && keys.includes('indicator code'))) {
    return parseWorldBankWide(records);
  }

  // Standard UNODC long
  return parseUNODCLong(records);
}

// ── Main ──────────────────────────────────────────────────────

async function main() {
  console.log('📊  Archangel — Crime Data Converter');
  console.log(`    Source: ${CRIME_DIR}`);
  console.log(`    ⚠  Drug data is handled separately: npm run convert-drug-data`);
  console.log(`    ⚠  Trafficking data: npm run convert-trafficking-data`);
  console.log(`    Output: ${OUTPUT_FILE}\n`);

  await mkdir(OUTPUT_DIR, { recursive: true });

  const files = await readdir(CRIME_DIR);
  const csvFiles = files.filter(f => f.endsWith('.csv'));

  const output = {};
  const summary = [];

  for (const file of csvFiles) {
    const category = FILE_CATEGORIES[file];
    if (!category) {
      console.log(`  ⚠  Skipped (no mapping): ${file}`);
      continue;
    }

    const filePath = join(CRIME_DIR, file);
    console.log(`  ⏳  Processing [${category}]: ${file}`);

    try {
      const records   = await parseCSV(filePath);
      const processed = processRecords(file, records);
      output[category] = processed;
      summary.push({ category, file, records: processed.length });
      console.log(`  ✅  ${processed.length.toLocaleString()} records`);
    } catch (err) {
      console.error(`  ❌  Error in ${file}:`, err.message);
      output[category] = [];
    }
  }

  // Write output
  await writeFile(OUTPUT_FILE, JSON.stringify(output, null, 2), 'utf8');

  console.log('\n── Summary ───────────────────────────────────────────');
  summary.forEach(({ category, records }) => {
    console.log(`  ${category.padEnd(24)} ${records.toLocaleString().padStart(8)} records`);
  });
  const total = summary.reduce((s, r) => s + r.records, 0);
  console.log(`  ${'TOTAL'.padEnd(24)} ${total.toLocaleString().padStart(8)} records`);
  console.log(`\n✔  Written to ${OUTPUT_FILE}`);
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
