# Facebuko

A tiny 2010-style social feed: posts by people and pages, with groups, categories, tags, threaded replies, likes, profiles and an activity ticker. It ships with a small bespoke CMS (not WordPress) and a local database that can be swapped for Supabase later.

Plain HTML, CSS and vanilla JavaScript. No build step, no frameworks, no Bootstrap.

## Run it

Open `index.html` in a browser (double-click works), but then the data lives only in that browser's `localStorage`: clearing site data, a private window or another browser starts empty.

To keep everything in files on disk instead, run the included server (Node only, no install):

```powershell
node server.js
```

and open <http://localhost:8080> (`$env:PORT=3000; node server.js` changes the port). The data is saved in `data/facebuko.json` (the same format as Admin → Data → Export JSON), the local admin's password hash in `data/auth.json`, and a copy of the previous database is kept in `data/backups/` (at most one every 10 minutes, last 100). Any browser on this PC then sees the same content and the same admin login, and clearing the browser loses nothing. It listens on this computer only, and writes are accepted only from the site's own pages. Keep the `data/` folder (back it up, do not publish it).

Content created while opening `index.html` as a file is in a different place (the `file://` browser storage). To bring it over: in that browser go to Admin → Data → **Export JSON**, then open <http://localhost:8080/#/admin>, sign in (the first visit creates the admin) and **Import** the file. When you are ready to deploy, **Export JSON** from the server version and **Import** it into Supabase.

Open it as a reader and you get the public view. To manage content, go to `#/admin`: the first time, it asks you to create the administrator (username + password). Then **Admin → Data → Reset to sample data** can restore the sample content (your login is kept).

### Link previews (Open Graph)

Facebook, Messenger, Threads and X ignore the `#` part of a link and do not run JavaScript, so `server.js` gives every published post a real address:

- `/p/<post id>` returns the Open Graph and Twitter card tags (title, text, image) and then sends visitors to the author's timeline at that post. Drafts and unknown ids go to the home page.
- `/og/<post id>.jpg` is the preview image, 1200×630: the post's featured photo (first photo of an album) as the background, or the author's profile cover when there is none, with the author's profile box and a snippet of the post.
- The browser saves the image to `data/og/` automatically when a post is published or edited and when the Share dialog opens, and removes it when the post is deleted. **Admin → Data → Create link previews for all posts** builds them for existing posts.
- For a public site, set the address the crawlers will use: `HOST=0.0.0.0 PUBLIC_URL=https://your.domain node server.js` (PowerShell: `$env:HOST='0.0.0.0'; $env:PUBLIC_URL='https://your.domain'; node server.js`). Put it behind HTTPS; keep `data/` private except `data/og/`, which is served only through `/og/`. **The file API (`/api/db`, `/api/auth`, `/api/og`) has no login, so it answers only for `localhost` Host names**; a public site must use Supabase (see DEPLOY.md). `FACEBUKO_ALLOW_PUBLIC_API=1` lifts this and is unsafe on the open internet.
- Links to `localhost` cannot be fetched by those services, so previews only show once the server is publicly reachable. Static hosting or Supabase alone cannot render the tags; use `server.js` or an equivalent server/edge function.

## What's in it

- **Three columns, 2-4-2** (25% / 50% / 25%) for the home feed, categories, tags, search and single posts. Left: menu and categories. Centre: composer and feed. Right: recent activity, trending tags, pages and people. Tablet puts the right column below; phones stack feed, menu, then extras.
- **Profiles use the 2011 two-column Timeline** (full width, no side columns): a large cover, an overlapping profile picture, stat tiles (posts, comments, likes), an About line, and a "Now" / month marker timeline. Posts sit in two columns around a central spine (each goes in the shorter column, and sparse months alternate sides), with a year list on the right that loads older posts as needed and a "Joined Facebuko" marker at the end. On phones it collapses to one column with the spine on the left. The newest month opens with an undated **Friends** card on the right (no pin or time marker): "N friends" and a square-photo mosaic of other people and pages. There is no friend relationship, so it is just a directory sample; it opens the left column on phones.
- **Old Facebook look**: blue masthead, Lucida Grande/Tahoma 12px, flat avatars, "Share" box, grey comment boxes, gradient buttons.
- **Two views: Public and Admin.**
  - **Public (default, signed out):** read-only. The News Feed shows every post in chronological order regardless of author. Readers can see posts, comments and like counts but cannot post, comment, reply, like or delete. There is no Admin link, no "Acting as" picker and no composer.
  - **Admin:** reached only by typing `#/admin` (or `#/login`) and signing in. Nothing in the public UI links to it. Once signed in you get the full CMS and can act as any profile (post, comment, reply, like) using *Acting as* in the header. Profiles are created only by the admin.
