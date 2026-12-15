# Deploying Facebuko: local → GitHub → server + Supabase

Facebuko is static files (HTML/CSS/JS). In production the database is **Supabase** and the site is served by any static host. `server.js` is only for local use (see "Link previews" at the end).

```
your PC (export JSON) ──► GitHub (code only) ──► static host (site) ──► Supabase cloud (data + admin login)
```

## 0. Before you start

- Export your content: run the site, **Admin → Data → Export JSON**. Keep the file private; it contains all your data and uploaded photos.
- Never commit `data/`, `data/auth.json`, backups or exports. The included `.gitignore` already excludes them.
- Needed: a GitHub account, a Supabase account, Git installed.

## 1. Create the Supabase cloud project

1. <https://supabase.com> → **New project**. Choose a region near your readers and a strong database password (save it in a password manager).
2. **SQL Editor** → paste the contents of `db/schema.sql` → **Run**. This creates the tables and Row Level Security (everyone reads, only admins write). It is the full, current schema; do **not** run `db/migrations/` on a fresh project.
3. **Authentication → Users → Add user**: your email and a strong password, tick auto-confirm.
4. **SQL Editor**, run (your email):
   ```sql
   insert into admins (user_id) select id from auth.users where email = 'you@example.com';
   ```
5. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up". Raise the minimum password length; enable MFA for your account.
6. **Project Settings → API**: copy the **Project URL** and the **anon / publishable** key. Never use or commit the `service_role` key.

## 2. Point the site at Supabase

Edit `js/config.js`:

```js
backend: 'supabase',
...
supabase: {
  url: 'https://YOUR-PROJECT-ID.supabase.co',
  anonKey: 'YOUR-ANON-KEY',
  sdkUrl: 'js/vendor/supabase.js'
}
```

The anon key is meant to be public; Row Level Security protects the data. The Supabase SDK is self-hosted in `js/vendor/supabase.js` (no CDN), and the CSP in `index.html` already allows `https://*.supabase.co`.

Test locally before publishing (the site must be served over http, not opened as a file):

```powershell
node server.js
```

Open <http://localhost:8080/#/admin>, sign in with the Supabase user, then check:
- a write while signed in works;
- Admin → Data → **Import** your exported JSON (adds/updates only, never deletes). Large exports with many embedded photos can take a while;
- sign out and confirm you can read but not write.

## 3. Push to GitHub

```powershell
cd C:\Parabang\Facebuko
git init
git add .
git status          # verify NO data/ folder or export JSON is listed
git commit -m "Facebuko"
git branch -M main
```

Create an empty repo on GitHub (no README), then:

```powershell
git remote add origin https://github.com/YOUR-USER/facebuko.git
git push -u origin main
```

Use a **private** repo if you do not want the sample content and code public. Committing `js/config.js` with the anon key is fine.

## 4. Host the site (pick one)

### A. Cloudflare Workers (recommended: free, and the only option here that serves link previews)
The repo contains `wrangler.jsonc` and `worker/index.js`: one Worker serves the static site and the `/p/<post id>` preview pages. In the Cloudflare dashboard go to **Workers & Pages → Create application → Import a repository (Workers Builds)**, pick the repo, and keep the defaults: build command empty, deploy command `npx wrangler deploy`. Every push to `main` redeploys. Then follow "Link previews" below.

### B. GitHub Pages or Netlify (free, no link-preview cards)
GitHub Pages: repo → **Settings → Pages** → *Deploy from a branch* → `main` / `/ (root)`. Netlify: connect the repo, no build command, publish directory `/`. Both work for the site itself, but `/p/<id>` preview pages need the Cloudflare Worker (or the VPS below).

### C. Your own server (VPS)
Any web server serving the folder works for the site itself (`index.html`, `css/`, `js/`), but without link-preview cards (use the Cloudflare Worker for those). Example with Nginx on Ubuntu:

```bash
sudo apt install nginx git
sudo git clone https://github.com/YOUR-USER/facebuko.git /var/www/facebuko
```

`/etc/nginx/sites-available/facebuko`:
```nginx
server {
  server_name your.domain;
  root /var/www/facebuko;
  index index.html;
  location ~ ^/(data|db|supabase|server\.js|\.git) { return 404; }
}
```
```bash
sudo ln -s /etc/nginx/sites-available/facebuko /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo apt install certbot python3-certbot-nginx && sudo certbot --nginx -d your.domain
```
Update later with `cd /var/www/facebuko && sudo git pull`.

## 5. Final checklist

- [ ] Site loads over **HTTPS** and shows your imported posts.
- [ ] `#/admin` sign-in works; writes work when signed in.
- [ ] Signed out (or a private window), you cannot change anything.
- [ ] Sign-ups are disabled in Supabase; `service_role` key is not in the repo.
- [ ] `data/` and export files are not in GitHub (`git ls-files | findstr data`).
- [ ] Back up regularly: Admin → Data → **Export JSON**, plus Supabase's backups (Project → Database → Backups; free plans have limited retention).

