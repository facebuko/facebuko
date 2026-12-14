/* Profile view in the style of Facebook's 2011 Timeline: a big cover photo, an
 * overlapping profile picture, stat tiles, and posts arranged in two columns
 * around a central spine, with a year list on the right. */
(function () {
  'use strict';
  const FB = window.FB;
  const h = FB.h;
  const ui = FB.ui;
  const api = FB.api;

  // [stat, singular label, plural label]: a count of exactly 1 is singular, anything else (0, 2, ...) plural.
  const TILES = [['posts', 'Post', 'Posts'], ['comments', 'Comment', 'Comments'], ['likesReceived', 'Like received', 'Likes received'], ['likesGiven', 'Like given', 'Likes given'], ['pokesReceived', 'Poke received', 'Pokes received']];
  const tileLabel = ([key, one, many], stats) => (stats[key] === 1 ? one : many);
  ui.profileTiles = TILES;
  ui.tileLabel = tileLabel;
  const monthYear = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const monthKey = (iso) => {
    const d = new Date(iso);
    return d.getFullYear() + '-' + d.getMonth();
  };
  const scrollBehavior = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

  // "Friends" card: there is no friend relationship, so it is a mosaic of other people and pages:
  // the four most recently added, then four picked at random from everyone else.
  const MOSAIC_TILES = 8;
  function friendsCard(profile) {
    const others = [...api.ctx.profiles.values()].filter((p) => p.id !== profile.id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const recent = others.slice(0, MOSAIC_TILES / 2);
    const rest = others.slice(MOSAIC_TILES / 2);
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    const tiles = [...recent, ...rest.slice(0, MOSAIC_TILES / 2)].map((p) =>
      h('li', null,
        h('a', { class: 'mosaic-tile', href: '#/profile/' + p.handle, title: p.display_name },
          h('span', { class: 'mosaic-photo av-' + (p.avatar_class || 1), 'aria-hidden': 'true' }, ui.photoOf(p) ? h('img', { src: ui.photoOf(p), alt: '' }) : FB.initials(p.display_name)),
          h('span', { class: 'mosaic-name' }, p.display_name))));
    const count = others.length;
    return h('section', { class: 'tl-card friends-card', 'aria-label': 'Friends' },
      h('h2', { class: 'tl-card-title' }, count + (count === 1 ? ' friend' : ' friends')),
      tiles.length ? h('ul', { class: 'mosaic' }, tiles) : h('p', { class: 'empty' }, 'No one else is here yet.'));
  }

  async function buildTimeline(profile, isMine, refreshStats, targetId) {
    const size = FB.config.pageSize;
    const mq = window.matchMedia('(max-width: 620px)');
    const sections = []; // { key, year, el, left, right, cards }
    let offset = 0;
    let hasMore = false;
    let mounted = false;
    let applied = mq.matches; // layout mode currently on screen (phone or desktop)

    const sectionsEl = h('div', { class: 'tl-sections' });
    const emptyEl = ui.empty(profile.display_name + ' has not posted anything yet.');
    const more = h('button', { type: 'button', class: 'btn more' }, 'Older Posts');
    const endMarker = h('div', { class: 'tl-marker tl-end' }, h('span', { class: 'tl-pill' }, 'Joined Facebuko \u00b7 ' + monthYear(profile.created_at)));
    const friends = friendsCard(profile);
    // Home for the card while there are no posts (otherwise it opens the right column of the first month).
    const loneCol = h('div', { class: 'tl-col tl-col-r' });
    const lone = h('div', { class: 'tl-cols tl-lone' }, h('div', { class: 'tl-col tl-col-l' }), loneCol);
    const tl = h('div', { class: 'tl' }, h('div', { class: 'tl-marker' }, h('span', { class: 'tl-pill' }, 'Now')), lone, sectionsEl, emptyEl, more, endMarker);

    function makeSection(post) {
      const left = h('div', { class: 'tl-col tl-col-l' });
      const right = h('div', { class: 'tl-col tl-col-r' });
      const year = String(new Date(post.created_at).getFullYear());
      const el = h('section', { class: 'tl-section', dataset: { year } },
        h('div', { class: 'tl-marker' }, h('h2', { class: 'tl-pill' }, monthYear(post.created_at))),
        h('div', { class: 'tl-cols' }, left, right));
      return { key: monthKey(post.created_at), year, el, left, right, cards: [] };
    }

    // Each post goes into whichever column is currently shorter (one column on phones).
    // A section's first post takes the side opposite the previous section's last post,
    // so sparse months still alternate around the spine.
    function layout(s, prevSide) {
      s.cards = s.cards.map((c) => s.el.querySelector('#' + c.id) || c);
      s.left.replaceChildren();
      s.right.replaceChildren();
      const single = mq.matches;
      let col = null;
      // The newest month starts with the Friends card on the right (left on phones),
      // so the two columns begin at different heights.
      if (s === sections[0]) (single ? s.left : s.right).append(friends);
      s.cards.forEach((card, i) => {
        if (single) col = s.left;
        else if (i === 0) col = prevSide === 'l' ? s.right : s.left;
        else col = s.left.offsetHeight <= s.right.offsetHeight ? s.left : s.right;
        col.append(card);
      });
      return col === s.right ? 'r' : 'l';
    }

    function layoutAll() {
      applied = mq.matches;
      let side = 'r';
      for (const s of sections) side = layout(s, side);
    }

    function sync() {
      more.hidden = !hasMore;
      endMarker.hidden = hasMore;
      emptyEl.hidden = sections.length > 0 || hasMore;
      lone.hidden = sections.length > 0;
      if (!sections.length) loneCol.append(friends);
    }

    function flush() {
      if (mounted) layoutAll();
      sync();
    }

    function removed(post) {
      const id = 'post-' + post.id;
      document.getElementById(id)?.remove();
      for (const s of sections) s.cards = s.cards.filter((c) => c.id !== id);
      for (const s of sections.filter((x) => !x.cards.length)) {
        s.el.remove();
        sections.splice(sections.indexOf(s), 1);
      }
      flush();
    }

    function add(post, prepend) {
      const key = monthKey(post.created_at);
      let s = prepend ? sections[0] : sections[sections.length - 1];
      if (!s || s.key !== key) {
        s = makeSection(post);
        if (prepend) {
          sections.unshift(s);
          sectionsEl.prepend(s.el);
        } else {
          sections.push(s);
          sectionsEl.append(s.el);
        }
      }
      const card = ui.postCard(post, { onDeleted: removed, onChange: refreshStats });
      if (prepend) s.cards.unshift(card);
      else s.cards.push(card);
    }

    async function load() {
      more.disabled = true;
      try {
        // Ask for one extra row to know whether another page exists.
        const rows = await api.listFeed({ wallOf: profile.id, limit: size + 1, offset });
        const posts = rows.slice(0, size);
        offset += posts.length;
        posts.forEach((p) => add(p, false));
        hasMore = rows.length > size;
        flush();
      } finally {
        more.disabled = false;
      }
    }
    more.addEventListener('click', () => load().catch((err) => ui.flash(err.message || 'Could not load posts.', 'error')));

    // Re-layout when the phone breakpoint is crossed. Both signals are used because
    // media-query change events can be delayed in throttled or background tabs.
    function onBreakpoint() {
      if (!mounted) return;
      if (!tl.isConnected) {
        mq.removeEventListener('change', onBreakpoint);
        window.removeEventListener('resize', onBreakpoint);
        return;
      }
      if (mq.matches !== applied) layoutAll();
    }
    mq.addEventListener('change', onBreakpoint);
    window.addEventListener('resize', onBreakpoint);

    // Year list on the right: loads older posts until that year is on the page.
    const dates = await api.postDates(profile.id);
    const years = [...new Set(dates.map((d) => new Date(d).getFullYear()))].sort((a, b) => b - a);
    const jump = async (year) => {
      try {
        while (!sections.some((s) => s.year === String(year)) && hasMore) await load();
      } catch (err) {
        return ui.flash(err.message || 'Could not load posts.', 'error');
      }
      const s = sections.find((x) => x.year === String(year));
      if (s) s.el.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    };
    const yearBtn = (label, fn) => h('li', null, h('button', { type: 'button', class: 'linkbtn', onclick: fn }, label));
    const nav = h('nav', { class: 'tl-years', 'aria-label': 'Timeline years' },
      h('ul', null, yearBtn('Now', () => tl.scrollIntoView({ behavior: scrollBehavior(), block: 'start' })), years.map((y) => yearBtn(String(y), () => jump(y)))));

    const composer = isMine
      ? ui.composer({
          onPosted(post, meta) {
            if (meta && meta.backdated) return FB.app.render(); // lands in its own month on the timeline
            add(post, true);
            offset += 1;
            flush();
            refreshStats();
          }
        })
      : null;

    // A shared link points at one post: load older pages until it is on the page, scroll to it and highlight it.
    async function reveal(id) {
      const find = () => document.getElementById('post-' + id);
      try {
        while (!find() && hasMore) await load();
      } catch (err) {
        return ui.flash(err.message || 'Could not load posts.', 'error');
      }
      const el = find();
      if (!el) return ui.flash('That post is no longer available.', 'error');
      const go = () => el.scrollIntoView({ block: 'center' });
      go();
      setTimeout(go, 500); // images above it may have changed the layout
      el.classList.add('post-target');
      setTimeout(() => el.classList.remove('post-target'), 3500);
    }

    await load();

    return {
      node: h('div', { class: 'tl-layout' }, h('div', { class: 'tl-main' }, composer, tl), nav),
      afterMount() {
        mounted = true;
        layoutAll();
        if (targetId) reveal(targetId);
      }
    };
  }

  FB.views.profile = async ([handle, tab], targetId) => {
    const profile = api.ctx.byHandle.get(String(handle).toLowerCase());
    if (!profile) return FB.views.notFound('There is no profile with that handle.');
    const isMine = FB.auth.isAdmin() && profile.id === api.ctx.me.id;
    const base = '#/profile/' + profile.handle;
    const activityTab = tab === 'activity';
    const stats = await api.profileStats(profile.id);

    const tiles = h('ul', { class: 'tl-tiles' }, TILES.map((t) => h('li', { class: 'tl-tile' }, h('strong', { dataset: { stat: t[0] } }, stats[t[0]]), h('span', { dataset: { label: t[0] } }, tileLabel(t, stats)))));
    const refreshStats = async () => {
      try {
        const s = await api.profileStats(profile.id);
        for (const t of TILES) {
          const el = tiles.querySelector('[data-stat="' + t[0] + '"]');
          if (el) el.textContent = s[t[0]];
          const label = tiles.querySelector('[data-label="' + t[0] + '"]');
          if (label) label.textContent = tileLabel(t, s);
        }
      } catch (err) {
        console.error(err);
      }
    };

    const shareBtn = h('button', { type: 'button', class: 'btn btn-share', title: 'Share ' + profile.display_name }, h('span', { class: 'icon-share', 'aria-hidden': 'true' }), 'Share');
    shareBtn.addEventListener('click', () => ui.shareProfile(profile));
    const pokeBtn = h('button', { type: 'button', class: 'btn btn-poke' }, h('span', { class: 'icon-poke', 'aria-hidden': 'true' }), 'Poke');
    const paintPoke = () => {
      const done = api.pokedToday(profile.id);
      pokeBtn.disabled = done;
      pokeBtn.title = done ? 'You already poked ' + profile.display_name + ' today' : 'Poke ' + profile.display_name;
    };
    paintPoke();
    pokeBtn.addEventListener('click', async () => {
      pokeBtn.disabled = true;
      try {
        const total = await api.poke(profile.id);
        if (total !== null) {
          ui.flash('You poked ' + profile.display_name + '.');
          refreshStats();
        }
      } catch (err) {
        console.error(err);
        ui.flash('Could not poke right now.', 'error');
      }
      paintPoke();
    });

    const header = h('header', { class: 'tl-header' },
      h('div', { class: 'tl-cover cover-' + (profile.cover_class || 1) },
        ui.coverOf(profile) ? h('img', { class: 'tl-cover-img', src: ui.coverOf(profile), alt: '' }) : null,
        h('div', { class: 'tl-cover-bar' },
          h('div', { class: 'tl-title' },
            h('h1', null, profile.display_name),
            h('p', { class: 'handle' }, '@' + profile.handle)),
          h('nav', { class: 'tl-tabs', 'aria-label': 'Profile sections' },
            h('a', { class: 'btn', href: base, 'aria-current': activityTab ? null : 'page' }, 'Timeline'),
            h('a', { class: 'btn', href: base + '/activity', 'aria-current': activityTab ? 'page' : null }, 'Activity'),
                        pokeBtn,
            shareBtn,
            FB.auth.isAdmin() ? h('a', { class: 'btn', href: '#/admin/profiles/' + profile.id }, 'Edit Profile') : null))),
      h('div', { class: 'tl-info' }, ui.avatar(profile, 'xl'), tiles),
      h('div', { class: 'tl-about' },
        profile.tagline ? h('p', { class: 'tagline' }, profile.tagline) : null,
        profile.bio ? h('p', { class: 'bio' }, profile.bio) : null,
        h('ul', { class: 'tl-facts' },
          h('li', null, FB.KINDS[profile.kind]),
          profile.location ? h('li', null, 'Lives in ', profile.location) : null,
          profile.website ? h('li', null, h('a', { href: profile.website, target: '_blank', rel: 'noopener noreferrer nofollow' }, profile.website.replace(/^https?:\/\//, ''))) : null,
          h('li', null, 'Joined ', monthYear(profile.created_at)),
          (api.ctx.groupsOf.get(profile.id) || []).length
            ? h('li', null, 'Member of ', (api.ctx.groupsOf.get(profile.id) || []).map((id) => api.ctx.groups.get(id)).filter(Boolean).map((g, i) => [i ? ', ' : '', h('a', { href: '#/group/' + g.slug }, g.name)]))
            : null)));

    if (activityTab) {
      const acts = await api.profileActivities(profile.id, 30);
      const feed = ui.activityFeed({ load: (n) => api.profileActivities(profile.id, n), limit: 30, step: 30, viewerId: profile.id });
      feed.paint(acts);
      const body = h('div', { class: 'tl-activity-row' },
        h('section', { class: 'box tl-activity' }, h('h2', { class: 'box-title' }, 'Recent Activity'), feed.el),
        h('aside', { class: 'tl-activity-side', 'aria-label': 'Disclaimer and notes' }, ...FB.sidebar.notes()));
      return { title: profile.display_name, node: h('div', { class: 'view tl-page' }, header, body) };
    }

    const timeline = await buildTimeline(profile, isMine, refreshStats, targetId);
    return { title: profile.display_name, node: h('div', { class: 'view tl-page' }, header, timeline.node), afterMount: timeline.afterMount, targeted: !!targetId };
  };
})();
