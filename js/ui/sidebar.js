/* Left and right columns: navigation on the left, activity and discovery on the right. */
(function () {
  'use strict';
  const FB = window.FB;
  const h = FB.h;
  const ui = FB.ui;
  const api = FB.api;

  const box = (title, ...children) => h('section', { class: 'box' }, h('h2', { class: 'box-title' }, title), ...children);

  // The Facebuko profile row, its short description and the disclaimer; shared by the sidebar and the phone "About Us" page.
  const about = {
    site() {
      const site = [...api.ctx.profiles.values()].find((p) => p.handle === 'facebuko');
      return site ? h('section', { class: 'box me-box' },
        ui.avatar(site, 'sm'),
        h('div', null, h('p', { class: 'me-name' }, ui.profileLink(site)), h('p', { class: 'meta' }, 'Satire Website'))) : null;
    },
    intro: () => h('section', { class: 'box about-box' },
      h('p', null, h('em', null, 'Sinabi nila \u2018yan?'), ' Hindi.'),
      h('p', null, 'Satire (or parody) is the art of exaggerating real life, people and things to make fun of them and make a point.')),
    disclaimer: () => h('section', { class: 'box disclaimer' },
      h('h2', { class: 'box-title' }, 'Disclaimer'),
      h('p', null, 'The views and opinions of the characters and brands in this website are works of satire and parody. They do not reflect the views or opinions of any actual persons, entities or brands, and any resemblance is purely coincidental.'))
  };

  FB.sidebar = {
    about,

    // Right column of the profile Activity tab: the disclaimer plus the tongue-in-cheek contact notes.
    notes() {
      const removal = h('button', { type: 'button', class: 'btn btn-small' }, '1');
      removal.addEventListener('click', () => {
        const url = FB.config.removalUrl;
        if (url) window.open(url, '_blank', 'noopener');
        else ui.flash('Your call is important to us. Please stay on the line.');
      });
      return [
        about.disclaimer(),
        h('section', { class: 'box about-box' },
          h('p', null, 'If you wish to remove your entity or branding from Facebuko, press ', removal, '.'),
          h('p', null, 'If you have an oily face, press powder.'),
          h('p', null, 'If you wish to donate to or collaborate with Facebuko, praise the Lord.'))
      ];
    },
    // current: the active hash path (e.g. "/category/tech") for aria-current.
    async left(current) {
      const me = api.ctx.me;
      const counts = await api.categoryCounts();
      const link = (href, label, extra) => {
        const path = href.replace(/^#/, '');
        const active = path === current || (path !== '/' && current.startsWith(path + '/'));
        return h('li', null, h('a', { href, 'aria-current': active ? 'page' : null }, label, extra));
      };
      const cats = [...api.ctx.categories.values()].sort((a, b) => a.name.localeCompare(b.name));
      const groups = [...api.ctx.groups.values()].sort((a, b) => a.name.localeCompare(b.name));
      const memberCount = (g) => (api.ctx.membersOf.get(g.id) || []).length;
      const admin = FB.auth.isAdmin();
      const acting = admin && !!me; // an empty database has no profile to act as yet

      return [
        acting ? h('section', { class: 'box me-box' },
          ui.avatar(me, 'sm'),
          h('div', null, h('p', { class: 'me-name' }, ui.profileLink(me)), h('p', { class: 'meta' }, FB.KINDS[me.kind]))) : null,
        admin ? null : about.site(),
        admin ? null : about.intro(),
        h('nav', { class: 'box', 'aria-label': 'Main' },
          h('h2', { class: 'box-title' }, 'Menu'),
          h('ul', { class: 'navlist' },
            link('#/', 'News Feed'),
            acting ? link('#/profile/' + me.handle, 'My Profile') : null,
            admin ? link('#/admin', 'Admin (CMS)') : null)),
        groups.length ? h('nav', { class: 'box', 'aria-label': 'Groups' },
          h('h2', { class: 'box-title' }, 'Groups'),
          h('ul', { class: 'navlist' }, groups.map((g) => link('#/group/' + g.slug, g.name, h('span', { class: 'count' }, memberCount(g)))))) : null,
        h('nav', { class: 'box', 'aria-label': 'Categories' },
          h('h2', { class: 'box-title' }, 'Categories'),
          h('ul', { class: 'navlist' }, cats.map((c) => link('#/category/' + c.slug, c.name, h('span', { class: 'count' }, counts[c.id] || 0))))),
        about.disclaimer()
      ].filter(Boolean);
    },

    async right() {
      const [acts, tags] = await Promise.all([api.activities({ limit: 8 }), api.trendingTags(10)]);
      const profiles = [...api.ctx.profiles.values()];
      // The sidebar shows a different handful each time it is drawn; the Pages and People lists show everyone, A to Z.
      const people = (kinds, limit) => {
        const list = profiles.filter((p) => kinds.includes(p.kind));
        for (let i = list.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [list[i], list[j]] = [list[j], list[i]];
        }
        return list.slice(0, limit);
      };
      const profileRow = (p) =>
        h('li', { class: 'mini-profile' }, ui.avatar(p, 'xs'), h('div', null, ui.profileLink(p), h('p', { class: 'meta' }, p.tagline || FB.KINDS[p.kind])));

      return [
        box('Recent Activity', acts.length ? h('ol', { class: 'activity-list' }, acts.map((a) => ui.activityItem(a))) : ui.empty('No activity yet.')),
        box('Trending Tags', tags.length ? h('ul', { class: 'tag-cloud' }, tags.map((t) => h('li', null, h('a', { href: '#/tag/' + encodeURIComponent(t.tag) }, '#' + t.tag, h('span', { class: 'count' }, t.total))))) : ui.empty('No tags yet.')),
        box('Pages', h('ul', { class: 'mini-list' }, people(['page'], 6).map(profileRow))),
        box('People', h('ul', { class: 'mini-list' }, people(['person'], 6).map(profileRow)))
      ];
    }
  };
})();