## Updating later

- Code change: edit locally → `git add . ; git commit -m "..." ; git push` → the host redeploys (or `git pull` on the VPS).
- Schema change: add a new SQL file in `db/migrations/`, run it in the Supabase SQL Editor, and update `db/schema.sql`.

## Link previews (Open Graph) on the live site

Facebook, Messenger, Threads and X don't run JavaScript, so they need a real page with the preview tags. How it works with Supabase:

1. **On save:** when you publish or edit a post, your browser (signed in as admin) draws its 1200×630 cover, uploads it to the public Supabase Storage bucket `og`, and saves the title/description in the **`post_previews`** table. Deleting the post removes both. (`db/schema.sql` creates the table and bucket; existing projects run `db/migrations/018_post_previews.sql` once.)
2. **On share:** the Share dialog gives the link `https://your.domain/p/<slug>` (e.g. `/p/maria-santos-posted-an-update-coffee-is-life-1a2b3c4d`). That address is served by the Cloudflare Worker [worker/index.js](worker/index.js), which only reads the saved row and returns the Open Graph tags (then redirects people to the post). `/p/<post id>` still works and redirects (301) to the slug. Nothing is rendered at share time.
3. **SEO title and slug:** if a post has no title, saving builds one as *author + what they did + first sentence* ("Maria Santos posted an update: Coffee is life."). It is used as the preview/page title and for the slug. Editing a post rebuilds the preview cover and, if the title changed, the slug; old slugs and `/p/<post id>` keep working and redirect (301) to the current one (the slug ends with the first 8 characters of the post id, which is how the Worker finds the post). Run `db/migrations/021_post_slugs.sql` in the SQL Editor **before** deploying this version (new columns `seo_title`, `slug`).
4. **Existing posts:** Admin → Data → **Create link previews for all posts** (run once after importing or after migration 021; it also fills in the SEO title and slug).

Setup on **Cloudflare** (GitHub Pages cannot run the Worker):

1. Deploy the repo as in "Host the site → A". The Supabase URL and the public anon key are already in `wrangler.jsonc` (`vars`); never put the `service_role` key there. Optional: add `"PUBLIC_URL": "https://your.domain"` to `vars` if you use a custom domain.
2. `.assetsignore` keeps private files (`data/`, `db/`, `supabase/`, `server.js`, `*.md`...) from being published; only `index.html`, `css/` and `js/` are served.
3. In `js/config.js` set `previewPages: true`, commit and push.
4. **Profile previews:** the profile **Share** button gives `https://your.domain/u/<handle>`, served by the same Worker from the **`profile_previews`** table (cover in the `og` bucket as `profile-<id>.jpg`; the admin's browser saves it when the Share dialog opens). Run `db/migrations/024_profile_previews.sql` once, then redeploy (`wrangler.jsonc` now routes `/u/*` to the Worker). The profile dialog also offers Facebook/Instagram Story images (1080×1920, with the profile's stats).
5. **Group previews:** the group page's **Share** button gives `https://your.domain/g/<address>`, from the **`group_previews`** table (cover as `group-<id>.jpg`). Run `db/migrations/026_group_previews.sql` once, redeploy (`/g/*` is routed to the Worker), then click **Create link previews for all groups** in Admin → Data to backfill existing groups. A group's preview is refreshed whenever it is saved in Admin. Run `db/migrations/027_group_images.sql` too, and `db/migrations/028_media_library.sql` for the Admin **Media** and 
**Gallery** tabs (creates `media_items` and the public `media` storage bucket)
so groups can have a photo and cover (with source credits); run the backfill again afterwards so existing previews use them.
6. Check: open `https://your-site/p/<a post slug>` (view source shows `og:title`, `og:image`, the post text and JSON-LD), then test with Facebook's Sharing Debugger / X Card validator. Crawlers cache previews, so use "Scrape again" after edits.

**Search and AI crawlers:** `/p/<slug>` is a complete HTML page (heading, author, date, full text, cover with alt text, tags, canonical URL, `schema.org` `SocialMediaPosting` JSON-LD). Crawlers are not redirected; people are sent on to the app. The Worker also serves `/robots.txt` (allows search engines and AI crawlers such as GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot) and `/sitemap.xml` (home page plus every post). Submit `https://your.domain/sitemap.xml` in Google Search Console and Bing Webmaster Tools. If you change the domain, update the canonical URL in `index.html`.

Without Cloudflare (`previewPages: false`) the Share link opens the post but shows no rich card, and the dialog offers the cover image to attach by hand.

## Notes

- The README says the Supabase adapter has not been run against a live project in this repo: test thoroughly (step 2) before announcing the site.
- Uploaded photos are stored inside the database rows as data URLs, so large imports increase your Supabase database size (free tier: 500 MB).
