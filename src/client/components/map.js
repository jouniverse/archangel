/**
 * ARCHANGEL — Map Component
 * Wraps MapLibre GL JS (loaded via CDN in index.html)
 *
 * Dark tactical style using a self-hosted-compatible style JSON
 * backed by public OpenStreetMap tiles (no token required).
 */

import { GeoGrid } from 'geogrid-maplibre-gl';
import 'geogrid-maplibre-gl/dist/geogrid.css';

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
    'countries': {
      type: 'geojson',
      data: 'https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson',
    },
  },
  layers: [
    // Dark background — fills the canvas before any tiles load
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': '#0a0c14' },
    },
    // OSM tiles at reduced opacity for a dark tactical look
    // (no CSS filter — that would also distort country border colours)
    {
      id: 'osm-raster',
      type: 'raster',
      source: 'osm-tiles',
      paint: { 'raster-opacity': 0.02 },
    },
    // Subtle country fill
    {
      id: 'country-fill',
      type: 'fill',
      source: 'countries',
      paint: {
        'fill-color': 'rgba(0, 219, 233, 0.05)',
        'fill-antialias': true,
      },
    },
    // Visible cyan country borders
    {
      id: 'country-outline',
      type: 'line',
      source: 'countries',
      paint: {
        'line-color': '#00dbe9',
        'line-width': 0.8,
        'line-opacity': 0.55,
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

  // Disable right-click context menu on map
  container.addEventListener('contextmenu', e => e.preventDefault());

  mapInstance = map;

  // Coordinate grid — subtle tactical graticule overlay
  const grid = new GeoGrid({
    map,
    gridStyle: {
      color: 'rgba(0, 219, 233, 0.33)',
      width: 0.6,
      dasharray: [4, 8],
    },
    labelStyle: {
      color: 'rgba(0, 219, 233, 0.5)',
      fontSize: '9px',
      fontFamily: 'monospace',
      textShadow: '0 0 4px rgba(0,0,0,0.9)',
    },
    zoomLevelRange: [1, 12],
  });

  function teardown() {
    try { grid.remove(); } catch (_) { /* already cleaned up */ }
    markersRef.forEach(m => m.remove());
    markersRef = [];
    map.remove();
    mapInstance = null;
  }

  return { map, teardown };
}

/**
 * Add fugitive markers to the map, colour-coded by data source.
 * @param {maplibregl.Map} map
 * @param {Array<{subject, lng, lat}>} locations
 */
export function addFugitiveMarkers(map, locations) {
  // Clear existing markers
  markersRef.forEach(m => m.remove());
  markersRef = [];

  locations.forEach(({ subject, lng, lat }) => {
    if (!lng || !lat) return;

    // Source-specific colour coding
    let dotColor, pulseClass;
    if (subject.source === 'fbi') {
      dotColor = '#3b82f6'; pulseClass = '';           // blue
    } else if (subject.noticeType === 'red') {
      dotColor = '#c0002b'; pulseClass = 'pulse-danger'; // red
    } else if (subject.noticeType === 'yellow') {
      dotColor = '#f0a500'; pulseClass = '';           // amber
    } else if (subject.noticeType === 'un') {
      dotColor = '#00dbe9'; pulseClass = '';           // cyan
    } else {
      dotColor = '#c0002b'; pulseClass = 'pulse-danger';
    }

    const el = document.createElement('div');
    el.className = 'map-marker';
    el.setAttribute('aria-label', `Marker: ${subject.name}`);
    el.innerHTML = `<div class="map-marker__dot ${pulseClass}" style="background:${dotColor};box-shadow:0 0 6px ${dotColor}88"></div>`;
    el.title = subject.name;

    const srcKey = subject.noticeType ? `${subject.source}_${subject.noticeType}` : subject.source;

    const popup = new maplibregl.Popup({ closeButton: false, className: 'map-popup' })
      .setHTML(`
        <div class="map-popup__inner">
          <span class="uppercase-label" style="font-size:10px;color:${dotColor}">${subject.noticeType ? subject.noticeType.toUpperCase() + ' NOTICE' : (subject.source || '').toUpperCase()}</span>
          <p class="mono" style="margin:2px 0;font-size:11px">${escapeHtml(subject.name)}</p>
          ${subject.nationality ? `<span class="text-muted" style="font-size:10px">${escapeHtml(subject.nationality)}</span>` : ''}
          <a href="#/profile/${srcKey}/${encodeURIComponent(subject.id)}" style="display:block;margin-top:4px;font-size:10px;color:var(--color-primary)">VIEW FILE →</a>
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
