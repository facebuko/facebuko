/* Facebuko local server: serves the site and keeps the data in files on disk, so clearing the browser,
 * using another browser or a private window never loses anything.
 *   node server.js            -> http://localhost:8080   (PORT=3000 node server.js to change the port)
 * Data:   data/facebuko.json   the whole database, same JSON as Admin -> Data -> Export JSON
 *         data/auth.json       the local admin's password hash (development sign-in only)
 *         data/og/             link-preview cover of each post (og/<post id>.jpg), made when the post is published
 *         data/backups/        a copy of the previous database, at most one every 10 minutes (last 100 kept)
 * Shareable post links are /p/<post id>: that page carries the Open Graph tags (title, text, cover image) that
 * Facebook, Messenger, Threads, X and others read, then sends visitors on to the post.
 * For a public site use Supabase (see DEPLOY.md). The file API here has no login and answers only on localhost; serving it under
 * another host name needs FACEBUKO_ALLOW_PUBLIC_API=1, which is unsafe on the open internet. PUBLIC_URL still sets the link-preview base.
 * No dependencies. By default it listens on this computer only (127.0.0.1). */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
const DATA = path.join(ROOT, 'data');
const BACKUPS = path.join(DATA, 'backups');
const OG = path.join(DATA, 'og');
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || '127.0.0.1';
// The file API (/api/db, /api/auth, /api/og) has no login: it is for this computer only. It is refused for any other
// Host name (which also stops DNS rebinding and a reverse proxy publishing it) unless FACEBUKO_ALLOW_PUBLIC_API=1.
const ALLOW_PUBLIC_API = process.env.FACEBUKO_ALLOW_PUBLIC_API === '1';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const isLocalRequest = (req) => LOCAL_HOSTS.has(String(req.headers.host || '').replace(/:\d+$/, '').toLowerCase());
const MAX_BODY = 64 * 1024 * 1024; // uploaded photos are stored in the data as data URLs
const MAX_IMAGE = 3 * 1024 * 1024;
const BACKUP_EVERY_MS = 10 * 60 * 1000;
const KEEP_BACKUPS = 100;

const FILES = { db: 'facebuko.json', auth: 'auth.json' };
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2'
};
// Only the site itself is served, never data/, server.js, db/ or supabase/.
const PUBLIC = [/^\/index\.html$/, /^\/(css|js)\/[\w./-]+$/];

fs.mkdirSync(BACKUPS, { recursive: true });
fs.mkdirSync(OG, { recursive: true });

