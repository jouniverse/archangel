/* ============================================================
   ARCHANGEL — Custom Cursor Component
   ============================================================ */

let cursorEl, outerEl, innerEl, crossH, crossV;
let mouseX = -100, mouseY = -100;
let outerX  = -100, outerY  = -100;
let rafId = null;
let isHovering = false;

const LERP_SPEED = 0.15;

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function tick() {
  outerX = lerp(outerX, mouseX, LERP_SPEED);
  outerY = lerp(outerY, mouseY, LERP_SPEED);

  if (cursorEl) {
    cursorEl.style.transform = `translate(${mouseX}px, ${mouseY}px)`;
  }
  if (outerEl) {
    outerEl.style.transform = `translate(${outerX - mouseX}px, ${outerY - mouseY}px)`;
  }

  rafId = requestAnimationFrame(tick);
}

function onMouseMove(e) {
  mouseX = e.clientX;
  mouseY = e.clientY;
}

function onMouseDown() {
  cursorEl?.classList.add('cursor--click');
}

function onMouseUp() {
  cursorEl?.classList.remove('cursor--click');
}

function onMouseEnterInteractive() {
  cursorEl?.classList.add('cursor--hover');
  isHovering = true;
}

function onMouseLeaveInteractive() {
  cursorEl?.classList.remove('cursor--hover');
  isHovering = false;
}

function onMouseLeaveWindow(e) {
  // Guard against false triggers (e.g. from WebGL canvas cursor:none transitions on macOS).
  // A real window-exit event has coordinates outside the viewport.
  const x = e.clientX, y = e.clientY;
  if (x >= 0 && y >= 0 && x <= window.innerWidth && y <= window.innerHeight) return;
  if (cursorEl) cursorEl.style.opacity = '0';
}

function onMouseEnterWindow() {
  if (cursorEl) cursorEl.style.opacity = '1';
}

// Attach interactive hover detection via delegation
function attachInteractiveListeners() {
  document.addEventListener('mouseover', (e) => {
    const target = e.target;
    if (
      target.tagName === 'A' ||
      target.tagName === 'BUTTON' ||
      target.tagName === 'INPUT' ||
      target.tagName === 'SELECT' ||
      target.tagName === 'TEXTAREA' ||
      target.closest('[data-interactive]') ||
      target.closest('.card') ||
      target.closest('.btn') ||
      target.closest('.hud-nav__link') ||
      target.closest('.pagination__btn')
    ) {
      onMouseEnterInteractive();
    }
  });

  document.addEventListener('mouseout', (e) => {
    const related = e.relatedTarget;
    if (!related) { onMouseLeaveInteractive(); return; }
    if (
      related.tagName === 'A' ||
      related.tagName === 'BUTTON' ||
      related.tagName === 'INPUT' ||
      related.tagName === 'SELECT' ||
      related.tagName === 'TEXTAREA' ||
      related.closest('[data-interactive]') ||
      related.closest('.card') ||
      related.closest('.btn') ||
      related.closest('.hud-nav__link') ||
      related.closest('.pagination__btn')
    ) {
      return; // still over an interactive
    }
    onMouseLeaveInteractive();
  });
}

export function initCursor() {
  cursorEl = document.getElementById('cursor');
  if (!cursorEl) return;

  outerEl = cursorEl.querySelector('.cursor__outer');
  innerEl = cursorEl.querySelector('.cursor__inner');
  crossH  = cursorEl.querySelector('.cursor__crosshair-h');
  crossV  = cursorEl.querySelector('.cursor__crosshair-v');

  // Use capture:true so the handler fires even when MapLibre stops event bubbling
  document.addEventListener('mousemove', onMouseMove, { capture: true, passive: true });
  document.addEventListener('mousedown', onMouseDown);
  document.addEventListener('mouseup',   onMouseUp);
  document.addEventListener('mouseleave', onMouseLeaveWindow);
  document.addEventListener('mouseenter', onMouseEnterWindow);
  attachInteractiveListeners();

  rafId = requestAnimationFrame(tick);
}

export function destroyCursor() {
  document.removeEventListener('mousemove', onMouseMove, { capture: true });
  document.removeEventListener('mousedown', onMouseDown);
  document.removeEventListener('mouseup',   onMouseUp);
  if (rafId) cancelAnimationFrame(rafId);
}
