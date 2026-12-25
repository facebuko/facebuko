/* Rendering for post media: gallery + lightbox, video embeds, the music card,
 * check-ins and "added a friend". All input goes through FB.media.clean() first. */
(function () {
  'use strict';
  const FB = window.FB;
  const h = FB.h;
  const ui = (FB.ui = FB.ui || {});

  /* ---------------- lightbox ---------------- */
  let dlg, img, caption, prevBtn, nextBtn;
  let items = [];
  let label = '';
  let idx = 0;
  let opener = null;

  function refreshCaption() {
    const original = dlg.classList.contains('original');
    const size = original && img.naturalWidth ? ' \u00b7 ' + img.naturalWidth + '\u00d7' + img.naturalHeight + ' px, original size' : '';
    caption.textContent = label + (items.length > 1 ? ' \u00b7 ' + (idx + 1) + ' of ' + items.length : '') + size;
  }

  function show(i) {
    idx = (i + items.length) % items.length;
    img.src = items[idx].url;
    img.alt = items[idx].alt || label + ' photo ' + (idx + 1);
    refreshCaption();
    prevBtn.hidden = nextBtn.hidden = items.length < 2;
  }

  function buildLightbox() {
    const close = h('button', { type: 'button', class: 'lb-close', 'aria-label': 'Close photo viewer' }, '\u00d7');
    prevBtn = h('button', { type: 'button', class: 'lb-nav lb-prev', 'aria-label': 'Previous photo' }, '\u2039');
    nextBtn = h('button', { type: 'button', class: 'lb-nav lb-next', 'aria-label': 'Next photo' }, '\u203a');
    img = h('img', { class: 'lb-img', alt: '', title: 'Click to switch between fit and original size' });
    caption = h('figcaption', { class: 'lb-caption' });
    dlg = h('dialog', { class: 'lightbox', 'aria-label': 'Photo viewer' }, close, prevBtn, nextBtn, h('figure', { class: 'lb-figure' }, img, caption));

    close.addEventListener('click', () => dlg.close());
    prevBtn.addEventListener('click', () => show(idx - 1));
    nextBtn.addEventListener('click', () => show(idx + 1));
    // Click the photo to switch between "fit to screen" and "original size".
    img.addEventListener('click', () => {
      dlg.classList.toggle('original');
      refreshCaption();
    });
    img.addEventListener('load', refreshCaption);
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg || e.target.classList.contains('lb-figure')) dlg.close();
    });
    dlg.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') return dlg.close();
      if (items.length < 2) return;
      if (e.key === 'ArrowLeft') show(idx - 1);
      if (e.key === 'ArrowRight') show(idx + 1);
    });
    dlg.addEventListener('close', () => {
      img.removeAttribute('src');
      if (opener && opener.isConnected) opener.focus();
    });
    let startX = null;
    dlg.addEventListener('pointerdown', (e) => { startX = e.clientX; });
    dlg.addEventListener('pointerup', (e) => {
      // Swiping changes photo only in fit mode; at original size the same gesture scrolls the image.
      if (startX !== null && items.length > 1 && !dlg.classList.contains('original') && Math.abs(e.clientX - startX) > 50) show(idx + (e.clientX < startX ? 1 : -1));
      startX = null;
    });
    document.body.append(dlg);
  }

  ui.lightbox = {
    // original: start at the image's natural size (scrolls if larger than the screen).
    open(images, index, who, trigger, original) {
      if (!dlg) buildLightbox();
      if (!dlg.showModal) return window.open(images[index].url, '_blank', 'noopener,noreferrer');
      items = images;
      label = who || 'Photos';
      opener = trigger || null;
      dlg.classList.toggle('original', !!original);
      show(index);
      if (!dlg.open) dlg.showModal();
    }
  };

  /* ---------------- gallery ---------------- */
  // 1 photo: full width. 2: two squares. 3: wide photo + 2 squares ("side" layout: tall portrait
  // on the left + 2 squares on the right). 4 or more: "hero" = wide photo + 3 squares, "grid" = 2x2
  // squares, or "side" (portrait + 2 squares); the last square shows how many more photos there are.
  ui.gallery = function (images, { layout, label: who } = {}) {
    const n = images.length;
    const duo = layout === 'duo' && n >= 2;
    const side = layout === 'side' && n >= 3;
    const cls = n === 1 ? 'g-1' : duo ? 'g-duo' : n === 2 ? 'g-2' : side ? 'g-side' : n === 3 ? 'g-3' : layout === 'grid' ? 'g-grid' : 'g-hero';
    const shown = duo ? 2 : side ? 3 : Math.min(n, 4);
    const extra = n - shown;
    const tiles = images.slice(0, shown).map((im, i) => {
      const photo = h('img', { src: im.url, alt: im.alt || `Photo ${i + 1} of ${n}`, loading: 'lazy', decoding: 'async' });
      const tile = h('button', { type: 'button', class: 'tile', 'aria-label': extra && i === shown - 1 ? `Open gallery, ${extra} more photos` : `Open photo ${i + 1} of ${n}` }, photo);
      if (extra && i === shown - 1) tile.append(h('span', { class: 'tile-more', 'aria-hidden': 'true' }, '+' + extra));
      photo.addEventListener('error', () => tile.classList.add('broken'));
      tile.addEventListener('click', () => ui.lightbox.open(images, i, who, tile));
      return tile;
    });
    return h('div', { class: 'gallery ' + cls }, tiles);
  };

  /* ---------------- carousel: a strip of photos you scroll sideways ---------------- */
  // Every slide is cropped to one frame shape (square, portrait or landscape) as a thumbnail.
  // Double-click a slide (or use its expand button) to open the lightbox at the original size.
  ui.carousel = function (m, who) {
    const n = m.images.length;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const track = h('div', { class: 'carousel-track', tabindex: '0', 'aria-label': n + ' photos, scroll sideways' });
    const slides = m.images.map((im, i) => {
      const photo = h('img', { src: im.url, alt: im.alt || `Photo ${i + 1} of ${n}`, loading: 'lazy', decoding: 'async', draggable: 'false' });
      const expand = h('button', { type: 'button', class: 'slide-open', 'aria-label': `View photo ${i + 1} of ${n} at original size`, title: 'View at original size' }, '\u2922');
      const slide = h('figure', { class: 'slide' }, photo, expand);
      const openOriginal = () => ui.lightbox.open(m.images, i, who, expand, true);
      slide.addEventListener('dblclick', openOriginal);
      expand.addEventListener('click', openOriginal);
      photo.addEventListener('error', () => slide.classList.add('broken'));
      return slide;
    });
    track.append(...slides);

    const prev = h('button', { type: 'button', class: 'carousel-nav carousel-prev', 'aria-label': 'Previous photo' }, '\u2039');
    const next = h('button', { type: 'button', class: 'carousel-nav carousel-next', 'aria-label': 'Next photo' }, '\u203a');
    const count = h('span', { class: 'carousel-count', 'aria-live': 'polite' });
    const step = () => slides[0].getBoundingClientRect().width + (parseFloat(getComputedStyle(track).columnGap) || 0);
    const sync = () => {
      count.textContent = Math.min(n, Math.round(track.scrollLeft / step()) + 1) + ' / ' + n;
      prev.hidden = track.scrollLeft <= 1;
      next.hidden = track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;
    };
    const go = (dir) => track.scrollBy({ left: dir * step(), behavior: reduced ? 'auto' : 'smooth' });
    prev.addEventListener('click', () => go(-1));
    next.addEventListener('click', () => go(1));
    track.addEventListener('scroll', () => requestAnimationFrame(sync), { passive: true });
    window.addEventListener('resize', () => track.isConnected && sync());
    requestAnimationFrame(sync);

    return h('div', { class: 'carousel carousel-' + m.shape, role: 'region', 'aria-roledescription': 'carousel', 'aria-label': who + '\u2019s photos' }, track, prev, next, count);
  };

  /* ---------------- video playback ---------------- */
  // The third-party player loads only after a click: faster feed and no tracking until then.
  ui.video = function (m) {
    const name = FB.media.providerName(m.provider) || 'Uploaded';
    if (m.file) {
      // A native player for an uploaded or linked clip, autoplaying muted when first in view.
      const vid = h('video', { class: 'video-file video-file-' + m.orientation, src: m.file, controls: true, muted: true, playsinline: true, preload: 'metadata', 'aria-label': name + ' video' });
      vid.muted = true;
      if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver((entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          io.disconnect();
          vid.play().catch(() => {});
        }, { threshold: 0.6 });
        io.observe(vid);
      }
      return h('div', { class: 'video-wrap' }, vid,
        m.provider ? h('p', { class: 'video-link meta' }, h('a', { href: FB.media.watchUrl(m), target: '_blank', rel: 'noopener noreferrer nofollow' }, 'Open on ' + name)) : null);
    }
    const play = h('button', { type: 'button', class: 'video-facade', 'aria-label': 'Play ' + name + ' video' },
      h('span', { class: 'play-icon', 'aria-hidden': 'true' }),
      h('span', { class: 'video-provider' }, name),
      h('span', { class: 'video-hint' }, 'Click to load the video'));
    const frame = h('div', { class: `video video-${m.orientation} video-${m.provider}` }, play);
    const toggle = h('button', { type: 'button', class: 'video-toggle', hidden: true }, 'Stop');
    let player = null;
    const start = () => {
      player = h('iframe', {
        src: FB.media.embedSrc(m, true),
        title: name + ' video',
        allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
        allowfullscreen: true,
        referrerpolicy: 'strict-origin-when-cross-origin',
        sandbox: 'allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox'
      });
      frame.replaceChildren(player);
      toggle.hidden = false;
      toggle.textContent = 'Stop';
    };
    // The embed has no play/stop controls for the page, so Stop removes the player and Replay loads it again.
    const stop = () => {
      player = null;
      frame.replaceChildren(play);
      toggle.textContent = 'Replay';
    };
    play.addEventListener('click', () => { start(); player.focus(); });
    toggle.addEventListener('click', () => (player ? stop() : start()));
    // Plays by itself once, when the video first scrolls into view (the first posts are above the fold).
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        if (!player && frame.isConnected) start();
      }, { threshold: 0.6 });
      io.observe(frame);
    }
    return h('div', { class: 'video-wrap' }, frame,
      h('p', { class: 'video-link meta' }, h('a', { href: FB.media.watchUrl(m), target: '_blank', rel: 'noopener noreferrer nofollow' }, 'Open on ' + name), toggle));
  };

  /* ---------------- music (2011 attachment: art with play icon, text beside it) ---------------- */
  const audios = new Map(); // post id -> Audio, so a re-rendered card keeps playing state
  ui.stopAudio = () => {
    audios.forEach((a) => a.pause());
    audios.clear();
  };
  const clock = (s) => (isFinite(s) ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '-:--');

  ui.music = function (m, key) {
    const play = h('button', { type: 'button', class: 'music-play', 'aria-pressed': 'false', 'aria-label': 'Play ' + m.title }, h('span', { class: 'music-icon', 'aria-hidden': 'true' }));
    const art = h('div', { class: 'music-art' + (m.cover ? '' : ' no-cover') },
      m.cover ? h('img', { src: m.cover, alt: '', loading: 'lazy' }) : h('span', { class: 'music-note', 'aria-hidden': 'true' }, '\u266a'),
      play);
    const bar = h('progress', { class: 'music-bar', max: 100, value: 0, 'aria-label': 'Playback position' });
    const time = h('span', { class: 'music-time' });
    const card = h('div', { class: 'music' }, art,
      h('div', { class: 'music-info' },
        h('p', { class: 'music-title' }, m.title),
        m.artist ? h('p', { class: 'music-artist' }, 'by ', m.artist) : null,
        m.album ? h('p', { class: 'music-album' }, m.album) : null,
        m.audio_url ? h('div', { class: 'music-progress' }, bar, time) : null,
        m.link ? h('p', { class: 'music-link' }, h('a', { href: m.link, target: '_blank', rel: 'noopener noreferrer nofollow' }, 'Listen to the full song')) : null));

    const sync = () => {
      const a = audios.get(key);
      const playing = !!a && !a.paused && !a.ended;
      card.classList.toggle('is-playing', playing);
      play.setAttribute('aria-pressed', String(playing));
      play.setAttribute('aria-label', (playing ? 'Pause ' : 'Play ') + m.title);
      bar.value = a && a.duration ? (a.currentTime / a.duration) * 100 : 0;
      time.textContent = a ? clock(a.currentTime) + ' / ' + clock(a.duration) : '';
    };
    const bind = (a) => {
      a.onplay = a.onpause = a.onended = a.ontimeupdate = a.onloadedmetadata = sync;
      a.onerror = () => {
        ui.flash('Could not play that audio.', 'error');
        sync();
      };
    };

    play.addEventListener('click', () => {
      if (!m.audio_url) return m.link ? window.open(m.link, '_blank', 'noopener,noreferrer') : undefined;
      let a = audios.get(key);
      if (!a) {
        a = new Audio();
        a.preload = 'none';
        a.src = m.audio_url;
        audios.set(key, a);
        bind(a);
      }
      if (a.paused) {
        audios.forEach((other) => other !== a && other.pause());
        a.play().catch(() => ui.flash('Could not play that audio.', 'error'));
      } else {
        a.pause();
      }
    });

    const existing = audios.get(key);
    if (existing) bind(existing);
    sync();
    return card;
  };

  /* ---------------- check-in and friend ---------------- */
  ui.checkin = (m) =>
    h('div', { class: 'checkin' },
      h('div', { class: 'checkin-map', 'aria-hidden': 'true' }, h('span', { class: 'pin' })),
      h('div', { class: 'checkin-info' }, h('p', { class: 'checkin-place' }, m.place), m.address ? h('p', { class: 'meta' }, m.address) : null));

  ui.friendCard = (friend) =>
    friend
      ? h('div', { class: 'friend-card' },
          ui.avatar(friend, 'md'),
          h('div', null,
            h('p', { class: 'friend-name' }, ui.profileLink(friend)),
            friend.tagline ? h('p', { class: 'meta' }, friend.tagline) : null,
            friend.location ? h('p', { class: 'meta' }, friend.location) : null))
      : null;

  // Square "BREAKING NEWS" art card, in the style of Philippine news networks and pages:
  // red tag on top, bold uppercase headline, optional subhead, and a lower-third with the
  // source and an "as of" time. With a photo it becomes the background under a dark overlay.
  ui.breaking = function (m, authorName) {
    const when = new Date(m.asof);
    const time = when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const day = when.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const size = m.headline.length <= 30 ? 'l' : m.headline.length <= 60 ? 'm' : 's';
    return h('div', { class: 'breaking breaking-' + m.accent, role: 'group', 'aria-label': 'Breaking news' },
      m.image ? h('img', { class: 'breaking-photo', src: m.image, alt: '', loading: 'lazy' }) : null,
      h('p', { class: 'breaking-tag' }, 'Breaking News'),
      h('div', { class: 'breaking-body' },
        h('h4', { class: 'breaking-headline breaking-' + size }, m.headline),
        m.sub ? h('p', { class: 'breaking-sub' }, m.sub) : null),
      h('div', { class: 'breaking-foot' },
        h('span', { class: 'breaking-source' }, m.news_source
          ? h('a', Object.assign({ href: m.news_source }, /^#\//.test(m.news_source) ? {} : { target: '_blank', rel: 'noopener noreferrer nofollow' }), m.source || authorName)
          : m.source || authorName),
        h('time', { class: 'breaking-time', datetime: m.asof }, 'As of ' + time + ' \u00b7 ' + day)));
  };

  /* ---------------- milestone (a Facebook-style life event) ---------------- */
  // A banner (the photo, or a colored background by category) with a flag, then the headline,
  // the date it happened and the place. The story itself is the post's caption.
  ui.milestone = function (m) {
    const [y, mo, d] = m.when.split('-').map(Number);
    const date = new Date(y, mo - 1, d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    const label = (FB.media.MILESTONES.find((c) => c[0] === m.category) || [])[1] || 'Milestone';
    return h('figure', { class: 'milestone ms-' + m.category },
      h('div', { class: 'milestone-banner' },
        m.image ? h('img', { src: m.image, alt: '', loading: 'lazy' }) : null,
        h('span', { class: 'milestone-flag', 'aria-hidden': 'true' }),
        h('span', { class: 'milestone-tag' }, label)),
      h('figcaption', { class: 'milestone-info' },
        h('p', { class: 'milestone-title' }, m.title),
        h('p', { class: 'milestone-meta' }, h('time', { datetime: m.when }, date), m.place ? ' \u00b7 ' + m.place : '')));
  };

  /* ---------------- quote and group card ---------------- */
  // Short quote as a heading on a colored background (style 1 to 8), with optional attribution.
  ui.quote = (m) =>
    h('figure', { class: 'quote q-' + m.bg },
      h('blockquote', { class: 'quote-text' }, h('p', null, m.text)),
      m.by ? h('figcaption', { class: 'quote-by' }, '\u2014 ' + m.by) : null);

  // Mini card for a group: used by "joined" posts.
  ui.groupCard = (group) => {
    if (!group) return null;
    const count = (FB.api.ctx.membersOf.get(group.id) || []).length;
    return h('div', { class: 'friend-card group-card' },
      ui.groupAvatar(group, 'md'),
      h('div', null,
        h('p', { class: 'friend-name' }, h('a', { href: '#/group/' + group.slug }, group.name)),
        h('p', { class: 'meta' }, FB.plural(count, 'member') + (group.location ? ' \u00b7 ' + group.location : '')),
        group.tagline ? h('p', { class: 'meta' }, group.tagline) : null));
  };

  /* ---------------- shared from elsewhere ---------------- */
  // Link-style card (2011 "shared link": thumbnail, title, source, excerpt). Shared photos and
  // galleries reuse the gallery layouts and lightbox, with the credit line underneath.
  ui.share = function (m, who) {
    const open = (content, cls) => h('a', { class: cls, href: m.url, target: '_blank', rel: 'noopener noreferrer nofollow' }, content);
    const host = new URL(m.url).hostname.replace(/^www\./, '');
    const info = h('div', { class: 'share-info' },
      m.title ? h('p', { class: 'share-title' }, open(m.title)) : null,
      h('p', { class: 'share-source' }, m.source === host ? host : m.source + ' \u00b7 ' + host),
      m.excerpt ? h('p', { class: 'share-excerpt' }, m.excerpt) : null);

    if (m.what === 'photo' || m.what === 'gallery') {
      return h('div', { class: 'share share-media' }, ui.gallery(m.images, { layout: m.layout, label: who }), info);
    }
    if (m.picture) {
      return h('div', { class: 'share share-media' },
        open(h('img', { src: m.picture, alt: m.title ? 'Media shared with \u201c' + m.title + '\u201d' : 'Shared media', loading: 'lazy' }), 'share-picture'),
        info);
    }
    const thumb = m.images[0] ? open(h('img', { src: m.images[0].url, alt: '', loading: 'lazy' }), 'share-thumb') : null;
    return h('div', { class: 'share share-link' + (thumb ? '' : ' no-thumb') }, thumb, info);
  };

  /* ---------------- glue used by the post card and activity ticker ---------------- */
  // Who or which group a "wrote to" post is addressed to: { name, link } or null if it is gone.
  function writtenTo(m) {
    const ctx = FB.api.ctx;
    if (m.to_type === 'group') {
      const g = ctx.groups.get(m.to_id);
      return g ? { name: g.name, link: h('a', { href: '#/group/' + g.slug }, g.name) } : null;
    }
    const p = ctx.profiles.get(m.to_id);
    return p ? { name: p.display_name, link: ui.profileLink(p) } : null;
  }

  ui.postMedia = function (post) {
    const c = FB.media.clean(post);
    if (!c) return null;
    const m = c.media;
    switch (c.kind) {
      case 'photo':
      case 'avatar':
      case 'gallery':
        return ui.gallery(m.images, { layout: m.layout, label: post.author.display_name });
      case 'video':
        return ui.video(m);
      case 'music':
        return ui.music(m, post.id);
      case 'checkin':
        return ui.checkin(m);
      case 'activity':
        return null;
      case 'friend':
        return ui.friendCard(FB.api.ctx.profiles.get(m.friend_id));
      case 'follow':
        return ui.friendCard(FB.api.ctx.profiles.get(m.follow_id));
      case 'carousel':
        return ui.carousel(m, post.author.display_name);
      case 'breaking':
        return ui.breaking(m, post.author.display_name);
      case 'milestone':
        return ui.milestone(m);
      case 'quote':
        return ui.quote(m);
      case 'join':
        return ui.groupCard(FB.api.ctx.groups.get(m.group_id));
      case 'share':
        return ui.share(m, post.author.display_name);
      default:
        return null;
    }
  };

  // The existing profiles tagged in a photo, video, gallery or carousel (media.tagged).
  ui.taggedProfiles = (media) => ((media && media.tagged) || []).map((id) => FB.api.ctx.profiles.get(id)).filter(Boolean);

  // "Maria", "Maria and Juan", "Maria and 2 more friends": the first profile is named first.
  ui.taggedNames = function (profiles) {
    const first = ui.profileLink(profiles[0]);
    if (profiles.length === 1) return [first];
    if (profiles.length === 2) return [first, ' and ', ui.profileLink(profiles[1])];
    return [first, ' and ' + (profiles.length - 1) + ' more friends'];
  };

  // Text after the author's name in a post header ("checked in at ..."); tagged people follow as "with ...".
  ui.postAction = function (post) {
    const base = postActionBase(post);
    const c = FB.media.clean(post);
    const tagged = base && c && FB.media.TAGGABLE.includes(c.kind) ? ui.taggedProfiles(c.media) : [];
    return tagged.length ? [base, ' with ', ...ui.taggedNames(tagged)] : base;
  };

  const postActionBase = function (post) {
    const c = FB.media.clean(post);
    if (!c) return null;
    const m = c.media;
    switch (c.kind) {
      case 'photo':
        return ' added a new photo';
      case 'avatar':
        return ' has updated their profile picture';
      case 'gallery':
        return ' added ' + m.images.length + ' new photos';
      case 'video':
        return ' shared a video';
      case 'music':
        return ' shared a song';
      case 'checkin':
        return [' checked in at ', h('strong', null, m.place)];
      case 'activity':
        return [' is ' + m.action + ' ', h('strong', null, m.object)];
      case 'friend': {
        const f = FB.api.ctx.profiles.get(m.friend_id);
        return f ? [' and ', ui.profileLink(f), ' are now friends'] : ' made a new friend';
      }
      case 'follow': {
        const f = FB.api.ctx.profiles.get(m.follow_id);
        return f ? [' follows ', ui.profileLink(f)] : ' follows someone';
      }
      case 'wrote': {
        // "Maria > Juan": the triangle stands for "wrote a post to".
        const to = writtenTo(m);
        return to ? [' ', h('span', { class: 'post-arrow', 'aria-hidden': 'true' }), h('span', { class: 'visually-hidden' }, ' wrote a post to '), ' ', to.link] : ' wrote a post';
      }
      case 'carousel':
        return ' shared a carousel of ' + m.images.length + ' photos';
      case 'feeling': {
        // "Maria is 😊 feeling happy"
        const f = FB.media.feelingInfo(m.feeling);
        return [' is ', h('span', { class: 'feeling-emoji', role: 'img', 'aria-label': f.label }, f.emoji), ' feeling ' + f.label];
      }
      case 'breaking':
        return ' shared breaking news';
      case 'milestone':
        return ' reached a milestone';
      case 'quote':
        return ' shared a quote';
      case 'join': {
        const g = FB.api.ctx.groups.get(m.group_id);
        return g ? [' joined the ', h('a', { href: '#/group/' + g.slug }, g.name), ' group'] : ' joined a group';
      }
      case 'share':
        return [' shared a ' + m.what + ' from ', h('a', { href: m.url, target: '_blank', rel: 'noopener noreferrer nofollow' }, m.source)];
      default:
        return null;
    }
  };

  // Activity-ticker wording for a "posted" activity of a non-status post (null for plain statuses).
  ui.activityPhrase = function (post, postLink) {
    const c = FB.media.clean(post);
    if (!c) return null;
    if (c.kind === 'status') {
      // A plain post that tags people or pages: "Maria mentioned Juan in a post".
      const tagged = (post.mentions || []).map((id) => FB.api.ctx.profiles.get(id)).filter((p) => p && p.id !== post.author_id);
      if (!tagged.length) return null;
      const parts = ['mentioned '];
      tagged.slice(0, 2).forEach((p, i) => parts.push(i ? ' and ' : '', ui.profileLink(p)));
      if (tagged.length > 2) parts.push(' and ' + (tagged.length - 2) + ' more');
      parts.push(' in a ', postLink('post'));
      return parts;
    }
    const m = c.media;
    if (FB.media.TAGGABLE.includes(c.kind)) {
      const tagged = ui.taggedProfiles(m);
      if (tagged.length) return ['tagged ', ...ui.taggedNames(tagged), ' in a ', postLink(c.kind)];
    }
    switch (c.kind) {
      case 'wrote': {
        const to = writtenTo(m);
        return ['wrote a post to ', postLink(to ? to.name : 'someone')];
      }
      case 'carousel':
        return ['shared a ', postLink('carousel'), ' of ' + m.images.length + ' photos'];
      case 'feeling': {
        const f = FB.media.feelingInfo(m.feeling);
        return ['is feeling ', postLink(f.label), ' ' + f.emoji];
      }
      case 'breaking':
        return ['shared breaking news: ', postLink(m.headline.length > 60 ? m.headline.slice(0, 59) + '\u2026' : m.headline)];
      case 'milestone':
        return ['reached a milestone: ', postLink(m.title)];
      case 'quote':
        return ['shared a ', postLink('quote')];
      case 'join': {
        const g = FB.api.ctx.groups.get(m.group_id);
        return ['joined the ', postLink(g ? g.name : 'a'), ' group'];
      }
      case 'share':
        return ['shared a ', postLink(m.what), ' from ' + m.source];
      case 'photo':
        return ['added a ', postLink('photo')];
      case 'avatar':
        return ['has updated ', postLink('their profile picture'), '.'];
      case 'gallery':
        return ['added ', postLink(m.images.length + ' photos')];
      case 'video':
        return ['shared a ', postLink(m.provider ? FB.media.providerName(m.provider) + ' video' : 'video')];
      case 'music':
        return ['shared the song ', postLink('\u201c' + m.title + '\u201d')];
      case 'checkin':
        return ['checked in at ', postLink(m.place)];
      case 'activity':
        return ['is ', postLink(m.action + ' ' + m.object)];
      case 'friend': {
        const f = FB.api.ctx.profiles.get(m.friend_id);
        return f ? ['and ', ui.profileLink(f), ' ', postLink('are now friends')] : ['made ', postLink('a new friend')];
      }
      case 'follow': {
        const f = FB.api.ctx.profiles.get(m.follow_id);
        return f ? ['follows ', ui.profileLink(f)] : ['follows ', postLink('someone')];
      }
      default:
        return null;
    }
  };
})();
