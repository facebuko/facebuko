/* Small reusable UI pieces: avatars, links, flash messages, activity lines. */
(function () {
  'use strict';
  const FB = window.FB;
  const h = FB.h;
  const ui = (FB.ui = FB.ui || {});

  const profileHref = (p) => '#/profile/' + p.handle;

  // size: 'xs' | 'sm' | 'md' (default) | 'lg'
  // A profile's uploaded photo (data URL) replaces the initials when present.
  const photoOf = (p) => (p.photo && /^data:image\/(?:png|jpe?g|webp|gif);/i.test(p.photo) ? p.photo : '');
  const coverOf = (p) => (p.cover && /^data:image\/(?:png|jpe?g|webp|gif);/i.test(p.cover) ? p.cover : '');
  ui.photoOf = photoOf;
  ui.coverOf = coverOf;
  ui.avatar = function (profile, size) {
    const photo = photoOf(profile);
    return h(
      'a',
      { class: `avatar av-${profile.avatar_class || 1} avatar-${size || 'md'}`, href: profileHref(profile), 'aria-label': profile.display_name, title: profile.display_name },
      photo ? h('img', { src: photo, alt: '' }) : h('span', { 'aria-hidden': 'true' }, FB.initials(profile.display_name))
    );
  };

  ui.profileLink = (profile, cls) => h('a', { class: cls || 'name', href: profileHref(profile) }, profile.display_name);

  // Groups are not profiles: a square avatar with the group's initials, linking to its feed.
  ui.groupAvatar = (group, size) => {
    const photo = photoOf(group);
    return h('a', { class: `avatar av-${group.avatar_class || 1} avatar-${size || 'md'}`, href: '#/group/' + group.slug, 'aria-label': group.name, title: group.name },
      photo ? h('img', { src: photo, alt: '' }) : h('span', { 'aria-hidden': 'true' }, FB.initials(group.name)));
  };

  // Reads an image file and returns a centered square JPEG data URL of `side` pixels.
  ui.squareImage = (file, side) =>
    new Promise((resolve, reject) => {
      if (!file || !/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return reject(new Error('Choose a PNG, JPEG, WebP or GIF image.'));
      const reader = new FileReader();
      const img = new Image();
      reader.onerror = () => reject(new Error('That image could not be read.'));
      reader.onload = () => { img.src = reader.result; };
      img.onerror = () => reject(new Error('That image could not be read.'));
      img.onload = () => {
        const crop = Math.min(img.naturalWidth, img.naturalHeight);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = side;
        canvas.getContext('2d').drawImage(img, (img.naturalWidth - crop) / 2, (img.naturalHeight - crop) / 2, crop, crop, 0, 0, side, side);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      reader.readAsDataURL(file);
    });

  // Reads an image file and returns a data URL scaled to fit `max` pixels (JPEG; small GIFs are kept so they stay animated).
  ui.fitImage = (file, max) =>
    new Promise((resolve, reject) => {
      if (!file || !/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return reject(new Error('Choose a PNG, JPEG, WebP or GIF image.'));
      const reader = new FileReader();
      const img = new Image();
      reader.onerror = () => reject(new Error('That image could not be read.'));
      reader.onload = () => {
        if (file.type === 'image/gif' && file.size <= 250000) return resolve(reader.result);
        img.src = reader.result;
      };
      img.onerror = () => reject(new Error('That image could not be read.'));
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      reader.readAsDataURL(file);
    });

  // Reads an image file and returns a centered JPEG data URL cropped to w x hgt pixels (for cover photos).
  ui.coverImage = (file, w, hgt) =>
    new Promise((resolve, reject) => {
      if (!file || !/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return reject(new Error('Choose a PNG, JPEG, WebP or GIF image.'));
      const reader = new FileReader();
      const img = new Image();
      reader.onerror = () => reject(new Error('That image could not be read.'));
      reader.onload = () => { img.src = reader.result; };
      img.onerror = () => reject(new Error('That image could not be read.'));
      img.onload = () => {
        const scale = Math.max(w / img.naturalWidth, hgt / img.naturalHeight);
        const sw = w / scale;
        const sh = hgt / scale;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = hgt;
        canvas.getContext('2d').drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, w, hgt);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      reader.readAsDataURL(file);
    });

  ui.timeEl = (iso) => h('time', { datetime: iso, title: FB.fullDate(iso) }, FB.timeAgo(iso));

  ui.empty = (text) => h('p', { class: 'empty' }, text);

  ui.flash = function (message, kind) {
    const box = document.getElementById('flash');
    if (!box) return;
    const note = h('p', { class: 'flash-item flash-' + (kind || 'ok') }, message);
    box.append(note);
    setTimeout(() => note.remove(), 3800);
  };

  // "Maria, Juan and 3 others like this."
  ui.likeSummary = function (ids) {
    if (!ids.length) return null;
    const people = ids.map((id) => FB.api.ctx.profiles.get(id)).filter(Boolean);
    if (!people.length) return null;
    const shown = people.slice(0, 2);
    const rest = people.length - shown.length;
    const parts = [];
    shown.forEach((p, i) => {
      if (i) parts.push(rest === 0 && i === shown.length - 1 ? ' and ' : ', ');
      parts.push(ui.profileLink(p, 'name'));
    });
    if (rest > 0) parts.push(' and ', h('span', { class: 'others like-count', tabindex: '0', 'aria-label': 'Liked by: ' + people.slice(2).map((p) => p.display_name).join(', ') },
        FB.plural(rest, 'other'),
        h('span', { class: 'likers', role: 'tooltip' }, h('strong', null, 'Liked by'), people.slice(2).map((p) => h('span', null, p.display_name)))));
    parts.push(people.length === 1 ? ' likes this.' : ' like this.');
    return h('p', { class: 'like-summary' }, h('span', { class: 'icon-like', 'aria-hidden': 'true' }), parts);
  };

  // A post's source as a link: internal ones (profile / group / post) open in the app, others in a new tab.
  ui.citeLink = function (src) {
    const m = /^#\/(profile|group|post)\/([\w-]+)$/.exec(src);
    if (!m) {
      let host = src;
      try { host = new URL(src).hostname.replace(/^www\./, ''); } catch (e) { /* keep the raw text */ }
      return h('a', { href: src, target: '_blank', rel: 'noopener noreferrer nofollow' }, host);
    }
    const ctx = FB.api.ctx;
    let label = m[1] === 'post' ? 'another post' : m[2];
    if (m[1] === 'profile' && ctx.byHandle.get(m[2])) label = ctx.byHandle.get(m[2]).display_name;
    if (m[1] === 'group' && ctx.groupBySlug.get(m[2])) label = ctx.groupBySlug.get(m[2]).name;
    return h('a', { href: src }, label);
  };

  // An activity list that can be pushed back in time: "Show older activity" asks load(limit) for more.
  // load must return the activities with `.exhausted` set once there are no older ones.
  ui.activityFeed = function ({ load, limit, step, viewerId, cls }) {
    const list = h('ol', { class: 'activity-list' + (cls ? ' ' + cls : '') });
    const more = h('button', { type: 'button', class: 'btn btn-small activity-more' }, 'Show older activity');
    const wrap = h('div', null, list, h('p', { class: 'activity-more-row' }, more));
    const none = ui.empty('No activity yet.');
    let size = limit;
    const paint = (acts) => {
      list.replaceChildren(...acts.map((a) => ui.activityItem(a, viewerId)));
      more.hidden = !!acts.exhausted;
      wrap.hidden = false;
      if (!acts.length) wrap.replaceChildren(none);
    };
    more.addEventListener('click', async () => {
      more.disabled = true;
      more.textContent = 'Loading\u2026';
      try {
        size += step || limit;
        paint(await load(size));
      } catch (err) {
        ui.flash(err.message || 'Could not load older activity.', 'error');
        size -= step || limit;
      } finally {
        more.disabled = false;
        more.textContent = 'Show older activity';
      }
    });
    return { el: wrap, paint };
  };

  // One line of the activity ticker / profile activity tab. `viewerId` is the profile whose tab is shown:
  // for a friendship made by someone else it is named first ("Person 2 and Person 1 are now friends").
  ui.activityItem = function (a, viewerId) {
    const ctx = FB.api.ctx;
    const friendId = a.verb === 'posted' && a.post && a.post.kind === 'friend' && a.post.media ? a.post.media.friend_id : null;
    if (friendId && friendId === viewerId && ctx.profiles.has(friendId) && a.actor.id !== viewerId) {
      const me = ctx.profiles.get(friendId);
      return h('li', { class: 'activity' }, ui.avatar(me, 'xs'),
        h('div', { class: 'activity-text' },
          h('p', null, ui.profileLink(me), ' and ', ui.profileLink(a.actor), ' ', h('a', { href: '#/post/' + a.post.id }, 'are now friends')),
          h('p', { class: 'meta' }, ui.timeEl(a.created_at))));
    }
    if (a.verb === 'posted' && a.post && viewerId && a.actor.id !== viewerId && a.post.media && Array.isArray(a.post.media.tagged) && a.post.media.tagged.includes(viewerId) && ctx.profiles.has(viewerId)) {
      const c = FB.media.clean(a.post);
      const mine = ctx.profiles.get(viewerId);
      const others = c && FB.media.TAGGABLE.includes(c.kind) ? ui.taggedProfiles(c.media).filter((p) => p.id !== viewerId) : [];
      if (c && FB.media.TAGGABLE.includes(c.kind) && ui.taggedProfiles(c.media).some((p) => p.id === viewerId)) {
        const noun = h('a', { href: '#/post/' + a.post.id }, c.kind);
        const total = others.length + 1;
        const names = total === 1 ? [ui.profileLink(mine)] : ui.taggedNames([mine, ...others]);
        const tail = total === 1 ? [' was tagged in a ', noun, ' by ', ui.profileLink(a.actor)] : [' were tagged in a ', noun];
        return h('li', { class: 'activity' }, ui.avatar(mine, 'xs'),
          h('div', { class: 'activity-text' }, h('p', null, ...names, ...tail), h('p', { class: 'meta' }, ui.timeEl(a.created_at))));
      }
    }
    if (a.verb === 'cover') {
      return h('li', { class: 'activity' }, ui.avatar(a.actor, 'xs'),
        h('div', { class: 'activity-text' }, h('p', null, ui.profileLink(a.actor), ' uploads a cover photo from ', ui.citeLink(a.source_url)), h('p', { class: 'meta' }, ui.timeEl(a.created_at))));
    }
    if (a.verb === 'uploaded') {
      const postLink = a.post ? h('a', { href: '#/post/' + a.post.id }, a.target_type === 'comment' ? 'a post' : (a.post.media && a.post.media.title) || 'a music post') : null;
      const forPost = a.target_type === 'comment' ? [' uploads a photo in a comment on ', postLink, ' from ']
        : a.post ? [' uploads a cover image for ', postLink, ' from '] : [' uploads a photo from '];
      return h('li', { class: 'activity' }, ui.avatar(a.actor, 'xs'),
        h('div', { class: 'activity-text' }, h('p', null, ui.profileLink(a.actor), forPost, ui.citeLink(a.source_url)), h('p', { class: 'meta' }, ui.timeEl(a.created_at))));
    }
    const owner = ctx.profiles.get(a.post.author_id);
    const ownerIsActor = owner.id === a.actor.id;
    const postLink = (label) => h('a', { href: '#/post/' + a.post.id }, label);
    const whose = ownerIsActor ? 'their own' : owner.display_name + '\u2019s';
    let what;
    switch (a.verb) {
      case 'posted':
        what = ui.activityPhrase(a.post, postLink) || ['posted ', postLink('\u201c' + FB.markup.plain(a.post.body, 48) + '\u201d')];
        break;
      case 'commented':
        what = ['commented on ', postLink(whose + ' post')];
        break;
      case 'cited': {
        const media = a.post.media || {};
        const src = a.source_url || media.cite;
        if (!src) return null;
        const role = src === media.cite ? 'the source' : src === media.news_source ? 'the news source' : src === media.image_source ? 'the photo source' : 'the source';
        what = ['cites ', ui.citeLink(src), ' as ' + role + ' for ', postLink(whose + ' post')];
        break;
      }
      case 'replied': {
        const by = a.parent && ctx.profiles.get(a.parent.author_id);
        what = [by ? 'replied to ' + (by.id === a.actor.id ? 'their own' : by.display_name + '\u2019s') + ' comment on ' : 'replied to a comment on ', postLink(whose + ' post')];
        break;
      }
      default:
        if (a.target_type === 'comment') {
          const by = a.comment && ctx.profiles.get(a.comment.author_id);
          const noun = a.comment && a.comment.parent_id ? 'reply' : 'comment';
          what = ['liked ' + (by ? (by.id === a.actor.id ? 'their own' : by.display_name + '\u2019s') + ' ' + noun : 'a ' + noun) + ' on ', postLink(whose + ' post')];
        } else what = ['likes ', postLink(whose + ' post')];
    }
    return h(
      'li',
      { class: 'activity' },
      ui.avatar(a.actor, 'xs'),
      h('div', { class: 'activity-text' }, h('p', null, ui.profileLink(a.actor), ' ', what), h('p', { class: 'meta' }, ui.timeEl(a.created_at)))
    );
  };
})();
