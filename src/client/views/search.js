/**
 * ARCHANGEL — SENTINEL View
 * Search terminal for FBI + Interpol notices
 *
 * Features:
 *   - CLI-style search input with blinking cursor
 *   - Filter panel: source, sex, nationality, age range
 *   - Result card grid with thumbnail, name, charges, tags
 *   - Pagination
 *   - Keyboard: Enter to search, Escape to clear
 */

import { getWanted, normaliseWanted }          from '../services/fbi.js';
import { getRedNotices, getYellowNotices, getUNNotices, normaliseNotice } from '../services/interpol.js';
import { scramble }                             from '../components/scramble.js';

const PAGE_SIZE = 20;

// ── Template ──────────────────────────────────────────────────

function renderShell() {
  return `
<div class="sentinel-layout">
  <div class="sentinel-top">
    <div class="module">
      <div class="module__header">
        <span class="module__id">SEN-01</span>
        <span class="module__title" data-scramble="SUBJECT SEARCH TERMINAL">SUBJECT SEARCH TERMINAL</span>
        <span class="module__status pulse-cyan">ONLINE</span>
      </div>
      <div class="module__body">
        <div class="cli-input-wrap" id="cli-wrap">
          <span class="cli-input-wrap__prompt">ARCHANGEL://SENTINEL &gt;</span>
          <input
            class="cli-input-wrap__input"
            id="search-input"
            type="text"
            spellcheck="false"
            autocomplete="off"
            placeholder="ENTER SUBJECT NAME, ALIAS, OR CHARGE..."
            aria-label="Search subjects"
          />
        </div>
      </div>
    </div>
  </div>

  <div class="sentinel-filters" id="sentinel-filters">
    <div class="filter-group">
      <label class="filter-select__label uppercase-label">SOURCE</label>
      <div class="filter-select-row">
        <label class="filter-tag-toggle"><input type="checkbox" name="source" value="fbi" checked /><span>FBI</span></label>
        <label class="filter-tag-toggle"><input type="checkbox" name="source" value="interpol_red" checked /><span>INTERPOL RED</span></label>
        <label class="filter-tag-toggle"><input type="checkbox" name="source" value="interpol_yellow" /><span>YELLOW NOTICE</span></label>
        <label class="filter-tag-toggle"><input type="checkbox" name="source" value="interpol_un" /><span>UN SANCTIONS</span></label>
      </div>
    </div>
    <div class="filter-group">
      <label class="filter-select__label uppercase-label">SEX</label>
      <select class="filter-select" id="filter-sex" aria-label="Filter by sex">
        <option value="">ALL</option>
        <option value="male">MALE</option>
        <option value="female">FEMALE</option>
      </select>
    </div>
    <div class="filter-group">
      <label class="filter-select__label uppercase-label">NATIONALITY</label>
      <input class="filter-select" id="filter-nationality" type="text" placeholder="ISO CODE e.g. US" maxlength="3" aria-label="Filter by nationality" />
    </div>
    <div class="filter-group filter-group--age">
      <label class="filter-select__label uppercase-label">AGE RANGE</label>
      <input class="filter-select filter-select--short" id="filter-age-min" type="number" min="1" max="120" placeholder="MIN" aria-label="Min age" />
      <span class="text-dim">—</span>
      <input class="filter-select filter-select--short" id="filter-age-max" type="number" min="1" max="120" placeholder="MAX" aria-label="Max age" />
    </div>
    <button class="btn btn--primary" id="btn-search">EXECUTE</button>
    <button class="btn btn--ghost" id="btn-clear">CLEAR</button>
  </div>

  <div class="sentinel-results-header" id="results-header" hidden>
    <span class="uppercase-label text-muted" id="results-count-label">0 SUBJECTS</span>
    <div class="pagination" id="pagination-top"></div>
  </div>

  <div class="sentinel-grid" id="results-grid">
    <div class="state-empty" id="empty-state">
      <span class="text-dim cli-cursor">AWAITING QUERY INPUT</span>
    </div>
  </div>

  <div class="pagination-bottom" id="pagination-bottom"></div>
</div>
`;
}

