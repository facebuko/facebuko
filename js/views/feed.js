/* Feed-style views: home, category, tag, search, single post. */
(function () {
  'use strict';
  const FB = window.FB;
  const h = FB.h;
  const ui = FB.ui;
  const api = FB.api;
  const views = (FB.views = FB.views || {});

  const heading = (title, sub) => h('header', { class: 'view-header' }, h('h1', { class: 'view-title' }, title), sub ? h('p', { class: 'meta' }, sub) : null);

  async function feedView(title, sub, query, opts = {}) {
    const tl = ui.timeline(query, { empty: opts.empty });
    const node = h('div', { class: 'view' }, heading(title, sub), opts.composer ? ui.composer({ onPosted: (post, meta) => (meta && meta.backdated ? FB.app.render() : tl.prepend(post)) }) : null, tl.el);
    await tl.load();
    return { title, node };
  }

  views.home = () => feedView('News Feed', null, {}, { composer: FB.auth.isAdmin() && !!api.ctx.me, empty: 'No posts yet.' });

  views.category = async ([slug]) => {
    const cat = api.ctx.bySlug.get(slug);
    if (!cat) return views.notFound('That category does not exist.');
    return feedView(cat.name, 'Category', { categorySlug: slug }, { empty: 'No posts in this category yet.' });
  };

  views.tag = ([tag]) => {
    const t = decodeURIComponent(tag).toLowerCase();
    return feedView('#' + t, 'Posts tagged #' + t, { tag: t }, { empty: 'No posts use this tag yet.' });
  };

  views.search = ([q]) => {
    const term = decodeURIComponent(q || '').trim();
    if (!term) return views.home();
    // Shown at once; the results replace the notice when the search finishes.
    const tl = ui.timeline({ search: term }, { empty: 'No posts matched your search.' });
    const loading = h('p', { class: 'empty', role: 'status' }, 'Searching\u2026');
    const title = 'Search: ' + term;
    const node = h('div', { class: 'view' }, heading(title, null), loading, tl.el);
    tl.el.hidden = true;
    tl.load().catch((err) => { console.error(err); loading.textContent = 'The search failed. Please try again.'; })
      .then(() => { if (loading.textContent === 'Searching\u2026') loading.remove(); tl.el.hidden = false; });
    return { title, node };
  };

  views.post = async ([id]) => {
    const post = await api.getPost(id);
    if (!post) return views.notFound('That post no longer exists.');
    const node = h('div', { class: 'view' }, heading('Post by ' + post.author.display_name),
      h('div', { class: 'post-list' }, ui.postCard(post, { expandAll: true, onDeleted: () => { location.hash = '#/'; } })));
    return { title: 'Post by ' + post.author.display_name, node };
  };

  views.notFound = (message) => ({
    title: 'Not found',
    node: h('div', { class: 'view' }, heading('Page not found'), ui.empty(message || 'We could not find that page.'), h('p', null, h('a', { href: '#/' }, 'Back to the News Feed')))
  });
})();
