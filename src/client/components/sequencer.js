/* ============================================================
   ARCHANGEL — Data Sequencer Component
   Rolling number counter / scrolling data stream
   ============================================================ */

/**
 * Animate a numeric counter from 0 to target value.
 * @param {HTMLElement} el
 * @param {number} target
 * @param {object} opts
 *   opts.duration  {number} ms — default 1200
 *   opts.prefix    {string}
 *   opts.suffix    {string}
 *   opts.decimals  {number}
 */
export function countUp(el, target, opts = {}) {
  const {
    duration = 1200,
    prefix   = '',
    suffix   = '',
    decimals = 0,
  } = opts;

  const start     = performance.now();
  const startVal  = 0;
  let rafId = null;

  function easeOutExpo(t) {
    return t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
  }

  function update(now) {
    const elapsed  = now - start;
    const progress = Math.min(elapsed / duration, 1);
    const eased    = easeOutExpo(progress);
    const current  = startVal + (target - startVal) * eased;

    el.textContent = prefix + current.toFixed(decimals).toLocaleString() + suffix;

    if (progress < 1) {
      rafId = requestAnimationFrame(update);
    } else {
      el.textContent = prefix + target.toFixed(decimals).toLocaleString() + suffix;
    }
  }

  rafId = requestAnimationFrame(update);
  return () => { if (rafId) cancelAnimationFrame(rafId); };
}

/**
 * Create a scrolling data stream element (random hex/numbers cycling down).
 * @param {HTMLElement} container
 * @param {object} opts
 *   opts.rows     {number} — number of rows, default 12
 *   opts.interval {number} ms — default 80
 * @returns {function} stop
 */
export function startDataStream(container, opts = {}) {
  const { rows = 12, interval = 80 } = opts;

  const lines = [];
  for (let i = 0; i < rows; i++) {
    const div = document.createElement('div');
    div.className = 'data-stream__line';
    container.appendChild(div);
    lines.push(div);
  }

  function randomHex(len = 16) {
    return Array.from({ length: len }, () =>
      Math.floor(Math.random() * 16).toString(16).toUpperCase()
    ).join('');
  }

  function tick() {
    lines.forEach(line => {
      line.textContent = `0x${randomHex(8)}  ${randomHex(4)}  ${randomHex(4)}`;
    });
  }

  tick();
  const timerId = setInterval(tick, interval);
  return () => clearInterval(timerId);
}
