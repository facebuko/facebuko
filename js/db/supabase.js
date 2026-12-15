/* SupabaseAdapter: same interface as LocalAdapter, backed by the tables in
 * db/schema.sql. Enable with FB.config.backend = 'supabase' plus url/anonKey.
 * Cascades and orphan cleanup are handled by foreign keys and triggers in SQL. */
(function () {
  'use strict';
  const FB = window.FB;

  const unwrap = ({ data, error }) => {
    if (error) throw new Error(error.message);
    return data;
  };
  const unsupported = () => {
    throw new Error('Not available with the Supabase backend. Use the Supabase dashboard instead.');
  };
  const escapeLike = (s) => String(s).replace(/[%_,()]/g, ' ');

  // Columns written on import, each with the value used when the file has none (null = leave empty).
  const now = () => new Date().toISOString();
  const IMPORT_COLUMNS = {
    profiles: { id: null, handle: null, display_name: null, kind: 'person', tagline: null, bio: null, location: null, website: null, avatar_class: 1, cover_class: 1, photo: null, photo_source: null, cover: null,     cover_source: null, pokes: 0, created_at: now },
    categories: { id: null, slug: null, name: null, created_at: now },
    groups: { id: null, slug: null, name: null, tagline: null, bio: null, location: null, avatar_class: 1, cover_class: 1, photo: null, photo_source: null, cover: null, cover_source: null, created_at: now },
    group_members: { id: (r) => FB.uuid(), group_id: null, profile_id: null, created_at: now },
    posts: { id: null, author_id: null, category_id: null, category_ids: (r) => (r.category_id ? [r.category_id] : []), title: null, seo_title: null, slug: null, body: '', tags: () => [], kind: 'status', media: () => ({}), mentions: () => [], views: 0, shares: 0, visitor_likes: 0, hahas: 0, created_at: now, updated_at: (r) => r.created_at || now() },
    comments: { id: null, post_id: null, author_id: null, parent_id: null, body: '', gif_url: '', gif_alt: '', image_url: '', image_source: '', created_at: now },
    likes: { id: null, profile_id: null, target_type: null, target_id: null, created_at: now },
    activities: { id: null, actor_id: null, verb: null, target_type: null, target_id: null, post_id: null, source_url: null, created_at: now }
  };

  class SupabaseAdapter {
    constructor(client) {
      this.sb = client;
    }

    name() {
      return 'Supabase';
    }

    async _all(table, fn) {
      return unwrap(await fn(this.sb.from(table).select('*')));
    }

    async _save(table, row) {
      const q = this.sb.from(table);
      const res = row.id ? await q.update(row).eq('id', row.id).select().single() : await q.insert(row).select().single();
      return unwrap(res);
    }

    /* profiles */
    listProfiles() {
      return this._all('profiles', (q) => q.order('display_name'));
    }
    async getProfile(id) {
      return unwrap(await this.sb.from('profiles').select('*').eq('id', id).maybeSingle());
    }
    async getProfileByHandle(handle) {
      return unwrap(await this.sb.from('profiles').select('*').eq('handle', String(handle).toLowerCase()).maybeSingle());
    }
    saveProfile(p) {
      const { pokes, ...rest } = p; // pokes are only changed by poke_profile()
      return this._save('profiles', { ...rest, handle: String(p.handle || '').trim().toLowerCase() });
    }

    async pokeProfile(profileId, visitor) {
      return unwrap(await this.sb.rpc('poke_profile', { p_profile_id: profileId, p_visitor: visitor }));
    }
    async deleteProfile(id) {
      unwrap(await this.sb.from('profiles').delete().eq('id', id));
    }

    /* categories */
    listCategories() {
      return this._all('categories', (q) => q.order('name'));
    }
    saveCategory(c) {
      return this._save('categories', { ...c, slug: FB.slugify(c.slug || c.name) });
    }
    async deleteCategory(id) {
      unwrap(await this.sb.from('categories').delete().eq('id', id));
    }
    async categoryCounts() {
      const rows = unwrap(await this.sb.from('category_counts').select('*'));
      return Object.fromEntries(rows.map((r) => [r.category_id, r.total]));
    }

    /* groups */
    listGroups() {
      return this._all('groups', (q) => q.order('name'));
    }
    listGroupMembers() {
      return this._all('group_members', (q) => q);
    }
    saveGroup(g) {
      return this._save('groups', { ...g, slug: FB.slugify(g.slug || g.name) });
    }
    async deleteGroup(id) {
      unwrap(await this.sb.from('groups').delete().eq('id', id)); // members and "joined" posts go with it (see schema.sql)
    }
    async setGroupMembers(groupId, profileIds) {
      const rows = unwrap(await this.sb.from('group_members').select('profile_id').eq('group_id', groupId));
      const have = new Set(rows.map((r) => r.profile_id));
      const want = new Set(profileIds);
      const added = [...want].filter((id) => !have.has(id));
      const removed = [...have].filter((id) => !want.has(id));
      if (removed.length) unwrap(await this.sb.from('group_members').delete().eq('group_id', groupId).in('profile_id', removed));
      if (added.length) unwrap(await this.sb.from('group_members').insert(added.map((profile_id) => ({ group_id: groupId, profile_id }))));
      return { added, removed };
    }

    /* posts */
    async listPosts(o = {}) {
      // Posts a profile liked or commented on also belong on its timeline.
      let engaged = '';
      if (o.wallOf) {
        const [likes, comments, mentionedIn] = await Promise.all([
          this.sb.from('likes').select('target_id').eq('profile_id', o.wallOf).eq('target_type', 'post'),
          this.sb.from('comments').select('post_id').eq('author_id', o.wallOf),
          o.wallHandle ? this.sb.from('comments').select('post_id, body').ilike('body', '%@' + o.wallHandle + '%') : Promise.resolve({ data: [] })
        ]);
        const mentioned = o.wallHandle ? unwrap(mentionedIn).filter((c) => FB.mentions.handles(c.body).includes(o.wallHandle)) : [];
        const ids = [...new Set([...unwrap(likes).map((l) => l.target_id), ...unwrap(comments).map((c) => c.post_id), ...mentioned.map((c) => c.post_id)])];
        if (ids.length) engaged = `,id.in.(${ids.join(',')})`;
      }
      // A search also matches posts the matching people or pages liked or commented on.
      let searched = '';
      if (o.search && o.searchProfileIds && o.searchProfileIds.length) {
        const handles = (o.searchHandles || []).slice(0, 30);
        const [likes, comments, commentLikes, mentionedIn] = await Promise.all([
          this.sb.from('likes').select('target_id').in('profile_id', o.searchProfileIds).eq('target_type', 'post'),
          this.sb.from('comments').select('post_id').in('author_id', o.searchProfileIds),
          this.sb.from('likes').select('target_id').in('profile_id', o.searchProfileIds).eq('target_type', 'comment'),
          handles.length ? this.sb.from('comments').select('post_id, body').or(handles.map((hd) => `body.ilike.%@${hd}%`).join(',')) : Promise.resolve({ data: [] })
        ]);
        const likedComments = unwrap(commentLikes).map((l) => l.target_id);
        const viaLikes = likedComments.length ? unwrap(await this.sb.from('comments').select('post_id').in('id', likedComments)) : [];
        const mentioned = unwrap(mentionedIn).filter((c) => handles.some((hd) => FB.mentions.handles(c.body).includes(hd)));
        const ids = [...new Set([...unwrap(likes).map((l) => l.target_id), ...unwrap(comments).map((c) => c.post_id), ...viaLikes.map((c) => c.post_id), ...mentioned.map((c) => c.post_id)])];
        if (ids.length) searched = `,id.in.(${ids.join(',')})`;
      }
      return this._all('posts', (q) => {
        // Drafts (media.draft) are hidden unless o.drafts is 'only'.
        q = o.drafts === 'only' ? q.eq('media->>draft', 'true') : q.or('media->>draft.is.null,media->>draft.neq.true');
        if (o.authorId) q = q.eq('author_id', o.authorId);
        if (o.authorIds) q = q.in('author_id', o.authorIds);
        if (o.wallOf) q = q.or(`author_id.eq.${o.wallOf},mentions.cs.{${o.wallOf}},and(kind.eq.wrote,media->>to_id.eq.${o.wallOf}),and(kind.eq.friend,media->>friend_id.eq.${o.wallOf})${engaged}`);
        if (o.categoryId) q = q.or(`category_id.eq.${o.categoryId},category_ids.cs.{${o.categoryId}}`);
        if (o.tag) q = q.contains('tags', [o.tag]);
        if (o.search) {
          const s = escapeLike(o.search);
          const ids = (o.searchProfileIds || []).join(',');
          q = q.or(`body.ilike.%${s}%,title.ilike.%${s}%` + (ids.length ? `,author_id.in.(${ids}),mentions.ov.{${ids}},media->>to_id.in.(${ids}),media->>friend_id.in.(${ids})${searched}` : ''));
        }
        q = q.order('created_at', { ascending: false });
        const off = o.offset || 0;
        return o.limit ? q.range(off, off + o.limit - 1) : q;
      });
    }
    async getPost(id) {
      return unwrap(await this.sb.from('posts').select('*').eq('id', id).maybeSingle());
    }
    savePost(p) {
      return this._save('posts', { ...p, tags: FB.tags.parse(p.tags || []), updated_at: new Date().toISOString() });
    }
    async deletePost(id) {
      unwrap(await this.sb.from('posts').delete().eq('id', id));
    }
    async trendingTags(limit = 10) {
      return unwrap(await this.sb.from('tag_counts').select('*').order('total', { ascending: false }).order('tag').limit(limit));
    }

    /* visitor views, likes and shares (no sign-in): the track_post() function de-duplicates and bumps the counters */
    async trackPost(postId, visitor, kind) {
      return unwrap(await this.sb.rpc('track_post', { p_post_id: postId, p_visitor: visitor, p_kind: kind }));
    }

    /* link previews: the cover goes to the public "og" bucket, what /p/<post id> needs goes to post_previews */
    async savePreview({ post_id, author_handle, slug, title, description }, blob) {
      const image_path = post_id + '.jpg';
      const up = await this.sb.storage.from('og').upload(image_path, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '300' });
      if (up.error) throw new Error(up.error.message);
      unwrap(await this.sb.from('post_previews').upsert({ post_id, author_handle, slug, title, description, image_path, updated_at: new Date().toISOString() }, { onConflict: 'post_id' }));
    }
    async saveProfilePreview({ profile_id, handle, title, description }, blob) {
      const image_path = 'profile-' + profile_id + '.jpg';
      const up = await this.sb.storage.from('og').upload(image_path, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '300' });
      if (up.error) throw new Error(up.error.message);
      unwrap(await this.sb.from('profile_previews').upsert({ profile_id, handle, title, description, image_path, updated_at: new Date().toISOString() }, { onConflict: 'profile_id' }));
    }
    async saveGroupPreview({ group_id, slug, title, description }, blob) {
      const image_path = 'group-' + group_id + '.jpg';
      const up = await this.sb.storage.from('og').upload(image_path, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '300' });
      if (up.error) throw new Error(up.error.message);
      unwrap(await this.sb.from('group_previews').upsert({ group_id, slug, title, description, image_path, updated_at: new Date().toISOString() }, { onConflict: 'group_id' }));
    }
    /* media library: files go to the public "media" bucket, their description to media_items */
    _media(r) {
      return { ...r, url: this.sb.storage.from('media').getPublicUrl(r.file_path).data.publicUrl };
    }
    async listMedia({ limit, offset = 0 } = {}) {
      let q = this.sb.from('media_items').select('*').order('created_at', { ascending: false });
      if (limit) q = q.range(offset, offset + limit - 1);
      return unwrap(await q).map((r) => this._media(r));
    }
    async getMedia(id) {
      const r = unwrap(await this.sb.from('media_items').select('*').eq('id', id).maybeSingle());
      return r ? this._media(r) : null;
    }
    async saveMedia(meta, file) {
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm' }[file.type];
      if (!ext) throw new Error('Choose a JPEG, PNG, WebP or GIF image, or an MP4 or WebM video.');
      const file_path = (FB.slugify(meta.title) || 'media') + '-' + FB.uuid().slice(0, 8) + '.' + ext;
      const up = await this.sb.storage.from('media').upload(file_path, file, { contentType: file.type, cacheControl: '31536000' });
      if (up.error) throw new Error(up.error.message);
      try {
        const row = unwrap(await this.sb.from('media_items').insert({ ...meta, tags: FB.tags.parse(meta.tags || []), file_path, mime_type: file.type, size_bytes: file.size }).select().single());
        return this._media(row);
      } catch (err) {
        await this.sb.storage.from('media').remove([file_path]);
        throw err;
      }
    }
    async updateMedia(id, patch) {
      const { url, file_path, mime_type, size_bytes, created_at, ...rest } = patch;
      const row = unwrap(await this.sb.from('media_items').update({ ...rest, tags: FB.tags.parse(rest.tags || []), updated_at: new Date().toISOString() }).eq('id', id).select().single());
      return this._media(row);
    }
    async deleteMedia(id) {
      const r = unwrap(await this.sb.from('media_items').select('file_path').eq('id', id).maybeSingle());
      unwrap(await this.sb.from('media_items').delete().eq('id', id));
      if (r) await this.sb.storage.from('media').remove([r.file_path]);
    }

    async deletePreview(post_id) {
      await this.sb.storage.from('og').remove([post_id + '.jpg']);
      unwrap(await this.sb.from('post_previews').delete().eq('post_id', post_id));
    }

    /* comments */
    async listComments({ postIds } = {}) {
      if (!postIds || !postIds.length) return [];
      return this._all('comments', (q) => q.in('post_id', postIds).order('created_at'));
    }
    saveComment(c) {
      return this._save('comments', { parent_id: null, gif_url: '', gif_alt: '', image_url: '', image_source: '', ...c, body: String(c.body || '').trim() });
    }
    async updateComment(id, patch) {
      return this._save('comments', { ...patch, id, body: String(patch.body || '').trim() });
    }
    async deleteComment(id) {
      unwrap(await this.sb.from('comments').delete().eq('id', id));
    }

    /* likes */
    async listLikes({ targetType, targetIds } = {}) {
      if (!targetIds || !targetIds.length) return [];
      return this._all('likes', (q) => q.eq('target_type', targetType).in('target_id', targetIds));
    }
    async toggleLike(profileId, targetType, targetId) {
      const match = { profile_id: profileId, target_type: targetType, target_id: targetId };
      const existing = unwrap(await this.sb.from('likes').select('id').match(match).maybeSingle());
      if (existing) {
        unwrap(await this.sb.from('likes').delete().eq('id', existing.id));
        return { liked: false };
      }
      unwrap(await this.sb.from('likes').insert(match));
      return { liked: true };
    }

    /* activities */
    listActivities({ limit = 10, actorId } = {}) {
      return this._all('activities', (q) => {
        if (actorId) q = q.eq('actor_id', actorId);
        return q.order('created_at', { ascending: false }).limit(limit);
      });
    }
    async addActivity(a) {
      return unwrap(await this.sb.from('activities').insert(a).select().single());
    }
    async removeActivity({ actor_id, verb, target_id }) {
      unwrap(await this.sb.from('activities').delete().match({ actor_id, verb, target_id }));
    }

    /* stats */
    async profileStats(id) {
      const count = async (q) => {
        const { count: n, error } = await q;
        if (error) throw new Error(error.message);
        return n || 0;
      };
      const head = (table) => this.sb.from(table).select('id', { count: 'exact', head: true });
      const [posts, comments, likesGiven] = await Promise.all([
        count(head('posts').eq('author_id', id)),
        count(head('comments').eq('author_id', id)),
        count(head('likes').eq('profile_id', id))
      ]);
      const [myPosts, myComments] = await Promise.all([
        this._all('posts', (q) => q.eq('author_id', id)),
        this._all('comments', (q) => q.eq('author_id', id))
      ]);
      const received = async (type, rows) => (rows.length ? count(head('likes').eq('target_type', type).in('target_id', rows.map((r) => r.id))) : 0);
      const likesReceived = (await received('post', myPosts)) + (await received('comment', myComments));
      const poked = await this.sb.from('profiles').select('pokes').eq('id', id).maybeSingle();
      const pokesReceived = (!poked.error && poked.data && poked.data.pokes) || 0;
      return { posts, comments, likesGiven, likesReceived, pokesReceived };
    }

    async counts() {
      const out = {};
      for (const t of ['profiles', 'categories', 'groups', 'group_members', 'posts', 'comments', 'likes', 'activities']) {
        const { count, error } = await this.sb.from(t).select('id', { count: 'exact', head: true });
        if (error) throw new Error(error.message);
        out[t] = count || 0;
      }
      return out;
    }

    /* Export and import move the whole database as one JSON file, the same format the local backend uses,
     * so what was built in a browser can be carried to Supabase (and back). Import merges: rows are matched by id,
     * existing rows are updated and nothing is deleted. */
    async exportAll() {
      const tables = {};
      for (const t of Object.keys(IMPORT_COLUMNS)) {
        const rows = [];
        for (let from = 0; ; from += 1000) {
          const page = unwrap(await this.sb.from(t).select('*').order('created_at').order('id').range(from, from + 999));
          rows.push(...page);
          if (page.length < 1000) break;
        }
        tables[t] = rows;
      }
      return { app: 'facebuko', version: FB.seed ? FB.seed.version : 1, exported_at: new Date().toISOString(), tables };
    }
    async importAll(payload, onProgress) {
      const tables = payload && payload.tables;
      if (!tables || !['profiles', 'categories', 'posts', 'comments', 'likes', 'activities'].every((t) => Array.isArray(tables[t]))) {
        throw new Error('That file is not a Facebuko export.');
      }
      if (!tables.profiles.length) throw new Error('The export contains no profiles.');
      const out = {};
      const ids = (rows) => new Set(rows.map((r) => r.id));
      const profileIds = ids(tables.profiles);
      const postIds = ids(tables.posts);
      // Parents go first, and rows that point at something missing from the file are skipped.
      const comments = tables.comments.filter((c) => !c.parent_id).concat(tables.comments.filter((c) => c.parent_id));
      const plan = [
        ['profiles', tables.profiles.map((p) => (p.kind === 'person' ? p : { ...p, kind: 'page' }))],
        ['categories', tables.categories],
        ['groups', tables.groups || []],
        ['posts', tables.posts.filter((p) => profileIds.has(p.author_id))],
        ['comments', comments.filter((c) => profileIds.has(c.author_id) && postIds.has(c.post_id))],
        ['group_members', (tables.group_members || []).filter((m) => profileIds.has(m.profile_id) && ids(tables.groups || []).has(m.group_id))],
        ['likes', tables.likes.filter((l) => profileIds.has(l.profile_id))],
        ['activities', tables.activities.filter((a) => profileIds.has(a.actor_id) && (!a.post_id || postIds.has(a.post_id)))]
      ];
      for (const [table, rows] of plan) {
        const cols = IMPORT_COLUMNS[table];
        const clean = rows.filter((r) => r && r.id).map((r) => {
          const row = {};
          for (const [c, fallback] of Object.entries(cols)) {
            const v = r[c];
            row[c] = v === undefined || v === null ? (typeof fallback === 'function' ? fallback(r) : fallback) : v;
          }
          return row;
        });
        for (let i = 0; i < clean.length; i += 200) {
          if (onProgress) onProgress(table, Math.min(i + 200, clean.length), clean.length);
          const res = await this.sb.from(table).upsert(clean.slice(i, i + 200), { onConflict: table === 'group_members' ? 'group_id,profile_id' : 'id' });
          if (res.error) throw new Error('Import stopped at ' + table + ': ' + res.error.message + '. Rows imported before this point were kept; fix it and import again.');
        }
        out[table] = clean.length;
      }
      return out;
    }
    reset() {
      return unsupported();
    }
  }

  FB.SupabaseAdapter = SupabaseAdapter;
})();
