/**
 * ARCHANGEL — Interpol API Client Service
 * Calls the backend proxy at /api/interpol/*
 */

const BASE = '/api/interpol';
const SESSION_TTL = 5 * 60 * 1000;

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
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || `Interpol API error ${res.status}`);
  }
  const data = await res.json();
  cacheSet(url, data);
  return data;
}

/**
 * List Red Notices.
 * @param {object} params - forename, name, nationality, ageMin, ageMax, sexId, arrestWarrantCountryId, freeText, page, resultPerPage
 */
export async function getRedNotices(params = {}) {
  const qs = new URLSearchParams();
  const allowed = [
    'forename', 'name', 'nationality', 'ageMin', 'ageMax', 'sexId',
    'arrestWarrantCountryId', 'freeText', 'page', 'resultPerPage',
  ];
  allowed.forEach(k => { if (params[k] !== undefined && params[k] !== '') qs.set(k, params[k]); });
  return apiFetch(`${BASE}/red${qs.toString() ? '?' + qs : ''}`);
}

/**
 * Get a single Red Notice by ID.
 * @param {string} id  e.g. "2021/652"
 */
export async function getRedNoticeById(id) {
  return apiFetch(`${BASE}/red/${encodeURIComponent(id)}`);
}

/**
 * Get images for a Red Notice.
 * @param {string} id
 */
export async function getRedNoticeImages(id) {
  return apiFetch(`${BASE}/red/${encodeURIComponent(id)}/images`);
}

/**
 * List Yellow Notices.
 * @param {object} params
 */
export async function getYellowNotices(params = {}) {
  const qs = new URLSearchParams();
  const allowed = ['forename', 'name', 'nationality', 'ageMin', 'ageMax', 'sexId', 'page', 'resultPerPage'];
  allowed.forEach(k => { if (params[k] !== undefined && params[k] !== '') qs.set(k, params[k]); });
  return apiFetch(`${BASE}/yellow${qs.toString() ? '?' + qs : ''}`);
}

/**
 * Get a single Yellow Notice by ID.
 * @param {string} id
 */
export async function getYellowNoticeById(id) {
  return apiFetch(`${BASE}/yellow/${encodeURIComponent(id)}`);
}

/**
 * Get images for a Yellow Notice.
 * @param {string} id
 */
export async function getYellowNoticeImages(id) {
  return apiFetch(`${BASE}/yellow/${encodeURIComponent(id)}/images`);
}

/**
 * List UN Sanctions.
 * @param {object} params - name, unReference, unResolution, page, resultPerPage
 */
export async function getUNNotices(params = {}) {
  const qs = new URLSearchParams();
  const allowed = ['name', 'unReference', 'unResolution', 'page', 'resultPerPage'];
  allowed.forEach(k => { if (params[k] !== undefined && params[k] !== '') qs.set(k, params[k]); });
  return apiFetch(`${BASE}/un${qs.toString() ? '?' + qs : ''}`);
}

/**
 * Get a single UN notice detail. Interpol UN detail endpoints vary.
 * @param {string} type  'persons' | 'entities'
 * @param {string} id
 */
export async function getUNNoticeById(type, id) {
  return apiFetch(`${BASE}/un/${encodeURIComponent(type)}/${encodeURIComponent(id)}`);
}

// ── Data normalisation helpers ────────────────────────────────

/**
 * Normalise an Interpol Red/Yellow notice into the common subject shape.
 * @param {object} notice   Raw Interpol notice object
 * @param {'red'|'yellow'|'un'} noticeType
 */
export function normaliseNotice(notice, noticeType = 'red') {
  // entity_id format: "YYYY/NNN" — use as route param
  const rawId  = notice.entity_id || '';
  const name   = [notice.forename, notice.name].filter(Boolean).join(' ') || 'UNKNOWN';

  // Charges text — from arrest_warrants (Red notices); empty for Yellow/UN
  const chargesText = (notice.arrest_warrants || [])
    .map(w => w.charge).filter(Boolean).join('; ');

  return {
    source:       'interpol',
    noticeType,
    id:           rawId,
    name,
    forename:     notice.forename || '',
    surname:      notice.name     || '',
    dob:          notice.date_of_birth || '',
    nationality:  (notice.nationalities || []).join(', '),
    sex:          notice.sex_id || '',
    status:       'wanted',
    classification: noticeType.toUpperCase() + ' NOTICE',
    charges:      chargesText,
    caution:      '',
    reward:       '',
    rewardMax:    0,
    images:       [],   // fetched separately via images endpoint
    thumbnail:    notice._links?.thumbnail?.href || '',
    countries:    notice.nationalities || [],
    placeOfBirth: notice.place_of_birth || '',
    hair:         (notice.hairs_id || []).join(', '),
    eyes:         (notice.eyes_colors_id || []).join(', '),
    height:       notice.height ? `${notice.height} m` : '',
    weight:       notice.weight ? `${notice.weight} kg` : '',
    warrants:     notice.arrest_warrants || [],
    languages:    notice.languages_spoken_ids || [],
    aliases:      notice.aliases || [],
    distinguishingMarks: notice.distinguishing_marks || '',
    // Yellow-notice-specific (missing person)
    dateOfEvent:      notice.date_of_event || '',
    countriesLikely:  notice.countries_likely_to_be_visited || [],
    issuingCountry:   notice.issuing_country || notice.country || '',
    birthName:        notice.birth_name || '',
    placeOfEvent:     notice.place || '',
    // UN-notice-specific
    summary:          notice.summary || '',
    unReference:      notice.un_reference || '',
    unResolution:     notice.un_resolution || '',
    profession:       notice.profession || '',
    // UN id-endpoint extras (associates, addresses, identity documents)
    associates:        notice.associates        || [],
    adresses:          notice.adresses          || [],   // API typo: 'adresses' not 'addresses'
    identityDocuments: notice.identity_documents || [],
    _links:       notice._links || {},
  };
}

/**
 * Get the server-side Interpol by-nationality cache.
 * Returns { built, stale, rows: [{iso2, notice_type, total, error}] }
 */
export async function getInterpolNationality() {
  const res = await fetch('/api/data/interpol-nationality');
  if (!res.ok) return { built: null, rows: [] };
  return res.json();
}
