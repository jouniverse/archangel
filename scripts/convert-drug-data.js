#!/usr/bin/env node
/**
 * ARCHANGEL — Drug Data CSV → JSON Converter
 * Run once: npm run convert-drug-data
 *
 * Produces: src/server/data/drug-stats.json
 *
 * ╔══════════════════════════════════════════════════════════════════╗
 * ║  DRUG DATA — SEPARATE FROM CRIME DATA                           ║
 * ║                                                                  ║
 * ║  Drug datasets have fundamentally different CSV schemas from     ║
 * ║  the standard UNODC long format used by crime datasets:         ║
 * ║                                                                  ║
 * ║  • drug_prevalence  — regional/global wide format (no iso3)     ║
 * ║  • drug_trends      — expert perception text values             ║
 * ║  • drug_seizures    — kilograms, reference year, msCode         ║
 * ║  • drug_labs        — end products, calculated totals           ║
 * ║  • drug_crimes      — type of offence, msCode                   ║
 * ║                                                                  ║
 * ║  Do NOT merge drug parsers into convert-crime-data.js.          ║
 * ║  Keeping them separate prevents accidental breakage when        ║
 * ║  either dataset changes.                                        ║
 * ╚══════════════════════════════════════════════════════════════════╝
 */

import { createReadStream } from 'fs';
import { readdir, writeFile, mkdir } from 'fs/promises';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { parse } from 'csv-parse';

const __dirname  = fileURLToPath(new URL('.', import.meta.url));
const DRUG_DIR   = join(__dirname, '../static-data/crime-data');
const OUTPUT_DIR = join(__dirname, '../src/server/data');
const OUTPUT_FILE = join(OUTPUT_DIR, 'drug-stats.json');

// ── File → category mapping ───────────────────────────────────
//
// ⚠  Only drug-related CSVs belong here.
//    Crime-related CSVs go in convert-crime-data.js → crime-stats.json.
//
const DRUG_FILE_CATEGORIES = {
  'unodc-1-1-prevalence-of-drug-use-in-the-general-population-regional-and-global-estimates.csv': 'drug_prevalence',
  'unodc-2-1-expert-perception-of-trend-changes-in-use-of-drugs-all-drugs.csv':                   'drug_trends',
  'unodc-7-1-drug-seizures-2019-2023.csv':                                                         'drug_seizures',
  'unodc-9-1-clandestine-laboratories-detected-and-dismantled.csv':                                'drug_labs',
  'unodc-10-1-drug-related-crimes.csv':                                                            'drug_crimes',
};

// ── CSV parser ────────────────────────────────────────────────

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

// ── Drug-specific parsers ─────────────────────────────────────
//
// Each parser is tailored to its CSV schema. Do not try to use
// parseUNODCLong() from convert-crime-data.js — these files lack
// the standard VALUE / Iso3_code columns.

/**
 * drug_prevalence — regional/global wide format.
 * Columns: Region, [drug estimate columns...]
 * No iso3 — data is regional aggregates only.
 */
function parseUNODCDrugPrevalence(records) {
  const output = [];
  for (const row of records) {
    const region = row['Region'] || row['region'] || row[Object.keys(row)[0]];
    if (!region) continue;
    for (const [key, val] of Object.entries(row)) {
      if (key.toLowerCase().includes('region')) continue;
      const numVal = parseFloat(val);
      if (isNaN(numVal)) continue;
      output.push({ region, indicator: key, value: numVal, source: 'UNODC' });
    }
  }
  return output;
}

/**
 * drug_crimes — per-country drug-related offences.
 * Columns: Region, SubRegion, Country, campaign, Year, Type of offence,
 *          Drug, Calculated total, Reported total, Males, Females, ..., msCode
 *
 * Key fields used by the UI:
 *   iso3 (msCode), country, year, offenseType, drug,
 *   calculatedTotal, reportedTotal, males, females
 */
function parseUNODCDrugCrimes(records) {
  return records
    .filter(r => r['msCode'] && r['Year'] && r['Type of offence'] && r['Drug'])
    .map(r => ({
      iso3:            r['msCode'],
      country:         r['Country'] || '',
      region:          r['Region'] || '',
      subregion:       r['SubRegion'] || '',
      year:            parseInt(r['Year']) || null,
      offenseType:     r['Type of offence'],
      drug:            r['Drug'],
      calculatedTotal: r['Calculated total'] !== '' ? (parseFloat(r['Calculated total']) ?? null) : null,
      reportedTotal:   r['Reported total']   !== '' ? (parseFloat(r['Reported total'])   ?? null) : null,
      males:           r['Males']   !== '' ? (parseFloat(r['Males'])   ?? null) : null,
      females:         r['Females'] !== '' ? (parseFloat(r['Females']) ?? null) : null,
      source:          'UNODC',
    }));
}

/**
 * drug_trends — expert perception of trend changes.
 * Columns: Region, SubRegion, Country, Year, DrugGroup, Drug,
 *          Overall, 0-17, 18-24, 25+, msCode
 *
 * Note: indicator values are textual (e.g. "Small increase (5-10%)"),
 * NOT numeric. This is intentional — the UI shows them as-is.
 *
 * Key fields used by the UI:
 *   iso3 (msCode), country, year, drugGroup, drug,
 *   overall, age0_17, age18_24, age25plus
 */