function renderCard(subject) {
  const source     = subject.source === 'fbi' ? 'FBI' : 'INTERPOL';
  const typeTag    = subject.noticeType
    ? `<span class="tag tag--danger">${subject.noticeType.toUpperCase()} NOTICE</span>`
    : `<span class="tag tag--danger">WANTED</span>`;
  const sourceTag  = `<span class="tag tag--outline">${source}</span>`;
  const sexTag     = subject.sex ? `<span class="tag tag--muted">${subject.sex.toUpperCase()}</span>` : '';
  const thumb      = subject.thumbnail
    ? `<img class="card__thumb" src="${escapeHtml(subject.thumbnail)}" alt="${escapeHtml(subject.name)}" loading="lazy" />`
    : `<div class="card__thumb card__thumb--placeholder"><span>NO IMAGE</span></div>`;

  const encId  = encodeURIComponent(subject.id);
  const link   = `#/profile/${subject.source}/${encId}`;

  return `
<a class="card" href="${link}" aria-label="View profile: ${escapeHtml(subject.name)}">
  ${thumb}
  <div class="card__body">
    <div class="card__header">
      <span class="card__code mono text-dim">${escapeHtml(subject.id.slice(0, 20))}</span>
      <div class="card__tags">${typeTag}${sourceTag}${sexTag}</div>
    </div>
    <p class="card__name" data-scramble="${escapeHtml(subject.name)}">${escapeHtml(subject.name)}</p>
    <p class="card__meta">
      ${subject.nationality ? `<span class="text-muted uppercase-label">${escapeHtml(subject.nationality)}</span>` : ''}
      ${subject.dob ? `<span class="text-dim">DOB: ${escapeHtml(subject.dob)}</span>` : ''}
    </p>
    ${subject.charges ? `<p class="card__charges text-dim">${escapeHtml(subject.charges.slice(0, 140))}${subject.charges.length > 140 ? '…' : ''}</p>` : ''}
    ${subject.reward && subject.rewardMax > 0 ? `<p class="card__reward text-danger">REWARD: ${escapeHtml(subject.reward)}</p>` : ''}
  </div>
</a>
`;
}

