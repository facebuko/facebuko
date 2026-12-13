/* Cloudflare Worker: serves the site's static files and the shareable address of a post, /p/<post id>.
 * Facebook, Messenger, Threads, X and others read the Open Graph tags here (they do not run JavaScript); people are
 * sent on to the post in the app. The tags come from the post_previews row the admin's browser saved when the post
 * was published, and the image from the public "og" storage bucket, so nothing is rendered here.
 * SUPABASE_URL and SUPABASE_ANON_KEY are set in wrangler.jsonc (both are public values; never use the service_role key).
 * Optional PUBLIC_URL (e.g. https://your.domain) if the site is reached under another address. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const home = () => new Response(null, { status: 302, headers: { Location: '/', 'Cache-Control': 'no-store' } });

async function sharePage(request, env, rawId) {
  const key = String(rawId || '').toLowerCase();
  if (!/^[a-z0-9-]{1,120}$/.test(key) || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return home();
  const isId = UUID.test(key);
  const api = env.SUPABASE_URL.replace(/\/+$/, '');

  let row = null;
  try {
    const res = await fetch(api + '/rest/v1/post_previews?select=post_id,slug,author_handle,title,description,image_path,updated_at&' + (isId ? 'post_id' : 'slug') + '=eq.' + key, {
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + env.SUPABASE_ANON_KEY }
    });
    if (res.ok) row = (await res.json())[0] || null;
  } catch (e) { /* treated as "no preview" */ }
  if (!row) return home();

  const base = (env.PUBLIC_URL || new URL(request.url).origin).replace(/\/+$/, '');
  // /p/<post id> and /p/<slug> are the same post; the slug address is the one to keep.
  if (isId && row.slug) return new Response(null, { status: 301, headers: { Location: base + '/p/' + row.slug, 'Cache-Control': 'public, max-age=300' } });
  const id = row.post_id;
  const url = base + '/p/' + (row.slug || id);
  const image = api + '/storage/v1/object/public/og/' + encodeURIComponent(row.image_path) + '?v=' + Date.parse(row.updated_at);
  const target = '/#/profile/' + encodeURIComponent(row.author_handle) + '#' + id;
  const tags = [
    ['property', 'og:site_name', 'Facebuko'], ['property', 'og:type', 'article'], ['property', 'og:title', row.title],
    ['property', 'og:description', row.description], ['property', 'og:url', url],
    ['property', 'og:image', image], ['property', 'og:image:type', 'image/jpeg'], ['property', 'og:image:width', '1200'], ['property', 'og:image:height', '630'],
    ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:title', row.title], ['name', 'twitter:description', row.description],
    ['name', 'twitter:image', image], ['name', 'description', row.description]
  ].map(([k, n, v]) => '<meta ' + k + '="' + n + '" content="' + esc(v) + '">').join('\n');
  const html = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>' + esc(row.title) + '</title>\n' +
    '<link rel="canonical" href="' + esc(url) + '">\n' + tags + '\n<meta http-equiv="refresh" content="0; url=' + esc(target) + '">\n' +
    '</head><body><p><a href="' + esc(target) + '">Open this post on Facebuko</a></p></body></html>';
  return new Response(request.method === 'HEAD' ? null : html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'Content-Security-Policy': "default-src 'none'",
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

export default {
  async fetch(request, env) {
    const share = new URL(request.url).pathname.match(/^\/p\/([^/]+)\/?$/);
    if (share && (request.method === 'GET' || request.method === 'HEAD')) return sharePage(request, env, share[1]);
    return env.ASSETS.fetch(request);
  }
};
