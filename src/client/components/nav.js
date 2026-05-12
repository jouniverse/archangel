/* ============================================================
   ARCHANGEL — HUD Navigation Component
   ============================================================ */

let glitchTimers = [];

function triggerGlitch(el) {
  el.classList.add('is-glitching');
  const t = setTimeout(() => el.classList.remove('is-glitching'), 300);
  glitchTimers.push(t);
}

export function initNav() {
  const links = document.querySelectorAll('.hud-nav__link');

  links.forEach(link => {
    link.addEventListener('mouseenter', () => triggerGlitch(link));
  });

  // Update active link on hash change
  window.addEventListener('hashchange', updateActiveLink);
  updateActiveLink();
}

function updateActiveLink() {
  const hash = window.location.hash || '#/';
  const links = document.querySelectorAll('.hud-nav__link');

  links.forEach(link => {
    const href = link.getAttribute('href');
    let active = false;

    if (href === '#/' && (hash === '#/' || hash === '#' || hash === '')) {
      active = true;
    } else if (href !== '#/' && hash.startsWith(href)) {
      active = true;
    }

    link.classList.toggle('is-active', active);
    link.setAttribute('aria-current', active ? 'page' : 'false');
  });
}