- **Actors**: people and pages are `profiles` (they post, comment, like, and have a Timeline).
- **Groups** are a separate entity: not profiles and not pages. A group is a collection of members, and a member can be a person or a page; any profile can belong to many groups. A group's page (`#/group/<address>`) has a header, a members list, and a **News Feed of its members' posts** (like the home feed, newest first), not a timeline. Groups are listed in the left sidebar and on a profile's "Member of" line. Manage them under **Admin → Groups**: pick members from all people and pages (adding members is silent; only a "Joined" post announces a join).
- **Replies**: comments have a `parent_id`; replies show one level deep. **The profile or page that wrote a comment (the one you are acting as) can edit it** with the **Edit** link next to Like and Reply: change the text, GIF link and description, and photo or its source, then Save (Esc or Cancel to leave it unchanged). **A comment can include a photo**: press **Photo** to upload one (resized to 800px and stored with the comment; a small GIF file stays animated) and optionally name its **source**, which adds "X uploads a photo in a comment on ... from ..." to Recent Activity. **A comment can be a GIF** (or include one): press **GIF** in the comment box and paste a direct link ending in `.gif` (for example "Copy GIF link" on Giphy or Tenor) and **describe it in the required alt text field** (it becomes the image's alt text, and a shared Facebook/Instagram story shows it as "*<description>* [GIF]", or just "[GIF]" when an older comment has no description). Nothing is uploaded; links are https-only and checked again when shown.
- **Backdating**: every post is dated when you submit it. To give a post an earlier date, tick **Backdate this post** under the composer and pick a date and time (it must be in the past). The post takes that date everywhere: its place in the feed, its month on the timeline, and its activity entry. In Admin, the post form's Date field does the same.
- **Timeline engagement**: a post a profile liked or commented on (including replies) also shows on that profile's Timeline, at the post's own date, with its original author.
- **Mentions**: write `@handle` in a post or comment to tag a person or page; typing `@` suggests people and pages. Posts remember who they tag, show on the tagged profile's timeline, and the activity ticker says "Maria mentioned Juan in a post". Groups cannot be mentioned.
- **Post types** (admin composer tabs and the admin post form): Status, Feeling, Write to, Quote, Breaking News, Photo, Gallery, Carousel, Video, Music, Activity, Check-in, Milestone, Friend, Joined and Shared. All of them can be liked and commented on, appear in the feed, timeline and activity ticker, and carry an optional caption.
  - **Feeling**: like Facebook's "Maria Santos is 😊 feeling happy". Pick from a grid of 28 emoji, each with its feeling (happy, excited, loved, blessed, thankful, proud, tired, ...); the text box is an optional caption. Only the feeling's id is stored, so the emoji and wording always come from the fixed list.
  - **Write to**: "Maria Santos ▸ Juan dela Cruz" (the triangle means "wrote a post to"). Address a post to a person, a page, or a group the author belongs to. It appears in the feed, on the author's timeline, and on the recipient's timeline or in the group's feed.
  - **Breaking News**: a square art card in the style of Philippine news networks and pages: red (or blue/gold) "BREAKING NEWS" tag, bold uppercase headline, optional subhead, and a lower-third with the source and an "As of" time. An optional background photo (uploaded) sits under a dark overlay. Two optional source links, **News source** (where the story was lifted from) and **Background photo source**, each add a "cites … as the news source / photo source" line to Recent Activity. Headline text sizes itself to fit the square.
  - **Milestone**: like a Facebook life event, e.g. "Maria Santos reached a milestone". A banner card (your photo, or a color by category) with a flag, the headline, the date it happened and the place; the story is the post's text. Categories: Work, Education, Family & relationships, Home & living, Health & wellness, Travel & experiences, Other.
  - **Quote**: a short line (up to 200 characters) shown as a bold heading on a colored background (8 styles), with optional attribution, inside the normal post card.
  - **Joined**: "Pedro Penduko joined the Cebu Cyclists group", with a group card. Creating one makes the author a member; adding members in Admin → Groups creates them for you (optional).
  - **Carousel**: 2 to 24 linked photos in one strip that scrolls sideways inside the feed or timeline (arrow buttons, swipe, trackpad, or the keyboard once focused; a counter shows the position and the next slide peeks in). Choose one thumbnail shape for the whole post: square, portrait (4:5) or landscape (16:9); each photo is cropped to fill it. **Double-click** a slide (or use its expand button) to open the lightbox at the photo's **original size**: larger photos scroll, clicking the photo switches between fit and original, and the caption shows its pixel size.
  - **Photo / Gallery**: images are linked by https:// address (not uploaded). One photo fills the card. 2 photos: two squares. 3 photos: one wide photo and two squares, or the **side layout** (one tall photo on the left, two squares stacked on the right). 4 or more: one wide photo plus 3 squares, a 2x2 grid of squares, or the side layout, with the last square showing "+N" for the remaining photos. Clicking opens a lightbox (arrow keys, swipe, Esc, click outside to close).
  - **Video**: paste a YouTube, Instagram or TikTok link or its embed code; only the provider and video id are stored, and the player iframe is rebuilt from an allow-list. Landscape fills the card, portrait stays narrow (YouTube Shorts, Reels and TikTok default to portrait; you can override). The player loads only after a reader clicks play, or by itself when it first scrolls into view (with a Stop/Replay link). Optionally upload an MP4/WebM file (5 MB at most, stored in the post): it then plays in a native muted-autoplay player in the feed, and the Reels export plays it in full, with its sound, before the comments appear (without a file, the Reel shows a 5 s player card).
  - **Music**: the 2011 attachment layout, with album art and a play icon on the left and title, artist, album, a progress bar and a "Listen to the full song" link on the right. Add a direct audio file link (mp3/ogg/wav) to make the play button work, and/or a song link; both are optional.
  - **Activity**: a Facebook-style update such as "Maria Santos is watching Dune" or "Maria Santos is traveling to Kyoto". Choose Watching, Eating, Drinking, Traveling to, Listening to, Looking for, Reading, Playing, Supporting or Celebrating, then enter the object or place.
  - **Check-in**: place and address, shown with a map-style card.
  - **Share**: every post has a **Share** link in its action row, right after Comment and before Edit. It opens a dialog (a bottom sheet on phones) with the post's link and a Copy link button, plus **Share to** Facebook Story, Instagram Story, Messenger, Threads and X. Stories use a generated 1080×1920 PNG (profile cover as background, the post with all comments in the 250px safe zone, type shrinking to fit, "+N more comments" only if still too long); it goes through the device share sheet where files are supported, otherwise it is downloaded with instructions (web pages cannot post stories directly). Messenger/Threads/X share the link. With `server.js` the link is `/p/<post id>`, which serves Open Graph tags (see "Link previews" below) and then opens the post; without it a `#/` link has no server-side preview, so the 1200×630 cover is shown to save and attach by hand. Messenger on desktop opens messenger.com with the link copied, or the Facebook send dialog if `FB.config.facebookAppId` is set. The link is the author's profile with the post id as the target, `index.html#/profile/<handle>#<post id>`: opening it shows that profile's timeline, loads older posts if needed, scrolls to the post and highlights it. Share is visible to readers too; Like, Comment, Edit and Delete stay admin-only.
  - **Activity received**: comments, replies and likes that someone else makes on a profile's posts (or likes on its comments and replies, and replies to its comments) also appear in that profile's Activity tab ("Person 2 commented on Person 1’s post"), with Person 2's name and photo. The actor's own Activity is unchanged.
  - **Friend**: "Maria Santos and Lea Bautista are now friends" (also on Lea\u0027s Activity tab), with the friend's mini profile card. Deleting the friend's profile removes the post.
  - **Follows**: "Maria Santos follows Lea Bautista" with the followed profile's mini card. Unlike Friend, the order never flips: it reads the same in the Activity of both profiles. Deleting the followed profile removes the post.
  - **Shared**: "Maria Santos shared a post / photo / gallery / link from *Example News*". Give the original's https:// address and, optionally, a source name (defaults to the website name), title, excerpt and image links. Links and posts show as a shared-link card (thumbnail, title, source, excerpt) that opens the original in a new tab; the admin can also upload a **Media** photo, which is shown above the title/source box in the feed, the Story image and the Reel (the box is drawn there too). Photos and galleries reuse the gallery layouts and lightbox, with the credit underneath.
- **Admin (`#/admin`)**: CRUD for posts (with live markup preview and editable date; a post can have several categories, and new ones can be added right in the post form), profiles, categories; export/import of the data (local and Supabase); reset of the local data; **Account** tab to change your password or sign out. Admins see an **Edit** link on every post in the feed; the form has an **Author (act as)** selector so a post can be edited, or moved, as any person, brand or organization (its activity lines follow). A post must be valid to be published; **Save as draft** skips validation and puts any new post into the **Draft** tab (admin only, hidden from readers), where **Edit** reopens it exactly as it was left and publishing it from there makes it public. The **Fix** tab lists every post, draft or published, that is missing something required (a status post's text, a category or tags; optional fields such as the title and source do not count) and names what is missing; published posts stay visible to readers. 
The **Media** tab uploads an image or video (JPEG, PNG, WebP, GIF, MP4, WebM) with SEO fields (title, alt text, 
description, caption, credit, source, tags) to the library the site can draw on (carousels and so on); the **Gallery** 
tab shows the 5 newest as thumbnails with **Show older media**, and each opens an edit form (save, delete, copy address). 
Supabase keeps the files in the public `media` bucket (migration 028); the local database stores files under 2 MB. A profile can have an uploaded **photo** (resized to 256px and stored with the profile) with a **photo source URL**; saving it adds "X uploads a photo from …" to Recent Activity (the source is not shown on the profile card); an optional **cover photo** (the wide banner on the profile page, cropped to 960 x 315, replacing the color pattern) has its own source and an "X uploads a cover photo from …" line; Music posts can upload a **cover image** (cropped to 400px, stored in the post) with a **cover image source**, which adds "X uploads a cover image for … from …" to Recent Activity; any post can name a **Source** (https link or `#/profile/…`, `#/group/…`, `#/post/…`), which adds "X cites … as the source for this post" to Recent Activity.
- **Reels Editor** (Admin tab, admin only): lists the published posts; **Export video** first asks for settings: **Default settings** (the behaviour below) or **Customize**, which shows a reading-speed slider (1.0 as is, down to 0.5 for half the display time, so faster) and a **Halt on user** dropdown (the post's author by default, any commenter, or none) naming whose comments are typed out, and an optional **Override the post height limit** slider (1420–1840 px) that lets a long post grow before comments collapse, and an **Ending delay** slider (0–2 s) that holds the last frame that much longer. **Export** then records with a loading bar, then a player with **Save video**, **Back to settings** or **Cancel**. The background is the blurred, scaled link-cover photo (first photo of an album), else the author's photo, else the author's cover. The post appears alone, then each comment with its likes is appended below it; each item stays for its reading time (about 4 words a second, plus a beat for a picture; at least 1 s for the post, 0.8 s for a comment, at most 8 s); the card is placed by the height of the whole conversation, and type is never shrunk: when the comments no longer fit, the oldest are hidden behind "+N more comments" while the post stays on top, and the counts line follows the comments shown so far (the likes count climbs with each comment and ends at the post's real total). "X and Y are now friends" posts (here and in the Story image) show a half-half profile box of both people, "X and Y" in bold blue with the date, then the sentence and the counts. A carousel post is swiped through slide by slide in the video (the Story image shows the first slide), resting 0.5 s on the last before the comments start. A comment by the post's author is typed into a comment box and sent with its button first. It is recorded in the browser in real time (keep the tab open) as MP4 (H.264), or WebM where MP4 is not supported, at 12 Mbps, which is sharp and a few MB for these mostly still frames. Nothing is uploaded; Save downloads the file.
- **Routes**: `#/`, `#/profile/<handle>[/activity]`, `#/group/<address>`, `#/category/<slug>`, `#/tag/<tag>`, `#/post/<id>`, `#/search/<q>`, `#/login`, `#/admin[/posts|drafts|reels|fix|profiles|groups|categories|data|account]`.

## Markup, not styling

Content is semantic HTML (`article`, `header`, `time`, `nav`, `ol`...) with no inline styles or presentational attributes; all look and feel lives in `css/`. Post and comment text is written in a small markup syntax (`js/markup.js`) that is rendered to DOM nodes, never `innerHTML`, so user text cannot inject HTML.

| Write | Get |
| --- | --- |
| `**bold**`, `*italic*`, `` `code` `` | **bold**, *italic*, `code` |
| `> quote`, `- item` | blockquote, list |
| `#tag`, `@handle` | links to the tag / profile |
| `https://...` | external link |

## Structure

```
index.html            page shell (header + 3 columns)
css/                  base (type, forms, buttons) · layout (grid, responsive) · components
db/schema.sql         Supabase/PostgreSQL schema matching the local tables
js/config.js          backend switch, Supabase keys, auth settings
js/auth.js            admin sign-in (LocalAuth for development, SupabaseAuth for real)
js/media.js           post types: validation, embed parsing (YouTube/Instagram/TikTok)
js/ui/media.js        gallery, lightbox, video, music, check-in, friend, quote, milestone, breaking news rendering
js/ui/mention.js      @mention suggestions
js/db/local.js        LocalAdapter (localStorage)
js/db/supabase.js     SupabaseAdapter (same interface)
js/db/index.js        picks the adapter
js/api.js             service layer (likes -> activity, hydration, current actor)
js/ui/, js/views/     components and pages
js/seed.js            sample data
```

## Data model

`profiles` (kind `person` or `page`), `groups` and `group_members` (many-to-many: a profile can be in many groups), `categories`, `posts` (with `tags text[]`, a `kind` and a `media` JSON column: images, video provider/ref, music details, activity action/object, check-in place, the friend added, the group joined, a quote, or what was shared and from where), `comments` (`parent_id` for replies, optional `gif_url` with its `gif_alt`), `likes` (polymorphic: `target_type` + `target_id`), `activities`, plus `admins` (Supabase only). See `db/schema.sql`. For an existing Supabase project, run any unapplied files in `db/migrations/` in numerical order; run `db/migrations/029_activity_kind.sql` to enable Activity posts.

To load the sample posts and activities, use **Admin → Data → Add sample posts & activities**. It keeps your data and merges the samples in (safe to run twice). A browser that already has older data gets new sample content merged in automatically once, the first time it loads a newer version (nothing is erased; bump `FB.seed.version` in `js/seed.js` to ship more). **Reset to sample data** instead wipes everything and starts over (your login is kept).

## Security: read this before publishing

**A static site cannot protect itself.** Anything running in the browser can be edited by the person using it, so hiding the Admin link and showing a login form is only user-interface behavior. What actually keeps others out is the server.

| | Local backend | Supabase backend |
| --- | --- | --- |
| Sign-in | First visit to `#/admin` asks you to create a username and password (min. 12 characters). Stored as a salted PBKDF2-SHA256 hash (210,000 rounds) in this browser; failed logins are throttled (lockout after 5). | Supabase Auth. Passwords are stored as **bcrypt hashes** in `auth.users` (never plaintext, never exposed by the API) and sessions are signed tokens. |
| Who can change data | Not enforced. Anyone controlling the browser or editing the page can alter the local data. | **Enforced by the database** (Row Level Security): everyone can read, only the account listed in `admins` can write. |
| Use for | Development and demos only. | Anything public. |

Supabase setup (one time):

1. Run `db/schema.sql`. It enables Row Level Security with public read-only access and admin-only writes.
2. In the Supabase dashboard go to Authentication, Users, **Add user** (your email and a strong password, auto-confirm).
3. Run in the SQL editor (use your email): `insert into admins (user_id) select id from auth.users where email = 'you@example.com';`
4. In Authentication settings **turn off new user sign-ups** so nobody else can create an account. Even if they did, only `admins` rows can write, but there is no reason to leave it open.
5. Recommended: raise the minimum password length and require mixed characters, enable leaked-password protection if your plan has it, turn on multi-factor authentication for your account, and keep rate limits and CAPTCHA enabled for sign-in.
6. Keep the **service_role** key out of this project. Only the public `anon` key belongs in `js/config.js`; it is safe because Row Level Security guards the data.

Also in place: a Content-Security-Policy in `index.html` (blocks inline scripts, limits where the page can connect, and limits video frames to YouTube, Instagram and TikTok), generic "incorrect email or password" errors (no account enumeration), and write calls that refuse to run unless an admin is signed in (a convenience layer; the database is the real check). Media is validated twice, when saved and again when shown, so stored data can never inject scripts, odd URL schemes or raw embed HTML. Consider pinning or self-hosting the Supabase SDK instead of the floating CDN version.

## Local Supabase (keep your work safe before deploying)

The browser's own storage is lost if site data is cleared, and other browsers can't see it. To keep everything in a real database on this PC, run the Supabase stack locally in Docker. The project is already set up: `supabase/config.jsonc` and `supabase/migrations/` (a copy of `db/schema.sql`; copy it again over `supabase/migrations/20260101000000_facebuko_schema.sql` if the schema changes before the first `supabase start`, otherwise add a new migration).

One time (Docker Desktop must be running):

1. `npx supabase start` from this folder. The first run downloads the images and applies the schema. At the end it prints the **API URL** (`http://127.0.0.1:54321`) and the **anon / publishable key**; `npx supabase status` prints them again.
2. Open Studio at `http://127.0.0.1:54323`, go to Authentication, Users, **Add user** (an email and a strong password, auto-confirm), then in the SQL editor run `insert into admins (user_id) select id from auth.users where email = 'you@example.com';`.
3. In `js/config.js` set `backend: 'supabase'`, `supabase.url` to the API URL and `supabase.anonKey` to the key from step 1.
4. Open `#/admin`, sign in with that email and password, then Data tab → **Import** the JSON exported earlier from the browser backend (Data tab → Export JSON). Do this before switching `config.js`.

Day to day: the data lives in a Docker volume, so it survives `npx supabase stop` and restarting the PC. `npx supabase db reset` and `npx supabase stop --no-backup` erase it. For safety, export a JSON from the Data tab now and then. To deploy, create a cloud project, apply the same schema, switch `config.js` to its URL and key, and use Export JSON from the local stack and Import into the cloud project.

## Porting to Supabase

The UI only talks to `FB.api`, which only talks to the adapter. To switch:

1. Create a Supabase project and complete the security setup above.
2. In `js/config.js` set `backend: 'supabase'` and fill in `supabase.url` and `supabase.anonKey`.
3. Add content through the Admin UI (sign in with the Supabase account you made admin).

Notes:

- The SDK is loaded from a CDN on demand (`config.supabase.sdkUrl`). If you host the site, add your domain to the CSP `connect-src`/`script-src` only if you change those origins.
- Export and import work on both backends (the same JSON format), so you can export from the local backend and import into Supabase: Data tab → **Export JSON** in the browser that holds your content, switch `config.js` to Supabase, sign in as admin, then **Import**. Import into Supabase only adds and updates rows (matched by id) and never deletes. Reset is local-only.
- `SupabaseAdapter` and `SupabaseAuth` mirror their local counterparts. `SupabaseAuth` was exercised against a mock client, but neither has been run against a live Supabase project in this repo, so test sign-in, a write as admin, and a write while signed out (it must be rejected) before relying on it.
