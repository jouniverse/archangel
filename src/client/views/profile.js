/**
 * ARCHANGEL — WRAITH View
 * Deep-dive intelligence dossier for a single subject
 *
 * Route: #/profile/:source/:id
 * Sources: 'fbi' | 'interpol'
 *
 * Sections:
 *   - Biometric scanning frame (image cycling)
 *   - Identity panel: aliases, dob, nationality, physical description
 *   - Charges / warrants panel
 *   - Country context: flag, crime stats sparklines
 *   - Back button
 */

import { getWantedById, normaliseWanted }                         from '../services/fbi.js';
import { getRedNoticeById, getRedNoticeImages, normaliseNotice }   from '../services/interpol.js';
import { getCountryCrimeData, getTimeSeries }                      from '../services/crime-data.js';
import { mountBiometric }                                          from '../components/biometric.js';
import { scramble }                                                from '../components/scramble.js';
import { countUp }                                                 from '../components/sequencer.js';

// ── Helpers ───────────────────────────────────────────────────

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function renderField(label, value) {
  if (!value) return '';
  return `
<div class="dossier-field">
  <span class="dossier-field__label uppercase-label text-muted">${escapeHtml(label)}</span>
  <span class="dossier-field__value data-value">${escapeHtml(value)}</span>
</div>`;
}

