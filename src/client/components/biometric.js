/* ============================================================
   ARCHANGEL — Biometric Frame Component
   Image cycling "database scan → match found" animation
   ============================================================ */

/**
 * Mount a biometric scanning frame into a container.
 * @param {HTMLElement} container
 * @param {string[]} images — array of image URLs to cycle through
 * @param {string} finalImage — the "matched" image URL (or first of images)
 * @returns {function} teardown
 */
export function mountBiometric(container, images = [], finalImage = null) {
  const match = finalImage || images[0] || null;

  container.innerHTML = `
    <div class="biometric" aria-label="Biometric scan in progress">
      <div class="biometric__frame scan-beam scanline-overlay">
        <img class="biometric__img" src="" alt="Subject image" />
        <div class="biometric__placeholder" aria-hidden="true">
          <svg viewBox="0 0 100 120" fill="none" xmlns="http://www.w3.org/2000/svg" width="60">
            <rect x="10" y="8"  width="80" height="90" rx="0" stroke="#00dbe9" stroke-width="1" opacity="0.3"/>
            <circle cx="50" cy="42" r="22" stroke="#00dbe9" stroke-width="1" opacity="0.4"/>
            <line x1="20" y1="75" x2="80" y2="75" stroke="#00dbe9" stroke-width="0.5" opacity="0.3"/>
            <line x1="20" y1="82" x2="80" y2="82" stroke="#00dbe9" stroke-width="0.5" opacity="0.2"/>
            <line x1="20" y1="89" x2="60" y2="89" stroke="#00dbe9" stroke-width="0.5" opacity="0.2"/>
          </svg>
        </div>

        <!-- Corner targeting reticles -->
        <div class="biometric__corner biometric__corner--tl"></div>
        <div class="biometric__corner biometric__corner--tr"></div>
        <div class="biometric__corner biometric__corner--bl"></div>
        <div class="biometric__corner biometric__corner--br"></div>

        <!-- Targeting crosshairs -->
        <div class="biometric__reticle"></div>
      </div>

      <div class="biometric__status">
        <span class="biometric__status-label uppercase-label" id="bio-status-label">SCANNING DATABASE</span>
        <div class="loading-bar biometric__loading-bar"></div>
      </div>
    </div>
  `;

  const imgEl      = container.querySelector('.biometric__img');
  const placeholder = container.querySelector('.biometric__placeholder');
  const statusLabel = container.querySelector('#bio-status-label');

  if (!images.length && !match) {
    // No images — show anonymous mask
    imgEl.src = '/assets/anonymous-mask.jpeg';
    imgEl.style.opacity = '0.7';
    imgEl.style.filter  = 'grayscale(60%) contrast(1.1)';
    placeholder.style.display = 'none';
    return () => {};
  }

  // Phase 1: cycle through images at speed (simulate DB scan)
  let cycleIdx = 0;
  let cycleTimer = null;
  const cycleImages = images.length > 1 ? images : generateFakeImageList(match);

  imgEl.style.opacity    = '0.6';
  imgEl.style.filter     = 'grayscale(80%) contrast(1.2)';
  placeholder.style.display = 'none';

  function cycleTick() {
    const src = cycleImages[cycleIdx % cycleImages.length];
    imgEl.src = src;
    imgEl.onerror = () => { imgEl.src = '/assets/anonymous-mask.jpeg'; imgEl.onerror = null; };
    cycleIdx++;
  }

  cycleTick();
  cycleTimer = setInterval(cycleTick, 120);

  // Phase 2: after ~2s, "match found"
  const matchTimer = setTimeout(() => {
    clearInterval(cycleTimer);

    if (match) {
      imgEl.src     = match;
      imgEl.style.opacity = '1';
      imgEl.style.filter  = 'grayscale(20%) contrast(1.1)';
      imgEl.style.display = 'block';
      imgEl.onerror = () => {
        imgEl.src = '/assets/anonymous-mask.jpeg';
        imgEl.onerror = null;
        placeholder.style.display = 'none';
      };
    }

    if (statusLabel) {
      statusLabel.textContent   = 'MATCH CONFIRMED';
      statusLabel.style.color   = 'var(--color-secondary)';
    }
  }, 2200);

  return function teardown() {
    clearInterval(cycleTimer);
    clearTimeout(matchTimer);
  };
}

/**
 * When only one real image, generate a short list of placeholder data URIs
 * to make cycling look plausible.
 */
function generateFakeImageList(realSrc) {
  // Just repeat the real image with manipulated filters — visual only
  return realSrc ? [realSrc, realSrc, realSrc] : [];
}
