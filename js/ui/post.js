/* The composer, the post card (with threaded comments) and the timeline. */
(function () {
  'use strict';
  const FB = window.FB;
  const h = FB.h;
  const ui = FB.ui;
  const api = FB.api;

  const sideRefresh = () => FB.app && FB.app.refreshSide && FB.app.refreshSide();

  // The like count of a comment or reply; hovering (or focusing) it lists who liked.
  const likersTip = (ids) => {
    const names = ids.map((id) => (api.ctx.profiles.get(id) || {}).display_name).filter(Boolean);
    return h('span', { class: 'like-count', tabindex: '0', 'aria-label': FB.plural(ids.length, 'like') + (names.length ? ': ' + names.join(', ') : '') },
      h('span', { class: 'icon-like', 'aria-hidden': 'true' }), ids.length,
      names.length ? h('span', { class: 'likers', role: 'tooltip' }, h('strong', null, 'Liked by'), names.map((n) => h('span', null, n))) : null);
  };

  // 1,234 -> 1.2K; zero is shown as nothing.
  const fmtCount = (n) => {
    if (!n) return '';
    if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1e4) return Math.round(n / 1e3) + 'K';
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return String(n);
  };

  // A post counts as viewed after it has been on screen for a second.
  const dwell = new WeakMap();
  const viewObserver = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    for (const e of entries) {
      const timer = dwell.get(e.target);
      if (e.isIntersecting) {
        if (!timer) {
          dwell.set(e.target, setTimeout(() => {
            dwell.delete(e.target);
            viewObserver.unobserve(e.target);
            e.target.dispatchEvent(new CustomEvent('fb:view'));
          }, 1000));
        }
      } else if (timer) {
        clearTimeout(timer);
        dwell.delete(e.target);
      }
    }
  }) : null;

  async function guarded(button, fn) {
    if (button) button.disabled = true;
    try {
      return await fn();
    } catch (err) {
      ui.flash(err.message || 'Something went wrong.', 'error');
    } finally {
      if (button) button.disabled = false;
    }
  }

  /* ---------- composer ---------- */
  ui.composer = function ({ onPosted } = {}) {
    const me = api.ctx.me;
    const id = FB.nextId('composer');
    const body = h('textarea', { id: id + '-body', name: 'body', rows: 3, required: true, placeholder: 'What\u2019s on your mind, ' + me.display_name.split(' ')[0] + '?' });
    ui.mentionable(body);
    const tags = h('input', { id: id + '-tags', name: 'tags', type: 'text', placeholder: 'tags, comma separated' });
    const cat = h(
      'select',
      { id: id + '-cat', name: 'category_id' },
      h('option', { value: '' }, 'No category'),
      [...api.ctx.categories.values()].sort((a, b) => a.name.localeCompare(b.name)).map((c) => h('option', { value: c.id }, c.name))
    );
    const submit = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Share');

    // Post-type tabs; each type swaps in its own fields under the text box.
    let kind = 'status';
    let fields = null;
    const slot = h('div', { class: 'kind-slot' });
    const tabs = h('div', { class: 'kind-tabs', role: 'group', 'aria-label': 'Post type' },
      FB.media.KINDS.map(([k, label]) => h('button', { type: 'button', class: 'kind-tab', dataset: { kind: k }, 'aria-pressed': String(k === 'status') }, label)));
    const setKind = (k) => {
      kind = k;
      fields = ui.kindFields(k, {}, { excludeId: me.id });
      slot.replaceChildren(fields.el);
      tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === k)));
      body.required = k === 'status';
      body.placeholder = k === 'status' ? 'What\u2019s on your mind, ' + me.display_name.split(' ')[0] + '?' : 'Say something about it (optional)';
    };
    tabs.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-kind]');
      if (b) setKind(b.dataset.kind);
    });

    // Optional: give the post an earlier date. Off by default, so it is dated when it is shared.
    const backOn = h('input', { type: 'checkbox', id: id + '-back' });
    const backAt = h('input', { type: 'datetime-local', id: id + '-backat', 'aria-label': 'Date and time of the post', hidden: true });
    backOn.addEventListener('change', () => {
      backAt.hidden = !backOn.checked;
      if (backOn.checked) {
        backAt.max = FB.toInputDate(new Date().toISOString());
        if (!backAt.value) backAt.value = backAt.max;
        backAt.focus();
      } else {
        backAt.value = '';
      }
    });
    const backdate = h('div', { class: 'backdate' },
      h('label', { for: id + '-back' }, backOn, ' Backdate this post'),
      backAt,
      h('span', { class: 'meta' }, 'Otherwise it is dated when you share it.'));

    const form = h(
      'form',
      { class: 'composer', 'aria-label': 'Share something' },
      h('div', { class: 'composer-head' }, h('span', null, 'Posting as '), ui.profileLink(me)),
      tabs,
      h('label', { class: 'visually-hidden', for: id + '-body' }, 'Post'),
      body,
      slot,
      h(
        'div',
        { class: 'composer-row' },
        h('div', { class: 'composer-fields' },
          h('label', { class: 'visually-hidden', for: id + '-tags' }, 'Tags'), tags,
          h('label', { class: 'visually-hidden', for: id + '-cat' }, 'Category'), cat),
        submit
      ),
      backdate,
      h(
        'details',
        { class: 'markup-help' },
        h('summary', null, 'Formatting help'),
        h('p', null, h('code', null, '**bold**'), ' ', h('code', null, '*italic*'), ' ', h('code', null, '`code`'), ' ', h('code', null, '> quote'), ' ', h('code', null, '- list'), ' ', h('code', null, '#tag'), ' ', h('code', null, '@handle'))
      )
    );

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (kind === 'status' && !body.value.trim()) return body.focus();
      let created_at; // empty: the post is dated when it is shared
      if (backOn.checked) {
        const when = new Date(backAt.value);
        if (!backAt.value || isNaN(when)) {
          ui.flash('Pick the date and time for the backdated post.', 'error');
          return backAt.focus();
        }
        if (when > new Date()) {
          ui.flash('A backdated post must be dated in the past.', 'error');
          return backAt.focus();
        }
        created_at = when.toISOString();
      }
      guarded(submit, async () => {
        const post = await api.createPost({ kind, media: fields.read(), body: body.value, tags: tags.value, category_id: cat.value, created_at });
        form.reset();
        backAt.hidden = true;
        setKind('status');
        ui.flash(created_at ? 'Your post was shared with the date ' + FB.fullDate(created_at).replace(/ at .*/, '') + '.' : 'Your post was shared.');
        if (onPosted) onPosted(post, { backdated: !!created_at });
        sideRefresh();
      });
    });
    setKind('status');
    return form;
  };

  /* ---------- comment form ---------- */
  function commentForm({ post, parentId, prefill, onDone, compact }) {
    const me = api.ctx.me;
    const id = FB.nextId('cf');
    const ta = h('textarea', { id, rows: 1, placeholder: parentId ? 'Write a reply\u2026' : 'Write a comment\u2026' });
    if (prefill) ta.value = prefill;
    ui.mentionable(ta);
    const btn = h('button', { type: 'submit', class: 'btn btn-small' }, parentId ? 'Reply' : 'Comment');
    // A comment can also be (or include) a GIF, added by pasting a direct link to it.
    const gif = h('input', { type: 'text', class: 'gif-input', placeholder: 'Paste a GIF link (https://\u2026 .gif)', 'aria-label': 'GIF link', autocomplete: 'off', hidden: true });
    const gifAlt = h('input', { type: 'text', class: 'gif-input', placeholder: 'Describe the GIF (required)', 'aria-label': 'GIF description (alt text)', 'aria-required': 'true', maxlength: 200, autocomplete: 'off', hidden: true });
    const gifBtn = h('button', { type: 'button', class: 'btn btn-small', 'aria-expanded': 'false' }, 'GIF');
    gifBtn.addEventListener('click', () => {
      gif.hidden = !gif.hidden;
      gifAlt.hidden = gif.hidden;
      gifBtn.setAttribute('aria-expanded', String(!gif.hidden));
      if (gif.hidden) gif.value = gifAlt.value = '';
      else gif.focus();
    });
    // A photo is uploaded from the device (resized); a GIF file is also fine here.
    const fileIn = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true, 'aria-label': 'Photo' });
    const thumb = h('div', { class: 'comment-photo-preview', hidden: true });
    let photo = '';
    const source = h('input', { type: 'text', class: 'gif-input', placeholder: 'Photo source (optional): https://\u2026', 'aria-label': 'Photo source', autocomplete: 'off' });
    const clearPhoto = () => { photo = ''; fileIn.value = ''; source.value = ''; thumb.hidden = true; thumb.replaceChildren(); };
    const photoBtn = h('button', { type: 'button', class: 'btn btn-small' }, 'Photo');
    photoBtn.addEventListener('click', () => fileIn.click());
    fileIn.addEventListener('change', async () => {
      const file = fileIn.files && fileIn.files[0];
      if (!file) return;
      try {
        photo = await ui.fitImage(file, 800);
        const remove = h('button', { type: 'button', class: 'linkbtn' }, 'Remove photo');
        remove.addEventListener('click', clearPhoto);
        thumb.replaceChildren(h('img', { src: photo, alt: 'Photo to attach' }), source, remove);
        thumb.hidden = false;
      } catch (err) {
        clearPhoto();
        ui.flash(err.message, 'error');
      }
    });
    const form = h(
      'form',
      { class: 'comment-form' + (compact ? ' comment-form-reply' : '') },
      ui.avatar(me, 'xs'),
      h('div', { class: 'comment-input' }, h('label', { class: 'visually-hidden', for: id }, parentId ? 'Reply' : 'Comment'), ta, gif, gifAlt, thumb, fileIn, h('div', { class: 'comment-actions' }, btn, photoBtn, gifBtn))
    );
    const send = () => {
      if (!ta.value.trim() && !gif.value.trim() && !photo) return ta.focus();
      if (gif.value.trim() && !gifAlt.value.trim()) {
        ui.flash('Describe the GIF in the alt text field.', 'error');
        return gifAlt.focus();
      }
      guarded(btn, async () => {
        await api.addComment({ post_id: post.id, parent_id: parentId, body: ta.value, gif_url: gif.value, gif_alt: gifAlt.value, image_url: photo, image_source: source.value });
        await onDone();
      });
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      send();
    });
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        send();
      }
    });
    return form;
  }

  /* ---------- comment editor (the profile that wrote the comment) ---------- */
  function commentEditor({ post, comment: c, onCancel, onSaved }) {
    const id = FB.nextId('ce');
    const ta = h('textarea', { id, rows: 2, 'aria-label': 'Edit comment' });
    ta.value = c.body || '';
    ui.mentionable(ta);
    const gif = h('input', { type: 'text', class: 'gif-input', placeholder: 'GIF link (https://\u2026 .gif), optional', 'aria-label': 'GIF link', autocomplete: 'off', value: c.gif_url && !c.gif_url.startsWith('data:') ? c.gif_url : '' });
    const gifAlt = h('input', { type: 'text', class: 'gif-input', placeholder: 'Describe the GIF (required with a GIF)', 'aria-label': 'GIF description (alt text)', maxlength: 200, autocomplete: 'off', value: c.gif_alt || '' });
    // A GIF that was uploaded or built in (a data URL) is kept as it is; only its description can change.
    const keepGif = c.gif_url && c.gif_url.startsWith('data:') ? c.gif_url : '';
    let photo = c.image_url || '';
    const source = h('input', { type: 'text', class: 'gif-input', placeholder: 'Photo source (optional): https://\u2026', 'aria-label': 'Photo source', autocomplete: 'off', value: c.image_source || '' });
    const thumb = h('div', { class: 'comment-photo-preview' });
    const paintPhoto = () => {
      if (!photo) return thumb.replaceChildren();
      const remove = h('button', { type: 'button', class: 'linkbtn' }, 'Remove photo');
      remove.addEventListener('click', () => { photo = ''; source.value = ''; paintPhoto(); });
      thumb.replaceChildren(h('img', { src: FB.media.imageUrl(photo) || '', alt: 'Photo in this comment' }), source, remove);
    };
    paintPhoto();
    const save = h('button', { type: 'submit', class: 'btn btn-small btn-primary' }, 'Save');
    const cancel = h('button', { type: 'button', class: 'btn btn-small' }, 'Cancel');
    cancel.addEventListener('click', onCancel);
    const form = h('form', { class: 'comment-body comment-edit' },
      h('label', { class: 'visually-hidden', for: id }, 'Edit comment'), ta,
      keepGif ? null : gif, gifAlt, thumb,
      h('div', { class: 'comment-actions' }, save, cancel));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const hasGif = keepGif || gif.value.trim();
      if (hasGif && !gifAlt.value.trim()) {
        ui.flash('Describe the GIF in the alt text field.', 'error');
        return gifAlt.focus();
      }
      guarded(save, async () => {
        await api.updateComment({ id: c.id, post_id: post.id, body: ta.value, gif_url: keepGif || gif.value, gif_alt: gifAlt.value, image_url: photo, image_source: source.value });
        ui.flash('Comment updated.');
        await onSaved();
      });
    });
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') onCancel();
    });
    return form;
  }

  /* ---------- post card ---------- */
  function postCard(post, opts = {}) {
    const me = api.ctx.me;
    const state = opts.state || { expanded: true };
    const card = h('article', { class: 'post', id: 'post-' + post.id });
    const notify = opts.onChange || sideRefresh;

    const rerender = () => card.replaceWith(postCard(post, { ...opts, state }));
    const refresh = async () => {
      const fresh = await api.getPost(post.id);
      if (!fresh) return card.remove();
      card.replaceWith(postCard(fresh, { ...opts, state }));
      notify();
    };

    const topLevel = post.comments.filter((c) => !c.parent_id).sort(FB.byDateAsc);
    const repliesOf = (id) => post.comments.filter((c) => c.parent_id === id).sort(FB.byDateAsc);
    const rootOf = (c) => (c.parent_id ? post.comments.find((x) => x.id === c.parent_id) || c : c);

    /* actions */
    const canAct = FB.auth.isAdmin(); // guests are read-only
    const liked = post.likes.includes(me.id);
    const likeBtn = h('button', { type: 'button', class: 'linkbtn', 'aria-pressed': String(liked) }, liked ? 'Unlike' : 'Like');
    likeBtn.addEventListener('click', () => guarded(likeBtn, async () => { await api.toggleLike('post', post.id, post.id); await refresh(); }));

    const commentBtn = h('button', { type: 'button', class: 'linkbtn' }, 'Comment');
    commentBtn.addEventListener('click', () => {
      const ta = card.querySelector('.comments > .comment-form textarea');
      if (ta) ta.focus();
    });

    const shareBtn = h('button', { type: 'button', class: 'linkbtn', title: 'Get a link to this post' }, 'Share');
    shareBtn.addEventListener('click', () => ui.sharePost(post, { onShared: (s) => paint(s) }));

    /* views (next to the post's age), hahas and shares (visitors need no account); with a zero count Haha and Share show as words */
    const viewN = h('span', { class: 'stat-n' });
    const hahaN = h('span', { class: 'stat-n' });
    const shareN = h('span', { class: 'stat-n' });
    const viewStat = h('span', { class: 'stat' }, h('span', { class: 'icon-view', 'aria-hidden': 'true' }), viewN);
    const hahaStat = h('button', { type: 'button', class: 'stat stat-btn' }, h('span', { class: 'icon-haha', 'aria-hidden': 'true' }), hahaN);
    const shareStat = h('button', { type: 'button', class: 'stat stat-btn', title: 'Share this post' }, h('span', { class: 'icon-share', 'aria-hidden': 'true' }), shareN);
    const paint = (s) => {
      viewN.textContent = fmtCount(s.views);
      hahaN.textContent = fmtCount(s.hahas) || 'Haha';
      shareN.textContent = fmtCount(s.shares) || 'Share';
      const mineHaha = api.visitorHaha(post.id);
      viewStat.title = FB.plural(s.views, 'view');
      hahaStat.title = (mineHaha ? 'Take back your Haha' : 'React with Haha') + (s.hahas ? ' (' + FB.plural(s.hahas, 'Haha') + ')' : '');
      hahaStat.setAttribute('aria-pressed', String(mineHaha));
      hahaStat.classList.toggle('on', mineHaha);
    };
    paint(api.stats(post));
    hahaStat.addEventListener('click', async () => { const s = await api.track(post, 'haha'); if (s) paint(s); });
    shareStat.addEventListener('click', () => ui.sharePost(post, { onShared: paint }));
    card.addEventListener('fb:view', async () => { const s = await api.track(post, 'view'); if (s) paint(s); });
    if (viewObserver) viewObserver.observe(card);
    const commentN = h('span', { class: 'stat-n' }, fmtCount(post.comments.length) || 'Comment');
    const commentStat = h('button', { type: 'button', class: 'stat stat-btn', title: post.comments.length ? FB.plural(post.comments.length, 'comment') : 'Comment on this post' }, h('span', { class: 'icon-comment', 'aria-hidden': 'true' }), commentN);
    commentStat.addEventListener('click', () => {
      if (!state.expanded) {
        state.expanded = true;
        return rerender();
      }
      const ta = card.querySelector('.comments > .comment-form textarea');
      if (ta) ta.focus();
    });
    const statsRow = h('p', { class: 'post-stats' }, hahaStat, commentStat, shareStat);

    const mine = post.author_id === me.id;
    const deleteBtn = mine ? h('button', { type: 'button', class: 'linkbtn' }, 'Delete') : null;
    if (deleteBtn) {
      deleteBtn.addEventListener('click', () => {
        if (!confirm('Delete this post and all of its comments?')) return;
        guarded(deleteBtn, async () => {
          await api.deletePost(post.id);
          ui.flash('Post deleted.');
          if (opts.onDeleted) opts.onDeleted(post);
          else card.remove();
          notify();
        });
      });
    }

    /* comment tree (two levels: comments and replies) */
    const commentItem = (c, isReply) => {
      const gifSrc = c.gif_url ? FB.media.gifUrl(c.gif_url) : ''; // validated again when shown
      const photoSrc = c.image_url ? FB.media.imageUrl(c.image_url) : '';
      const cLiked = c.likes.includes(me.id);
      const likeC = h('button', { type: 'button', class: 'linkbtn' }, cLiked ? 'Unlike' : 'Like');
      likeC.addEventListener('click', () => guarded(likeC, async () => { await api.toggleLike('comment', c.id, post.id); await refresh(); }));

      const replyBtn = h('button', { type: 'button', class: 'linkbtn' }, 'Reply');
      const li = h('li', { class: 'comment' + (isReply ? ' comment-reply' : ''), id: 'comment-' + c.id });
      replyBtn.addEventListener('click', () => {
        const open = li.querySelector(':scope > .comment-form');
        if (open) return open.remove();
        const root = rootOf(c);
        const form = commentForm({
          post,
          parentId: root.id,
          prefill: isReply ? '@' + c.author.handle + ' ' : '',
          compact: true,
          onDone: async () => { state.expanded = true; await refresh(); }
        });
        li.append(form);
        const ta = form.querySelector('textarea');
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      });

      const canEdit = c.author_id === me.id;
      const editC = canEdit ? h('button', { type: 'button', class: 'linkbtn' }, 'Edit') : null;
      if (editC) {
        editC.addEventListener('click', () => {
          const bodyEl = li.querySelector(':scope > .comment-body');
          const editor = commentEditor({ post, comment: c, onCancel: () => editor.replaceWith(bodyEl), onSaved: refresh });
          bodyEl.replaceWith(editor);
          editor.querySelector('textarea').focus();
        });
      }

      const canDelete = c.author_id === me.id || post.author_id === me.id;
      const delC = canDelete ? h('button', { type: 'button', class: 'linkbtn' }, 'Delete') : null;
      if (delC) {
        delC.addEventListener('click', () => {
          if (!confirm('Delete this comment?')) return;
          guarded(delC, async () => { await api.deleteComment(c.id); await refresh(); });
        });
      }

      li.append(
        ui.avatar(c.author, 'xs'),
        h(
          'div',
          { class: 'comment-body' },
          h('div', { class: 'comment-text' }, ui.profileLink(c.author), c.body && c.body.trim() ? [' ', h('span', { class: 'comment-content' }, FB.markup.renderInline(c.body))] : null),
          photoSrc ? h('div', { class: 'comment-photo' }, h('img', { src: photoSrc, alt: 'Photo from ' + c.author.display_name, loading: 'lazy' })) : null,
          gifSrc ? h('div', { class: 'comment-gif' }, h('img', { class: gifSrc.startsWith('data:') ? 'pixel' : null, src: gifSrc, alt: c.gif_alt || 'GIF from ' + c.author.display_name, loading: 'lazy' })) : null,
          h('p', { class: 'comment-meta' },
            ui.timeEl(c.created_at),
            canAct ? [' \u00b7 ', likeC, ' \u00b7 ', replyBtn, editC ? [' \u00b7 ', editC] : null, delC ? [' \u00b7 ', delC] : null] : null,
            c.likes.length ? [' \u00b7 ', likersTip(c.likes)] : null)
        )
      );
      if (!isReply) {
        const kids = repliesOf(c.id);
        if (kids.length) li.append(h('ol', { class: 'comment-list replies' }, kids.map((k) => commentItem(k, true))));
      }
      return li;
    };

    const hidden = !state.expanded && topLevel.length > 3 ? topLevel.length - 2 : 0;
    const visible = hidden ? topLevel.slice(-2) : topLevel;
    const total = post.comments.length;
    const moreBtn = hidden ? h('button', { type: 'button', class: 'linkbtn view-all' }, `View all ${FB.plural(total, 'comment')}`) : null;
    if (moreBtn) moreBtn.addEventListener('click', () => { state.expanded = true; rerender(); });

    const likeLine = ui.likeSummary(post.likes);
    // Tags already written as #hashtags in the body are linked inline; list only the rest.
    const inBody = FB.tags.extract(post.body);
    const extraTags = post.tags.filter((t) => !inBody.includes(t));
    const commentsSection = h(
      'section',
      { class: 'comments', 'aria-label': 'Comments' },
      likeLine,
      statsRow,
      moreBtn,
      visible.length ? h('ol', { class: 'comment-list' }, visible.map((c) => commentItem(c, false))) : null,
      canAct ? commentForm({ post, parentId: null, onDone: async () => { state.expanded = true; await refresh(); } }) : null
    );

    card.append(
      ui.avatar(post.author, 'md'),
      h(
        'div',
        { class: 'post-main' },
        h('header', { class: 'post-header' },
          h('h3', { class: 'post-author' }, ui.profileLink(post.author), h('span', { class: 'post-action' }, ui.postAction(post))),
          h('p', { class: 'meta' },
            h('a', { href: '#/post/' + post.id }, ui.timeEl(post.created_at)),
            ' \u00b7 ', viewStat,
            (post.categories || []).map((c) => [' \u00b7 ', h('a', { href: '#/category/' + c.slug }, c.name)]))),
        post.title ? h('h4', { class: 'post-title' }, post.title) : null,
        post.body && post.body.trim() ? h('div', { class: 'post-content markup' }, FB.markup.render(post.body)) : null,
        ui.postMedia(post),
        extraTags.length ? h('ul', { class: 'tags', 'aria-label': 'Tags' }, extraTags.map((t) => h('li', null, h('a', { href: '#/tag/' + encodeURIComponent(t) }, '#' + t)))) : null,
        h('ul', { class: 'actions' },
          canAct ? [h('li', null, likeBtn), h('li', null, commentBtn)] : null,
          h('li', null, shareBtn),
          canAct ? h('li', null, h('a', { class: 'linkbtn', href: '#/admin/posts/' + post.id, title: 'Edit this post, or edit it as another profile', onclick: () => { FB.editReturn = location.hash; } }, 'Edit')) : null,
          deleteBtn ? h('li', null, deleteBtn) : null),
        commentsSection
      )
    );
    return card;
  }
  ui.postCard = postCard;

  /* ---------- timeline with "Older Posts" paging ----------
   * The next page loads by itself as the end of the list scrolls into view (with a "Loading" line); the button stays
   * as a fallback and takes over if loading fails. A page is FB.config.feedPageSize posts. */
  ui.timeline = function (query, { empty } = {}) {
    const size = FB.config.feedPageSize || FB.config.pageSize;
    const list = h('div', { class: 'post-list' });
    const more = h('button', { type: 'button', class: 'btn more', hidden: true }, 'Older Posts');
    const loading = h('p', { class: 'loading-more', role: 'status', hidden: true }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), ' Loading more posts\u2026');
    const sentinel = h('div', { class: 'timeline-end', 'aria-hidden': 'true' });
    const el = h('section', { class: 'timeline', 'aria-label': 'Posts' }, list, loading, more, sentinel);
    let offset = 0;
    let emptyEl = null;
    let busy = false;
    let sinceClick = 0;
    const pauseAt = FB.config.feedPauseEvery || 0;
    let auto = 'IntersectionObserver' in window;
    let observer = null;

    const card = (p, opts) => postCard(p, { onDeleted: (post) => { document.getElementById('post-' + post.id)?.remove(); checkEmpty(); } , ...opts });
    const checkEmpty = () => {
      const none = !list.querySelector('.post');
      if (none && !emptyEl) list.append((emptyEl = ui.empty(empty || 'Nothing here yet.')));
      if (!none && emptyEl) { emptyEl.remove(); emptyEl = null; }
    };

    async function load() {
      busy = true;
      more.disabled = true;
      loading.hidden = false;
      try {
        // Ask for one extra row to know whether another page exists.
        const rows = await api.listFeed({ ...query, limit: size + 1, offset });
        const posts = rows.slice(0, size);
        offset += posts.length;
        posts.forEach((p) => list.append(card(p)));
        sinceClick += posts.length;
        const paused = pauseAt > 0 && sinceClick >= pauseAt;
        more.hidden = rows.length <= size || (auto && !paused);
        more.textContent = 'Older Posts';
        if (rows.length <= size) stop();
        else if (paused && observer) observer.unobserve(sentinel);
        checkEmpty();
      } finally {
        busy = false;
        more.disabled = false;
        loading.hidden = true;
        watch();
      }
    }

    // Observing again after each page re-checks a sentinel that is still on screen (a short page).
    function watch() {
      if (!auto) return;
      if (pauseAt > 0 && sinceClick >= pauseAt) return;
      if (!observer) {
        observer = new IntersectionObserver((entries) => {
          if (!el.isConnected) return stop();
          if (entries.some((e) => e.isIntersecting) && !busy) autoLoad();
        }, { rootMargin: '400px 0px' });
      }
      observer.unobserve(sentinel);
      if (offset) observer.observe(sentinel);
    }
    function stop() {
      if (observer) observer.disconnect();
      observer = null;
      auto = false;
    }
    async function autoLoad() {
      try {
        await load();
      } catch (err) {
        stop();
        more.hidden = false; // the button takes over
        ui.flash(err.message || 'Could not load more posts.', 'error');
      }
    }
    more.addEventListener('click', () => { sinceClick = 0; guarded(more, load); });

    return {
      el,
      load,
      prepend(post) {
        list.prepend(card(post));
        offset += 1;
        checkEmpty();
      }
    };
  };
})();
