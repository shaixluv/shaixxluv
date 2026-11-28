// GET /api/books?title=&author=  or  ?isbn=   → { source, results:[{ title, author, year, pages, isbn, coverId }] }
// GET /api/books?cover=<Open Library cover id>&size=S|M|L → the cover image
//
// Book lookups for the Library. Uses Open Library (openlibrary.org), a free
// public book catalog that needs no key. Only the title / author / ISBN you
// typed is sent. The page itself can't reach other sites (see netlify.toml),
// so the lookup and cover download go through here. Passcode required.
import { guard, json } from '../lib/auth.mjs';

export const config = { path: '/api/books' };

const UA = { 'user-agent': 'LifeHQ-Library/1.0 (personal dashboard)' };
const clip = (s, n) => String(s || '').trim().slice(0, n);

export default async (req) => {
  const blocked = await guard(req);
  if (blocked) return blocked;
  if (req.method !== 'GET') return json(405, { code: 'bad_request', error: 'Use GET.' });
  const u = new URL(req.url);

  // Cover image
  const cover = u.searchParams.get('cover');
  if (cover) {
    if (!/^\d{1,12}$/.test(cover)) return json(400, { code: 'bad_request', error: 'That cover id isn’t valid.' });
    const size = ['S', 'M', 'L'].includes(u.searchParams.get('size')) ? u.searchParams.get('size') : 'L';
    try {
      const r = await fetch(`https://covers.openlibrary.org/b/id/${cover}-${size}.jpg?default=false`, { headers: UA, signal: AbortSignal.timeout(12000) });
      if (!r.ok) return json(404, { code: 'not_found', error: 'Open Library has no image for that cover.' });
      const buf = await r.arrayBuffer();
      if (buf.byteLength > 4_000_000) return json(413, { code: 'too_large', error: 'That cover image is too large.' });
      return new Response(buf, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400' } });
    } catch {
      return json(502, { code: 'upstream_error', error: 'Open Library didn’t answer. Try again in a minute.' });
    }
  }

  // Search
  const isbn = clip(u.searchParams.get('isbn'), 20).replace(/[^0-9Xx]/g, '');
  const title = clip(u.searchParams.get('title'), 200), author = clip(u.searchParams.get('author'), 120);
  if (!isbn && !title && !author) return json(400, { code: 'bad_request', error: 'Type a title, an author or an ISBN.' });
  const q = new URLSearchParams({ limit: '12', fields: 'key,title,author_name,first_publish_year,number_of_pages_median,cover_i,isbn' });
  if (isbn) q.set('isbn', isbn); else { if (title) q.set('title', title); if (author) q.set('author', author); }
  try {
    const r = await fetch('https://openlibrary.org/search.json?' + q, { headers: UA, signal: AbortSignal.timeout(12000) });
    if (!r.ok) return json(502, { code: 'upstream_error', error: 'Open Library didn’t answer. Try again in a minute.' });
    const j = await r.json();
    const results = (j.docs || []).slice(0, 12).map((d) => ({
      title: clip(d.title, 200),
      author: clip((d.author_name || []).slice(0, 3).join(', '), 200),
      year: d.first_publish_year || '',
      pages: d.number_of_pages_median || '',
      isbn: isbn || clip(((d.isbn || []).find((x) => x.length === 13) || (d.isbn || [])[0] || ''), 20),
      coverId: d.cover_i || '',
      key: clip(d.key, 60),
    }));
    return json(200, { source: 'Open Library', results });
  } catch {
    return json(502, { code: 'upstream_error', error: 'Open Library didn’t answer. Try again in a minute.' });
  }
};
