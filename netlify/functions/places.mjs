// Place suggestions while typing (restaurants, cafés, parks, shops, addresses), from OpenStreetMap.
//   GET /api/places?q=...                 for you (needs your passcode)
//   GET /api/places?q=...&share=<code>    for guests on a shared plan page (no passcode; limited per day)
//   GET /api/places/detail?osm=N123       the place's website (and phone) if OpenStreetMap lists one
// Only real listings come back: names, addresses and websites as OpenStreetMap has them. Nothing is guessed.
// No account or key is needed. Results lean toward the area you set (My Social Life › The Idea Jar).
// What you type is sent to OpenStreetMap's public servers (komoot's Photon search, and Nominatim for websites).
import { guard, json } from '../lib/auth.mjs';
import { socialStore, findShareByToken, settingsOnly, ipHash, bump } from '../lib/social.mjs';

export const config = { path: ['/api/places', '/api/places/:action'] };
const UA = { 'user-agent': 'personal-dashboard-places/1.0 (single-user planner)', accept: 'application/json' };
const KINDS = { restaurant: 'Restaurant', cafe: 'Café', bar: 'Bar', pub: 'Pub', fast_food: 'Fast food', bakery: 'Bakery', ice_cream: 'Ice cream', cinema: 'Cinema', theatre: 'Theater', museum: 'Museum', park: 'Park', mall: 'Mall', clothes: 'Clothing store', fitness_centre: 'Gym', library: 'Library', attraction: 'Attraction', zoo: 'Zoo', spa: 'Spa', hotel: 'Hotel', bowling_alley: 'Bowling', beach: 'Beach', nightclub: 'Club', gallery: 'Gallery', city: 'City', town: 'Town', village: 'Village', suburb: 'Neighborhood', neighbourhood: 'Neighborhood' };

function shape(f) {
  const p = f.properties || {}, c = (f.geometry && f.geometry.coordinates) || [];
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const area = [p.district || p.locality || (p.name !== p.city ? p.city : ''), p.state].filter(Boolean);
  const name = p.name || street || p.city || '';
  if (!name) return null;
  const address = [street && street !== name ? street : '', p.city && p.city !== name ? p.city : '', p.state, p.postcode].filter(Boolean).join(', ');
  return { name, address, area: [p.district || p.locality, p.city].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i && x !== name).join(', ') || area.join(', '),
    kind: KINDS[p.osm_value] || (p.osm_value ? p.osm_value.replace(/_/g, ' ') : ''), lat: c[1], lon: c[0],
    osm: p.osm_type && p.osm_id ? p.osm_type + p.osm_id : '' };
}

export default async (req, context) => {
  const u = new URL(req.url), action = (context.params && context.params.action) || '', share = u.searchParams.get('share') || '';
  // Who may ask: you (passcode) or a guest on a live shared plan page (rate-limited).
  if (share) {
    const store = socialStore(), s = await findShareByToken(store, share);
    if (!s || s.revoked) return json(403, { error: 'Not allowed.' });
    const ip = ipHash(context.ip || req.headers.get('x-nf-client-connection-ip') || '');
    if ((await bump(store, `rl/${new Date().toISOString().slice(0, 10)}/places/${ip}`)) > 150) return json(429, { error: 'Too many searches today.' });
  } else {
    const blocked = await guard(req);
    if (blocked) return blocked;
  }

  if (action === 'detail') {
    const osm = (u.searchParams.get('osm') || '').match(/^([NWR])(\d{1,12})$/);
    if (!osm) return json(400, { error: 'Missing place.' });
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/lookup?osm_ids=${osm[1]}${osm[2]}&format=jsonv2&extratags=1`, { headers: UA, signal: AbortSignal.timeout(6000) });
      const j = await r.json(), t = (j[0] && j[0].extratags) || {};
      const web = [t.website, t['contact:website'], t.url].find((x) => /^https?:\/\//i.test(x || '')) || '';
      return json(200, { website: web, phone: t.phone || t['contact:phone'] || '' });
    } catch { return json(200, { website: '', phone: '' }); }
  }

  const q = (u.searchParams.get('q') || '').trim().slice(0, 120);
  if (q.length < 3) return json(200, { results: [] });
  const area = (((await settingsOnly()).settings || {}).social || {}).area || {};
  const bias = Number.isFinite(+area.lat) && Number.isFinite(+area.lon) && area.lat !== '' ? `&lat=${+area.lat}&lon=${+area.lon}&location_bias_scale=0.4` : '';
  const only = u.searchParams.get('cities') ? '&osm_tag=place:city&osm_tag=place:town&osm_tag=place:village&osm_tag=place:suburb' : '';
  try {
    const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=7&lang=en${bias}${only}`, { headers: UA, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return json(200, { results: [], note: 'Place search is busy. Type it in yourself for now.' });
    const j = await r.json();
    const seen = new Set(), results = (j.features || []).map(shape).filter(Boolean).filter((x) => { const k = (x.name + '|' + x.address).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
    return json(200, { results });
  } catch { return json(200, { results: [], note: 'Couldn’t reach place search. Type it in yourself for now.' }); }
};
