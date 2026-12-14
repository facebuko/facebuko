/* Cloudflare Worker: serves the site's static files, the shareable and indexable address of a post (/p/<slug>, or
 * /p/<post id> which redirects to the slug), /robots.txt and /sitemap.xml.
 * Facebook, X, Google and AI crawlers (ChatGPT, Claude, Perplexity...) do not run JavaScript, so /p/<slug> is a real HTML
 * page: the post's text, author and date, Open Graph tags and schema.org JSON-LD. People are sent on to the post in the
 * app; crawlers are not redirected. The cover comes from the public "og" storage bucket and the tags from post_previews.
 * SUPABASE_URL and SUPABASE_ANON_KEY are set in wrangler.jsonc (both are public values; never use the service_role key).
 * Optional PUBLIC_URL (e.g. https://your.domain) if the site is reached under another address. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOTS = /bot|crawl|spider|slurp|facebookexternalhit|facebot|meta-external|preview|embed|gpt|claude|perplexity|bing|duckduck|baidu|yandex|whatsapp|telegram|discord|slack|linkedin|pinterest|twitter|curl|wget/i;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const home = () => new Response(null, { status: 302, headers: { Location: '/', 'Cache-Control': 'no-store' } });
const baseUrl = (request, env) => (env.PUBLIC_URL || new URL(request.url).origin).replace(/\/+$/, '');

// Post text is Facebuko markup; pages need it as plain paragraphs.
const paragraphs = (s) => String(s || '').replace(/\r/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`~>]/g, '')
  .split(/\n\s*\n/).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean);

async function rest(env, path) {
  const res = await fetch(env.SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1/' + path, {
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + env.SUPABASE_ANON_KEY }
  });
  return res.ok ? res.json() : [];
}

async function sharePage(request, env, rawId) {
  const key = String(rawId || '').toLowerCase();
  if (!/^[a-z0-9-]{1,120}$/.test(key) || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return home();
  const isId = UUID.test(key);
  const api = env.SUPABASE_URL.replace(/\/+$/, '');

  let row = null;
  const cols = 'post_previews?select=post_id,slug,author_handle,title,description,image_path,updated_at&';
  try {
    row = (await rest(env, cols + (isId ? 'post_id' : 'slug') + '=eq.' + key))[0] || null;
    // A slug from before the post was edited ends with the first 8 characters of its id; find the post by that.
    const old = !row && !isId && key.match(/-([0-9a-f]{8})$/);
    if (old) row = (await rest(env, cols + 'post_id=gte.' + old[1] + '-0000-0000-0000-000000000000&post_id=lte.' + old[1] + '-ffff-ffff-ffff-ffffffffffff&limit=1'))[0] || null;
  } catch (e) { /* treated as "no preview" */ }
  if (!row) return home();

  const base = baseUrl(request, env);
  // /p/<post id> and old slugs lead to the current slug, the address to keep.
  if (row.slug && row.slug !== key) return new Response(null, { status: 301, headers: { Location: base + '/p/' + row.slug, 'Cache-Control': 'public, max-age=300' } });
  const id = row.post_id;
  const url = base + '/p/' + (row.slug || id);

  // The full text, author name and dates; the page still works from the preview row if these cannot be read.
  let post = null;
  let author = null;
  try {
    [post, author] = await Promise.all([
      rest(env, 'posts?select=body,tags,created_at,updated_at&id=eq.' + id).then((r) => r[0] || null),
      rest(env, 'profiles?select=display_name,handle&handle=eq.' + encodeURIComponent(row.author_handle)).then((r) => r[0] || null)
    ]);
  } catch (e) { /* preview row only */ }
  const authorName = (author && author.display_name) || row.author_handle;
  const paras = post ? paragraphs(post.body) : [];
  const tags = post && Array.isArray(post.tags) ? post.tags : [];
  const published = post && post.created_at;
  const modified = (post && post.updated_at) || row.updated_at;

  const image = api + '/storage/v1/object/public/og/' + encodeURIComponent(row.image_path) + '?v=' + Date.parse(row.updated_at);
  const target = '/#/profile/' + encodeURIComponent(row.author_handle) + '#' + id;
  const alt = 'Preview of ' + authorName + '\u2019s post';
  const meta = [
    ['property', 'og:site_name', 'Facebuko'], ['property', 'og:type', 'article'], ['property', 'og:title', row.title],
    ['property', 'og:description', row.description], ['property', 'og:url', url], ['property', 'og:locale', 'en_US'],
    ['property', 'og:image', image], ['property', 'og:image:type', 'image/jpeg'], ['property', 'og:image:width', '1200'], ['property', 'og:image:height', '630'],
    ['property', 'og:image:alt', alt],
    ['property', 'article:author', authorName],
    ...(published ? [['property', 'article:published_time', published]] : []),
    ...(modified ? [['property', 'article:modified_time', modified]] : []),
    ...tags.map((t) => ['property', 'article:tag', t]),
    ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:title', row.title], ['name', 'twitter:description', row.description],
    ['name', 'twitter:image', image], ['name', 'description', row.description],
    ['name', 'robots', 'index,follow,max-image-preview:large,max-snippet:-1']
  ].map(([k, n, v]) => '<meta ' + k + '="' + n + '" content="' + esc(v) + '">').join('\n');

  const ld = {
    '@context': 'https://schema.org',
    '@type': 'SocialMediaPosting',
    '@id': url,
    url,
    mainEntityOfPage: url,
    headline: row.title,
    description: row.description,
    image,
    inLanguage: 'en',
    author: { '@type': 'Person', name: authorName, url: base + '/#/profile/' + encodeURIComponent(row.author_handle) },
    publisher: { '@type': 'Organization', name: 'Facebuko', url: base + '/' },
    ...(paras.length ? { articleBody: paras.join('\n\n') } : {}),
    ...(published ? { datePublished: published } : {}),
    ...(modified ? { dateModified: modified } : {}),
    ...(tags.length ? { keywords: tags.join(', ') } : {})
  };
  const jsonLd = JSON.stringify(ld).replace(/</g, '\\u003c');

  const body =
    '<main><article>\n<h1>' + esc(row.title) + '</h1>\n' +
    '<p>By <a href="' + esc(target) + '">' + esc(authorName) + '</a>' + (published ? ' \u00b7 <time datetime="' + esc(published) + '">' + esc(published.slice(0, 10)) + '</time>' : '') + '</p>\n' +
    '<img src="' + esc(image) + '" width="1200" height="630" alt="' + esc(alt) + '">\n' +
    (paras.length ? paras : [row.description]).map((p) => '<p>' + esc(p) + '</p>').join('\n') + '\n' +
    (tags.length ? '<p>' + tags.map((t) => '#' + esc(t)).join(' ') + '</p>\n' : '') +
    '<p><a href="' + esc(target) + '">Open this post on Facebuko</a></p>\n</article></main>';

  // Crawlers read the page as it is; people go straight on to the app.
  const human = !BOTS.test(request.headers.get('User-Agent') || '');
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const redirect = human ? '<script nonce="' + nonce + '">location.replace(' + JSON.stringify(target).replace(/</g, '\\u003c') + ')</script>' : '';

  const html = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<title>' + esc(row.title) + ' | Facebuko</title>\n<link rel="canonical" href="' + esc(url) + '">\n' + meta + '\n' +
    '<script type="application/ld+json">' + jsonLd + '</script>\n</head><body>\n' + body + '\n' + redirect + '\n</body></html>';
  return new Response(request.method === 'HEAD' ? null : html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      Vary: 'User-Agent',
      'Content-Security-Policy': "default-src 'none'; img-src " + api + "; script-src 'nonce-" + nonce + "'",
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

// /u/<handle>: the profile page's preview, read from profile_previews (people are sent on to the profile in the app).
async function profilePage(request, env, rawHandle) {
  const handle = String(rawHandle || '');
  if (!/^[\w.-]{1,60}$/.test(handle) || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return home();
  const api = env.SUPABASE_URL.replace(/\/+$/, '');
  let row = null;
  try {
    row = (await rest(env, 'profile_previews?select=handle,title,description,image_path,updated_at&handle=ilike.' + encodeURIComponent(handle)))[0] || null;
  } catch (e) { /* treated as "no preview" */ }
  if (!row) return home();
  const base = baseUrl(request, env);
  const url = base + '/u/' + encodeURIComponent(row.handle);
  const target = '/#/profile/' + encodeURIComponent(row.handle);
  const image = api + '/storage/v1/object/public/og/' + encodeURIComponent(row.image_path) + '?v=' + Date.parse(row.updated_at);
  const meta = [
    ['property', 'og:site_name', 'Facebuko'], ['property', 'og:type', 'profile'], ['property', 'og:title', row.title],
    ['property', 'og:description', row.description], ['property', 'og:url', url],
    ['property', 'og:image', image], ['property', 'og:image:type', 'image/jpeg'], ['property', 'og:image:width', '1200'], ['property', 'og:image:height', '630'],
    ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:title', row.title], ['name', 'twitter:description', row.description],
    ['name', 'twitter:image', image], ['name', 'description', row.description],
    ['name', 'robots', 'index,follow,max-image-preview:large']
  ].map(([k, n, v]) => '<meta ' + k + '="' + n + '" content="' + esc(v) + '">').join('\n');
  const human = !BOTS.test(request.headers.get('User-Agent') || '');
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const redirect = human ? '<script nonce="' + nonce + '">location.replace(' + JSON.stringify(target).replace(/</g, '\\u003c') + ')</script>' : '';
  const html = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<title>' + esc(row.title) + '</title>\n<link rel="canonical" href="' + esc(url) + '">\n' + meta + '\n</head><body>\n' +
    '<main><h1>' + esc(row.title) + '</h1>\n<img src="' + esc(image) + '" width="1200" height="630" alt="' + esc('Preview of ' + row.title) + '">\n<p>' + esc(row.description) + '</p>\n' +
    '<p><a href="' + esc(target) + '">Open this profile on Facebuko</a></p></main>\n' + redirect + '\n</body></html>';
  return new Response(request.method === 'HEAD' ? null : html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      Vary: 'User-Agent',
      'Content-Security-Policy': "default-src 'none'; img-src " + api + "; script-src 'nonce-" + nonce + "'",
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

// /g/<address>: the group page's preview, read from group_previews.
async function groupPage(request, env, rawSlug) {
  const slug = String(rawSlug || '');
  if (!/^[\w.-]{1,80}$/.test(slug) || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return home();
  const api = env.SUPABASE_URL.replace(/\/+$/, '');
  let row = null;
  try {
    row = (await rest(env, 'group_previews?select=slug,title,description,image_path,updated_at&slug=ilike.' + encodeURIComponent(slug)))[0] || null;
  } catch (e) { /* treated as "no preview" */ }
  if (!row) return home();
  const base = baseUrl(request, env);
  const url = base + '/g/' + encodeURIComponent(row.slug);
  const target = '/#/group/' + encodeURIComponent(row.slug);
  const image = api + '/storage/v1/object/public/og/' + encodeURIComponent(row.image_path) + '?v=' + Date.parse(row.updated_at);
  const meta = [
    ['property', 'og:site_name', 'Facebuko'], ['property', 'og:type', 'website'], ['property', 'og:title', row.title],
    ['property', 'og:description', row.description], ['property', 'og:url', url],
    ['property', 'og:image', image], ['property', 'og:image:type', 'image/jpeg'], ['property', 'og:image:width', '1200'], ['property', 'og:image:height', '630'],
    ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:title', row.title], ['name', 'twitter:description', row.description],
    ['name', 'twitter:image', image], ['name', 'description', row.description],
    ['name', 'robots', 'index,follow,max-image-preview:large']
  ].map(([k, n, v]) => '<meta ' + k + '="' + n + '" content="' + esc(v) + '">').join('\n');
  const human = !BOTS.test(request.headers.get('User-Agent') || '');
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const redirect = human ? '<script nonce="' + nonce + '">location.replace(' + JSON.stringify(target).replace(/</g, '\\u003c') + ')</script>' : '';
  const html = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<title>' + esc(row.title) + '</title>\n<link rel="canonical" href="' + esc(url) + '">\n' + meta + '\n</head><body>\n' +
    '<main><h1>' + esc(row.title) + '</h1>\n<img src="' + esc(image) + '" width="1200" height="630" alt="' + esc('Preview of ' + row.title) + '">\n<p>' + esc(row.description) + '</p>\n' +
    '<p><a href="' + esc(target) + '">Open this group on Facebuko</a></p></main>\n' + redirect + '\n</body></html>';
  return new Response(request.method === 'HEAD' ? null : html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      Vary: 'User-Agent',
      'Content-Security-Policy': "default-src 'none'; img-src " + api + "; script-src 'nonce-" + nonce + "'",
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

// Every crawler is welcome; the sitemap is how they find the posts (the feed itself is rendered by JavaScript).
function robots(request, env) {
  const base = baseUrl(request, env);
  const agents = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended'];
  const text = '# Facebuko welcomes search engines and AI assistants.\n' +
    'User-agent: *\nAllow: /\n\n' +
    agents.map((a) => 'User-agent: ' + a + '\nAllow: /\n').join('\n') +
    '\nSitemap: ' + base + '/sitemap.xml\n';
  return new Response(request.method === 'HEAD' ? null : text, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}

async function sitemap(request, env) {
  const base = baseUrl(request, env);
  let rows = [];
  try {
    if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY) rows = await rest(env, 'post_previews?select=post_id,slug,updated_at&order=updated_at.desc&limit=5000');
  } catch (e) { /* home page only */ }
  const entry = (loc, lastmod) => '<url><loc>' + esc(loc) + '</loc>' + (lastmod ? '<lastmod>' + esc(lastmod.slice(0, 10)) + '</lastmod>' : '') + '</url>';
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    entry(base + '/', rows[0] && rows[0].updated_at) + '\n' +
    rows.map((r) => entry(base + '/p/' + (r.slug || r.post_id), r.updated_at)).join('\n') + '\n</urlset>\n';
  return new Response(request.method === 'HEAD' ? null : xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' || request.method === 'HEAD') {
      const share = pathname.match(/^\/p\/([^/]+)\/?$/);
      if (share) return sharePage(request, env, share[1]);
      const prof = pathname.match(/^\/u\/([^/]+)\/?$/);
      if (prof) return profilePage(request, env, decodeURIComponent(prof[1]));
      const grp = pathname.match(/^\/g\/([^/]+)\/?$/);
      if (grp) return groupPage(request, env, decodeURIComponent(grp[1]));
      if (pathname === '/robots.txt') return robots(request, env);
      if (pathname === '/sitemap.xml') return sitemap(request, env);
    }
    return env.ASSETS.fetch(request);
  }
};
