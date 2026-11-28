// GET /api/state         — returns every saved section of the dashboard, plus each section's revision.
// PUT /api/state/:name   — saves one section (JSON). Each section is stored
//                          separately so two devices rarely overwrite each other.
//                          Send header x-hq-rev with the revision your copy was based on:
//                          if the section changed since, you get 409 with the newer copy to merge.
// Data lives in Netlify Blobs, private to your site, behind your passcode.
import { guard, json } from '../lib/auth.mjs';
import { stateStore, readAll, readPart, writePart } from '../lib/state.mjs';

export const config = { path: ['/api/state', '/api/state/:name'] };

const MAX_SECTION = 4_000_000;

export default async (req, context) => {
  const blocked = await guard(req);
  if (blocked) return blocked;
  const s = stateStore();
  const name = context.params && context.params.name;

  if (req.method === 'GET' && !name) return json(200, await readAll(s));

  if (req.method === 'PUT' && name) {
    if (!/^[A-Za-z0-9_]{1,48}$/.test(name)) return json(400, { code: 'bad_request', error: 'Bad section name.' });
    const raw = await req.text();
    if (raw.length > MAX_SECTION) return json(413, { code: 'too_large', error: 'This section is too big to save. Remove some old items.' });
    try { JSON.parse(raw); } catch { return json(400, { code: 'bad_request', error: 'That data couldn’t be read.' }); }
    const h = req.headers.get('x-hq-rev');
    const expect = h == null ? null : h === '' ? 0 : Number(h);
    if (expect != null && !Number.isInteger(expect)) return json(400, { code: 'bad_request', error: 'Bad revision.' });
    const r = await writePart(s, name, raw, expect);
    if (!r.ok) {
      const cur = await readPart(s, name);
      return json(409, { code: 'conflict', error: 'This section changed somewhere else. Merging your change.', rev: cur.rev, data: cur.data });
    }
    return json(200, { ok: true, rev: r.rev });
  }

  return json(405, { code: 'bad_request', error: 'Not supported.' });
};