function send(res, status, body, type) {
  res.writeHead(status, { 'Content-Type': type || 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}

function backup(file) {
  try {
    if (!fs.existsSync(file)) return;
    const last = fs.readdirSync(BACKUPS).filter((n) => n.startsWith('facebuko-')).sort().pop();
    if (last && Date.now() - fs.statSync(path.join(BACKUPS, last)).mtimeMs < BACKUP_EVERY_MS) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(file, path.join(BACKUPS, 'facebuko-' + stamp + '.json'));
    fs.readdirSync(BACKUPS).filter((n) => n.startsWith('facebuko-')).sort().slice(0, -KEEP_BACKUPS)
      .forEach((n) => fs.unlinkSync(path.join(BACKUPS, n)));
  } catch (e) {
    console.warn('Backup failed:', e.message);
  }
}

// Write to a temp file and rename it, so a crash never leaves half a database behind.
function writeAtomic(file, text) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

function readBody(req, max = MAX_BODY) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > max) {
        reject(Object.assign(new Error('Too large'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Writes must come from this site's own pages: same origin and a custom header
// (a page on another origin cannot send that header without a CORS preflight, which is refused).
function sameSiteWrite(req) {
  if (req.headers['x-facebuko'] !== '1') return false;
  const origin = req.headers.origin;
  return !origin || new URL(origin).host === req.headers.host;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Link-preview cover of a post: data/og/<post id>.jpg, made by the browser when the post is published.
async function ogApi(req, res, id) {
  const m = id.match(/^((?:profile|group)-)?(.+)$/);
  if (!UUID.test(m[2])) return send(res, 404, 'Not found');
  const file = path.join(OG, (m[1] || '') + m[2].toLowerCase() + '.jpg');
  if (req.method === 'PUT' || req.method === 'DELETE') {
    if (!sameSiteWrite(req)) return send(res, 403, 'Forbidden');
    if (req.method === 'DELETE') {
      fs.rmSync(file, { force: true });
      return send(res, 204, '');
    }
    const body = await readBody(req, MAX_IMAGE);
    if (body.length < 4 || body[0] !== 0xff || body[1] !== 0xd8 || body[2] !== 0xff) return send(res, 400, 'Not a JPEG');
    writeAtomic(file, body);
    return send(res, 204, '');
  }
  return send(res, 405, 'Method not allowed');
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Post text is Facebuko markup; the preview only needs it as plain words.
const plain = (s, max) => {
  const t = String(s || '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`~>]/g, '').replace(/\s+/g, ' ').trim();
  if (max <= 160 && t.length > max) {
    // Description: end at a sentence or a whole word.
    const head = t.slice(0, max);
    const sentence = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
    if (sentence >= 80) return head.slice(0, sentence + 1);
    return head.slice(0, head.lastIndexOf(' ')).replace(/[\s,;:\-\u2013\u2014]+$/, '') + '\u2026';
  }
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '\u2026' : t;
};

// The shareable address of a post, /p/<post id>. Crawlers (Facebook, Messenger, X, Threads...) read the Open Graph
// tags here; people are sent on to the post in the app.
function sharePage(req, res, id) {
  const base = (process.env.PUBLIC_URL || 'http://' + req.headers.host).replace(/\/+$/, '');
  let post = null;
  let author = null;
  try {
    const db = JSON.parse(fs.readFileSync(path.join(DATA, FILES.db), 'utf8'));
    post = (db.posts || []).find((p) => p.id === id.toLowerCase() || (p.slug && p.slug === id.toLowerCase()));
    // A slug from before the post was edited ends with the first 8 characters of its id.
    const old = !post && id.toLowerCase().match(/-([0-9a-f]{8})$/);
    if (old) post = (db.posts || []).find((p) => p.id.startsWith(old[1]));
    if (post && post.media && post.media.draft) post = null;
    author = post && (db.profiles || []).find((p) => p.id === post.author_id);
  } catch (e) { /* no database yet */ }
  if (!post || !author) {
    res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' });
    return res.end();
  }
  // /p/<post id> and /p/<slug> are the same post; the slug address is the one to keep.
  if (post.slug && id.toLowerCase() !== post.slug) {
    res.writeHead(301, { Location: '/p/' + post.slug, 'Cache-Control': 'no-cache' });
    return res.end();
  }
  const m = post.media || {};
  const title = post.seo_title || post.title || m.headline || author.display_name + ' on Facebuko';
  const text = plain(post.body, 160) || plain(m.text || m.headline || m.title || '', 160) || 'A post by ' + author.display_name + ' on Facebuko.';
  const url = base + '/p/' + (post.slug || post.id);
  const image = fs.existsSync(path.join(OG, post.id + '.jpg')) ? base + '/og/' + post.id + '.jpg' : '';
  const target = '/#/profile/' + encodeURIComponent(author.handle) + '#' + post.id;
  const tags = [
    ['property', 'og:site_name', 'Facebuko'], ['property', 'og:type', 'article'], ['property', 'og:title', title],
    ['property', 'og:description', text], ['property', 'og:url', url],
    ...(image ? [['property', 'og:image', image], ['property', 'og:image:type', 'image/jpeg'], ['property', 'og:image:width', '1200'], ['property', 'og:image:height', '630'], ['property', 'og:image:alt', 'Preview of ' + author.display_name + '\u2019s post']] : []),
    ['name', 'twitter:card', image ? 'summary_large_image' : 'summary'], ['name', 'twitter:title', title], ['name', 'twitter:description', text],
    ...(image ? [['name', 'twitter:image', image]] : []), ['name', 'description', text]
  ].map(([k, n, v]) => '<meta ' + k + '="' + n + '" content="' + esc(v) + '">').join('\n');
  const html = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>' + esc(title) + ' | Facebuko</title>\n' +
    '<link rel="canonical" href="' + esc(url) + '">\n' + tags + '\n<meta name="robots" content="index,follow,max-image-preview:large">\n' +
    '<script type="application/ld+json">' + JSON.stringify({ '@context': 'https://schema.org', '@type': 'SocialMediaPosting', url, headline: title, description: text, ...(image ? { image } : {}), inLanguage: 'en', author: { '@type': 'Person', name: author.display_name }, datePublished: post.created_at, ...(post.tags && post.tags.length ? { keywords: post.tags.join(', ') } : {}), articleBody: plain(post.body, 100000) }).replace(/</g, '\\u003c') + '</script>\n' +
    '<meta http-equiv="refresh" content="0; url=' + esc(target) + '">\n' +
    '</head><body><main><article><h1>' + esc(title) + '</h1><p>By ' + esc(author.display_name) + '</p><p>' + esc(plain(post.body, 100000) || text) + '</p><p><a href="' + esc(target) + '">Open this post on Facebuko</a></p></article></main></body></html>';
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': "default-src 'none'; img-src 'self'", 'X-Content-Type-Options': 'nosniff' });
  res.end(req.method === 'HEAD' ? '' : html);
}

// The shareable address of a profile, /u/<handle>: the same Open Graph tags, then on to the profile in the app.
function profilePage(req, res, handle) {
  const base = (process.env.PUBLIC_URL || 'http://' + req.headers.host).replace(/\/+$/, '');
  let profile = null;
  try {
    const db = JSON.parse(fs.readFileSync(path.join(DATA, FILES.db), 'utf8'));
    profile = (db.profiles || []).find((p) => p.handle.toLowerCase() === handle.toLowerCase());
  } catch (e) { /* no database yet */ }
  if (!profile) {
    res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' });
    return res.end();
  }
  const title = profile.display_name + ' (@' + profile.handle + ') on Facebuko';
  const text = plain(profile.tagline ? profile.tagline + '. ' + (profile.bio || '') : profile.bio, 160) || (profile.kind === 'page' ? 'Page' : 'Person') + ' on Facebuko.';
  const url = base + '/u/' + encodeURIComponent(profile.handle);
  const image = fs.existsSync(path.join(OG, 'profile-' + profile.id + '.jpg')) ? base + '/og/profile-' + profile.id + '.jpg' : '';
  const target = '/#/profile/' + encodeURIComponent(profile.handle);
  const tags = [
    ['property', 'og:site_name', 'Facebuko'], ['property', 'og:type', 'profile'], ['property', 'og:title', title],
    ['property', 'og:description', text], ['property', 'og:url', url],
    ...(image ? [['property', 'og:image', image], ['property', 'og:image:type', 'image/jpeg'], ['property', 'og:image:width', '1200'], ['property', 'og:image:height', '630'], ['property', 'og:image:alt', 'Preview of ' + profile.display_name + '\u2019s profile']] : []),
    ['name', 'twitter:card', image ? 'summary_large_image' : 'summary'], ['name', 'twitter:title', title], ['name', 'twitter:description', text],
    ...(image ? [['name', 'twitter:image', image]] : []), ['name', 'description', text]
  ].map(([k, n, v]) => '<meta ' + k + '="' + n + '" content="' + esc(v) + '">').join('\n');
  const html = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>' + esc(title) + '</title>\n' +
    '<link rel="canonical" href="' + esc(url) + '">\n' + tags + '\n<meta name="robots" content="index,follow,max-image-preview:large">\n' +
    '<meta http-equiv="refresh" content="0; url=' + esc(target) + '">\n' +
    '</head><body><main><h1>' + esc(profile.display_name) + '</h1><p>' + esc(text) + '</p><p><a href="' + esc(target) + '">Open this profile on Facebuko</a></p></main></body></html>';
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': "default-src 'none'; img-src 'self'", 'X-Content-Type-Options': 'nosniff' });
  res.end(req.method === 'HEAD' ? '' : html);
}

// The shareable address of a group, /g/<address>.
function groupPage(req, res, slug) {
  const base = (process.env.PUBLIC_URL || 'http://' + req.headers.host).replace(/\/+$/, '');
  let group = null;
  try {
    const db = JSON.parse(fs.readFileSync(path.join(DATA, FILES.db), 'utf8'));
    group = (db.groups || []).find((g) => g.slug.toLowerCase() === slug.toLowerCase());
  } catch (e) { /* no database yet */ }
  if (!group) {
    res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' });
    return res.end();
  }
  const title = group.name + ' (Group) on Facebuko';
  const text = plain(group.tagline ? group.tagline + '. ' + (group.bio || '') : group.bio, 160) || 'Group on Facebuko.';
  const url = base + '/g/' + encodeURIComponent(group.slug);
  const image = fs.existsSync(path.join(OG, 'group-' + group.id + '.jpg')) ? base + '/og/group-' + group.id + '.jpg' : '';
  const target = '/#/group/' + encodeURIComponent(group.slug);
  const tags = [
    ['property', 'og:site_name', 'Facebuko'], ['property', 'og:type', 'website'], ['property', 'og:title', title],
    ['property', 'og:description', text], ['property', 'og:url', url],
    ...(image ? [['property', 'og:image', image], ['property', 'og:image:type', 'image/jpeg'], ['property', 'og:image:width', '1200'], ['property', 'og:image:height', '630'], ['property', 'og:image:alt', 'Preview of the ' + group.name + ' group']] : []),
    ['name', 'twitter:card', image ? 'summary_large_image' : 'summary'], ['name', 'twitter:title', title], ['name', 'twitter:description', text],
    ...(image ? [['name', 'twitter:image', image]] : []), ['name', 'description', text]
  ].map(([k, n, v]) => '<meta ' + k + '="' + n + '" content="' + esc(v) + '">').join('\n');
  const html = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>' + esc(title) + '</title>\n' +
    '<link rel="canonical" href="' + esc(url) + '">\n' + tags + '\n<meta name="robots" content="index,follow,max-image-preview:large">\n' +
    '<meta http-equiv="refresh" content="0; url=' + esc(target) + '">\n' +
    '</head><body><main><h1>' + esc(group.name) + '</h1><p>' + esc(text) + '</p><p><a href="' + esc(target) + '">Open this group on Facebuko</a></p></main></body></html>';
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': "default-src 'none'; img-src 'self'", 'X-Content-Type-Options': 'nosniff' });
  res.end(req.method === 'HEAD' ? '' : html);
}

async function api(req, res, name) {
  if (!ALLOW_PUBLIC_API && !isLocalRequest(req)) return send(res, 403, 'The local file API is only available on localhost. Use Supabase for a public site.');
  if (name.startsWith('og/')) return ogApi(req, res, name.slice(3));
  const file = FILES[name];
  if (!file) return send(res, 404, 'Not found');
  const target = path.join(DATA, file);
  if (req.method === 'GET') {
    if (!fs.existsSync(target)) return send(res, 404, 'Empty');
    return send(res, 200, fs.readFileSync(target), 'application/json');
  }
  if (req.method === 'PUT') {
    if (!sameSiteWrite(req)) return send(res, 403, 'Forbidden');
    const text = (await readBody(req)).toString('utf8');
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      return send(res, 400, 'Invalid JSON');
    }
    if (name === 'db' && !(parsed && Array.isArray(parsed.profiles) && Array.isArray(parsed.posts))) return send(res, 400, 'Not a Facebuko database');
    if (name === 'db') backup(target);
    writeAtomic(target, text);
    return send(res, 204, '');
  }
  return send(res, 405, 'Method not allowed');
}

const server = http.createServer(async (req, res) => {
  try {
    let pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (pathname.startsWith('/api/')) return await api(req, res, pathname.slice(5));
    const share = pathname.match(/^\/p\/([^/]+)$/);
    if (share && (req.method === 'GET' || req.method === 'HEAD')) return sharePage(req, res, share[1]);
    const prof = pathname.match(/^\/u\/([\w.-]{1,60})$/);
    if (prof && (req.method === 'GET' || req.method === 'HEAD')) return profilePage(req, res, prof[1]);
    const grp = pathname.match(/^\/g\/([\w.-]{1,80})$/);
    if (grp && (req.method === 'GET' || req.method === 'HEAD')) return groupPage(req, res, grp[1]);
    if ((pathname === '/robots.txt' || pathname === '/sitemap.xml') && (req.method === 'GET' || req.method === 'HEAD')) {
      const base = (process.env.PUBLIC_URL || 'http://' + req.headers.host).replace(/\/+$/, '');
      if (pathname === '/robots.txt') return send(res, 200, 'User-agent: *\nAllow: /\n\nSitemap: ' + base + '/sitemap.xml\n', 'text/plain; charset=utf-8');
      let posts = [];
      try { posts = (JSON.parse(fs.readFileSync(path.join(DATA, FILES.db), 'utf8')).posts || []).filter((p) => !(p.media && p.media.draft)); } catch (e) { /* no database yet */ }
      return send(res, 200, '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<url><loc>' + esc(base) + '/</loc></url>\n' +
        posts.map((p) => '<url><loc>' + esc(base + '/p/' + (p.slug || p.id)) + '</loc><lastmod>' + esc(String(p.updated_at || p.created_at).slice(0, 10)) + '</lastmod></url>').join('\n') + '\n</urlset>\n', 'application/xml; charset=utf-8');
    }
    const og = pathname.match(/^\/og\/((?:profile-|group-)?[0-9a-f-]{36})\.jpg$/i);
    if (og && (req.method === 'GET' || req.method === 'HEAD')) {
      const file = path.join(OG, og[1].toLowerCase() + '.jpg');
      if (!UUID.test(og[1].replace(/^(profile|group)-/i, '')) || !fs.existsSync(file)) return send(res, 404, 'Not found');
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' });
      return res.end(req.method === 'HEAD' ? '' : fs.readFileSync(file));
    }
    if (pathname === '/') pathname = '/index.html';
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    if (pathname.includes('..') || !PUBLIC.some((re) => re.test(pathname))) return send(res, 404, 'Not found');
    const file = path.join(ROOT, pathname);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, 'Not found');
    send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream');
  } catch (e) {
    send(res, e.status || 500, e.status === 413 ? 'Too large' : 'Server error');
  }
});

server.listen(PORT, HOST, () => {
  console.log('Facebuko is running at http://localhost:' + PORT);
  console.log('Data is saved in ' + DATA + ' (keep this folder; it is your database).');
  if (ALLOW_PUBLIC_API) console.warn('WARNING: FACEBUKO_ALLOW_PUBLIC_API=1 exposes /api/db and /api/auth without a login. Anyone who can reach this server can read or replace your data.');
});
