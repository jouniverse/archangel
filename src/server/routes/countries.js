/**
 * ARCHANGEL — Countries proxy route
 * Proxies requests to worldfactbook.io to avoid CORS issues.
 * GET /api/countries/:slug  →  https://worldfactbook.io/api/v1/countries/:slug/
 */

import { Router } from 'express';

const router = Router();

router.get('/:slug', async (req, res) => {
  const { slug } = req.params;

  // Only allow safe slug characters
  if (!/^[a-z0-9-]+$/.test(slug)) {
    return res.status(400).json({ error: 'Invalid country slug' });
  }

  try {
    const url = `https://worldfactbook.io/api/v1/countries/${encodeURIComponent(slug)}/`;
    const upstream = await fetch(url, {
      headers: { 'Accept': 'application/json' },
      signal: AbortSignal.timeout(8000),
    });

    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: 'Country not found' });
    }

    const data = await upstream.json();
    // Cache for 1 hour — country data rarely changes
    res.set('Cache-Control', 'public, max-age=3600');
    return res.json(data);
  } catch (err) {
    console.error('[countries]', err.message);
    return res.status(502).json({ error: 'Failed to fetch country data' });
  }
});

export default router;
