// POST   /api/upload     — saves a file you add (passcode required) and returns
//                          a long, unguessable link to it.
// GET    /api/file/:id   — opens that file. Anyone with the exact link can view it
//                          (that's how <img> tags load), but the links are random
//                          and only appear inside your passcode-protected data.
// DELETE /api/file/:id   — removes the file for good (passcode required).
import { randomBytes } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { guard, json } from '../lib/auth.mjs';

export const config = { path: ['/api/upload', '/api/file/:id'] };

// Photos and PDFs open in the browser; Office and text files download.
const INLINE = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];
const DOWNLOAD = [
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain', 'text/csv'
];
const MAX = 5_500_000; // Netlify functions accept request bodies up to about 6 MB
const store = () => getStore({ name: 'life-hq-files', consistency: 'strong' });
const okId = (id) => /^[A-Za-z0-9_-]{20,64}$/.test(id || '');
const cleanName = (s) => String(s || 'file').replace(/[^\w .()-]/g, '_').slice(0, 120);

export default async (req, context) => {
  const id = context.params && context.params.id;

  if (req.method === 'GET' && id) {
    if (!okId(id)) return new Response('Not found', { status: 404 });
    const hit = await store().getWithMetadata(id, { type: 'arrayBuffer' });
    if (!hit) return new Response('Not found', { status: 404 });
    const type = (hit.metadata && hit.metadata.type) || 'application/octet-stream';
    const headers = { 'content-type': type, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' };
    if (!INLINE.includes(type)) headers['content-disposition'] = `attachment; filename="${cleanName(hit.metadata && hit.metadata.name)}"`;
    return new Response(hit.data, { headers });
  }

  if (req.method === 'DELETE' && id) {
    const blocked = await guard(req);
    if (blocked) return blocked;
    if (!okId(id)) return json(404, { code: 'not_found', error: 'Not found.' });
    await store().delete(id);
    return json(200, { ok: true });
  }

  if (req.method === 'POST' && !id) {
    const blocked = await guard(req);
    if (blocked) return blocked;
    const type = (req.headers.get('content-type') || '').split(';')[0].trim();
    if (![...INLINE, ...DOWNLOAD].includes(type)) return json(415, { code: 'bad_type', error: 'That file type can’t be stored. Use a PDF, Word, PowerPoint, Excel, text file or photo.' });
    const data = await req.arrayBuffer();
    if (data.byteLength > MAX) return json(413, { code: 'too_large', error: 'Files can be up to 5 MB. For bigger files, paste a Google Drive or OneDrive link instead.' });
    const newId = randomBytes(24).toString('base64url');
    const name = cleanName(decodeURIComponent(req.headers.get('x-file-name') || 'file'));
    await store().set(newId, data, { metadata: { type, name, size: data.byteLength, at: new Date().toISOString() } });
    return json(200, { url: '/api/file/' + newId });
  }

  return json(405, { code: 'bad_request', error: 'Not supported.' });
};
