/* ============================================================
   ARCHANGEL — Main Entry + Hash Router
   ============================================================ */
import './styles/base.css';
import './styles/effects.css';
import './styles/components.css';

import { initCursor }   from './components/cursor.js';
import { initNav }      from './components/nav.js';
import { initScramble } from './components/scramble.js';
import { mountGhost }   from './views/dashboard.js';
import { mountSentinel } from './views/search.js';
import { mountOracle }  from './views/analytics.js';
import { mountWraith }  from './views/profile.js';

// ── Route table ──────────────────────────────────────────────
const routes = [
  { pattern: /^#\/$|^$|^#$/, view: 'ghost',    mount: mountGhost },
  { pattern: /^#\/search/,   view: 'sentinel', mount: mountSentinel },
  { pattern: /^#\/analytics/,view: 'oracle',   mount: mountOracle },
  { pattern: /^#\/profile\/([^/]+)\/(.+)$/, view: 'wraith', mount: mountWraith },
];

// ── DOM refs ─────────────────────────────────────────────────
const viewRoot   = document.getElementById('view-root');
const viewLoader = document.getElementById('view-loader');
const sysClock   = document.getElementById('sys-clock');

// ── Current view teardown ref ─────────────────────────────────
let currentTeardown = null;

// ── Router ────────────────────────────────────────────────────
async function navigate() {
  const hash = window.location.hash || '#/';

  // Find matching route
  let matched = null;
  let params  = {};
  for (const route of routes) {
    const m = hash.match(route.pattern);
    if (m) {
      matched = route;
      // Capture named capture groups (e.g. source/id for WRAITH)
      if (m[1]) params.source = m[1];
      if (m[2]) params.id     = decodeURIComponent(m[2]);
      break;
    }
  }

  // Fallback to GHOST
  if (!matched) {
    window.location.hash = '#/';
    return;
  }

  // Teardown previous view
  if (typeof currentTeardown === 'function') {
    currentTeardown();
    currentTeardown = null;
  }

  // Show loader
  showLoader();

  // Update nav active state
  document.querySelectorAll('.hud-nav__link').forEach(a => {
    a.classList.toggle('is-active', a.dataset.view === matched.view);
  });

  // Update WRAITH nav link href when visiting a profile
  const wraithNavLink = document.getElementById('nav-wraith');
  if (wraithNavLink && matched.view === 'wraith') {
    wraithNavLink.href = hash;
  }

  // Clear view root and mount new view
  viewRoot.innerHTML = '';
  viewRoot.classList.remove('view-transition');
  // Force reflow for re-trigger
  void viewRoot.offsetWidth;
  viewRoot.classList.add('view-transition');

  currentTeardown = await matched.mount(viewRoot, params);

  // Hide loader after a beat
  setTimeout(hideLoader, 200);
}

// ── Loader helpers ────────────────────────────────────────────
function showLoader() {
  viewLoader.style.display = 'block';
  // Remove and re-add to restart animation
  const bar = viewLoader.querySelector('.view-loader__bar');
  if (bar) {
    bar.style.animation = 'none';
    void bar.offsetWidth;
    bar.style.animation = '';
  }
}

function hideLoader() {
  viewLoader.style.display = 'none';
}

// ── Clock ──────────────────────────────────────────────────────
function updateClock() {
  if (!sysClock) return;
  const now = new Date();
  const hh  = String(now.getUTCHours()).padStart(2, '0');
  const mm  = String(now.getUTCMinutes()).padStart(2, '0');
  const ss  = String(now.getUTCSeconds()).padStart(2, '0');
  sysClock.textContent = `UTC ${hh}:${mm}:${ss}`;
}

// ── Init ──────────────────────────────────────────────────────
function init() {
  initCursor();
  initNav();
  initScramble();

  // Start clock
  updateClock();
  setInterval(updateClock, 1000);

  // Listen for hash changes
  window.addEventListener('hashchange', navigate);

  // Initial navigation
  navigate();
}

document.addEventListener('DOMContentLoaded', init);