function renderSparkline(series, label) {
  if (!series.length) return '';
  const vals   = series.map(d => d.value);
  const maxVal = Math.max(...vals, 0.001);
  const w = 120, h = 36;
  const pts = series.map((d, i) => {
    const x = (i / Math.max(series.length - 1, 1)) * w;
    const y = h - (d.value / maxVal) * h;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  const latest = vals[vals.length - 1];

  return `
<div class="sparkline-block">
  <span class="uppercase-label text-muted">${escapeHtml(label)}</span>
  <svg class="sparkline" viewBox="0 0 ${w} ${h}" aria-label="${escapeHtml(label)} trend">
    <polyline points="${pts}" fill="none" stroke="var(--color-primary)" stroke-width="1.5" />
  </svg>
  <span class="sparkline__val mono text-primary">${typeof latest === 'number' ? latest.toFixed(2) : latest}</span>
</div>`;
}

function renderCountrySection(iso3, crimeData) {
  const flagUrl = iso3
    ? `https://flagsapi.com/${iso3.slice(0, 2)}/flat/64.png`
    : '';

  const homicideSeries  = crimeData ? getTimeSeries(crimeData, 'homicide', iso3) : [];
  const corruptionSeries = crimeData ? getTimeSeries(crimeData, 'corruption', iso3) : [];
  const trafficSeries   = crimeData ? getTimeSeries(crimeData, 'human_trafficking', iso3) : [];

  return `
<div class="module country-context" id="country-module">
  <div class="module__header">
    <span class="module__id">CTX-03</span>
    <span class="module__title">COUNTRY CONTEXT</span>
  </div>
  <div class="module__body">
    <div class="country-header">
      ${flagUrl ? `<img class="country-flag" src="${escapeHtml(flagUrl)}" alt="${escapeHtml(iso3)} flag" loading="lazy" />` : ''}
      <span class="data-value text-primary" id="country-code-label">${escapeHtml(iso3)}</span>
    </div>
    <div class="sparkline-row">
      ${renderSparkline(homicideSeries,   'HOMICIDE RATE / 100K')}
      ${renderSparkline(corruptionSeries, 'CORRUPTION INDEX')}
      ${renderSparkline(trafficSeries,    'HUMAN TRAFFICKING')}
    </div>
    ${!homicideSeries.length && !corruptionSeries.length
      ? '<p class="text-dim" style="font-size:var(--text-sm)">NO COUNTRY CRIME DATA AVAILABLE</p>'
      : ''}
  </div>
</div>`;
}

// ── Main render ───────────────────────────────────────────────

function renderProfile(subject, images, crimeData) {
  const iso3First = (subject.countries?.[0] || subject.nationality || '').slice(0, 3).toUpperCase();

  const physFields = [
    ['HAIR',   subject.hair],
    ['EYES',   subject.eyes],
    ['HEIGHT', subject.height],
    ['WEIGHT', subject.weight],
    ['BUILD',  subject.classification],
  ].filter(([, v]) => v);

  const idFields = [
    ['DATE OF BIRTH',   subject.dob],
    ['PLACE OF BIRTH',  subject.placeOfBirth],
    ['NATIONALITY',     subject.nationality],
    ['SEX',             subject.sex],
    ['STATUS',          subject.status?.toUpperCase()],
  ];

  const warrantItems = (subject.warrants || []).map(w =>
    `<li class="warrant-item">
      <span class="tag tag--danger">WARRANT</span>
      ${w.issuing_country_id ? `<span class="text-muted uppercase-label">${escapeHtml(w.issuing_country_id)}</span>` : ''}
      ${w.charge ? `<span class="text-dim">${escapeHtml(w.charge)}</span>` : ''}
    </li>`
  ).join('');

  return `
<div class="wraith-layout">

  <div class="wraith-back-row">
    <a class="btn btn--ghost" href="#/search" aria-label="Back to search">◀ BACK TO SENTINEL</a>
    <span class="uppercase-label text-dim" id="subject-id-label">${escapeHtml(subject.id)}</span>
  </div>

  <div class="wraith-grid">

    <!-- LEFT: Biometric frame -->
    <div class="wraith-biometric" id="biometric-mount"></div>

    <!-- RIGHT: Identity dossier -->
    <div class="wraith-dossier">

      <div class="module" id="identity-module">
        <div class="module__header">
          <span class="module__id">ID-01</span>
          <span class="module__title">SUBJECT IDENTITY</span>
          <span class="module__status ${subject.source === 'fbi' ? 'pulse-danger' : 'pulse-cyan'}">
            ${escapeHtml(subject.source?.toUpperCase())}
          </span>
        </div>
        <div class="module__body">
          <h1 class="dossier__name" id="subject-name">${escapeHtml(subject.name)}</h1>
          <div class="dossier-fields dossier-fields--2col">
            ${idFields.map(([l, v]) => renderField(l, v)).join('')}
          </div>
          ${physFields.length ? `
          <div class="divider"></div>
          <p class="uppercase-label text-muted" style="margin-bottom:var(--space-2)">PHYSICAL DESCRIPTION</p>
          <div class="dossier-fields dossier-fields--3col">
            ${physFields.map(([l, v]) => renderField(l, v)).join('')}
          </div>` : ''}
        </div>
      </div>

      ${subject.charges || subject.caution ? `
      <div class="module" id="charges-module">
        <div class="module__header">
          <span class="module__id">CHG-02</span>
          <span class="module__title">CHARGES / CAUTION</span>
        </div>
        <div class="module__body">
          ${subject.charges ? `<p class="text-dim dossier-text">${escapeHtml(subject.charges)}</p>` : ''}
          ${subject.caution ? `<p class="text-danger dossier-text"><strong>CAUTION:</strong> ${escapeHtml(subject.caution)}</p>` : ''}
          ${subject.rewardMax > 0 ? `
          <div class="reward-banner">
            <span class="tag tag--success">REWARD OFFERED</span>
            <span class="data-value text-primary" id="reward-val">$0</span>
          </div>` : ''}
          ${warrantItems ? `<ul class="warrant-list">${warrantItems}</ul>` : ''}
        </div>
      </div>` : ''}

      ${subject.fieldOffices?.length ? `
      <div class="module">
        <div class="module__header">
          <span class="module__id">FO-04</span>
          <span class="module__title">FIELD OFFICES</span>
        </div>
        <div class="module__body">
          <div class="tag-row">
            ${subject.fieldOffices.map(fo => `<span class="tag tag--outline">${escapeHtml(fo.toUpperCase())}</span>`).join('')}
          </div>
        </div>
      </div>` : ''}

    </div>
  </div>

  <!-- Full-width country context -->
  ${renderCountrySection(iso3First, crimeData)}

</div>`;
}

function renderError(message) {
  return `
<div class="page__inner">
  <div class="state-error">
    <span class="text-danger uppercase-label">SUBJECT NOT FOUND</span>
    <p class="text-dim">${escapeHtml(message)}</p>
    <a class="btn btn--ghost" href="#/search">◀ RETURN TO SENTINEL</a>
  </div>
</div>`;
}

function renderLoader() {
  return `
<div class="page__inner">
  <div class="state-loading">
    <div class="loading-bar" style="width:100%;max-width:400px"></div>
    <p class="text-dim uppercase-label" style="margin-top:var(--space-4)">RETRIEVING SUBJECT FILE…</p>
  </div>
</div>`;
}

// ── Data loading ──────────────────────────────────────────────

async function loadSubject(source, id) {
  if (source === 'fbi') {
    const data = await getWantedById(id);
    return normaliseWanted(data);
  }
  if (source === 'interpol') {
    // Determine notice type from id prefix or just try red first
    const data = await getRedNoticeById(id);
    return normaliseNotice(data, 'red');
  }
  throw new Error(`Unknown source: ${source}`);
}

async function loadImages(source, id) {
  if (source === 'fbi') return [];   // FBI images already in the wanted record
  if (source === 'interpol') {
    const res = await getRedNoticeImages(id);
    return (res._embedded?.images || []).map(img => img._links?.self?.href || '').filter(Boolean);
  }
  return [];
}

// ── Mount / teardown ──────────────────────────────────────────

export async function mount(container, params = {}) {
  const { source, id } = params;
  if (!source || !id) {
    container.innerHTML = renderError('Missing source or subject ID');
    return () => {};
  }

  container.innerHTML = renderLoader();

  let biometricTeardown = null;

  try {
    const decodedId = decodeURIComponent(id);

    // Load subject + images + crime data in parallel
    const [subject, extraImages, crimeData] = await Promise.all([
      loadSubject(source, decodedId),
      loadImages(source, decodedId).catch(() => []),
      // No iso3 yet — load after subject returns
      Promise.resolve(null),
    ]);

    // Determine iso3 for country data
    const iso3 = (subject.countries?.[0] || subject.nationality || '').slice(0, 3).toUpperCase();
    let countryData = null;
    if (iso3.length >= 2) {
      countryData = await getCountryCrimeData(iso3).catch(() => null);
    }

    container.innerHTML = renderProfile(subject, extraImages, countryData);

    // Scramble subject name
    const nameEl = container.querySelector('#subject-name');
    if (nameEl) scramble(nameEl, subject.name, { duration: 1200 });

    // Reward counter
    if (subject.rewardMax > 0) {
      const rewardEl = container.querySelector('#reward-val');
      if (rewardEl) countUp(rewardEl, subject.rewardMax, { prefix: '$', suffix: '', duration: 2000 });
    }

    // Mount biometric
    const biometricMount = container.querySelector('#biometric-mount');
    if (biometricMount) {
      const allImages  = [...(subject.images || []), ...extraImages];
      const finalImage = allImages[0] || '';
      // cycle through first 6 images or use fallbacks
      const cycleImages = allImages.length > 1 ? allImages : ['', '', finalImage];
      biometricTeardown = mountBiometric(biometricMount, cycleImages, finalImage);
    }

  } catch (err) {
    console.error('[wraith]', err);
    container.innerHTML = renderError(err.message);
  }

  return () => {
    if (biometricTeardown) biometricTeardown();
  };
}

export const mountWraith = mount;
export default { mount };