function parseUNODCDrugTrends(records) {
  return records
    .filter(r => r['msCode'] && r['Year'] && r['DrugGroup'])
    .map(r => ({
      iso3:      r['msCode'],
      country:   r['Country'] || '',
      region:    r['Region'] || '',
      subregion: r['SubRegion'] || '',
      year:      parseInt(r['Year']) || null,
      drugGroup: r['DrugGroup'],
      drug:      r['Drug'] || '',
      overall:   r['Overall'] || '',
      age0_17:   r['0-17'] || '',
      age18_24:  r['18-24'] || '',
      age25plus: r['25+'] || '',
      source:    'UNODC',
    }));
}

/**
 * drug_seizures — drug seizures by country and year.
 * Columns: Region, SubRegion, Country, DrugGroup, DrugSubGroup,
 *          DrugName, Reference year, Kilograms, msCode
 *
 * Key fields used by the UI:
 *   iso3 (msCode), country, year (Reference year), drugGroup,
 *   drugSubGroup, drugName, kilograms
 */
function parseUNODCDrugSeizures(records) {
  return records
    .filter(r => r['msCode'] && r['Reference year'] && r['DrugGroup'])
    .map(r => ({
      iso3:         r['msCode'],
      country:      r['Country'] || '',
      region:       r['Region'] || '',
      subregion:    r['SubRegion'] || '',
      year:         parseInt(r['Reference year']) || null,
      drugGroup:    r['DrugGroup'],
      drugSubGroup: r['DrugSubGroup'] || '',
      drugName:     r['DrugName'] || '',
      kilograms:    r['Kilograms'] !== '' ? (parseFloat(r['Kilograms']) ?? null) : null,
      source:       'UNODC',
    }));
}

/**
 * drug_labs — clandestine laboratories detected and dismantled.
 * Columns: Region, SubRegion, Country, iso3, campaign, End Product,
 *          Calculated total, ..., Reference year, Reference period, ...
 *
 * Key fields used by the UI:
 *   iso3, country, year (Reference year), endProduct, calculatedTotal
 */
function parseUNODCDrugLabs(records) {
  return records
    .filter(r => r['iso3'] && r['Reference year'] && r['End Product'])
    .map(r => ({
      iso3:            r['iso3'],
      country:         r['Country'] || '',
      region:          r['Region'] || '',
      subregion:       r['SubRegion'] || '',
      year:            parseInt(r['Reference year']) || null,
      endProduct:      r['End Product'],
      calculatedTotal: r['Calculated total'] !== '' ? (parseFloat(r['Calculated total']) ?? null) : null,
      source:          'UNODC',
    }));
}

// ── Dispatcher ────────────────────────────────────────────────

function processRecords(filename, records) {
  if (!records.length) return [];

  if (filename.includes('prevalence') || filename.includes('1-1')) {
    return parseUNODCDrugPrevalence(records);
  }
  if (filename.includes('10-1-drug-related-crimes')) {
    return parseUNODCDrugCrimes(records);
  }
  if (filename.includes('2-1-expert-perception')) {
    return parseUNODCDrugTrends(records);
  }
  if (filename.includes('7-1-drug-seizures')) {
    return parseUNODCDrugSeizures(records);
  }
  if (filename.includes('9-1-clandestine')) {
    return parseUNODCDrugLabs(records);
  }

  console.warn(`  ⚠  No drug parser found for: ${filename}`);
  return [];
}

// ── Main ──────────────────────────────────────────────────────

async function main() {
  console.log('💊  Archangel — Drug Data Converter');
  console.log(`    Source: ${DRUG_DIR}`);
  console.log(`    Output: ${OUTPUT_FILE}`);
  console.log(`\n    ⚠  This script handles DRUG data only.`);
  console.log(`       For crime data, run: npm run convert-crime-data\n`);

  await mkdir(OUTPUT_DIR, { recursive: true });

  const files    = await readdir(DRUG_DIR);
  const csvFiles = files.filter(f => f.endsWith('.csv'));

  const output  = {};
  const summary = [];

  for (const file of csvFiles) {
    const category = DRUG_FILE_CATEGORIES[file];
    if (!category) continue; // silently skip non-drug files

    const filePath = join(DRUG_DIR, file);
    console.log(`  ⏳  Processing [${category}]: ${file}`);

    try {
      const records   = await parseCSV(filePath);
      const processed = processRecords(file, records);
      output[category] = processed;
      summary.push({ category, records: processed.length });
      console.log(`  ✅  ${processed.length.toLocaleString()} records`);
    } catch (err) {
      console.error(`  ❌  Error in ${file}:`, err.message);
      output[category] = [];
    }
  }

  // Ensure all expected categories are present (even if empty)
  for (const category of Object.values(DRUG_FILE_CATEGORIES)) {
    if (!output[category]) output[category] = [];
  }

  await writeFile(OUTPUT_FILE, JSON.stringify(output, null, 2), 'utf8');

  console.log('\n── Summary ───────────────────────────────────────────');
  summary.forEach(({ category, records }) => {
    console.log(`  ${category.padEnd(20)} ${records.toLocaleString().padStart(8)} records`);
  });
  const total = summary.reduce((s, r) => s + r.records, 0);
  console.log(`  ${'TOTAL'.padEnd(20)} ${total.toLocaleString().padStart(8)} records`);
  console.log(`\n✔  Written to ${OUTPUT_FILE}`);
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
