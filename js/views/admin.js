/* Lightweight CMS: manage posts, profiles, categories and the local data. */
(function () {
  'use strict';
  const FB = window.FB;
  const h = FB.h;
  const ui = FB.ui;
  const api = FB.api;

  const go = (hash) => { location.hash = hash; };
  const sortedProfiles = () => [...api.ctx.profiles.values()].sort((a, b) => a.display_name.localeCompare(b.display_name));
  const sortedCategories = () => [...api.ctx.categories.values()].sort((a, b) => a.name.localeCompare(b.name));

  async function run(button, fn) {
    button.disabled = true;
    try {
      await fn();
    } catch (err) {
      ui.flash(err.message || 'Something went wrong.', 'error');
    } finally {
      button.disabled = false;
    }
  }

  // Drafts: posts saved for later without validation (admin only, hidden from readers).
  async function draftList() {
    const posts = await api.draftPosts();
    if (!posts.length) return ui.empty('No drafts. Use "Save as draft" on a post that you want to finish later.');
    const rows = posts.map((p) => {
      const del = h('button', { type: 'button', class: 'btn btn-small' }, 'Delete');
      del.addEventListener('click', () => {
        if (!confirm('Delete this draft?')) return;
        run(del, async () => { await api.deletePost(p.id); ui.flash('Draft deleted.'); FB.app.render(); });
      });
      return h('tr', null,
        h('td', null, h('a', { href: '#/admin/posts/' + p.id, title: 'Edit this post' }, h('time', { datetime: p.created_at }, FB.fullDate(p.created_at)))),
        h('td', null, ui.profileLink(p.author)),
        h('td', null,
          h('a', { class: 'kind kind-media', href: '#/admin/posts/' + p.id, title: 'Edit this post' }, (FB.media.KINDS.find((k) => k[0] === p.kind) || [])[1] || p.kind), ' ',
          p.title ? h('strong', null, p.title + ': ') : null,
          FB.markup.plain(p.body, 90) || h('span', { class: 'meta' }, 'No text yet')),
        h('td', { class: 'row-actions' },         h('a', { class: 'btn btn-small', href: '#/admin/posts/' + p.id }, 'Edit'), ' ', del));
    });
    return h('div', null,
              h('p', { class: 'toolbar' }, h('span', { class: 'meta' }, FB.plural(posts.length, 'draft'))),
      h('div', { class: 'table-wrap' },
        h('table', { class: 'table' },
          h('thead', null, h('tr', null, ['Date', 'Author', 'Draft', ''].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', null, rows))));
  }

          // Fix: every post, draft or published, that is missing something required (optional fields do not count).
          async function fixList() {
            const all = [...(await api.draftPosts()), ...(await api.listFeed({ limit: 500 }))];
            const items = all.map((p) => ({ p, missing: FB.media.missingFields(p) })).filter((x) => x.missing.length)
              .sort((a, b) => new Date(b.p.created_at) - new Date(a.p.created_at));
            if (!items.length) return ui.empty('Nothing to fix. Every post has what it needs.');
            const rows = items.map(({ p, missing }) => h('tr', null,
              h('td', null, h('a', { href: '#/admin/posts/' + p.id, title: 'Edit this post' }, h('time', { datetime: p.created_at }, FB.fullDate(p.created_at)))),
              h('td', null, ui.profileLink(p.author)),
              h('td', null,
                h('a', { class: 'kind kind-media', href: '#/admin/posts/' + p.id, title: 'Edit this post' }, (FB.media.KINDS.find((k) => k[0] === p.kind) || [])[1] || p.kind), ' ',
                p.title ? h('strong', null, p.title + ': ') : null,
                FB.markup.plain(p.body, 60) || h('span', { class: 'meta' }, 'No text yet')),
              h('td', null, p.media && p.media.draft ? 'Draft' : 'Published'),
              h('td', null, missing.join(', ')),
              h('td', { class: 'row-actions' }, h('a', { class: 'btn btn-small', href: '#/admin/posts/' + p.id }, 'Fix'))));
            return h('div', null,
              h('p', { class: 'toolbar' }, h('span', { class: 'meta' }, FB.plural(items.length, 'post') + ' to fix')),
              h('div', { class: 'table-wrap' },
                h('table', { class: 'table' },
                  h('thead', null, h('tr', null, ['Date', 'Author', 'Post', 'Status', 'Needs', ''].map((t) => h('th', { scope: 'col' }, t)))),
                  h('tbody', null, rows))));
          }

  /* ---- form helpers ---- */
  function field(label, control, hint) {
    if (!control.id) control.id = FB.nextId('f');
    return h('div', { class: 'field' }, h('label', { for: control.id }, label), control, hint ? h('small', { class: 'hint' }, hint) : null);
  }
  const input = (name, value, attrs) => h('input', { type: 'text', name, value: value == null ? '' : value, ...attrs });
  const select = (name, options, value) =>
    h('select', { name }, options.map((o) => h('option', { value: o.value, selected: String(o.value) === String(value == null ? '' : value) }, o.label)));
  const text = (name, value, rows) => h('textarea', { name, rows: rows || 4 }, value || '');
  const formData = (form) => Object.fromEntries(new FormData(form).entries());

  /* ---- posts ---- */
  async function postsList() {
    const posts = await api.listFeed({ limit: 500 });
    const rows = posts.map((p) => {
      const del = h('button', { type: 'button', class: 'btn btn-small' }, 'Delete');
      del.addEventListener('click', () => {
        if (!confirm('Delete this post and its comments?')) return;
        run(del, async () => { await api.deletePost(p.id); ui.flash('Post deleted.'); FB.app.render(); });
      });
      return h('tr', null,
        h('td', null, h('a', { href: '#/admin/posts/' + p.id, title: 'Edit this post' }, h('time', { datetime: p.created_at }, FB.fullDate(p.created_at)))),
        h('td', null, ui.profileLink(p.author)),
        h('td', null,
          p.kind && p.kind !== 'status' ? h('a', { class: 'kind kind-media', href: '#/admin/posts/' + p.id, title: 'Edit this post' }, (FB.media.KINDS.find((k) => k[0] === p.kind) || [])[1] || p.kind) : null,
          p.kind && p.kind !== 'status' ? ' ' : null,
          p.title ? h('strong', null, p.title + ': ') : null,
          FB.markup.plain(p.body, 90) || FB.media.summary(p, api.nameOf)),
        h('td', null, p.categories && p.categories.length ? p.categories.map((c) => c.name).join(', ') : '\u2014'),
        h('td', { class: 'num' }, p.comments.length),
        h('td', { class: 'num' }, p.likes.length),
        h('td', { class: 'row-actions' }, h('a', { class: 'btn btn-small', href: '#/admin/posts/' + p.id }, 'Edit'), ' ', del));
    });
    return h('div', null,
      h('p', { class: 'toolbar' }, h('a', { class: 'btn btn-primary', href: '#/admin/posts/new' }, 'New post'), ' ', h('span', { class: 'meta' }, FB.plural(posts.length, 'post'))),
      h('div', { class: 'table-wrap' },
        h('table', { class: 'table' },
          h('thead', null, h('tr', null, ['Date', 'Author', 'Post', 'Category', 'Comments', 'Likes', ''].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', null, rows))));
  }

  async function postForm(id) {
    const existing = id === 'new' ? null : await api.getPost(id);
    if (id !== 'new' && !existing) return ui.empty('That post does not exist.');
    const back = FB.editReturn || '#/admin/posts'; // where Edit was clicked (a post card), if anywhere
    FB.editReturn = null;
    const p = existing || { author_id: api.ctx.me.id, title: '', body: '', category_id: '', tags: [], kind: 'status', media: {}, created_at: new Date().toISOString() };
    // A draft keeps its category, tags and a snapshot of the media fields inside media.
    const isDraft = !!(existing && existing.media && existing.media.draft);
    const draftData = isDraft ? existing.media : null;
    const startCats = isDraft ? draftData.category_ids || (draftData.category_id ? [draftData.category_id] : []) : (p.categories || []).map((c) => c.id);
    const formValues = isDraft ? { tags: draftData.tags || '' } : { tags: (p.tags || []).join(', ') };
    let tagPool = [];
    FB.db.trendingTags(1000).then((r) => { tagPool = r.map((x) => x.tag); }).catch(() => {});
    const chosen = [...startCats];
    const chips = h('div', { class: 'chips' });
    const drawCats = () => {
      chips.replaceChildren(...chosen.map((id) => {
        const c = api.ctx.categories.get(id);
        return c ? h('span', { class: 'chip' }, c.name, ' ',
          h('button', { type: 'button', class: 'chip-x', 'aria-label': 'Remove ' + c.name, onclick: () => { chosen.splice(chosen.indexOf(id), 1); drawCats(); } }, '\u00d7')) : null;
      }));
    };
    drawCats();
    const chosenCats = () => [...chosen];
    const newCat = input('new_category', '', { placeholder: 'Type to find a category, or a new name to create it', maxlength: 60, autocomplete: 'off', 'aria-label': 'Add category' });
    const addChosen = (id) => { if (!chosen.includes(id)) chosen.push(id); newCat.value = ''; drawCats(); };
    ui.suggest(newCat, {
      items: (q) => {
        const n = q.trim().toLowerCase();
        const list = sortedCategories().filter((c) => !chosen.includes(c.id) && (!n || c.name.toLowerCase().includes(n)))
          .map((c) => ({ label: c.name, id: c.id }));
        if (n && !sortedCategories().some((c) => c.name.toLowerCase() === n)) list.push({ label: 'Create "' + q.trim() + '"', create: q.trim() });
        return list;
      },
      pick: async (it) => {
        if (it.id) return addChosen(it.id);
        try {
          const c = await FB.db.saveCategory({ name: it.create });
          await api.refreshDirectory();
          addChosen(c.id);
          ui.flash('Category added.');
        } catch (err) {
          ui.flash(err.message || 'Could not add the category.');
        }
      }
    });
    newCat.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
    const catBox = h('div', { class: 'cat-picker' }, chips, newCat);

    const body = text('body', p.body, 8);
    ui.mentionable(body);
    const preview = h('div', { class: 'post-content markup preview', 'aria-live': 'polite' });
    const paint = () => preview.replaceChildren(FB.markup.render(body.value));
    body.addEventListener('input', paint);
    paint();

    // The post type decides which media fields appear; the text becomes an optional caption.
    const kindSel = select('kind', FB.media.KINDS.map(([value, label]) => ({ value, label })), p.kind || 'status');
    const authorSel = ui.combo({ name: 'author_id', options: sortedProfiles().map((a) => ({ value: a.id, label: `${a.display_name} (@${a.handle})` })), value: p.author_id });
    const slot = h('div', { class: 'kind-slot' });
    const controlsOf = () => [...slot.querySelectorAll('input, textarea, select')].filter((el) => el.type !== 'file');
    const snapshot = () => controlsOf().map((el) => (el.type === 'radio' || el.type === 'checkbox' ? el.checked : el.value));
    const restore = (saved) => {
      const els = controlsOf();
      if (!Array.isArray(saved) || saved.length !== els.length) return;
      els.forEach((el, i) => {
        if (el.type === 'radio' || el.type === 'checkbox') el.checked = saved[i] === true;
        else el.value = saved[i];
        el.dispatchEvent(new Event('input'));
      });
    };
    let fields = null;
    let restored = false; // a draft's saved field values are put back once, on first render
    const setKind = (kind, media) => {
      const restoring = isDraft && kind === p.kind && !restored;
      fields = ui.kindFields(kind, isDraft ? {} : media, { excludeId: authorSel.value });
      slot.replaceChildren(fields.el);
      if (restoring) {
        restore(draftData.controls);
        restored = true;
      }
      body.required = kind === 'status' && !isDraft;
    };
    setKind(kindSel.value, p.kind === kindSel.value ? p.media : {});
    kindSel.addEventListener('change', () => setKind(kindSel.value, kindSel.value === p.kind ? p.media : {}));
    // The recipient list depends on the author (groups they belong to), so rebuild it when the author changes.
    authorSel.addEventListener('change', () => {
      if (kindSel.value === 'wrote') setKind('wrote', {});
    });

    const citeField = field('Source (optional)', input('cite', isDraft ? draftData.cite || '' : (p.media && p.media.cite) || '', { placeholder: 'https://\u2026 or #/profile/handle or #/post/id' }), 'Cite where this post comes from. Adds "cites \u2026 as the source" to Recent Activity.');
    // Breaking News has its own news and photo sources, so the general one is hidden for it.
    const syncCite = () => { citeField.style.display = kindSel.value === 'breaking' ? 'none' : ''; };
    kindSel.addEventListener('change', syncCite);
    syncCite();
    const citeOf = (d) => (d.kind === 'breaking' ? '' : String(d.cite || '').trim());

    const save = h('button', { type: 'submit', class: 'btn btn-primary' }, !existing || isDraft ? 'Publish post' : 'Save changes');
    // Drafts skip validation. Only new posts and existing drafts can be drafted (a published post is not pulled back).
    const draft = !existing || isDraft ? h('button', { type: 'button', class: 'btn' }, 'Save as draft') : null;
    const form = h('form', { class: 'form' },
      field('Author (act as)', authorSel, 'Posting as this person, brand or organization. Changing it moves the post, and its activity lines, to that profile.'),
      field('Post type', kindSel, 'Status is text only. Media and activity posts can also carry a caption.'),
      field('Title (optional)', input('title', p.title)),
      field('Body / caption', body, 'Markup: **bold**, *italic*, `code`, > quote, - list, #tag, @handle.'),
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Preview'), preview),
      slot,
      citeField,
      h('fieldset', { class: 'field' }, h('legend', null, 'Categories'), catBox, h('small', { class: 'hint' }, 'Type to search and pick as many as apply. A name that does not exist yet can be created from the list.')),
            field('Tags', ui.tagSuggest(input('tags', formValues.tags, { autocomplete: 'off' }), () => tagPool), 'Separate tags with commas; spaces stay inside a tag ("PBB Collab 3.0" becomes #pbbcollab30). #hashtags in the body are added automatically.'),
      field('Date', input('created_at', FB.toInputDate(p.created_at), { type: 'datetime-local', required: true }), 'New posts default to now. Set an earlier date to backdate the post.'),
      draft ? h('p', { class: 'hint' }, 'A post that is not valid yet cannot be published. Save it as a draft to finish it later; drafts are listed under Admin → Draft and are not visible to readers.') : null,
      h('p', { class: 'form-actions' }, save, draft ? ' ' : null, draft, ' ', h('a', { class: 'btn', href: back }, 'Cancel')));

    if (draft) {
      draft.addEventListener('click', () => {
        const d = formData(form);
        run(draft, async () => {
          await api.saveDraft({
            id: existing ? existing.id : undefined,
            author_id: d.author_id, title: d.title, body: d.body, category_ids: chosenCats(), tags: d.tags,
            kind: d.kind, controls: snapshot(), cite: citeOf(d), created_at: FB.fromInputDate(d.created_at) || undefined
          });
          ui.flash('Saved to Draft.');
          go('#/admin/drafts');
        });
      });
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const d = formData(form);
      run(save, async () => {
        const created_at = FB.fromInputDate(d.created_at);
        const common = { author_id: d.author_id, title: d.title, body: d.body, category_ids: chosenCats(), tags: d.tags, kind: d.kind, media: { ...fields.read(), cite: citeOf(d) }, created_at };
        if (existing) await api.updatePost({ ...common, id: existing.id });
        else await api.createPost(common);
        ui.flash(existing ? 'Post updated.' : 'Post published.');
        go(existing ? back : '#/admin/posts');
      });
    });
    return h('div', null, h('h2', { class: 'section-title' }, existing ? 'Edit post' : 'New post'), form);
  }

  /* ---- profiles ---- */
  async function profilesList() {
    const rows = sortedProfiles().map((p) => {
      const del = h('button', { type: 'button', class: 'btn btn-small' }, 'Delete');
      del.addEventListener('click', () => {
        if (api.ctx.profiles.size <= 1) return ui.flash('At least one profile must remain.', 'error');
        if (!confirm(`Delete ${p.display_name}? Their posts, comments and likes are removed too.`)) return;
        run(del, async () => {
          await FB.db.deleteProfile(p.id);
          await api.refreshDirectory();
          ui.flash('Profile deleted.');
          FB.app.renderAll();
        });
      });
      return h('tr', null,
        h('td', null, ui.avatar(p, 'xs')),
        h('td', null, ui.profileLink(p)),
        h('td', null, '@' + p.handle),
        h('td', null, FB.KINDS[p.kind]),
        h('td', null, p.location || '\u2014'),
        h('td', { class: 'row-actions' }, h('a', { class: 'btn btn-small', href: '#/admin/profiles/' + p.id }, 'Edit'), ' ', del));
    });
    return h('div', null,
      h('p', { class: 'toolbar' }, h('a', { class: 'btn btn-primary', href: '#/admin/profiles/new' }, 'New profile'), ' ', h('span', { class: 'meta' }, FB.plural(rows.length, 'profile'))),
      h('div', { class: 'table-wrap' },
        h('table', { class: 'table' },
          h('thead', null, h('tr', null, ['', 'Name', 'Handle', 'Type', 'Location', ''].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', null, rows))));
  }

  // Radio swatches for avatar color / cover style (shared by the profile and group forms).
  const swatches = (name, count, current, cls) =>
    h('fieldset', { class: 'swatches' }, h('legend', null, name === 'avatar_class' ? 'Avatar color' : 'Cover style'),
      Array.from({ length: count }, (_, i) => i + 1).map((n) =>
        h('label', { class: 'swatch' },
          h('input', { type: 'radio', name, value: n, checked: n === Number(current) }),
          h('span', { class: `swatch-box ${cls}${n}` }, n))));

  // Photos are cropped to a square JPEG and stored with the record (data URLs). Used by the profile and group forms.
  // The photo (256px square) is the avatar; the optional cover photo (960x315) is the banner on the page.
  const photoPicker = (p, key, side, noneText) => {
    const state = { value: key === 'photo' ? (ui.photoOf(p) ? p.photo : '') : (ui.coverOf(p) ? p.cover : '') };
    const preview = h('span', { class: 'photo-preview' });
    const paint = () => preview.replaceChildren(state.value
      ? (key === 'photo' ? ui.avatar({ ...p, photo: state.value, display_name: p.display_name || p.name || 'Preview' }, 'lg') : h('img', { class: 'cover-preview', src: state.value, alt: 'Cover photo preview' }))
      : h('span', { class: 'meta' }, noneText));
    paint();
    const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', id: FB.nextId('f') });
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      try {
        state.value = key === 'photo' ? await ui.squareImage(f, side) : await ui.coverImage(f, 960, 315);
        paint();
      } catch (err) {
        ui.flash(err.message, 'error');
      }
    });
    const remove = h('button', { type: 'button', class: 'btn btn-small' }, 'Remove');
    remove.addEventListener('click', () => { state.value = ''; file.value = ''; paint(); });
    return { state, file, preview, remove };
  };

  async function profileForm(id) {
    const existing = id === 'new' ? null : api.ctx.profiles.get(id);
    if (id !== 'new' && !existing) return ui.empty('That profile does not exist.');
    const p = existing || { handle: '', display_name: '', kind: 'person', tagline: '', bio: '', location: '', website: '', avatar_class: 1, cover_class: 1 };

    const save = h('button', { type: 'submit', class: 'btn btn-primary' }, existing ? 'Save changes' : 'Create profile');

    const photoPick = photoPicker(p, 'photo', 256, 'No photo. The initials avatar is used.');
    const coverPick = photoPicker(p, 'cover', 0, 'No cover photo. The color pattern below is used.');
    const form = h('form', { class: 'form' },
      field('Display name', input('display_name', p.display_name, { required: true })),
      field('Handle', input('handle', p.handle, { required: true, pattern: '[A-Za-z0-9_]{2,30}' }), 'Used in @mentions and the profile URL. Letters, numbers, underscore.'),
      field('Type', select('kind', Object.entries(FB.KINDS).map(([value, label]) => ({ value, label })), p.kind), 'People and pages can post, comment and like, and can join any number of groups. Groups are managed on the Groups tab.'),
      field('Profile photo', photoPick.file, 'Optional. The profile picture (avatar) for this person, brand or organization.'),
      h('div', { class: 'field' }, photoPick.preview, ' ', photoPick.remove),
      field('Photo source URL', input('photo_source', p.photo_source || '', { type: 'url', placeholder: 'https://' }), 'Where the photo came from (credit). Appears in Recent Activity as "uploads a photo from …".'),
      field('Cover photo', coverPick.file, 'Optional. The wide banner at the top of the profile page (cropped to 960 x 315). Replaces the color pattern.'),
      h('div', { class: 'field' }, coverPick.preview, ' ', coverPick.remove),
      field('Cover photo source URL', input('cover_source', p.cover_source || '', { type: 'url', placeholder: 'https://' }), 'Where the cover photo came from (credit). Appears in Recent Activity as "uploads a cover photo from …".'),
      field('Tagline', input('tagline', p.tagline)),
      field('Bio', text('bio', p.bio, 3)),
      field('Location', input('location', p.location)),
      field('Website', input('website', p.website, { type: 'url', placeholder: 'https://' })),
      swatches('avatar_class', 8, p.avatar_class, 'av-'),
      swatches('cover_class', 8, p.cover_class, 'cover-'),
      h('p', { class: 'form-actions' }, save, ' ', h('a', { class: 'btn', href: '#/admin/profiles' }, 'Cancel')));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const d = formData(form);
      run(save, async () => {
        const saved = await FB.db.saveProfile({
          ...(existing || {}),
          display_name: d.display_name.trim(), handle: d.handle, kind: d.kind,
          tagline: d.tagline.trim(), bio: d.bio.trim(), location: d.location.trim(), website: d.website.trim(),
          avatar_class: Number(d.avatar_class), cover_class: Number(d.cover_class),
          photo: photoPick.state.value || null, photo_source: photoPick.state.value ? FB.media.citeLink(d.photo_source) || null : null,
          cover: coverPick.state.value || null, cover_source: coverPick.state.value ? FB.media.citeLink(d.cover_source) || null : null
        });
        // "[Name] uploads a photo / a cover photo from <source>" in Recent Activity; refreshed whenever the image or its source changes.
        const logged = await FB.db.listActivities({ actorId: saved.id, limit: 500 });
        for (const [verb, img, src] of [['uploaded', 'photo', 'photo_source'], ['cover', 'cover', 'cover_source']]) {
          const was = logged.some((a) => a.verb === verb && a.target_id === saved.id);
          const changed = ((existing && existing[img]) || '') !== (saved[img] || '') || ((existing && existing[src]) || '') !== (saved[src] || '');
          if (!changed && (was || !(saved[img] && saved[src]))) continue;
          await FB.db.removeActivity({ actor_id: saved.id, verb, target_id: saved.id });
          if (saved[img] && saved[src]) {
            await FB.db.addActivity({ actor_id: saved.id, verb, target_type: 'profile', target_id: saved.id, post_id: null, source_url: saved[src] });
          }
        }
        await api.refreshDirectory();
        api.publishProfileCover(saved); // keeps /u/<handle> in step with the profile; the link works without it
        ui.flash(existing ? 'Profile updated.' : 'Profile created.');
        FB.app.renderAll();
        go('#/profile/' + saved.handle);
      });
    });
    return h('div', null, h('h2', { class: 'section-title' }, existing ? 'Edit profile' : 'New profile'), form);
  }

  /* ---- groups: collections of people and pages ---- */
  async function groupsList() {
    const rows = [...api.ctx.groups.values()].sort((a, b) => a.name.localeCompare(b.name)).map((g) => {
      const del = h('button', { type: 'button', class: 'btn btn-small' }, 'Delete');
      del.addEventListener('click', () => {
        if (!confirm(`Delete the group "${g.name}"? Its members stay; their "joined" posts for this group are removed.`)) return;
        run(del, async () => { await FB.db.deleteGroup(g.id); await api.refreshDirectory(); ui.flash('Group deleted.'); FB.app.renderAll(); });
      });
      return h('tr', null,
        h('td', null, ui.groupAvatar(g, 'xs')),
        h('td', null, h('a', { href: '#/group/' + g.slug }, g.name)),
        h('td', null, g.slug),
        h('td', { class: 'num' }, (api.ctx.membersOf.get(g.id) || []).length),
        h('td', { class: 'row-actions' }, h('a', { class: 'btn btn-small', href: '#/admin/groups/' + g.id }, 'Edit'), ' ', del));
    });
    return h('div', null,
      h('p', { class: 'toolbar' }, h('a', { class: 'btn btn-primary', href: '#/admin/groups/new' }, 'New group'), ' ', h('span', { class: 'meta' }, FB.plural(rows.length, 'group'))),
      h('div', { class: 'table-wrap' },
        h('table', { class: 'table' },
          h('thead', null, h('tr', null, ['', 'Name', 'Address', 'Members', ''].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', null, rows))));
  }

  async function groupForm(id) {
    const existing = id === 'new' ? null : api.ctx.groups.get(id);
    if (id !== 'new' && !existing) return ui.empty('That group does not exist.');
    const g = existing || { name: '', slug: '', tagline: '', bio: '', location: '', avatar_class: 1, cover_class: 1 };
    const current = new Set(existing ? api.ctx.membersOf.get(existing.id) || [] : []);

    // A person or a page can be in any number of groups, so every profile is offered.
    const memberGroup = (title, list) => h('fieldset', { class: 'member-picker' }, h('legend', null, title),
      list.map((p) => h('label', { class: 'member-check' }, h('input', { type: 'checkbox', name: 'members', value: p.id, checked: current.has(p.id) }), ' ', p.display_name, ' ', h('span', { class: 'meta' }, '@' + p.handle))));
    const all = sortedProfiles();

    const photoPick = photoPicker(g, 'photo', 256, 'No photo. The initials avatar is used.');
    const coverPick = photoPicker(g, 'cover', 0, 'No cover photo. The color pattern below is used.');
    const save = h('button', { type: 'submit', class: 'btn btn-primary' }, existing ? 'Save changes' : 'Create group');
    const form = h('form', { class: 'form' },
      field('Group name', input('name', g.name, { required: true, maxlength: 80 })),
      field('Address', input('slug', g.slug, { placeholder: 'created from the name' }), 'Used in the group URL (#/group/address).'),
      field('Group photo', photoPick.file, 'Optional. The group\u2019s picture (avatar). Replaces the initials.'),
      h('div', { class: 'field' }, photoPick.preview, ' ', photoPick.remove),
      field('Photo source URL', input('photo_source', g.photo_source || '', { type: 'url', placeholder: 'https://' }), 'Where the photo came from (credit).'),
      field('Cover photo', coverPick.file, 'Optional. The wide banner at the top of the group page (cropped to 960 x 315). Replaces the color pattern.'),
      h('div', { class: 'field' }, coverPick.preview, ' ', coverPick.remove),
      field('Cover photo source URL', input('cover_source', g.cover_source || '', { type: 'url', placeholder: 'https://' }), 'Where the cover photo came from (credit).'),
      field('Tagline', input('tagline', g.tagline)),
      field('About', text('bio', g.bio, 3)),
      field('Location', input('location', g.location)),
      swatches('avatar_class', 8, g.avatar_class, 'av-'),
      swatches('cover_class', 8, g.cover_class, 'cover-'),
      memberGroup('People', all.filter((p) => p.kind === 'person')),
      memberGroup('Pages', all.filter((p) => p.kind === 'page')),
      h('p', { class: 'meta' }, 'Adding members here is silent. To announce a join, create a "Joined" post.'),
      h('p', { class: 'form-actions' }, save, ' ', h('a', { class: 'btn', href: '#/admin/groups' }, 'Cancel')));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const d = Object.fromEntries(fd.entries());
      run(save, async () => {
        const saved = await FB.db.saveGroup({
          ...(existing || {}),
          name: d.name.trim(), slug: d.slug, tagline: d.tagline.trim(), bio: d.bio.trim(), location: d.location.trim(),
          avatar_class: Number(d.avatar_class), cover_class: Number(d.cover_class),
          photo: photoPick.state.value || null, photo_source: photoPick.state.value ? FB.media.citeLink(d.photo_source) || null : null,
          cover: coverPick.state.value || null, cover_source: coverPick.state.value ? FB.media.citeLink(d.cover_source) || null : null
        });
        await api.refreshDirectory();
        await api.setGroupMembers(saved.id, fd.getAll('members'));
        api.publishGroupCover(saved); // keeps /g/<address> in step with the group; the link works without it
        ui.flash(existing ? 'Group updated.' : 'Group created.');
        FB.app.renderAll();
        go('#/group/' + saved.slug);
      });
    });
    return h('div', null, h('h2', { class: 'section-title' }, existing ? 'Edit group' : 'New group'), form);
  }

  /* ---- categories ---- */
  async function categories() {
    const counts = await api.categoryCounts();
    const refresh = async () => { await api.refreshDirectory(); FB.app.renderAll(); };

    const rowFor = (c) => {
      const name = input('name', c.name, { 'aria-label': 'Category name', required: true });
      const slug = input('slug', c.slug, { 'aria-label': 'Slug', required: true });
      const saveBtn = h('button', { type: 'submit', class: 'btn btn-small' }, 'Save');
      const del = h('button', { type: 'button', class: 'btn btn-small' }, 'Delete');
      const form = h('form', { class: 'inline-form' }, name, slug, h('span', { class: 'meta' }, FB.plural(counts[c.id] || 0, 'post')), saveBtn, del);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        run(saveBtn, async () => { await FB.db.saveCategory({ ...c, name: name.value, slug: slug.value }); ui.flash('Category saved.'); await refresh(); });
      });
      del.addEventListener('click', () => {
        if (!confirm('Delete this category? Its posts stay, but become uncategorized.')) return;
        run(del, async () => { await FB.db.deleteCategory(c.id); ui.flash('Category deleted.'); await refresh(); });
      });
      return h('li', null, form);
    };

    const newName = input('name', '', { placeholder: 'New category name', 'aria-label': 'New category name', required: true });
    const addBtn = h('button', { type: 'submit', class: 'btn btn-primary btn-small' }, 'Add category');
    const addForm = h('form', { class: 'inline-form' }, newName, addBtn);
    addForm.addEventListener('submit', (e) => {
      e.preventDefault();
      run(addBtn, async () => { await FB.db.saveCategory({ name: newName.value }); ui.flash('Category added.'); await refresh(); });
    });

    return h('div', null,
      h('ul', { class: 'cat-admin' }, sortedCategories().map(rowFor)),
      h('h2', { class: 'section-title' }, 'Add a category'), addForm);
  }

  /* ---- data ---- */
  async function data() {
    const counts = await FB.db.counts();
    const local = FB.db instanceof FB.LocalAdapter;

    const exportBtn = h('button', { type: 'button', class: 'btn' }, 'Export JSON');
    exportBtn.addEventListener('click', () => run(exportBtn, async () => {
      const blob = new Blob([JSON.stringify(await FB.db.exportAll(), null, 2)], { type: 'application/json' });
      const a = h('a', { href: URL.createObjectURL(blob), download: 'facebuko-export.json' });
      document.body.append(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(a.href);
    }));

    const file = h('input', { type: 'file', accept: 'application/json,.json', id: 'import-file' });
    file.addEventListener('change', async () => {
      const f = file.files[0];
      if (!f) return;
      const msg = local ? 'Importing replaces everything in the local database. Continue?'
        : 'Import this file into Supabase? Rows with the same id are updated; nothing is deleted.';
      if (!confirm(msg)) { file.value = ''; return; }
      try {
        const res = await FB.db.importAll(JSON.parse(await f.text()), (t, n, total) => ui.flash('Importing ' + t + ' ' + n + '/' + total + '\u2026'));
        await api.refreshDirectory();
        ui.flash(local ? 'Data imported.' : 'Imported into Supabase: ' + Object.entries(res).map(([k, v]) => v + ' ' + k).join(', ') + '.');
        FB.app.renderAll();
      } catch (err) {
        ui.flash(err.message || 'Import failed.', 'error');
      }
      file.value = '';
    });

    const addBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Add sample posts & activities');
    addBtn.addEventListener('click', () => run(addBtn, async () => {
      const n = await FB.db.addSample();
      await api.refreshDirectory();
      ui.flash(n.posts || n.groups ? `Added ${FB.plural(n.posts, 'post')}, ${FB.plural(n.groups, 'group')}, ${FB.plural(n.comments, 'comment')}, ${FB.plural(n.likes, 'like')} and ${FB.plural(n.activities, 'activity', 'activities')}.` : 'The sample content is already here.');
      FB.app.renderAll();
    }));

    const resetBtn = h('button', { type: 'button', class: 'btn' }, 'Reset to sample data');
    resetBtn.addEventListener('click', () => {
      if (!confirm('Erase everything and restore the sample content?')) return;
      run(resetBtn, async () => { await FB.db.reset(); await api.refreshDirectory(); ui.flash('Sample data restored.'); FB.app.renderAll(); });
    });

    const previewBtn = h('button', { type: 'button', class: 'btn' }, 'Create link previews for all posts');
    previewBtn.addEventListener('click', () => run(previewBtn, async () => {
      const r = await api.publishAllCovers((n, total) => ui.flash('Link previews ' + n + '/' + total + '\u2026'));
      ui.flash('Saved ' + r.done + ' of ' + r.total + ' link previews.');
    }));

    const profilePreviewBtn = h('button', { type: 'button', class: 'btn' }, 'Create link previews for all profiles');
    profilePreviewBtn.addEventListener('click', () => run(profilePreviewBtn, async () => {
      const r = await api.publishAllProfileCovers((n, total) => ui.flash('Profile previews ' + n + '/' + total + '\u2026'));
      ui.flash('Saved ' + r.done + ' of ' + r.total + ' profile previews.');
    }));

    const groupPreviewBtn = h('button', { type: 'button', class: 'btn' }, 'Create link previews for all groups');
    groupPreviewBtn.addEventListener('click', () => run(groupPreviewBtn, async () => {
      const r = await api.publishAllGroupCovers((n, total) => ui.flash('Group previews ' + n + '/' + total + '\u2026'));
      ui.flash('Saved ' + r.done + ' of ' + r.total + ' group previews.');
    }));

    return h('div', null,
      h('dl', { class: 'info data-info' },
        h('dt', null, 'Backend'), h('dd', null, FB.db.name() + (local && !FB.db.persistent ? ' \u2014 storage unavailable, changes last until you close the tab' : '')),
        Object.entries(counts).map(([k, v]) => [h('dt', null, k), h('dd', null, v)])),
      FB.api.canPublishCover() ? h('p', null, previewBtn, ' ', h('span', { class: 'meta' }, 'Posts get a preview automatically when published; this builds it for the ones that already exist.')) : null,
      FB.api.canPublishCover() ? h('p', null, profilePreviewBtn, ' ', h('span', { class: 'meta' }, 'Builds the /u/<handle> preview of every person and page (run once after migration 024).')) : null,
      FB.api.canPublishCover() ? h('p', null, groupPreviewBtn, ' ', h('span', { class: 'meta' }, 'Builds the /g/<address> preview of every group (run once after migration 026).')) : null,
      local
        ? h('div', null,
            h('p', null, addBtn, ' ', h('span', { class: 'meta' }, 'Keeps your data and adds the sample posts, check-ins, friend-adds, comments and likes. Safe to run twice.')),
            h('p', null, exportBtn),
            h('p', { class: 'field' }, h('label', { for: 'import-file' }, 'Import a Facebuko export'), file),
            h('p', null, resetBtn))
              : h('div', null,
                  h('p', null, exportBtn, ' ', h('span', { class: 'meta' }, 'Downloads everything in Supabase as one JSON file (the same format as the local backend).')),
                  h('p', { class: 'field' }, h('label', { for: 'import-file' }, 'Import a Facebuko export (for example, the one downloaded from the local backend)'), file),
                  h('p', { class: 'meta' }, 'Import adds and updates; it never deletes. Reset is only available with the local backend.')));
  }

  /* ---- account: change password, sign out ---- */
  async function account() {
    const auth = FB.auth;
    const current = input('current', '', { type: 'password', required: true, autocomplete: 'current-password' });
    const next = input('next', '', { type: 'password', required: true, autocomplete: 'new-password', minlength: FB.config.auth.minPasswordLength });
    const again = input('again', '', { type: 'password', required: true, autocomplete: 'new-password' });
    const save = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Change password');
    const form = h('form', { class: 'form' },
      field('Current password', current),
      field('New password', next, `At least ${FB.config.auth.minPasswordLength} characters. A long passphrase is best; use one you use nowhere else.`),
      field('Confirm new password', again),
      h('p', { class: 'form-actions' }, save));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (next.value !== again.value) return ui.flash('The new passwords do not match.', 'error');
      run(save, async () => {
        await auth.changePassword(current.value, next.value);
        form.reset();
        ui.flash('Password changed.');
      });
    });

    const out = h('button', { type: 'button', class: 'btn' }, 'Sign out');
    out.addEventListener('click', () => run(out, async () => { await auth.signOut(); go('#/'); }));

    return h('div', null,
      h('dl', { class: 'info data-info' },
        h('dt', null, 'Signed in as'), h('dd', null, auth.identity()),
        h('dt', null, 'Login type'), h('dd', null, auth.mode === 'supabase' ? 'Supabase Auth' : 'Local (development only)')),
      auth.mode === 'local'
        ? h('p', { class: 'notice' }, 'Local login only keeps the Admin screens out of casual view. It cannot stop someone who controls this browser or edits the page. Switch to the Supabase backend before publishing (see README).')
        : null,
      h('h2', { class: 'section-title' }, 'Change password'), form,
      h('h2', { class: 'section-title' }, 'Session'), h('p', null, out));
  }

  /* ---- media library: Media (upload) and Gallery (browse, edit) tabs ---- */
  const MEDIA_PAGE = 5;
  const bytes = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

  // Saves the file itself (never opens or plays it). A cross-origin address is fetched first because browsers ignore
  // the download attribute on it; if that is blocked, the storage's own ?download= address forces a save instead.
  async function downloadMedia(m) {
    const ext = (m.file_path && m.file_path.includes('.') ? m.file_path.split('.').pop() : '') || (m.mime_type || '').split('/')[1] || 'bin';
    const name = (FB.slugify(m.title) || 'media') + '.' + ext;
    const save = (href) => {
      const a = h('a', { href, download: name, hidden: true });
      document.body.append(a);
      a.click();
      a.remove();
    };
    if (m.url.startsWith('data:')) return save(m.url);
    try {
      const res = await fetch(m.url);
      if (!res.ok) throw new Error('Download failed.');
      const objectUrl = URL.createObjectURL(await res.blob());
      save(objectUrl);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
    } catch (err) {
      save(m.url + (m.url.includes('?') ? '&' : '?') + 'download=' + encodeURIComponent(name));
    }
  }

  const downloadButton = (m, cls) => {
    const b = h('button', { type: 'button', class: cls }, 'Download');
    b.addEventListener('click', () => run(b, async () => { await downloadMedia(m); ui.flash('Download started.'); }));
    return b;
  };

  // Reads the pixel size (and length of a video) of a file in the browser; missing values stay null.
  function probeMedia(file) {
    const url = URL.createObjectURL(file);
    return new Promise((resolve) => {
      const done = (o) => { URL.revokeObjectURL(url); resolve({ width: null, height: null, duration_seconds: null, ...o }); };
      if (file.type.startsWith('video/')) {
        const v = document.createElement('video');
        v.preload = 'metadata';
        v.onloadedmetadata = () => done({ width: v.videoWidth, height: v.videoHeight, duration_seconds: Number.isFinite(v.duration) ? Math.round(v.duration * 10) / 10 : null });
        v.onerror = () => done({});
        v.src = url;
      } else {
        const img = new Image();
        img.onload = () => done({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => done({});
        img.src = url;
      }
    });
  }

  const mediaThumb = (m, cls) => (m.kind === 'video'
    ? h('video', { class: cls, src: m.url + '#t=0.5', preload: 'metadata', muted: true, playsinline: true, 'aria-label': m.title })
    : h('img', { class: cls, src: m.url, alt: m.alt_text || m.title, loading: 'lazy' }));

  // The descriptive (SEO) fields shared by the upload and edit forms.
  function mediaFields(m, kind) {
    return [
      field('Title', input('title', m.title, { required: true, maxlength: 120 }), 'Shown as the heading and used to name the file (SEO-friendly address).'),
      kind === 'video' ? null : field('Alt text', input('alt_text', m.alt_text, { maxlength: 200 }), 'Describe what the picture shows. Read by screen readers and search engines.'),
      field('Description', text('description', m.description, 3), 'A sentence or two for search engines and for places that show a summary.'),
      field('Caption', input('caption', m.caption, { maxlength: 200 }), 'Optional text shown under the media where it is used.'),
      field('Credit', input('credit', m.credit, { maxlength: 120 }), 'Who made it or owns it.'),
      field('Source URL', input('source_url', m.source_url, { type: 'url', placeholder: 'https://' }), 'Where it came from.'),
      field('Tags', input('tags', (m.tags || []).join(', '), { autocomplete: 'off' }), 'Separate tags with commas.')
    ].filter(Boolean);
  }

  const readMeta = (form) => {
    const d = formData(form);
    const t = (k) => String(d[k] || '').trim();
    return { title: t('title'), alt_text: t('alt_text') || null, description: t('description') || null, caption: t('caption') || null, credit: t('credit') || null, source_url: FB.media.citeLink(t('source_url')) || null, tags: t('tags') };
  };

  async function mediaUpload() {
    const file = h('input', { type: 'file', name: 'file', required: true, accept: 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm', id: FB.nextId('f') });
    const preview = h('div', { class: 'media-preview' }, h('span', { class: 'meta' }, 'No file chosen.'));
    const fieldsBox = h('div', { class: 'media-meta' });
    const save = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Upload');
    const form = h('form', { class: 'form' },
      field('File', file, 'JPEG, PNG, WebP or GIF image, or MP4 or WebM video.'),
      preview, fieldsBox,
      h('p', { class: 'form-actions' }, save, ' ', h('a', { class: 'btn', href: '#/admin/gallery' }, 'Open Gallery')));
    let objectUrl = '';
    const paintFields = (kind, title) => fieldsBox.replaceChildren(...mediaFields({ title, tags: [] }, kind));
    paintFields('image', '');
    file.addEventListener('change', () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      const f = file.files && file.files[0];
      if (!f) { preview.replaceChildren(h('span', { class: 'meta' }, 'No file chosen.')); return; }
      objectUrl = URL.createObjectURL(f);
      const video = f.type.startsWith('video/');
      preview.replaceChildren(video ? h('video', { src: objectUrl, controls: true, preload: 'metadata' }) : h('img', { src: objectUrl, alt: 'Preview' }), h('p', { class: 'meta' }, f.type + ' \u00b7 ' + bytes(f.size)));
      const title = (fieldsBox.querySelector('[name=title]') || {}).value || '';
      paintFields(video ? 'video' : 'image', title || f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '));
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = file.files && file.files[0];
      if (!f) return;
      run(save, async () => {
        const dims = await probeMedia(f);
        const saved = await FB.db.saveMedia({ kind: f.type.startsWith('video/') ? 'video' : 'image', ...readMeta(form), ...dims }, f);
        ui.flash('Uploaded.');
        go('#/admin/gallery/' + saved.id);
      });
    });
    return h('div', null, h('h2', { class: 'section-title' }, 'Upload media'), form);
  }

  async function mediaGallery() {
    const grid = h('ul', { class: 'media-grid' });
    const more = h('button', { type: 'button', class: 'btn more', hidden: true }, 'Show older media');
    let offset = 0;
    async function load() {
      const rows = await FB.db.listMedia({ limit: MEDIA_PAGE + 1, offset });
      rows.slice(0, MEDIA_PAGE).forEach((m) => grid.append(h('li', { class: 'media-card' },
        h('a', { class: 'media-thumb', href: '#/admin/gallery/' + m.id, title: 'Edit ' + m.title }, mediaThumb(m, 'media-thumb-el'), m.kind === 'video' ? h('span', { class: 'media-badge' }, 'Video') : null),
        h('a', { href: '#/admin/gallery/' + m.id }, h('strong', null, m.title)),
        h('p', { class: 'meta' }, h('time', { datetime: m.created_at }, FB.fullDate(m.created_at))),
        h('p', null, downloadButton(m, 'btn btn-small'))))
      );
      offset += Math.min(rows.length, MEDIA_PAGE);
      more.hidden = rows.length <= MEDIA_PAGE;
    }
    more.addEventListener('click', () => run(more, load));
    await load();
    if (!grid.children.length) return ui.empty('Nothing uploaded yet. Use the Media tab to add images and videos.');
    return h('div', null,
      h('p', { class: 'toolbar' }, h('a', { class: 'btn btn-primary', href: '#/admin/media' }, 'Upload media'), ' ', h('span', { class: 'meta' }, 'Newest first, 5 at a time')),
      grid, more);
  }

  async function mediaForm(id) {
    const m = await FB.db.getMedia(id);
    if (!m) return ui.empty('That media item does not exist.');
    const link = input('url', m.url.startsWith('data:') ? '(stored in this browser)' : m.url, { readonly: true, 'aria-label': 'Public address' });
    const copy = h('button', { type: 'button', class: 'btn btn-small' }, 'Copy');
    copy.addEventListener('click', () => navigator.clipboard.writeText(m.url).then(() => ui.flash('Address copied.'), () => ui.flash('Could not copy.', 'error')));
    const save = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Save changes');
    const del = h('button', { type: 'button', class: 'btn' }, 'Delete');
    const dims = [m.width && m.height ? m.width + ' \u00d7 ' + m.height : '', m.duration_seconds ? m.duration_seconds + ' s' : '', m.mime_type, bytes(m.size_bytes)].filter(Boolean).join(' \u00b7 ');
    const form = h('form', { class: 'form' },
      h('div', { class: 'media-preview' },
        m.kind === 'video' ? h('video', { src: m.url, controls: true, preload: 'metadata' }) : h('img', { src: m.url, alt: m.alt_text || m.title }),
        h('p', { class: 'meta' }, dims)),
      field('Public address', link), h('p', null, copy, ' ', downloadButton(m, 'btn btn-small')),
      ...mediaFields(m, m.kind),
      h('p', { class: 'form-actions' }, save, ' ', del, ' ', h('a', { class: 'btn', href: '#/admin/gallery' }, 'Back to Gallery')));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      run(save, async () => {
        await FB.db.updateMedia(m.id, { ...readMeta(form), kind: m.kind, width: m.width, height: m.height, duration_seconds: m.duration_seconds });
        ui.flash('Media updated.');
        go('#/admin/gallery');
      });
    });
    del.addEventListener('click', () => {
      if (!confirm('Delete "' + m.title + '"? The file is removed, and anything that uses it will lose it.')) return;
      run(del, async () => { await FB.db.deleteMedia(m.id); ui.flash('Media deleted.'); go('#/admin/gallery'); });
    });
    return h('div', null, h('h2', { class: 'section-title' }, 'Edit media'), form);
  }

  /* ---- Reels Editor: export a post and its conversation as a vertical 1080x1920 video ---- */
  function reelDialog(post) {
    const reels = FB.ui.reels;
    const base = 'facebuko-reel-' + post.author.handle + '-' + post.id.slice(0, 8);
    let ctrl = new AbortController();
    let result = null;
    let videoUrl = '';

    const dialog = h('dialog', { class: 'share-dialog reels-dialog', 'aria-labelledby': 'reels-title' });
    const body = h('div', { class: 'reels-body' });
    const close = h('button', { type: 'button', class: 'share-close', 'aria-label': 'Close' }, '\u00d7');
    dialog.append(h('div', { class: 'share-head' }, h('h2', { id: 'reels-title' }, 'Reels Editor'), close), body);
    const cancel = (label) => {
      const b = h('button', { type: 'button', class: 'btn' }, label);
      b.addEventListener('click', () => dialog.close());
      return b;
    };
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('cancel', (e) => { if (!result) { e.preventDefault(); dialog.close(); } });
    dialog.addEventListener('close', () => { ctrl.abort(); if (videoUrl) URL.revokeObjectURL(videoUrl); dialog.remove(); });

    const bar = h('progress', { max: 100, value: 0, 'aria-label': 'Video progress' });
    const note = h('p', { class: 'meta' }, 'Preparing\u2026');
    const backBtn = () => {
      const b = h('button', { type: 'button', class: 'btn' }, 'Back to settings');
      b.addEventListener('click', () => { ctrl.abort(); settingsView(); });
      return b;
    };

    function settingsView() {
      ctrl = new AbortController();
      result = null;
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      videoUrl = '';
      const authorKey = post.author.id || post.author.handle;
      const people = new Map([[authorKey, post.author.display_name + ' (author)']]);
      (post.comments || []).forEach((c) => people.set(c.author.id || c.author.handle, people.get(c.author.id || c.author.handle) || c.author.display_name));
      const radio = (value, label, checked) => h('label', { class: 'reels-opt' }, h('input', { type: 'radio', name: 'reels-mode', value, checked }), ' ' + label);
      const defRadio = radio('default', 'Default settings', true);
      const cusRadio = radio('custom', 'Customize', false);
      const speed = h('input', { type: 'range', min: 0.5, max: 1, step: 0.05, value: 1, 'aria-label': 'Display on reading speed' });
      const speedOut = h('output', null, '1.0');
      speed.addEventListener('input', () => { speedOut.textContent = Number(speed.value).toFixed(2).replace(/0$/, ''); });
      const typer = h('select', { 'aria-label': 'Halt on user' }, h('option', { value: '' }, 'None'));
      people.forEach((name, key) => typer.append(h('option', { value: key, selected: key === authorKey }, name)));
      const heightOn = h('input', { type: 'checkbox' });
      const heightOut = h('output', null, '1420');
      const heightRange = h('input', { type: 'range', min: 1420, max: 1840, step: 20, value: 1420, disabled: true, 'aria-label': 'Post height limit in pixels' });
      heightOn.addEventListener('change', () => { heightRange.disabled = !heightOn.checked; });
      heightRange.addEventListener('input', () => { heightOut.textContent = heightRange.value; });
      const photoAsVideo = h('input', { type: 'checkbox' });
      const endRange = h('input', { type: 'range', min: 0, max: 2, step: 0.1, value: 0, 'aria-label': 'Ending delay in seconds' });
      const endOut = h('output', null, '0');
      endRange.addEventListener('input', () => { endOut.textContent = Number(endRange.value).toFixed(1).replace(/\.0$/, ''); });
      const pbbRace = h('select', null,
        h('option', { value: 'no', selected: true }, 'No'),
        h('option', { value: 'yes' }, 'Yes'));
      const reelOptions = h('fieldset', { class: 'reels-custom-options' },
        h('label', null, 'Display on reading speed ', speedOut, h('br'), speed, h('br'), h('span', { class: 'meta' }, '1.0 as is; 0.5 shows each item for half the time (faster).')),
        h('label', null, 'Halt on user ', h('br'), typer, h('br'), h('span', { class: 'meta' }, 'This user\u2019s comments are typed out before they appear.')),
        h('label', null, photoAsVideo, ' Override \u201cadded a new photo\u201d with \u201cadded a new video\u201d', h('br'), h('span', { class: 'meta' }, 'Changes the wording in the exported video only; the post, database, and page are unchanged.')),
        h('label', null, 'Ending delay ', endOut, ' s', h('br'), endRange, h('br'), h('span', { class: 'meta' }, 'Still frames added at the end of the video, 0 to 2 seconds.')),
        h('label', null, heightOn, ' Override the post height limit ', heightOut, ' px', h('br'), heightRange, h('br'), h('span', { class: 'meta' }, 'The post may grow this tall (into the app-controls margins) before the oldest comments collapse. Default 1420.')));
      const custom = h('div', { class: 'reels-custom', hidden: true },
        h('label', null, 'Is this a PBB Race video? ', pbbRace, h('br'), h('span', { class: 'meta' }, 'Yes opens on the original post frame with the video\u2019s last frame embedded, then expands and plays it edge-to-edge and holds the final frame for 3 seconds.')),
        reelOptions);
      pbbRace.addEventListener('change', () => { reelOptions.disabled = pbbRace.value === 'yes'; });
      const sync = () => { custom.hidden = !cusRadio.querySelector('input').checked; };
      defRadio.addEventListener('change', sync);
      cusRadio.addEventListener('change', sync);
      const go = h('button', { type: 'button', class: 'btn btn-primary' }, 'Export');
      go.addEventListener('click', () => {
        const isCustom = cusRadio.querySelector('input').checked;
        if (!isCustom) return start();
        if (pbbRace.value === 'yes') return start({ pbbRace: true });
        start({ speed: Number(speed.value), typer: typer.value || null, endDelay: Number(endRange.value), maxHeight: heightOn.checked ? Number(heightRange.value) : 0, photoAsVideo: photoAsVideo.checked });
      });
      body.replaceChildren(
        h('p', { class: 'meta' }, 'Choose how the video is made.'),
        h('div', { class: 'reels-modes', role: 'radiogroup' }, defRadio, cusRadio), custom,
        h('p', { class: 'reels-actions' }, go, ' ', cancel('Cancel')));
    }

    function start(settings) {
      bar.value = 0;
      note.textContent = 'Preparing\u2026';
      body.replaceChildren(
        h('p', { class: 'reels-loading', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), ' Generating the video\u2026'),
        bar, note,
        h('p', { class: 'meta' }, 'The video is recorded in real time. Keep this tab open until it finishes.'),
        h('p', { class: 'reels-actions' }, backBtn(), ' ', cancel('Cancel')));
      generate(settings);
    }

    document.body.append(dialog);
    dialog.showModal();
    settingsView();

    function generate(settings) {
    const signal = ctrl.signal;
    reels.render(post, {
      signal,
      settings,
      onProgress: (p) => { bar.value = Math.round(p * 100); note.textContent = Math.round(p * 100) + '%'; }
    }).then((r) => {
      result = r;
      videoUrl = URL.createObjectURL(r.blob);
      const video = h('video', { class: 'reels-video', src: videoUrl, controls: true, autoplay: true, muted: true, loop: true, playsinline: true, 'aria-label': 'Generated video' });
      video.muted = true;
      // A recorded file may not report its length; seeking far forward makes the browser find it.
      video.addEventListener('loadedmetadata', () => {
        if (video.duration !== Infinity) return;
        video.currentTime = 1e101;
        video.addEventListener('timeupdate', () => { video.currentTime = 0; }, { once: true });
      });
      const save = h('button', { type: 'button', class: 'btn btn-primary' }, 'Save video');
      save.addEventListener('click', () => {
        const a = h('a', { href: videoUrl, download: base + '.' + r.ext });
        document.body.append(a);
        a.click();
        a.remove();
        ui.flash('Video saved.');
        dialog.close();
      });
      body.replaceChildren(
        video,
        h('p', { class: 'meta' }, r.width + ' \u00d7 ' + r.height + ' \u00b7 ' + r.seconds.toFixed(1) + ' s \u00b7 ' + (r.blob.size / 1048576).toFixed(1) + ' MB \u00b7 ' + r.ext.toUpperCase()),
        h('p', { class: 'reels-actions' }, save, ' ', backBtn(), ' ', cancel('Cancel')));
    }, (err) => {
      if (err && err.name === 'AbortError') return;
      body.replaceChildren(h('p', { class: 'empty', role: 'alert' }, (err && err.message) || 'The video could not be created.'), h('p', { class: 'reels-actions' }, backBtn(), ' ', cancel('Close')));
    });
    }
  }

  async function reelsList() {
    if (!FB.ui.reels || !FB.ui.reels.supported()) return ui.empty('This browser cannot record video. Use a recent Chrome, Edge or Firefox.');
    const posts = await api.listFeed({ limit: 500 });
    if (!posts.length) return ui.empty('No published posts to export yet.');
    const rows = posts.map((p) => {
      const make = h('button', { type: 'button', class: 'btn btn-small btn-primary' }, 'Export video');
      make.addEventListener('click', () => reelDialog(p));
      return h('tr', null,
        h('td', null, h('time', { datetime: p.created_at, title: FB.fullDate(p.created_at) }, new Date(p.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))),
        h('td', null, ui.profileLink(p.author)),
        h('td', null,
          p.kind && p.kind !== 'status' ? h('span', { class: 'kind kind-media' }, (FB.media.KINDS.find((k) => k[0] === p.kind) || [])[1] || p.kind) : null,
          p.kind && p.kind !== 'status' ? ' ' : null,
          p.title ? h('strong', null, p.title + ': ') : null,
          FB.markup.plain(p.body, 90) || FB.media.summary(p, api.nameOf)),
        h('td', { class: 'num' }, p.comments.length),
        h('td', { class: 'num' }, p.likes.length),
        h('td', { class: 'row-actions' }, make));
    });
    return h('div', null,
      h('p', { class: 'toolbar' }, h('span', { class: 'meta' }, 'Pick a post to turn it and its conversation into a vertical 1080 \u00d7 1920 video.')),
      h('div', { class: 'table-wrap' },
        h('table', { class: 'table' },
          h('thead', null, h('tr', null, ['Date', 'Author', 'Post', 'Comments', 'Likes', ''].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', null, rows))));
  }

  /* ---- shell ---- */
  const TABS = [['posts', 'Posts'], ['drafts', 'Draft'], ['media', 'Media'], ['gallery', 'Gallery'], ['reels', 'Reels Editor'], ['fix', 'Fix'], ['profiles', 'Profiles'], ['groups', 'Groups'], ['categories', 'Categories'], ['data', 'Data'], ['account', 'Account']];

  FB.views.admin = async ([tab, sub]) => {
    if (!FB.auth.isAdmin()) return FB.views.login(); // defense in depth; the router also checks
    if (tab === 'later') tab = 'drafts'; // old bookmark
    tab = TABS.some((t) => t[0] === tab) ? tab : 'posts';
    let content;
    if (tab === 'posts') content = sub ? await postForm(sub) : await postsList();
    else if (tab === 'drafts') content = await draftList();
    else if (tab === 'media') content = await mediaUpload();
    else if (tab === 'gallery') content = sub ? await mediaForm(sub) : await mediaGallery();
    else if (tab === 'fix') content = await fixList();
    else if (tab === 'reels') content = await reelsList();
    else if (tab === 'profiles') content = sub ? await profileForm(sub) : await profilesList();
    else if (tab === 'groups') content = sub ? await groupForm(sub) : await groupsList();
    else if (tab === 'categories') content = await categories();
    else if (tab === 'account') content = await account();
    else content = await data();

    return {
      title: 'Admin',
      node: h('div', { class: 'view admin' },
        h('header', { class: 'view-header' }, h('h1', { class: 'view-title' }, 'Admin'), h('p', { class: 'meta' }, 'Manage content, profiles and data')),
        h('nav', { class: 'tabs', 'aria-label': 'Admin sections' }, TABS.map(([key, label]) => h('a', { href: '#/admin/' + key, 'aria-current': key === tab ? 'page' : null }, label))),
        h('div', { class: 'admin-body' }, content))
    };
  };
})();
