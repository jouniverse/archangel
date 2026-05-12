/* ============================================================
   ARCHANGEL — Text Scramble Component
   Custom implementation (no premium GSAP plugin needed)
   ============================================================ */

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*<>[]{}';
const CHARS_LOW = 'abcdefghijklmnopqrstuvwxyz0123456789░▒▓█▄▀■□';

/**
 * Animate text scramble reveal on an element.
 * @param {HTMLElement} el - Target element
 * @param {string} finalText - The text to reveal
 * @param {object} opts
 *   opts.duration   {number} ms — default 800
 *   opts.chars      {string} — character set to use
 *   opts.onComplete {function} — called when done
 * @returns {function} cancel — call to abort animation
 */
export function scramble(el, finalText, opts = {}) {
  const {
    duration   = 800,
    chars      = CHARS,
    onComplete = null,
  } = opts;

  const frameInterval = 40; // ~25fps
  const totalFrames   = Math.round(duration / frameInterval);
  let   frame         = 0;
  let   timerId       = null;

  function randomChar() {
    return chars[Math.floor(Math.random() * chars.length)];
  }

  function render() {
    const progress = frame / totalFrames;
    const revealCount = Math.floor(progress * finalText.length);
    let output = '';

    for (let i = 0; i < finalText.length; i++) {
      if (finalText[i] === ' ') {
        output += ' ';
      } else if (i < revealCount) {
        output += finalText[i];
      } else {
        output += randomChar();
      }
    }

    el.textContent = output;

    frame++;
    if (frame > totalFrames) {
      el.textContent = finalText;
      if (onComplete) onComplete();
      return;
    }
    timerId = setTimeout(render, frameInterval);
  }

  render();

  return function cancel() {
    clearTimeout(timerId);
    el.textContent = finalText;
  };
}

/**
 * Apply scramble reveal to all elements with [data-scramble] attribute
 * that haven't been revealed yet.
 */
export function revealAll(root = document) {
  root.querySelectorAll('[data-scramble]').forEach(el => {
    if (el.dataset.scrambled) return;
    el.dataset.scrambled = '1';
    const text = el.dataset.scramble || el.textContent;
    el.textContent = '';
    scramble(el, text, { duration: 600 });
  });
}

/**
 * Init: observe DOM for new [data-scramble] elements as views mount.
 */
let observer = null;

export function initScramble() {
  if (observer) observer.disconnect();

  observer = new MutationObserver(mutations => {
    mutations.forEach(m => {
      m.addedNodes.forEach(node => {
        if (node.nodeType !== 1) return;
        // Scramble the node itself if it has the attribute
        if (node.matches?.('[data-scramble]') && !node.dataset.scrambled) {
          node.dataset.scrambled = '1';
          const text = node.dataset.scramble || node.textContent;
          node.textContent = '';
          scramble(node, text, { duration: 600 });
        }
        // Scramble children
        node.querySelectorAll?.('[data-scramble]').forEach(el => {
          if (el.dataset.scrambled) return;
          el.dataset.scrambled = '1';
          const text = el.dataset.scramble || el.textContent;
          el.textContent = '';
          scramble(el, text, { duration: 600 });
        });
      });
    });
  });

  observer.observe(document.body, { childList: true, subtree: true });
}
