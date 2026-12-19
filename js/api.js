/* Service layer: business rules on top of the database adapter.
 * Views call FB.api; only this file knows how a "like" also creates an activity. */
(function () {
  'use strict';
  const FB = window.FB;
  const api = (FB.api = {});
  let db;

  // Directory caches, rebuilt by refreshDirectory(). Always read through ctx.
  const ctx = (api.ctx = {
    profiles: new Map(), byHandle: new Map(), categories: new Map(), bySlug: new Map(),
    groups: new Map(), groupBySlug: new Map(), membersOf: new Map(), groupsOf: new Map(), me: null
  });

  const readSession = () => {
    try {
      return localStorage.getItem(FB.config.local.sessionKey);
    } catch (e) {
      return null;
    }
  };

  api.init = async function () {
    db = api.db = FB.db = await FB.createDb();
    FB.auth = await FB.createAuth(db);
    await FB.auth.init();
    await api.refreshDirectory();
  };

  api.refreshDirectory = async function () {
    const [profiles, categories, groups, members] = await Promise.all([db.listProfiles(), db.listCategories(), db.listGroups(), db.listGroupMembers()]);
    ctx.profiles = new Map(profiles.map((p) => [p.id, p]));
    ctx.byHandle = new Map(profiles.map((p) => [p.handle, p]));
    ctx.categories = new Map(categories.map((c) => [c.id, c]));
    ctx.bySlug = new Map(categories.map((c) => [c.slug, c]));
    ctx.groups = new Map(groups.map((g) => [g.id, g]));
    ctx.groupBySlug = new Map(groups.map((g) => [g.slug, g]));
    // A person or page can belong to many groups, so index membership both ways.
    ctx.membersOf = new Map(groups.map((g) => [g.id, []]));
    ctx.groupsOf = new Map();
    for (const m of members) {
      if (!ctx.groups.has(m.group_id) || !ctx.profiles.has(m.profile_id)) continue;
      ctx.membersOf.get(m.group_id).push(m.profile_id);
      if (!ctx.groupsOf.has(m.profile_id)) ctx.groupsOf.set(m.profile_id, []);
      ctx.groupsOf.get(m.profile_id).push(m.group_id);
    }
    const wanted = ctx.me ? ctx.me.id : readSession();
    ctx.me = ctx.profiles.get(wanted) || ctx.byHandle.get(FB.seed.defaultActor) || profiles[0] || null;
  };

  // Display name for a profile or a group id (used in activity wording).
  api.nameOf = (id) => {
    const x = ctx.profiles.get(id) || ctx.groups.get(id);
    return x ? x.display_name || x.name : '';
  };

  async function applyAvatarUpdate(post) {
    if (post.kind !== 'avatar') return;
    const profile = ctx.profiles.get(post.author_id);
    if (!profile) throw new Error('The profile for this avatar update no longer exists.');
    const photo = post.media && post.media.images && post.media.images[0] && post.media.images[0].url;
    if (!photo || !/^data:image\/(?:png|jpe?g|gif|webp);/i.test(photo)) throw new Error('Upload a profile picture.');
    await db.saveProfile({ ...profile, photo, photo_source: post.media.cite || null });
    await api.refreshDirectory();
  }

  api.setMe = function (id) {
    const p = ctx.profiles.get(id);
    if (!p) return;
    ctx.me = p;
    try {
      localStorage.setItem(FB.config.local.sessionKey, id);
    } catch (e) { /* session just won't persist */ }
  };

  /* ---------- reading ---------- */
  const groupLikes = (rows) => {
    const m = new Map();
    for (const r of rows) {
      if (!m.has(r.target_id)) m.set(r.target_id, []);
      m.get(r.target_id).push(r.profile_id);
    }
    return m;
  };

  // Attach author, category, likes and comments (with their authors/likes).
  async function hydrate(posts) {
    if (!posts.length) return [];
    const ids = posts.map((p) => p.id);
    const [comments, postLikes] = await Promise.all([
      db.listComments({ postIds: ids }),
      db.listLikes({ targetType: 'post', targetIds: ids })
    ]);
    const commentLikes = await db.listLikes({ targetType: 'comment', targetIds: comments.map((c) => c.id) });
    const pl = groupLikes(postLikes);
    const cl = groupLikes(commentLikes);
    return posts
      .filter((p) => ctx.profiles.has(p.author_id))
      .map((p) => ({
        ...p,
        author: ctx.profiles.get(p.author_id),
        category: ctx.categories.get(p.category_id) || null,
        categories: categoryList(p),
        likes: pl.get(p.id) || [],
        comments: comments
          .filter((c) => c.post_id === p.id && ctx.profiles.has(c.author_id))
          .map((c) => ({ ...c, author: ctx.profiles.get(c.author_id), likes: cl.get(c.id) || [] }))
      }));
  }

  // All categories of a post (older rows only have category_id), skipping any that no longer exist.
  const categoryList = (p) =>
    [...new Set(p.category_ids && p.category_ids.length ? p.category_ids : p.category_id ? [p.category_id] : [])].map((id) => ctx.categories.get(id)).filter(Boolean);
  // Category columns for a row: the first is the primary category_id, all go in category_ids.
  const categoryCols = (input) => {
    const raw = Array.isArray(input.category_ids) ? input.category_ids : input.category_id ? [input.category_id] : [];
    const ids = [...new Set(raw.filter((id) => ctx.categories.has(id)))];
    return { category_id: ids[0] || null, category_ids: ids };
  };

  /* query: { authorId, categorySlug, tag, search, limit, offset } */
  api.listFeed = async function (query = {}) {
    const q = { ...query };
    if (q.categorySlug) {
      const cat = ctx.bySlug.get(q.categorySlug);
      if (!cat) return [];
      q.categoryId = cat.id;
    }
    // A group's feed is the posts of its members (people and pages), newest first.
    if (q.groupSlug) {
      const group = ctx.groupBySlug.get(q.groupSlug);
      q.authorIds = group ? ctx.membersOf.get(group.id) || [] : [];
      if (!q.authorIds.length) return [];
      delete q.groupSlug;
    }
    if (q.wallOf) q.wallHandle = (ctx.profiles.get(q.wallOf) || {}).handle;
    // A search also finds posts by, written to, befriending or mentioning a person or page whose name or handle matches.
    if (q.search) {
      const term = String(q.search).toLowerCase().replace(/^@/, '').trim();
      if (term) q.searchProfileIds = [...ctx.profiles.values()].filter((p) => p.display_name.toLowerCase().includes(term) || p.handle.toLowerCase().includes(term)).map((p) => p.id).slice(0, 100);
      q.searchHandles = [...ctx.profiles.values()].filter((p) => (q.searchProfileIds || []).includes(p.id)).map((p) => p.handle);
    }
    return hydrate(await db.listPosts(q));
  };

  api.getPost = async function (id) {
    const post = await db.getPost(id);
    if (post && post.media && post.media.draft && !FB.auth.isAdmin()) return null; // drafts are admin-only
    return post ? (await hydrate([post]))[0] || null : null;
  };

  api.activities = async function ({ limit = 10, actorId } = {}) {
    const rows = await db.listActivities({ limit, actorId });
    const postIds = [...new Set(rows.map((a) => a.post_id).filter(Boolean))];
    const posts = new Map((await Promise.all(postIds.map((id) => db.getPost(id)))).filter(Boolean).map((p) => [p.id, p]));
    // Comment activities know the comment (and the one it replies to) so they can name whose comment it is.
    const comments = new Map((postIds.length ? await db.listComments({ postIds }) : []).map((c) => [c.id, c]));
    const out = rows
      .map((a) => {
        const comment = a.target_type === 'comment' ? comments.get(a.target_id) : null;
        return { ...a, actor: ctx.profiles.get(a.actor_id), post: posts.get(a.post_id), comment, parent: comment && comment.parent_id ? comments.get(comment.parent_id) : null };
      })
      .filter((a) => a.actor && ((a.verb === 'uploaded' || a.verb === 'cover') && !a.post_id ? true : a.post && ctx.profiles.has(a.post.author_id)));
    out.exhausted = rows.length < limit;
    return out;
  };

  // A profile's own activity, plus friend/follow posts made by others about it, plus comments, replies and likes
  // others made on its posts (these keep the actor's avatar and name).
  api.profileActivities = async function (profileId, limit = 30) {
    const [own, recent] = await Promise.all([api.activities({ limit, actorId: profileId }), api.activities({ limit: 500 })]);
    const friended = recent.filter((a) => a.verb === 'posted' && a.post && a.post.media && ((a.post.kind === 'friend' && a.post.media.friend_id === profileId) || (a.post.kind === 'follow' && a.post.media.follow_id === profileId)));
    const tagged = recent.filter((a) => a.verb === 'posted' && a.actor.id !== profileId && a.post && a.post.media && Array.isArray(a.post.media.tagged) && a.post.media.tagged.includes(profileId));
    const received = recent.filter((a) => a.actor.id !== profileId && a.post && (
      (['commented', 'replied', 'liked'].includes(a.verb) && a.post.author_id === profileId) ||
      (a.verb === 'liked' && a.comment && a.comment.author_id === profileId) ||
      (a.verb === 'replied' && a.parent && a.parent.author_id === profileId)));
    const seen = new Set();
    const all = [...own, ...friended, ...tagged, ...received]
      .filter((a) => !seen.has(a.id) && seen.add(a.id))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    const out = all.slice(0, limit);
    out.exhausted = own.exhausted && all.length <= limit;
    return out;
  };

  // Dates of every post on an author's timeline (drives the timeline's year list).
  api.postDates = async (profileId) => (await db.listPosts({ wallOf: profileId, wallHandle: (ctx.profiles.get(profileId) || {}).handle })).map((p) => p.created_at);

  api.categoryCounts = () => db.categoryCounts();
  // For each category, the author of its newest post (shown as the category's picture on the phone pages).
  api.categoryAuthors = async () => {
    const out = new Map();
    for (const p of await db.listPosts({ limit: 300 })) {
      const author = ctx.profiles.get(p.author_id);
      if (!author) continue;
      for (const id of p.category_ids && p.category_ids.length ? p.category_ids : [p.category_id]) if (id && !out.has(id)) out.set(id, author);
    }
    return out;
  };
  api.trendingTags = (n) => db.trendingTags(n);
  api.profileStats = (id) => db.profileStats(id);

  /* ---------- writing (administrator only; the database enforces this too) ---------- */
  const requireAdmin = () => {
    if (!FB.auth.isAdmin()) throw new Error('Only the administrator can do that.');
  };

  /* ---------- link previews (Open Graph) ----------
   * Publishing a post also saves its preview cover, and /p/<post id> serves it in the Open Graph tags:
   *  - with server.js, next to the data (data/og/);
   *  - with Supabase, in the "og" storage bucket plus a post_previews row (functions/p/[id].js reads it).
   * Failures never block the post: the preview is rebuilt whenever the admin opens Share. */
  /* ---------- SEO title and slug ----------
   * A post without a title of its own gets "<who> <what they did>: <first sentence>" (e.g. "Maria Santos posted an
   * update: Coffee is life."), used for the page title, link previews and the address /p/<slug>. The slug ends with
   * the first 8 characters of the post id, which keeps it unique and lets it stay put once created. */
  const slugify = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const actionText = (post) => {
    const c = FB.media.clean(post);
    if (!c) return 'posted an update';
    const m = c.media;
    const profile = (id) => ctx.profiles.get(id);
    switch (c.kind) {
      case 'photo': return 'added a new photo';
      case 'avatar': return 'has updated their profile picture';
      case 'gallery': return 'added ' + m.images.length + ' new photos';
      case 'video': return 'shared a video';
      case 'music': return 'shared a song';
      case 'activity': return 'is ' + m.action + ' ' + m.object;
      case 'checkin': return 'checked in at ' + m.place;
      case 'friend': return profile(m.friend_id) ? 'and ' + profile(m.friend_id).display_name + ' are now friends' : 'made a new friend';
      case 'follow': return profile(m.follow_id) ? 'follows ' + profile(m.follow_id).display_name : 'follows someone';
      case 'wrote': {
        const to = m.to_type === 'group' ? ctx.groups.get(m.to_id) : profile(m.to_id);
        return 'writes to ' + (to ? to.display_name || to.name : 'someone');
      }
      case 'carousel': return 'shared a carousel of ' + m.images.length + ' photos';
      case 'feeling': return 'is feeling ' + FB.media.feelingInfo(m.feeling).label;
      case 'breaking': return 'shared breaking news';
      case 'milestone': return 'reached a milestone';
      case 'quote': return 'shared a quote';
      case 'join': return 'joined the ' + (ctx.groups.get(m.group_id) ? ctx.groups.get(m.group_id).name : '') + ' group';
      case 'share': return 'shared a ' + m.what + ' from ' + m.source;
      default: return 'posted an update';
    }
  };
  const firstSentence = (post) => {
    const m = post.media || {};
    const text = FB.markup.plain(post.body, 400) || FB.markup.plain(m.text || m.headline || m.title || '', 400);
    const s = (text.match(/^.+?[.!?](?=\s|$)/) || [text])[0].trim();
    return s.length > 90 ? s.slice(0, 89).trimEnd() + '\u2026' : s;
  };
  const seoFields = (post) => {
    const author = ctx.profiles.get(post.author_id);
    const sentence = firstSentence(post);
    const generated = (author ? author.display_name + ' ' : '') + actionText(post) + (sentence ? ': ' + sentence : '');
    const seo_title = String(post.title || generated).slice(0, 160);
    const slug = post.slug || (slugify(seo_title).slice(0, 60).replace(/-+$/, '') + '-' + post.id.slice(0, 8)).replace(/^-/, '');
    return { seo_title, slug };
  };

  // Meta description: about 160 characters, ending at a sentence or a whole word (search engines show roughly that much).
  const describe = (text) => {
    const s = FB.markup.plain(text, 0);
    if (s.length <= 160) return s;
    const head = s.slice(0, 160);
    const sentence = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
    if (sentence >= 80) return head.slice(0, sentence + 1);
    return head.slice(0, head.lastIndexOf(' ')).replace(/[\s,;:\-\u2013\u2014]+$/, '') + '\u2026';
  };

  const previewText = (post) => {
    const m = post.media || {};
    const name = post.author.display_name;
    return {
      author_handle: post.author.handle,
      slug: post.slug || null,
      title: String(post.seo_title || post.title || m.headline || name + ' on Facebuko').slice(0, 200),
      description: describe(post.body) || describe(m.text || m.headline || m.title || '') || 'A post by ' + name + ' on Facebuko.'
    };
  };
  const hasPreviewStore = () => !!(FB.remote || (db.savePreview && FB.auth.isAdmin()));
  api.canPublishCover = hasPreviewStore;
  const publishCover = async (post) => {
    if (!hasPreviewStore() || !post || !post.author || (post.media && post.media.draft) || !FB.ui || !FB.ui.shareImages) return false;
    try {
      const { blob } = await FB.ui.shareImages.cover(post);
      if (FB.remote) await FB.remote.putBlob('og/' + post.id, blob);
      else await db.savePreview({ post_id: post.id, ...previewText(post) }, blob);
      return true;
    } catch (e) {
      console.warn('Could not save the link preview:', e.message);
      return false;
    }
  };
  api.publishCover = publishCover;

  // Link preview of a profile page (/u/<handle>), built the same way as a post's.
  api.publishProfileCover = async function (profile) {
    if (!hasPreviewStore() || !profile || !FB.ui || !FB.ui.shareImages) return false;
    try {
      const { blob } = await FB.ui.shareImages.profileCover(profile);
      if (FB.remote) await FB.remote.putBlob('og/profile-' + profile.id, blob);
      else await db.saveProfilePreview({ profile_id: profile.id, handle: profile.handle, title: profile.display_name + ' (@' + profile.handle + ') on Facebuko', description: describe(profile.tagline ? profile.tagline + '. ' + (profile.bio || '') : profile.bio) || FB.KINDS[profile.kind] + ' on Facebuko.' }, blob);
      return true;
    } catch (e) {
      console.warn('Could not save the profile link preview:', e.message);
      return false;
    }
  };

  api.publishAllProfileCovers = async function (onProgress) {
    requireAdmin();
    const profiles = await db.listProfiles();
    let done = 0;
    for (const p of profiles) {
      if (await api.publishProfileCover(p)) done++;
      if (onProgress) onProgress(done, profiles.length);
    }
    return { done, total: profiles.length };
  };

  // Link preview of a group page (/g/<address>), built the same way.
  api.publishGroupCover = async function (group) {
    if (!hasPreviewStore() || !group || !FB.ui || !FB.ui.shareImages) return false;
    try {
      const { blob } = await FB.ui.shareImages.groupCover(group);
      if (FB.remote) await FB.remote.putBlob('og/group-' + group.id, blob);
      else await db.saveGroupPreview({ group_id: group.id, slug: group.slug, title: group.name + ' (Group) on Facebuko', description: describe(group.tagline ? group.tagline + '. ' + (group.bio || '') : group.bio) || 'Group on Facebuko.' }, blob);
      return true;
    } catch (e) {
      console.warn('Could not save the group link preview:', e.message);
      return false;
    }
  };

  api.publishAllGroupCovers = async function (onProgress) {
    requireAdmin();
    const groups = await db.listGroups();
    let done = 0;
    for (const g of groups) {
      if (await api.publishGroupCover(g)) done++;
      if (onProgress) onProgress(done, groups.length);
    }
    return { done, total: groups.length };
  };

  // Builds the preview of every published post (existing posts included) and gives each post its SEO title and slug.
  api.publishAllCovers = async function (onProgress) {
    requireAdmin();
    const rows = await db.listPosts({});
    const posts = [];
    for (let p of rows) {
      const seo = seoFields(p);
      if (p.seo_title !== seo.seo_title || p.slug !== seo.slug) p = await db.savePost({ ...p, ...seo });
      posts.push(p);
    }
    const full = await hydrate(posts);
    let done = 0;
    for (const p of full) {
      if (await publishCover(p)) done++;
      if (onProgress) onProgress(done, full.length);
    }
    return { done, total: full.length };
  };

  api.createPost = async function ({ title, body, category_id, category_ids, tags, author_id, created_at, kind, media }) {
    requireAdmin();
    kind = kind || 'status';
    const authorId = author_id || ctx.me.id;
    FB.media.checkPost(kind, body);
    const clean = checkedMedia(kind, media, authorId);
    if (kind === 'join') await ensureMember(clean.group_id, authorId); // a joined post means they are a member
    const row = {
      author_id: authorId,
      title: title || null,
      body: String(body || '').trim(),
      ...categoryCols({ category_id, category_ids }),
      tags: FB.tags.collect(body, tags),
      kind,
      media: clean,
      mentions: mentionIds(body),
      created_at: created_at || new Date().toISOString()
    };
    let post = await db.savePost(row);
    // The slug needs the post id, so it is saved right after the first save.
    post = await db.savePost({ ...row, id: post.id, ...seoFields({ ...row, id: post.id }) });
    await applyAvatarUpdate(post);
    await db.addActivity({ actor_id: post.author_id, verb: 'posted', target_type: 'post', target_id: post.id, post_id: post.id, created_at: post.created_at });
    await citeActivity(post);
    const full = (await hydrate([post]))[0];
    publishCover(full);
    return full;
  };

  // "[Person] cites [link] as the source for this post", and for a music cover with a source,
  // "[Person] uploads a cover image for this post from [link]".
  const citeActivity = async (post) => {
    const m = post.media || {};
    const base = { actor_id: post.author_id, target_type: 'post', target_id: post.id, post_id: post.id, created_at: post.created_at };
    if (m.cite) await db.addActivity({ ...base, verb: 'cited', source_url: m.cite });
    if (post.kind === 'breaking') {
      if (m.news_source) await db.addActivity({ ...base, verb: 'cited', source_url: m.news_source });
      if (m.image && m.image_source) await db.addActivity({ ...base, verb: 'cited', source_url: m.image_source });
    }
    if (post.kind === 'music' && m.cover && m.cover_source) await db.addActivity({ ...base, verb: 'uploaded', source_url: m.cover_source });
  };

  // Profile ids (people and pages) written as @handle in a post's text.
  const mentionIds = (text) => FB.mentions.ids(text, (h) => ctx.byHandle.get(h));

  // Validates media for a post kind (and that a "friend" is a real, different profile).
  function checkedMedia(kind, media, authorId) {
    const clean = FB.media.normalize(kind, media);
    if (kind === 'friend') {
      if (!ctx.profiles.has(clean.friend_id)) throw new Error('That profile no longer exists.');
      if (clean.friend_id === authorId) throw new Error('Choose someone other than the author.');
    }
    if (kind === 'follow') {
      if (!ctx.profiles.has(clean.follow_id)) throw new Error('That profile no longer exists.');
      if (clean.follow_id === authorId) throw new Error('A profile cannot follow itself.');
    }
    for (const id of clean.tagged || []) {
      if (!ctx.profiles.has(id)) throw new Error('A tagged profile no longer exists.');
      if (id === authorId) throw new Error('The author cannot tag themselves.');
    }
    if (kind === 'join' && !ctx.groups.has(clean.group_id)) throw new Error('That group no longer exists.');
    if (kind === 'wrote') {
      if (clean.to_type === 'group') {
        if (!ctx.groups.has(clean.to_id)) throw new Error('That group no longer exists.');
        if (!(ctx.membersOf.get(clean.to_id) || []).includes(authorId)) {
          throw new Error(`${api.nameOf(authorId) || 'The author'} is not a member of that group. Add them under Admin \u2192 Groups first.`);
        }
      } else {
        if (!ctx.profiles.has(clean.to_id)) throw new Error('That profile no longer exists.');
        if (clean.to_id === authorId) throw new Error('Choose someone other than the author. To post on your own timeline, use a Status.');
      }
    }
    return clean;
  }

  async function ensureMember(groupId, profileId) {
    const members = ctx.membersOf.get(groupId) || [];
    if (members.includes(profileId)) return;
    await db.setGroupMembers(groupId, [...members, profileId]);
    await api.refreshDirectory();
  }

  // Sets a group's members; with `announce`, each new member gets a "joined" post in the feed.
  api.setGroupMembers = async function (groupId, profileIds, { announce } = {}) {
    requireAdmin();
    const res = await db.setGroupMembers(groupId, profileIds);
    await api.refreshDirectory();
    if (announce) {
      for (const id of res.added) await api.createPost({ kind: 'join', author_id: id, body: '', media: { group_id: groupId } });
    }
    return res;
  };

  // Saves a post without validating it: it joins the "Later" pool (admin only, hidden from readers).
  // `controls` is a snapshot of the form's media fields so the form can be refilled exactly as it was left.
  api.saveDraft = async function ({ id, title, body, category_ids, tags, author_id, created_at, kind, controls, cite }) {
    requireAdmin();
    kind = FB.media.KINDS.some((k) => k[0] === kind) ? kind : 'status';
    const authorId = author_id || ctx.me.id;
    if (!ctx.profiles.has(authorId)) throw new Error('Choose an author.');
    if (id) {
      const prior = await db.getPost(id);
      if (!prior || !(prior.media && prior.media.draft)) throw new Error('Only drafts can be saved as drafts.');
    }
    const saved = (Array.isArray(controls) ? controls : []).slice(0, 200).map((v) => (typeof v === 'boolean' ? v : String(v == null ? '' : v).slice(0, 200000)));
    const row = {
      author_id: authorId,
      title: title || null,
      body: String(body || '').trim(),
      category_id: null, // kept inside the draft so counts and tag lists only reflect published posts
      category_ids: [],
      tags: [],
      kind,
      media: { draft: true, controls: saved, category_ids: categoryCols({ category_ids }).category_ids, tags: String(tags || '').slice(0, 500), cite: String(cite || '').trim().slice(0, 2000) },
      mentions: [],
      created_at: created_at || new Date().toISOString()
    };
    if (id) row.id = id;
    return db.savePost(row);
  };

  api.draftPosts = async function () {
    requireAdmin();
    return hydrate(await db.listPosts({ drafts: 'only' }));
  };

  // Saves edits from the admin form. Only real table columns are written
  // (the hydrated post also carries author, comments, likes...).
  api.updatePost = async function (post) {
    requireAdmin();
    const kind = post.kind || 'status';
    FB.media.checkPost(kind, post.body);
    const media = checkedMedia(kind, post.media, post.author_id);
    const prior = await db.getPost(post.id);
    const row = {
      id: post.id,
      author_id: post.author_id,
      title: post.title || null,
      body: String(post.body || '').trim(),
      ...categoryCols(post),
      tags: FB.tags.collect(post.body, post.tags),
      kind,
      media,
      mentions: mentionIds(post.body),
      created_at: post.created_at
    };
    // The slug follows the title, so an edited post gets a new address (old ones redirect, see worker/index.js).
    const saved = await db.savePost({ ...row, ...seoFields({ ...row, slug: null }) });
    await applyAvatarUpdate(saved);
    // Publishing a draft is when the post first shows up in the activity ticker.
    const wasDraft = !!(prior && prior.media && prior.media.draft);
    // Acting as a different profile moves the post's activity lines to that profile.
    const reassigned = !wasDraft && prior && prior.author_id !== saved.author_id;
    if (wasDraft || reassigned) {
      if (reassigned) await db.removeActivity({ actor_id: prior.author_id, verb: 'posted', target_id: saved.id });
      await db.addActivity({ actor_id: saved.author_id, verb: 'posted', target_type: 'post', target_id: saved.id, post_id: saved.id, created_at: saved.created_at });
    }
    // Sources added (or changed) on an edit are announced; removing one retracts its line.
    const sig = (m) => (m && !m.draft ? [m.cite, m.cover, m.cover_source, m.news_source, m.image, m.image_source].join('|') : '');
    if (wasDraft || reassigned || sig(prior && prior.media) !== sig(saved.media)) {
      if (reassigned) {
        await db.removeActivity({ actor_id: prior.author_id, verb: 'cited', target_id: saved.id });
        await db.removeActivity({ actor_id: prior.author_id, verb: 'uploaded', target_id: saved.id });
      }
      await db.removeActivity({ actor_id: saved.author_id, verb: 'cited', target_id: saved.id });
      await db.removeActivity({ actor_id: saved.author_id, verb: 'uploaded', target_id: saved.id });
      await citeActivity(saved);
    }
    if (!(saved.media && saved.media.draft)) hydrate([saved]).then((r) => publishCover(r[0]));
    return saved;
  };

  api.deletePost = (id) => {
    requireAdmin();
    if (FB.remote) FB.remote.remove('og/' + id).catch(() => {});
    else if (db.deletePreview) db.deletePreview(id).catch(() => {});
    return db.deletePost(id);
  };

  // Validates the content of a comment (new or edited) and returns the cleaned fields.
  function checkedComment({ body, gif_url, gif_alt, image_url, image_source }) {
    let gif = '';
    if (String(gif_url || '').trim() && !(gif = FB.media.gifUrl(gif_url))) {
      throw new Error('Use a direct link to a GIF: https:// ending in .gif (for example "Copy GIF link" on Giphy or Tenor).');
    }
    // A GIF must be described: the text is its alt text, and it is shown as "*<alt>* [GIF]" when a post is shared as a story.
    const alt = gif ? String(gif_alt || '').replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    if (gif && !alt) throw new Error('Describe the GIF in the alt text field.');
    let image = '';
    if (String(image_url || '').trim() && !(image = FB.media.imageUrl(image_url))) throw new Error('The photo must be an uploaded image or an https:// link.');
    if (image.length > 400000) throw new Error('That photo is too large.');
    let source = '';
    if (image && String(image_source || '').trim() && !(source = FB.media.citeLink(image_source))) throw new Error('The photo source must be an https:// address or a link to a profile, group or post on this site.');
    if (!String(body || '').trim() && !gif && !image) throw new Error('Write something or add a photo or GIF first.');
    return { body, gif_url: gif, gif_alt: alt, image_url: image, image_source: source };
  }

  api.addComment = async function ({ post_id, parent_id, ...fields }) {
    requireAdmin();
    const clean = checkedComment(fields);
    const source = clean.image_source;
    const c = await db.saveComment({ post_id, parent_id: parent_id || null, author_id: ctx.me.id, ...clean });
    await db.addActivity({
      actor_id: ctx.me.id,
      verb: parent_id ? 'replied' : 'commented',
      target_type: 'comment',
      target_id: c.id,
      post_id
    });
    if (source) await db.addActivity({ actor_id: ctx.me.id, verb: 'uploaded', target_type: 'comment', target_id: c.id, post_id, source_url: source });
    return c;
  };

  // The profile that wrote a comment (the one being acted as) can edit it. Its photo-source activity follows the edit.
  api.updateComment = async function ({ id, post_id, ...fields }) {
    requireAdmin();
    const existing = (await db.listComments({ postIds: [post_id] })).find((c) => c.id === id);
    if (!existing) throw new Error('That comment no longer exists.');
    if (existing.author_id !== ctx.me.id) throw new Error('Only the profile that wrote a comment can edit it.');
    const clean = checkedComment(fields);
    const saved = await db.updateComment(id, clean);
    if (existing.image_source !== clean.image_source) {
      await db.removeActivity({ actor_id: ctx.me.id, verb: 'uploaded', target_id: id });
      if (clean.image_source) await db.addActivity({ actor_id: ctx.me.id, verb: 'uploaded', target_type: 'comment', target_id: id, post_id, source_url: clean.image_source });
    }
    return saved;
  };

  api.deleteComment = (id) => {
    requireAdmin();
    return db.deleteComment(id);
  };

  // Returns true when the target is now liked.
  api.toggleLike = async function (type, id, postId) {
    requireAdmin();
    const { liked } = await db.toggleLike(ctx.me.id, type, id);
    if (liked) await db.addActivity({ actor_id: ctx.me.id, verb: 'liked', target_type: type, target_id: id, post_id: postId });
    else await db.removeActivity({ actor_id: ctx.me.id, verb: 'liked', target_id: id });
    return liked;
  };

  /* ---- visitor views, likes and shares (no sign-in) ---- */
  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode: counted again next time */ } }
  };
  const visitorId = () => {
    let id = store.get('fb.visitor');
    if (!id) store.set('fb.visitor', (id = FB.uuid()));
    return id;
  };
  const today = () => new Date().toISOString().slice(0, 10);
  const inFlight = new Set();

  // The counts shown on a post: views, Hahas and shares.
  api.stats = (post) => ({ views: post.views || 0, hahas: post.hahas || 0, shares: post.shares || 0 });
  api.visitorHaha = (postId) => (store.get('fb.haha') || []).includes(postId);

  // kind: 'view' | 'share' | 'haha'. Views count every page view; shares count once per visitor per post per day; Hahas toggle. Returns the new counts, or null when nothing changed.
  api.track = async function (post, kind) {
    if (!db.trackPost) return null;
    const key = kind + ':' + post.id;
    if (inFlight.has(key)) return null;
    let send = kind;
    if (kind === 'haha') {
      send = api.visitorHaha(post.id) ? 'unhaha' : 'haha';
    } else if (kind !== 'view') {
      const seen = store.get('fb.seen') || {};
      if (seen[key] === today()) return null;
    }
    inFlight.add(key);
    try {
      const res = await db.trackPost(post.id, visitorId(), send);
      if (!res) return null;
      if (kind === 'haha') {
        const hahas = (store.get('fb.haha') || []).filter((id) => id !== post.id);
        if (send === 'haha') hahas.push(post.id);
        store.set('fb.haha', hahas);
      } else if (kind !== 'view') {
        const seen = store.get('fb.seen') || {};
        for (const k of Object.keys(seen)) if (seen[k] !== today()) delete seen[k];
        seen[key] = today();
        store.set('fb.seen', seen);
      }
      post.views = res.views;
      post.shares = res.shares;
      post.hahas = res.hahas;
      return api.stats(post);
    } catch (e) {
      return null; // counting must never get in the way of reading
    } finally {
      inFlight.delete(key);
    }
  };

  // A visitor can poke a person or page once a day. Returns the new poke count, or null when already poked today.
  api.pokedToday = (profileId) => (store.get('fb.poked') || {})[profileId] === today();
  api.poke = async function (profileId) {
    if (!db.pokeProfile || api.pokedToday(profileId)) return null;
    const key = 'poke:' + profileId;
    if (inFlight.has(key)) return null;
    inFlight.add(key);
    try {
      const res = await db.pokeProfile(profileId, visitorId());
      if (!res) return null;
      const poked = store.get('fb.poked') || {};
      for (const k of Object.keys(poked)) if (poked[k] !== today()) delete poked[k];
      poked[profileId] = today();
      store.set('fb.poked', poked);
      return res.pokes;
    } finally {
      inFlight.delete(key);
    }
  };
})();
