/**
 * ARCHANGEL — Map Component
 * Wraps MapLibre GL JS (loaded via CDN in index.html)
 *
 * Dark tactical style using a self-hosted-compatible style JSON
 * backed by public OpenStreetMap tiles (no token required).
 */

const DARK_STYLE = {
  version: 8,
  name: 'archangel-dark',
  glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
  sources: {
    'osm-tiles': {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxzoom: 19,
    },
  },
  layers: [
    {
      id: 'osm-raster',
      type: 'raster',
      source: 'osm-tiles',
      paint: {
        'raster-opacity': 1,
        // CSS filter on the canvas element will handle darkening
      },
    },
  ],
};

let mapInstance = null;
let markersRef  = [];

/**
 * Mount a MapLibre GL map into `container`.
 * Returns { map, teardown }.
 */
export function mountMap(container) {
  // Guard: MapLibre must be loaded via CDN
  if (typeof maplibregl === 'undefined') {
    container.innerHTML = `<div class="state-error" style="height:100%;display:flex;align-items:center;justify-content:center">
      <span class="text-danger uppercase-label">MAPLIBRE NOT LOADED</span>
    </div>`;
    return { map: null, teardown: () => {} };
  }

  // Destroy previous instance
  if (mapInstance) {
    mapInstance.remove();
    mapInstance = null;
  }

  const map = new maplibregl.Map({
    container,
    style: DARK_STYLE,
    center: [12, 20],
    zoom: 2,
    minZoom: 1.5,
    maxZoom: 12,
    attributionControl: false,
  });

  // Apply CSS dark/teal filter over the canvas
  map.once('load', () => {
    const canvas = container.querySelector('canvas.maplibregl-canvas');
    if (canvas) {
      canvas.style.filter =
        'grayscale(1) invert(1) hue-rotate(170deg) brightness(0.45) contrast(1.6) saturate(1.8)';
    }
  });

  // Disable right-click context menu on map
  container.addEventListener('contextmenu', e => e.preventDefault());

  mapInstance = map;

  function teardown() {
    markersRef.forEach(m => m.remove());
    markersRef = [];
    map.remove();
    mapInstance = null;
  }

  return { map, teardown };
}

/**
 * Add fugitive markers to the map.
 * @param {maplibregl.Map} map
 * @param {Array<{subject, lng, lat}>} locations
 */
export function addFugitiveMarkers(map, locations) {
  // Clear existing markers
  markersRef.forEach(m => m.remove());
  markersRef = [];

  locations.forEach(({ subject, lng, lat }) => {
    if (!lng || !lat) return;

    const el = document.createElement('div');
    el.className = 'map-marker';
    el.setAttribute('aria-label', `Marker: ${subject.name}`);
    el.innerHTML = `<div class="map-marker__dot pulse-danger"></div>`;
    el.title = subject.name;

    const popup = new maplibregl.Popup({ closeButton: false, className: 'map-popup' })
      .setHTML(`
        <div class="map-popup__inner">
          <span class="uppercase-label text-danger" style="font-size:10px">${subject.source?.toUpperCase()}</span>
          <p class="mono" style="margin:2px 0;font-size:11px">${escapeHtml(subject.name)}</p>
          ${subject.nationality ? `<span class="text-muted" style="font-size:10px">${escapeHtml(subject.nationality)}</span>` : ''}
          <a href="#/profile/${subject.source}/${encodeURIComponent(subject.id)}" style="display:block;margin-top:4px;font-size:10px;color:var(--color-primary)">VIEW FILE →</a>
        </div>
      `);

    const marker = new maplibregl.Marker({ element: el })
      .setLngLat([lng, lat])
      .setPopup(popup)
      .addTo(map);

    markersRef.push(marker);
  });
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
