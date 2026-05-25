/**
 * ARCHANGEL — FBI API Client Service
 * Calls the backend proxy at /api/fbi/*
 */

const BASE = '/api/fbi';
const SESSION_TTL = 5 * 60 * 1000; // 5 min cache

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
    throw new Error(err.error || `FBI API error ${res.status}`);
  }
  const data = await res.json();
  cacheSet(url, data);
  return data;
}

/**
 * Get paginated list of wanted persons.
 * @param {object} params
 */
export async function getWanted(params = {}) {
  const qs = new URLSearchParams();
  const allowed = [
    'title', 'field_offices', 'person_classification', 'poster_classification',
    'status', 'possible_countries', 'possible_states', 'sex', 'race', 'build',
    'eyes', 'hair', 'height_min', 'height_max', 'weight_min', 'weight_max',
    'age_min', 'age_max', 'reward_min', 'reward_max', 'page', 'pageSize',
    'sort_on', 'sort_order',
  ];
  allowed.forEach(k => { if (params[k]) qs.set(k, params[k]); });
  const url = `${BASE}/wanted${qs.toString() ? '?' + qs : ''}`;
  return apiFetch(url);
}

/**
 * Get a single wanted person by UID.
 * @param {string} id
 */
export async function getWantedById(id) {
  return apiFetch(`${BASE}/wanted/${encodeURIComponent(id)}`);
}

/**
 * Get paginated list of art crimes.
 * @param {object} params
 */
export async function getArtCrimes(params = {}) {
  const qs = new URLSearchParams();
  const allowed = [
    'title', 'crimeCategory', 'maker', 'materials', 'measurements',
    'period', 'additionalData', 'page', 'pageSize', 'sort_on', 'sort_order',
  ];
  allowed.forEach(k => { if (params[k]) qs.set(k, params[k]); });
  const url = `${BASE}/artcrimes${qs.toString() ? '?' + qs : ''}`;
  return apiFetch(url);
}

/**
 * Get a single art crime record.
 * @param {string} id
 */
export async function getArtCrimeById(id) {
  return apiFetch(`${BASE}/artcrimes/${encodeURIComponent(id)}`);
}

// ── Data normalisation helpers ────────────────────────────────

/**
 * Normalise a WantedPerson object from the FBI response into a flat
 * "common subject" shape used across the app.
 */
export function normaliseWanted(item) {
  return {
    source:       'fbi',
    id:           item.uid || item.pathId || '',
    name:         item.title || 'UNKNOWN',
    forename:     '',
    surname:      item.title || '',
    dob:          item.dates_of_birth_used?.[0] || '',
    nationality:  item.nationality || '',
    sex:          item.sex || '',
    status:       item.status || 'wanted',
    classification: item.person_classification || '',
    // Separate text fields — each displayed in its own block in Wraith
    charges:      item.description || '',
    caution:      item.caution || '',
    details:      item.details || '',
    remarks:      item.remarks || '',
    description:  item.description || '',
    warningMessage: item.warning_message || '',
    scarsAndMarks:  item.scars_and_marks || '',
    aliases:      item.aliases || [],
    subjects:     item.subjects || [],
    reward:       item.reward_text || '',
    rewardMax:    item.reward_max || 0,
    images:       (item.images || []).map(img => img.large || img.original || img.thumb).filter(Boolean),
    thumbnail:    item.images?.[0]?.thumb || '',
    fieldOffices: item.field_offices || [],
    locations:    item.locations || [],
    countries:    item.possible_countries || [],
    placeOfBirth: item.place_of_birth || '',
    hair:         item.hair || '',
    eyes:         item.eyes || '',
    height:       item.height_max ? `${item.height_max}"` : '',
    weight:       item.weight_max ? `${item.weight_max} lbs` : '',
    path:         item.path || '',
    modified:     item.modified || '',
    publication:  item.publication || '',
    files:        item.files || [],
    warrants:     [],
  };
}
