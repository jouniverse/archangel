#!/usr/bin/env node
/**
 * convert-trafficking-data.js
 *
 * ╔══════════════════════════════════════════════════════════════════╗
 * ║  TRAFFICKING DATA — SEPARATE FROM CRIME & DRUG DATA             ║
 * ║  Output: src/server/data/trafficking-stats.json                  ║
 * ║  Do NOT add these CSVs to convert-crime-data.js or              ║
 * ║  convert-drug-data.js.                                           ║
 * ╚══════════════════════════════════════════════════════════════════╝
 *
 * Handles three structurally different datasets:
 *
 *  A) Firearms trafficking (standard UNODC long, value in VALUE column)
 *     Columns: Iso3_code, Country, Region, Subregion, Indicator,
 *              Dimension, Category, Sex, Age, Year,
 *              "Unit of measurement", VALUE, Source
 *
 *  B) Human trafficking (UNODC long, value in txtVALUE — may contain '<5')
 *     Columns: same as firearms but txtVALUE instead of VALUE
 *     Special handling: '<5' stored as value:null, is_lt5:true
 *
 *  C) Wildlife trafficking (non-standard regional dataset)
 *     Columns: geo, year, indicator, series, "taxonomic group",
 *              unit_measure, value, obs_status, note, source
 *     World rows: year is a single integer
 *     Region rows: year is a range string like "2015-2021"
 */

import { createReadStream } from 'fs';
import { writeFile } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { parse as csvParse } from 'csv-parse';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);

const CSV_DIR  = join(__dirname, '../static-data/crime-data');
const OUT_PATH = join(__dirname, '../src/server/data/trafficking-stats.json');

// ── File → category mapping ────────────────────────────────────
const FILE_CATEGORIES = {
  'unodc-firearms-trafficking.csv':   'firearms',
  'unodc-trafficking-in-persons.csv': 'human_trafficking',
  'unodc-wildlife-trafficking.csv':   'wildlife_trafficking',
};

// ── CSV reader ─────────────────────────────────────────────────
function readCSV(filepath) {
  return new Promise((resolve, reject) => {
    const records = [];
    createReadStream(filepath)
      .pipe(csvParse({ columns: true, skip_empty_lines: true, trim: true, relax_column_count: true }))
      .on('data', row => records.push(row))
      .on('end', () => resolve(records))
      .on('error', reject);
  });
}

// ── Parser A: Firearms trafficking (VALUE column, all numeric) ─
function parseFirearms(records) {
  return records
    .filter(r => {
      const val = r['VALUE'] ?? r['Value'] ?? r['value'];
      return val && val !== '' && val !== 'NA' && !isNaN(parseFloat(val));
    })
    .map(r => ({
      iso3:      r['Iso3_code'] || r['iso3_code'] || '',
      country:   r['Country']   || r['country']   || '',
      region:    r['Region']    || r['region']     || '',
      subregion: r['Subregion'] || r['subregion']  || '',
      indicator: r['Indicator'] || r['indicator']  || '',
      dimension: r['Dimension'] || r['dimension']  || '',
      category:  r['Category']  || r['category']   || '',
      sex:       r['Sex']       || r['sex']         || '',
      age:       r['Age']       || r['age']         || '',
      year:      parseInt(r['Year'] || r['year'])   || null,
      unit:      r['Unit of measurement'] || r['unit'] || 'Counts',
      value:     parseFloat(r['VALUE'] ?? r['Value'] ?? r['value']) || 0,
      source:    r['Source']    || r['source']      || 'UNODC',
    }));
}

