/**
 * ARCHANGEL — Crime Data Client Service
 * Fetches pre-processed UNODC/World Bank data from /api/data/*
 */

const BASE = '/api/data';
const SESSION_TTL = 30 * 60 * 1000; // 30 min — this data changes rarely

const cache = new Map();

function cacheGet(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > SESSION_TTL) { cache.delete(key); return null; }
  return entry.data;
}

function cacheSet(key, data) {
  cache.set(key, { data, ts: Date.now() });
}

async function apiFetch(url) {
  const hit = cacheGet(url);
  if (hit) return hit;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Crime data API error ${res.status}`);
  const data = await res.json();
  cacheSet(url, data);
  return data;
}

/**
 * Get full crime stats object (crime datasets only — no drug data).
 * @returns {Promise<object>} { homicide: [], violent_crime: [], ... }
 */
export async function getCrimeStats() {
  return apiFetch(`${BASE}/crime-stats`);
}

/**
 * Get drug stats object (drug datasets only — separate from crime data).
 * Populated by: npm run convert-drug-data → drug-stats.json
 * @returns {Promise<{drug_prevalence: [], drug_trends: [], drug_seizures: [], drug_labs: [], drug_crimes: []}>}
 */
export async function getDrugStats() {
  return apiFetch(`${BASE}/drug-stats`);
}

export async function getTraffickingStats() {
  return apiFetch(`${BASE}/trafficking-stats`);
}
/**
 * Get crime data filtered to a single country.
 * @param {string} iso3  ISO 3166-1 alpha-3 code
 * @returns {Promise<{iso3: string, data: object}>}
 */
export async function getCountryCrimeData(iso3) {
  return apiFetch(`${BASE}/country/${iso3.toUpperCase()}`);
}

/**
 * Get list of available data categories.
 * @returns {Promise<string[]>}
 */
export async function getCategories() {
  const res = await apiFetch(`${BASE}/categories`);
  return res.categories || [];
}

/**
 * Get UNODC region mapping for all countries.
 * @returns {Promise<{[iso3: string]: {region: string, subregion: string, intermediateRegion: string}}>}
 */
export async function getUnodcRegions() {
  return apiFetch(`${BASE}/unodc-regions`);
}

/**
 * Get national drug prevalence data (8 drug groups, all countries).
 * @returns {Promise<{[drug: string]: Array}>}
 */
export async function getDrugPrevalenceNational() {
  return apiFetch(`${BASE}/drug-prevalence-national`);
}

// ── Utility helpers ────────────────────────────────────────────

/**
 * Extract a time-series for a specific country + category.
 * Returns [{year, value}] sorted by year.
 */
export function getTimeSeries(crimeStats, category, iso3) {
  const records = crimeStats[category] || [];
  const iso3up  = iso3.toUpperCase();
  return records
    .filter(r => r.iso3?.toUpperCase() === iso3up && r.year && r.value != null)
    .sort((a, b) => a.year - b.year)
    .map(r => ({ year: r.year, value: r.value, unit: r.unit }));
}

/**
 * Get the latest value for a country+category.
 */
export function getLatestValue(crimeStats, category, iso3) {
  const series = getTimeSeries(crimeStats, category, iso3);
  return series.length ? series[series.length - 1] : null;
}

/**
 * Compute global summary stats for a category.
 * Returns { min, max, mean, countries: number }
 */
export function getCategorySummary(crimeStats, category) {
  const records = crimeStats[category] || [];
  if (!records.length) return null;

  const values = records.map(r => r.value).filter(v => v != null && !isNaN(v));
  if (!values.length) return null;

  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const countries = new Set(records.map(r => r.iso3).filter(Boolean)).size;

  return {
    min:       Math.min(...values),
    max:       Math.max(...values),
    mean:      parseFloat(mean.toFixed(3)),
    count:     values.length,
    countries,
  };
}
