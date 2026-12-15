/* Group view. A group is not a profile or a page: it collects people and pages
 * as members, and instead of a timeline it shows a News Feed (like the home
 * page) made of the posts its members (people and pages) have published. */
(function () {
  'use strict';
  const FB = window.FB;
  const h = FB.h;
  const ui = FB.ui;
  const api = FB.api;

  FB.views.group = async ([slug]) => {
    const g = api.ctx.groupBySlug.get(slug);
    if (!g) return FB.views.notFound('There is no group with that address.');
    const members = (api.ctx.membersOf.get(g.id) || [])
      .map((id) => api.ctx.profiles.get(id))
      .filter(Boolean)
      .sort((a, b) => a.display_name.localeCompare(b.display_name));

    const shareBtn = h('button', { type: 'button', class: 'btn btn-share', title: 'Share ' + g.name }, h('span', { class: 'icon-share', 'aria-hidden': 'true' }), 'Share');
    shareBtn.addEventListener('click', () => ui.shareGroup(g));

    const header = h('header', { class: 'group-header' + (ui.coverOf(g) ? ' has-cover' : '') },
      h('div', { class: 'group-cover cover-' + (g.cover_class || 1) }, ui.coverOf(g) ? h('img', { class: 'group-cover-img', src: ui.coverOf(g), alt: '' }) : null),
      h('div', { class: 'group-id' },
        ui.groupAvatar(g, 'lg'),
        h('div', { class: 'group-name' },
          h('h1', null, g.name),
          h('p', { class: 'meta' }, 'Group \u00b7 ' + FB.plural(members.length, 'member') + (g.location ? ' \u00b7 ' + g.location : '')),
          g.tagline ? h('p', { class: 'tagline' }, g.tagline) : null,
          h('p', { class: 'group-actions' }, shareBtn))),
      g.bio ? h('p', { class: 'group-bio' }, g.bio) : null,
      h('section', { class: 'group-members', 'aria-label': 'Members' },
        h('h2', { class: 'box-title' }, 'Members'),
        members.length
          ? h('ul', { class: 'member-list' }, members.map((p) => h('li', null, ui.avatar(p, 'xs'), h('div', null, ui.profileLink(p), h('p', { class: 'meta member-tagline', title: p.tagline || '' }, p.tagline || '\u00a0')))))
          : ui.empty('This group has no members yet.')));

    const feed = ui.timeline({ groupSlug: slug }, { empty: 'No posts from this group\u2019s members yet.' });
    const node = h('div', { class: 'view group' }, header,
      h('h2', { class: 'section-title' }, 'Group feed'),
      h('p', { class: 'meta group-note' }, 'Posts from the people and pages in this group, newest first.'),
      feed.el);
    await feed.load();
    return { title: g.name, node };
  };
})();
