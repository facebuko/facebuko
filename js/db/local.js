/* LocalAdapter: the "database" lives in localStorage as JSON tables whose
 * shape matches db/schema.sql. Every method is async and returns clones, so the
 * Supabase adapter can replace it without touching the rest of the app. */
(function () {
  'use strict';
  const FB = window.FB;
  const clone = FB.clone;
  const BASE_TABLES = ['profiles', 'categories', 'posts', 'comments', 'likes', 'activities'];
  const TABLES = BASE_TABLES.concat(['groups', 'group_members', 'media_items']);

  class LocalAdapter {
    constructor(storageKey) {
      this.key = storageKey;
      this.data = null;
      this.persistent = true;
    }

    name() {
      return this.remote ? 'Local (database file on this computer)' : 'Local (localStorage)';
    }

    // Keep the data in the files served by server.js instead of the browser's storage.
    // `data` is what the server already has (null when it is empty: the usual start-up then fills it).
    attach(remote, data) {
      this.remote = remote;
      if (data) {
        this.data = data;
        this._upgrade(this.data);
      }
    }

    _push() {
      if (this.pushing) {
        this.dirty = true; // one request at a time; the latest data goes out right after
        return;
      }
      this.pushing = true;
      this.remote.put('db', JSON.stringify(this.data)).then(
        () => { this.persistent = true; },
        (e) => { this.persistent = false; console.warn('Could not save to the Facebuko server:', e.message); }
      ).finally(() => {
        this.pushing = false;
        if (this.dirty) {
          this.dirty = false;
          this._push();
        }
      });
    }

    /* ---------- storage ---------- */
    _d() {
      if (this.data) return this.data;
      let raw = null;
      try {
        raw = localStorage.getItem(this.key);
      } catch (e) {
        this.persistent = false;
      }
      if (raw) {
        try {
          this.data = JSON.parse(raw);
        } catch (e) {
          this.data = null;
        }
      }
      if (!this.data || !BASE_TABLES.every((t) => Array.isArray(this.data[t]))) {
        this.data = FB.seed.build();
        this._markSamples();
        this._save();
      } else {
        const upgraded = this._upgrade(this.data);
        if (this._sampleVersion() !== String(FB.seed.version)) {
          // Data from an older version: merge in the new sample content once (nothing is erased).
          this._mergeSample(this.data);
          this._markSamples();
          this._save();
        } else if (upgraded) {
          this._save();
        }
      }
      return this.data;
    }

    // Brings older data up to date: group tables, and brands/organizations became pages.
    _upgrade(d) {
      let changed = false;
      for (const t of TABLES) {
        if (!Array.isArray(d[t])) {
          d[t] = [];
          changed = true;
        }
      }
      for (const p of d.profiles) {
        if (p.kind !== 'person' && p.kind !== 'page') {
          p.kind = 'page';
          changed = true;
        }
      }
      // Index @mentions for posts saved before mentions were tracked.
      const byHandle = new Map(d.profiles.map((p) => [p.handle, p]));
      for (const post of d.posts) {
        if (!Array.isArray(post.mentions)) {
          post.mentions = FB.mentions.ids(post.body, (h) => byHandle.get(h));
          changed = true;
        }
      }
      return changed;
    }

    _sampleVersion() {
      try {
        return localStorage.getItem(this.key + '.samples');
      } catch (e) {
        return null;
      }
    }

    _markSamples() {
      try {
        localStorage.setItem(this.key + '.samples', String(FB.seed.version));
      } catch (e) { /* ignore */ }
    }

    _save() {
      if (this.remote) return this._push();
      try {
        localStorage.setItem(this.key, JSON.stringify(this.data));
      } catch (e) {
        this.persistent = false; // private mode / quota: keep working in memory
      }
    }

    _write(fn) {
      const d = this._d();
      const result = fn(d);
      this._save();
      return result;
    }

    /* ---------- profiles ---------- */
    async listProfiles() {
      return clone(this._d().profiles.slice().sort((a, b) => a.display_name.localeCompare(b.display_name)));
    }

    async getProfile(id) {
      return clone(this._d().profiles.find((p) => p.id === id) || null);
    }

    async getProfileByHandle(handle) {
      const hnd = String(handle || '').toLowerCase();
      return clone(this._d().profiles.find((p) => p.handle === hnd) || null);
    }

    async saveProfile(input) {
      return this._write((d) => {
        const row = { ...input, handle: String(input.handle || '').trim().toLowerCase() };
        if (!/^[a-z0-9_]{2,30}$/.test(row.handle)) throw new Error('Handle must be 2-30 letters, numbers or underscores.');
        if (!String(row.display_name || '').trim()) throw new Error('Name is required.');
        if (d.profiles.some((p) => p.handle === row.handle && p.id !== row.id)) throw new Error('That handle is already taken.');
        let saved;
        if (row.id && d.profiles.some((p) => p.id === row.id)) {
          saved = d.profiles.find((p) => p.id === row.id);
          Object.assign(saved, row);
        } else {
          saved = { id: FB.uuid(), kind: 'person', avatar_class: 1, cover_class: 1, created_at: new Date().toISOString(), ...row };
          d.profiles.push(saved);
        }
        return clone(saved);
      });
    }

    async deleteProfile(id) {
      return this._write((d) => {
        d.posts.filter((p) => p.author_id === id || (p.kind === 'friend' && p.media && p.media.friend_id === id) || (p.kind === 'follow' && p.media && p.media.follow_id === id) || (p.kind === 'wrote' && p.media && p.media.to_id === id)).forEach((p) => this._dropPost(d, p.id));
        d.posts.forEach((p) => {
          if (p.mentions && p.mentions.includes(id)) p.mentions = p.mentions.filter((m) => m !== id);
        });
        this._dropComments(d, d.comments.filter((c) => c.author_id === id).map((c) => c.id));
        d.likes = d.likes.filter((l) => l.profile_id !== id);
        d.group_members = d.group_members.filter((m) => m.profile_id !== id);
        d.activities = d.activities.filter((a) => a.actor_id !== id);
        d.profiles = d.profiles.filter((p) => p.id !== id);
      });
    }

    /* ---------- categories ---------- */
    async listCategories() {
      return clone(this._d().categories.slice().sort((a, b) => a.name.localeCompare(b.name)));
    }

    async saveCategory(input) {
      return this._write((d) => {
        const row = { ...input, name: String(input.name || '').trim() };
        row.slug = FB.slugify(row.slug || row.name);
        if (!row.name || !row.slug) throw new Error('Category name is required.');
        if (d.categories.some((c) => c.slug === row.slug && c.id !== row.id)) throw new Error('That category already exists.');
        let saved;
        if (row.id && d.categories.some((c) => c.id === row.id)) {
          saved = d.categories.find((c) => c.id === row.id);
          Object.assign(saved, row);
        } else {
          saved = { id: FB.uuid(), created_at: new Date().toISOString(), ...row };
          d.categories.push(saved);
        }
        return clone(saved);
      });
    }

    async deleteCategory(id) {
      return this._write((d) => {
        d.posts.forEach((p) => {
          if (p.category_id === id) p.category_id = null;
          if (Array.isArray(p.category_ids)) p.category_ids = p.category_ids.filter((c) => c !== id);
        });
        d.categories = d.categories.filter((c) => c.id !== id);
      });
    }

    // A post can be in several categories (category_ids); older rows only have category_id.
    async categoryCounts() {
      const out = {};
      for (const p of this._d().posts) {
        if (p.media && p.media.draft) continue;
        for (const id of new Set(p.category_ids && p.category_ids.length ? p.category_ids : p.category_id ? [p.category_id] : [])) out[id] = (out[id] || 0) + 1;
      }
      return out;
    }

    /* ---------- groups: collections of people and pages (not profiles themselves) ---------- */
    async listGroups() {
      return clone(this._d().groups.slice().sort((a, b) => a.name.localeCompare(b.name)));
    }

    async listGroupMembers() {
      return clone(this._d().group_members);
    }

    async saveGroup(input) {
      return this._write((d) => {
        const row = { ...input, name: String(input.name || '').trim() };
        row.slug = FB.slugify(row.slug || row.name);
        if (!row.name || !row.slug) throw new Error('Group name is required.');
        if (d.groups.some((g) => g.slug === row.slug && g.id !== row.id)) throw new Error('A group with that address already exists.');
        let saved;
        if (row.id && d.groups.some((g) => g.id === row.id)) {
          saved = d.groups.find((g) => g.id === row.id);
          Object.assign(saved, row);
        } else {
          saved = { id: FB.uuid(), avatar_class: 1, cover_class: 1, created_at: new Date().toISOString(), ...row };
          d.groups.push(saved);
        }
        return clone(saved);
      });
    }

    async deleteGroup(id) {
      return this._write((d) => {
        d.posts.filter((p) => (p.kind === 'join' && p.media && p.media.group_id === id) || (p.kind === 'wrote' && p.media && p.media.to_id === id)).forEach((p) => this._dropPost(d, p.id));
        d.group_members = d.group_members.filter((m) => m.group_id !== id);
        d.groups = d.groups.filter((g) => g.id !== id);
      });
    }

    // Makes the group's members exactly `profileIds`; returns who was added and removed.
    async setGroupMembers(groupId, profileIds) {
      return this._write((d) => {
        const want = new Set(profileIds.filter((id) => d.profiles.some((p) => p.id === id)));
        const have = new Set(d.group_members.filter((m) => m.group_id === groupId).map((m) => m.profile_id));
        const added = [...want].filter((id) => !have.has(id));
        const removed = [...have].filter((id) => !want.has(id));
        d.group_members = d.group_members.filter((m) => m.group_id !== groupId || want.has(m.profile_id));
        const now = new Date().toISOString();
        added.forEach((profile_id) => d.group_members.push({ id: FB.uuid(), group_id: groupId, profile_id, created_at: now }));
        return { added, removed };
      });
    }

    /* ---------- posts ---------- */
    // Drafts (media.draft) are hidden unless o.drafts is 'only'.
    async listPosts(o = {}) {
      let rows = this._d().posts.filter((p) => !!(p.media && p.media.draft) === (o.drafts === 'only'));
      if (o.authorId) rows = rows.filter((p) => p.author_id === o.authorId);
      if (o.authorIds) {
        const set = new Set(o.authorIds);
        rows = rows.filter((p) => set.has(p.author_id));
      }
      // A profile's timeline: its own posts, posts written to it, posts that mention it, and posts it liked or commented on.
      if (o.wallOf) {
        const d = this._d();
        const engaged = new Set([
          ...d.likes.filter((l) => l.profile_id === o.wallOf && l.target_type === 'post').map((l) => l.target_id),
          ...d.comments.filter((c) => c.author_id === o.wallOf || (o.wallHandle && FB.mentions.handles(c.body).includes(o.wallHandle))).map((c) => c.post_id)
        ]);
        rows = rows.filter((p) => p.author_id === o.wallOf || (p.kind === 'wrote' && p.media && p.media.to_id === o.wallOf) || (p.kind === 'friend' && p.media && p.media.friend_id === o.wallOf) || (p.mentions || []).includes(o.wallOf) || engaged.has(p.id));
      }
      if (o.categoryId) rows = rows.filter((p) => p.category_id === o.categoryId || (p.category_ids || []).includes(o.categoryId));
      if (o.tag) rows = rows.filter((p) => (p.tags || []).includes(o.tag));
      if (o.search) {
        const q = String(o.search).toLowerCase();
        const people = new Set(o.searchProfileIds || []);
        const d = this._d();
        const commentOf = new Map(d.comments.map((c) => [c.id, c.post_id]));
        const handles = o.searchHandles || [];
        const engaged = new Set([
          ...d.likes.filter((l) => people.has(l.profile_id)).map((l) => (l.target_type === 'post' ? l.target_id : commentOf.get(l.target_id))),
          ...d.comments.filter((c) => people.has(c.author_id) || handles.some((hd) => FB.mentions.handles(c.body).includes(hd))).map((c) => c.post_id)
        ]);
        rows = rows.filter(
          (p) =>
            engaged.has(p.id) ||
            people.has(p.author_id) ||
            (p.mentions || []).some((id) => people.has(id)) ||
            (p.media && (people.has(p.media.to_id) || people.has(p.media.friend_id))) ||
            (p.title || '').toLowerCase().includes(q) ||
            p.body.toLowerCase().includes(q) ||
            (p.tags || []).some((t) => t.includes(q.replace(/^#/, ''))) ||
            (p.kind && p.kind !== 'status' && JSON.stringify(p.media || {}).toLowerCase().includes(q))
        );
      }
      rows.sort(FB.byDateDesc);
      const off = o.offset || 0;
      rows = o.limit ? rows.slice(off, off + o.limit) : rows.slice(off);
      return clone(rows);
    }

    async getPost(id) {
      return clone(this._d().posts.find((p) => p.id === id) || null);
    }

    async savePost(input) {
      return this._write((d) => {
        const row = { ...input };
        const kind = row.kind || 'status';
        const draft = !!(row.media && row.media.draft);
        if (!draft && !String(row.body || '').trim() && (kind === 'status' || kind === 'wrote')) throw new Error('A post needs some text.');
        if (!d.profiles.some((p) => p.id === row.author_id)) throw new Error('Unknown author.');
        row.kind = kind;
        row.media = row.media || {};
        row.mentions = Array.isArray(row.mentions) ? row.mentions : [];
        row.tags = FB.tags.parse(row.tags || []);
        row.title = row.title ? String(row.title).trim() || null : null;
        row.updated_at = new Date().toISOString();
        let saved;
        if (row.id && d.posts.some((p) => p.id === row.id)) {
          saved = d.posts.find((p) => p.id === row.id);
          Object.assign(saved, row);
        } else {
          saved = { id: FB.uuid(), category_id: null, kind: 'status', media: {}, created_at: row.updated_at, ...row };
          d.posts.push(saved);
        }
        return clone(saved);
      });
    }

    async trackPost(postId, visitor, kind) {
      return this._write((d) => {
        const p = d.posts.find((x) => x.id === postId);
        if (!p) return null;
        const bump = (field, n) => { p[field] = Math.max(0, (p[field] || 0) + n); };
        if (kind === 'view') bump('views', 1);
        else if (kind === 'share') bump('shares', 1);
        else if (kind === 'haha') bump('hahas', 1);
        else if (kind === 'unhaha') bump('hahas', -1);
        return { views: p.views || 0, shares: p.shares || 0, hahas: p.hahas || 0 };
      });
    }

    async deletePost(id) {
      return this._write((d) => this._dropPost(d, id));
      return this._write((d) => this._dropPost(d, id));
    }

    _dropPost(d, id) {
      this._dropComments(d, d.comments.filter((c) => c.post_id === id).map((c) => c.id));
      d.likes = d.likes.filter((l) => !(l.target_type === 'post' && l.target_id === id));
      d.activities = d.activities.filter((a) => a.post_id !== id && a.target_id !== id);
      d.posts = d.posts.filter((p) => p.id !== id);
    }

    async trendingTags(limit = 10) {
      const counts = {};
      for (const p of this._d().posts) for (const t of p.tags || []) counts[t] = (counts[t] || 0) + 1;
      return Object.entries(counts)
        .map(([tag, total]) => ({ tag, total }))
        .sort((a, b) => b.total - a.total || a.tag.localeCompare(b.tag))
        .slice(0, limit);
    }

    /* ---------- comments (replies have parent_id) ---------- */
    async listComments({ postIds } = {}) {
      const set = new Set(postIds || []);
      return clone(this._d().comments.filter((c) => set.has(c.post_id)).sort(FB.byDateAsc));
    }

    async saveComment(input) {
      return this._write((d) => {
        if (!String(input.body || '').trim() && !input.gif_url && !input.image_url) throw new Error('Write something first.');
        const row = { id: FB.uuid(), parent_id: null, created_at: new Date().toISOString(), ...input, body: String(input.body).trim() };
        d.comments.push(row);
        return clone(row);
      });
    }

    async updateComment(id, patch) {
      return this._write((d) => {
        const row = d.comments.find((c) => c.id === id);
        if (!row) throw new Error('That comment no longer exists.');
        Object.assign(row, patch, { body: String(patch.body || '').trim() });
        return clone(row);
      });
    }

    async deleteComment(id) {
      return this._write((d) => this._dropComments(d, [id]));
    }

    // Removes comments, their descendants, and anything pointing at them.
    _dropComments(d, ids) {
      const gone = new Set(ids);
      let grew = true;
      while (grew) {
        grew = false;
        for (const c of d.comments) {
          if (c.parent_id && gone.has(c.parent_id) && !gone.has(c.id)) {
            gone.add(c.id);
            grew = true;
          }
        }
      }
      d.comments = d.comments.filter((c) => !gone.has(c.id));
      d.likes = d.likes.filter((l) => !(l.target_type === 'comment' && gone.has(l.target_id)));
      d.activities = d.activities.filter((a) => !gone.has(a.target_id));
    }

    /* ---------- likes ---------- */
    async listLikes({ targetType, targetIds } = {}) {
      const set = new Set(targetIds || []);
      return clone(this._d().likes.filter((l) => l.target_type === targetType && set.has(l.target_id)));
    }

    async toggleLike(profileId, targetType, targetId) {
      return this._write((d) => {
        const i = d.likes.findIndex((l) => l.profile_id === profileId && l.target_type === targetType && l.target_id === targetId);
        if (i >= 0) {
          d.likes.splice(i, 1);
          return { liked: false };
        }
        d.likes.push({ id: FB.uuid(), profile_id: profileId, target_type: targetType, target_id: targetId, created_at: new Date().toISOString() });
        return { liked: true };
      });
    }

    /* ---------- activities ---------- */
    async listActivities({ limit = 10, actorId } = {}) {
      let rows = this._d().activities.slice();
      if (actorId) rows = rows.filter((a) => a.actor_id === actorId);
      return clone(rows.sort(FB.byDateDesc).slice(0, limit));
    }

    async addActivity(a) {
      return this._write((d) => {
        const row = { id: FB.uuid(), created_at: new Date().toISOString(), ...a };
        d.activities.push(row);
        return clone(row);
      });
    }

    async removeActivity({ actor_id, verb, target_id }) {
      return this._write((d) => {
        d.activities = d.activities.filter((a) => !(a.actor_id === actor_id && a.verb === verb && a.target_id === target_id));
      });
    }

    /* ---------- stats ---------- */
    async profileStats(id) {
      const d = this._d();
      const myPosts = new Set(d.posts.filter((p) => p.author_id === id).map((p) => p.id));
      const myComments = new Set(d.comments.filter((c) => c.author_id === id).map((c) => c.id));
      return {
        posts: myPosts.size,
        comments: myComments.size,
        likesGiven: d.likes.filter((l) => l.profile_id === id).length,
        likesReceived: d.likes.filter((l) => (l.target_type === 'post' ? myPosts : myComments).has(l.target_id)).length,
        pokesReceived: (d.profiles.find((p) => p.id === id) || {}).pokes || 0
      };
    }

    async pokeProfile(profileId) {
      return this._write((d) => {
        const p = d.profiles.find((x) => x.id === profileId);
        if (!p) throw new Error('Unknown profile');
        p.pokes = (p.pokes || 0) + 1;
        return { pokes: p.pokes, poked: true };
      });
    }

    /* ---------- maintenance (local only) ---------- */
    async exportAll() {
      return clone({ app: 'facebuko', version: FB.seed.version, exported_at: new Date().toISOString(), tables: this._d() });
    }

    async importAll(payload) {
      const tables = payload && payload.tables;
      if (!tables || !BASE_TABLES.every((t) => Array.isArray(tables[t]))) throw new Error('That file is not a Facebuko export.');
      if (!tables.profiles.length) throw new Error('The export contains no profiles.');
      this.data = clone(tables);
      this._upgrade(this.data); // older exports have no groups and still use brand/organization types
      this._markSamples(); // imported data is the user's own; don't merge samples into it
      this._save();
    }

    async reset() {
      this.data = FB.seed.build();
      this._markSamples();
      this._save();
    }

    async addSample() {
      return this._write((d) => this._mergeSample(d));
    }

    // Merges the sample content into `d` without erasing anything.
    // Posts that already exist (same author, type and content) are skipped, so it is safe to run twice.
    _mergeSample(d) {
      const s = FB.seed.build();
      const map = new Map(); // sample id -> id in this database
      const added = { profiles: 0, groups: 0, members: 0, posts: 0, comments: 0, likes: 0, activities: 0 };

      for (const p of s.profiles) {
        const have = d.profiles.find((x) => x.handle === p.handle);
        if (have) map.set(p.id, have.id);
        else {
          const row = { ...p, id: FB.uuid() };
          d.profiles.push(row);
          map.set(p.id, row.id);
          added.profiles++;
        }
      }
      for (const c of s.categories) {
        const have = d.categories.find((x) => x.slug === c.slug);
        if (have) map.set(c.id, have.id);
        else {
          const row = { ...c, id: FB.uuid() };
          d.categories.push(row);
          map.set(c.id, row.id);
        }
      }

      for (const g of s.groups) {
        const have = d.groups.find((x) => x.slug === g.slug);
        if (have) map.set(g.id, have.id);
        else {
          const row = { ...g, id: FB.uuid() };
          d.groups.push(row);
          map.set(g.id, row.id);
          added.groups++;
        }
      }
      // Memberships: add any missing (group, profile) pair; existing members are left alone.
      const pairs = new Set(d.group_members.map((m) => m.group_id + ':' + m.profile_id));
      for (const m of s.group_members) {
        const row = { ...m, id: FB.uuid(), group_id: map.get(m.group_id), profile_id: map.get(m.profile_id) };
        if (pairs.has(row.group_id + ':' + row.profile_id)) continue;
        d.group_members.push(row);
        pairs.add(row.group_id + ':' + row.profile_id);
        added.members++;
      }

      const signature = (p) => [p.author_id, p.kind || 'status', p.body, p.media ? p.media.friend_id || p.media.follow_id || p.media.group_id || p.media.to_id || p.media.feeling || p.media.headline || p.media.text || p.media.place || p.media.title || p.media.ref || (p.media.images && p.media.images.length) || '' : ''].join('|');
      const existing = new Set(d.posts.map(signature));
      const kept = new Set();
      for (const p of s.posts) {
        const row = { ...p, id: FB.uuid(), author_id: map.get(p.author_id), category_id: map.get(p.category_id) || null, media: { ...p.media } };
        if (row.media.friend_id) row.media.friend_id = map.get(row.media.friend_id);
        if (row.media.follow_id) row.media.follow_id = map.get(row.media.follow_id);
        if (row.media.group_id) row.media.group_id = map.get(row.media.group_id);
        if (row.media.to_id) row.media.to_id = map.get(row.media.to_id);
        row.mentions = (p.mentions || []).map((id) => map.get(id)).filter(Boolean);
        if (existing.has(signature(row))) continue;
        map.set(p.id, row.id);
        kept.add(p.id);
        d.posts.push(row);
        added.posts++;
      }
      for (const c of s.comments.filter((x) => kept.has(x.post_id))) {
        const row = { ...c, id: FB.uuid(), post_id: map.get(c.post_id), author_id: map.get(c.author_id), parent_id: c.parent_id ? map.get(c.parent_id) : null };
        map.set(c.id, row.id);
        d.comments.push(row);
        added.comments++;
      }
      for (const l of s.likes.filter((x) => map.has(x.target_id))) {
        d.likes.push({ ...l, id: FB.uuid(), profile_id: map.get(l.profile_id), target_id: map.get(l.target_id) });
        added.likes++;
      }
      for (const a of s.activities.filter((x) => kept.has(x.post_id))) {
        d.activities.push({ ...a, id: FB.uuid(), actor_id: map.get(a.actor_id), target_id: map.get(a.target_id), post_id: map.get(a.post_id) });
        added.activities++;
      }
      return added;
    }

    async counts() {
      const d = this._d();
      return Object.fromEntries(TABLES.map((t) => [t, d[t].length]));
    }

    /* media library: the file itself is kept in the record as a data URL, so only small files fit */
    async listMedia({ limit, offset = 0 } = {}) {
      const all = this._d().media_items.slice().sort((a, b) => b.created_at.localeCompare(a.created_at));
      return clone(limit ? all.slice(offset, offset + limit) : all);
    }
    async getMedia(id) {
      return clone(this._d().media_items.find((m) => m.id === id) || null);
    }
    async saveMedia(meta, file) {
      if (!/^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm))$/.test(file.type)) throw new Error('Choose a JPEG, PNG, WebP or GIF image, or an MP4 or WebM video.');
      if (file.size > 2 * 1024 * 1024) throw new Error('The local database keeps files inside the browser, so they must be under 2 MB. Use the Supabase backend for larger files.');
      const url = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(new Error('That file could not be read.'));
        r.readAsDataURL(file);
      });
      return this._write((d) => {
        const now = new Date().toISOString();
        const row = { ...meta, tags: FB.tags.parse(meta.tags || []), id: FB.uuid(), url, file_path: null, mime_type: file.type, size_bytes: file.size, created_at: now, updated_at: now };
        d.media_items.push(row);
        return clone(row);
      });
    }
    async updateMedia(id, patch) {
      return this._write((d) => {
        const row = d.media_items.find((m) => m.id === id);
        if (!row) throw new Error('That media item no longer exists.');
        const { url, file_path, mime_type, size_bytes, created_at, ...rest } = patch;
        Object.assign(row, rest, { tags: FB.tags.parse(rest.tags || []), updated_at: new Date().toISOString() });
        return clone(row);
      });
    }
    async deleteMedia(id) {
      return this._write((d) => { d.media_items = d.media_items.filter((m) => m.id !== id); });
    }
  }

  FB.LocalAdapter = LocalAdapter;
})();