function renderPagination(page, totalPages, targetId) {
  if (totalPages <= 1) return '';
  const prev = page > 1
    ? `<button class="pagination__btn" data-page="${page - 1}" aria-label="Previous page">◀ PREV</button>`
    : `<button class="pagination__btn" disabled>◀ PREV</button>`;
  const next = page < totalPages
    ? `<button class="pagination__btn" data-page="${page + 1}" aria-label="Next page">NEXT ▶</button>`
    : `<button class="pagination__btn" disabled>NEXT ▶</button>`;
  return `${prev}<span class="pagination__info mono">${page} / ${totalPages}</span>${next}`;
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ── State ─────────────────────────────────────────────────────

let state = {
  results:     [],
  total:       0,
  page:        1,
  totalPages:  1,
  loading:     false,
  query:       '',
  filters:     { sources: ['fbi', 'interpol_red'], sex: '', nationality: '', ageMin: '', ageMax: '' },
};

// ── Fetch helpers ─────────────────────────────────────────────

async function fetchAll(query, filters, page) {
  const { sources, sex, nationality, ageMin, ageMax } = filters;
  const results = [];

  const tasks = [];

  if (sources.includes('fbi')) {
    tasks.push(
      getWanted({
        title:      query || undefined,
        sex:        sex   || undefined,
        possible_countries: nationality || undefined,
        age_min:    ageMin || undefined,
        age_max:    ageMax || undefined,
        page,
        pageSize:   PAGE_SIZE,
      })
      .then(res => (res.items || []).map(normaliseWanted))
      .catch(() => [])
    );
  }

  if (sources.includes('interpol_red')) {
    tasks.push(
      getRedNotices({
        freeText:    query       || undefined,
        sexId:       sex === 'male' ? 'M' : sex === 'female' ? 'F' : undefined,
        nationality: nationality || undefined,
        ageMin:      ageMin || undefined,
        ageMax:      ageMax || undefined,
        page,
        resultPerPage: PAGE_SIZE,
      })
      .then(res => (res._embedded?.notices || []).map(n => normaliseNotice(n, 'red')))
      .catch(() => [])
    );
  }

  if (sources.includes('interpol_yellow')) {
    tasks.push(
      getYellowNotices({
        freeText:    query       || undefined,
        sexId:       sex === 'male' ? 'M' : sex === 'female' ? 'F' : undefined,
        nationality: nationality || undefined,
        page,
        resultPerPage: PAGE_SIZE,
      })
      .then(res => (res._embedded?.notices || []).map(n => normaliseNotice(n, 'yellow')))
      .catch(() => [])
    );
  }

  if (sources.includes('interpol_un')) {
    tasks.push(
      getUNNotices({
        name: query || undefined,
        page,
        resultPerPage: PAGE_SIZE,
      })
      .then(res => (res._embedded?.notices || []).map(n => normaliseNotice(n, 'un')))
      .catch(() => [])
    );
  }

  const chunks = await Promise.all(tasks);
  chunks.forEach(c => results.push(...c));
  return results;
}

// ── Render ────────────────────────────────────────────────────

function updateGrid(container) {
  const grid = container.querySelector('#results-grid');
  if (!grid) return;

  if (state.loading) {
    grid.innerHTML = `<div class="state-loading"><span class="loading-bar" style="width:100%"></span></div>`;
    return;
  }

  if (!state.results.length) {
    grid.innerHTML = `<div class="state-empty"><span class="text-dim cli-cursor">NO SUBJECTS FOUND</span></div>`;
    return;
  }

  grid.innerHTML = state.results.map(renderCard).join('');
  // Trigger scramble on newly rendered names
  grid.querySelectorAll('[data-scramble]').forEach(el => {
    const text = el.dataset.scramble;
    scramble(el, text, { duration: 600 });
  });
}

function updatePagination(container) {
  const header = container.querySelector('#results-header');
  const topPag = container.querySelector('#pagination-top');
  const botPag = container.querySelector('#pagination-bottom');
  const label  = container.querySelector('#results-count-label');

  if (!state.results.length && !state.loading) {
    header.hidden = true;
    botPag.innerHTML = '';
    return;
  }

  header.hidden = false;
  if (label) label.textContent = `${state.results.length} SUBJECTS RETRIEVED`;
  const html = renderPagination(state.page, state.totalPages, 'pag');
  if (topPag) topPag.innerHTML = html;
  if (botPag) botPag.innerHTML = html;
}

// ── Event wiring ──────────────────────────────────────────────

function getFilters(container) {
  const sources = [...container.querySelectorAll('input[name="source"]:checked')]
    .map(el => el.value);
  return {
    sources,
    sex:         container.querySelector('#filter-sex')?.value || '',
    nationality: container.querySelector('#filter-nationality')?.value.toUpperCase().trim() || '',
    ageMin:      container.querySelector('#filter-age-min')?.value || '',
    ageMax:      container.querySelector('#filter-age-max')?.value || '',
  };
}

async function doSearch(container) {
  if (state.loading) return;
  state.query   = container.querySelector('#search-input')?.value.trim() || '';
  state.filters = getFilters(container);
  state.page    = 1;
  state.loading = true;
  updateGrid(container);

  const results    = await fetchAll(state.query, state.filters, state.page);
  state.results    = results;
  state.total      = results.length;
  state.totalPages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  state.loading    = false;

  updateGrid(container);
  updatePagination(container);
}

function changePage(container, newPage) {
  if (newPage < 1 || newPage > state.totalPages) return;
  state.page = newPage;
  // Re-run search with new page param
  state.loading = true;
  updateGrid(container);
  fetchAll(state.query, state.filters, newPage).then(results => {
    state.results    = results;
    state.loading    = false;
    updateGrid(container);
    updatePagination(container);
    container.querySelector('#results-grid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

// ── Mount / teardown ──────────────────────────────────────────

export function mount(container) {
  container.innerHTML = renderShell();

  const input   = container.querySelector('#search-input');
  const btnSearch = container.querySelector('#btn-search');
  const btnClear  = container.querySelector('#btn-clear');

  // Auto-focus search input
  input?.focus();

  // Scramble the module title
  const title = container.querySelector('[data-scramble]');
  if (title) scramble(title, title.dataset.scramble, { duration: 1000 });

  // Enter to search
  input?.addEventListener('keydown', e => {
    if (e.key === 'Enter') doSearch(container);
    if (e.key === 'Escape') {
      input.value = '';
      container.querySelector('#results-grid').innerHTML =
        `<div class="state-empty"><span class="text-dim cli-cursor">AWAITING QUERY INPUT</span></div>`;
      container.querySelector('#results-header').hidden = true;
    }
  });

  btnSearch?.addEventListener('click', () => doSearch(container));
  btnClear?.addEventListener('click', () => {
    input.value = '';
    container.querySelector('#filter-sex').value = '';
    container.querySelector('#filter-nationality').value = '';
    container.querySelector('#filter-age-min').value = '';
    container.querySelector('#filter-age-max').value = '';
    container.querySelectorAll('input[name="source"]').forEach((cb, i) => {
      cb.checked = i < 2; // reset to FBI + Interpol Red
    });
    state.results = [];
    state.total   = 0;
    updateGrid(container);
    container.querySelector('#results-header').hidden = true;
    container.querySelector('#pagination-bottom').innerHTML = '';
  });

  // Pagination delegation
  container.addEventListener('click', e => {
    const btn = e.target.closest('.pagination__btn[data-page]');
    if (btn) changePage(container, parseInt(btn.dataset.page));
  });

  // Run an initial empty search to show most-wanted by default
  doSearch(container);

  // Teardown: nothing async to cancel
  return () => {};
}

export const mountSentinel = mount;
export default { mount };