// ── Parser B: Human trafficking (txtVALUE, may contain '<5') ───
function parseHumanTrafficking(records) {
  const out = [];
  for (const r of records) {
    const raw = (r['txtVALUE'] ?? r['txtVAL'] ?? r['VALUE'] ?? r['value'] ?? '').toString().trim();
    if (!raw || raw === '' || raw === 'NA') continue;

    const isLt5   = raw === '<5';
    const numVal  = isLt5 ? null : parseFloat(raw.replace(/,/g, ''));
    if (!isLt5 && (numVal == null || isNaN(numVal))) continue;

    out.push({
      iso3:      r['Iso3_code'] || r['iso3_code'] || '',
      country:   r['Country']   || r['country']   || '',
      region:    r['Region']    || r['region']     || '',
      subregion: r['Subregion'] || r['subregion']  || '',
      indicator: r['Indicator'] || r['indicator']  || '',
      dimension: r['Dimension'] || r['dimension']  || '',
      category:  r['Category']  || r['category']   || '',
      sex:       r['Sex']       || r['sex']         || '',
      age:       r['Age']       || r['age']         || '',
      year:      parseInt(r['Year'] || r['year'])   || null,
      unit:      r['Unit of measurement'] || r['unit'] || 'Counts',
      value:     numVal,      // null for '<5'
      is_lt5:    isLt5,       // true when original value was '<5'
      source:    r['Source']  || r['source']        || 'UNODC',
    });
  }
  return out;
}

// ── Parser C: Wildlife trafficking (non-standard) ──────────────
//  World rows:  year = single integer, year_range = null
//  Region rows: year = null, year_range = "2015-2021"
function parseWildlife(records) {
  return records
    .filter(r => {
      const val = (r['value'] ?? r['VALUE'] ?? '').toString().replace(/,/g, '');
      return val && val !== '' && !isNaN(parseFloat(val));
    })
    .map(r => {
      const yearRaw = (r['year'] || '').trim();
      const isRange = yearRaw.includes('-');
      const rawVal  = (r['value'] ?? r['VALUE'] ?? '').toString().replace(/,/g, '');
      return {
        geo:          (r['geo'] || '').trim(),
        year:         isRange ? null : (parseInt(yearRaw) || null),
        year_range:   isRange ? yearRaw : null,
        indicator:    (r['indicator'] || r['Indicator'] || '').trim(),
        series:       (r['series'] || '').trim(),
        taxonomic:    (r['taxonomic group'] || r['taxonomicGroup'] || '').trim(),
        unit:         (r['unit_measure'] || r['unit'] || '').trim(),
        value:        parseFloat(rawVal) || 0,
        obs_status:   (r['obs_status'] || '').trim(),
        source:       (r['source'] || r['Source'] || 'UNODC').trim(),
      };
    });
}

// ── Dispatcher ─────────────────────────────────────────────────
function processRecords(filename, records) {
  if (!records.length) return [];
  const keys = Object.keys(records[0]).map(k => k.toLowerCase());

  if (keys.includes('geo') && (keys.includes('taxonomic group') || keys.includes('taxonomicgroup'))) {
    return parseWildlife(records);
  }
  if (keys.includes('txtvalue') || keys.includes('txtval')) {
    return parseHumanTrafficking(records);
  }
  return parseFirearms(records);
}

// ── Main ───────────────────────────────────────────────────────
async function main() {
  const output = {};

  for (const [filename, category] of Object.entries(FILE_CATEGORIES)) {
    const filepath = join(CSV_DIR, filename);
    console.log(`Reading ${filename}…`);
    try {
      const records = await readCSV(filepath);
      const parsed  = processRecords(filename, records);
      output[category] = parsed;
      console.log(`  → ${parsed.length.toLocaleString()} rows → [${category}]`);
    } catch (err) {
      console.error(`  ERROR: ${err.message}`);
      output[category] = [];
    }
  }

  const total = Object.values(output).reduce((s, a) => s + a.length, 0);
  console.log(`\nTotal: ${total.toLocaleString()} rows`);
  Object.entries(output).forEach(([k, v]) => console.log(`  ${k}: ${v.length.toLocaleString()}`));

  await writeFile(OUT_PATH, JSON.stringify(output), 'utf8');
  console.log(`\nWritten → ${OUT_PATH}`);
}

main().catch(err => { console.error(err); process.exit(1); });
