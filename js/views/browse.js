/* Phone navigation pages: Groups, Categories, Recent Activity, Trending Tags, Pages and People.
 * On a phone the sidebars are hidden; the top bar links here instead. */
(function () {
  'use strict';
  const FB = window.FB;
  const h = FB.h;
  const ui = FB.ui;
  const api = FB.api;
  const views = (FB.views = FB.views || {});

  const heading = (title, sub) => h('header', { class: 'view-header' }, h('h1', { class: 'view-title' }, title), sub ? h('p', { class: 'meta' }, sub) : null);

  // The square box before each row's content: a profile's photo (or initials), or a group's initials.
  const thumb = (item, label) => {
    const photo = ui.photoOf(item);
    return h('span', { class: `avatar avatar-md av-${item.avatar_class || 1}`, 'aria-hidden': 'true' },
      photo ? h('img', { src: photo, alt: '' }) : h('span', null, FB.initials(label || item.display_name || item.name)));
  };

  const row = (href, square, title, meta) =>
    h('li', { class: 'browse-row' }, h('a', { href }, square, h('span', { class: 'browse-text' }, h('strong', null, title), meta ? h('span', { class: 'meta' }, meta) : null)));

  const sorted = (list, key) => [...list].sort((a, b) => a[key].localeCompare(b[key]));
  const list = (rows, empty) => (rows.length ? h('ul', { class: 'browse-list' }, rows) : ui.empty(empty));

  const pages = {
    async groups() {
      const rows = sorted(api.ctx.groups.values(), 'name').map((g) => row('#/group/' + g.slug, thumb(g, g.name), g.name, [g.tagline, FB.plural((api.ctx.membersOf.get(g.id) || []).length, 'member')].filter(Boolean).join(' \u00b7 ')));
      return ['Groups', list(rows, 'No groups yet.')];
    },

    async categories() {
      const [counts, recent] = await Promise.all([api.categoryCounts(), api.categoryAuthors()]);
      const rows = sorted(api.ctx.categories.values(), 'name').map((c) => {
        const who = recent.get(c.id);
        return row('#/category/' + c.slug, who ? thumb(who) : thumb({ avatar_class: 8 }, c.name), c.name, FB.plural(counts[c.id] || 0, 'post'));
      });
      return ['Categories', list(rows, 'No categories yet.')];
    },

    async activity() {
      const acts = await api.activities({ limit: 40 });
      const feed = ui.activityFeed({ load: (n) => api.activities({ limit: n }), limit: 40, step: 40, cls: 'browse-activity' });
      feed.paint(acts);
      return ['Recent Activity', feed.el];
    },

    async tags() {
      const tags = await api.trendingTags(60);
      return ['Trending Tags', tags.length
        ? h('ul', { class: 'tag-cloud' }, tags.map((t) => h('li', null, h('a', { href: '#/tag/' + encodeURIComponent(t.tag) }, '#' + t.tag, h('span', { class: 'count' }, t.total)))))
        : ui.empty('No tags yet.')];
    },

    async pages() { return profiles('page', 'Pages', 'No pages yet.'); },
    async people() { return profiles('person', 'People', 'No people yet.'); },

    async about() {
      const a = FB.sidebar.about;
      return ['About Us', h('div', { class: 'about-page' }, a.site(), a.intro(), a.disclaimer())];
    }
  };

  async function profiles(kind, title, empty) {
    const rows = sorted([...api.ctx.profiles.values()].filter((p) => p.kind === kind), 'display_name')
      .map((p) => row('#/profile/' + p.handle, thumb(p), p.display_name, p.tagline || FB.KINDS[p.kind]));
    return [title, list(rows, empty)];
  }

  views.browse = async ([name]) => {
    const [title, body] = await pages[name]();
    return { title, node: h('div', { class: 'view' }, heading(title), body) };
  };
})();
