/* Hash router and page shell. */
(function () {
  'use strict';
  const FB = window.FB;
  const h = FB.h;
  const app = (FB.app = {});

  const $ = (sel) => document.querySelector(sel);
  const routes = [
    [/^\/?$/, () => FB.views.home()],
    [/^\/profile\/([^/]+)(?:\/(activity))?$/, (a) => FB.views.profile(a, currentTarget())],
    [/^\/category\/([^/]+)$/, (a) => FB.views.category(a)],
    [/^\/group\/([^/]+)$/, (a) => FB.views.group(a)],
    [/^\/tag\/(.+)$/, (a) => FB.views.tag(a)],
    [/^\/(groups|categories|activity|tags|pages|people|about)$/, (a) => FB.views.browse(a)],
    [/^\/post\/([^/]+)$/, (a) => FB.views.post(a)],
    [/^\/search\/(.*)$/, (a) => FB.views.search(a)],
    [/^\/login$/, () => FB.views.login()],
    // Typing an admin route as a guest shows the sign-in form instead.
    [/^\/admin(?:\/(\w+)(?:\/([\w-]+))?)?$/, (a) => (FB.auth.isAdmin() ? FB.views.admin(a) : FB.views.login())]
  ];

  // A second "#" in the address is a target inside the page: #/profile/<handle>#<post id>.
  const rawHash = () => location.hash.replace(/^#/, '');
  const currentPath = () => rawHash().split('#')[0] || '/';
  const currentTarget = () => {
    const t = rawHash().split('#')[1] || '';
    return /^[\w-]{8,64}$/.test(t) ? t : '';
  };

  function match(path) {
    for (const [re, view] of routes) {
      const m = re.exec(path);
      if (m) return () => view(m.slice(1));
    }
    return () => FB.views.notFound();
  }

  let token = 0;
  const side = { left: $('#col-left'), main: $('#col-main'), right: $('#col-right') };

  function fail(err) {
    console.error(err);
    side.main.replaceChildren(h('div', { class: 'view' }, h('h1', { class: 'view-title' }, 'Something went wrong'), h('p', { class: 'error' }, err.message || String(err))));
  }

  // Profiles use the full-width Timeline layout, so the side columns are hidden there.
  const isProfileRoute = () => /^\/profile\//.test(currentPath());

  // On a phone the sidebars are hidden (the top bar links to their pages), so they are not loaded there.
  const phone = window.matchMedia('(max-width: 620px)');
  phone.addEventListener('change', () => { if (!phone.matches) app.refreshSide(); });

  async function renderSide() {
    if (phone.matches) return;
    if (isProfileRoute()) return;
    const t = token;
    const [left, right] = await Promise.all([FB.sidebar.left(currentPath()), FB.sidebar.right()]);
    if (t !== token) return;
    side.left.replaceChildren(...left);
    side.right.replaceChildren(...right);
  }

  // Re-render only the sidebars (after likes, comments, posts).
  app.refreshSide = () => renderSide().catch(console.error);

  // Re-render the main column for the current route.
  app.render = async function () {
    const t = ++token;
    side.main.setAttribute('aria-busy', 'true');
    try {
      const [result] = await Promise.all([match(currentPath())(), renderSide()]);
      if (t !== token) return;
      document.body.classList.toggle('route-profile', isProfileRoute());
      document.body.classList.toggle('route-admin', /^\/admin/.test(currentPath()));
      side.main.replaceChildren(result.node);
      if (FB.ui.stopAudio) FB.ui.stopAudio();
      if (!result.targeted) window.scrollTo(0, 0); // a shared post link scrolls to its post instead
      if (result.afterMount) result.afterMount(); // views that need measured layout
      document.title = result.title + ' | Facebuko';
    } catch (err) {
      if (t === token) fail(err);
    } finally {
      if (t === token) side.main.removeAttribute('aria-busy');
    }
  };

  // Directory changed (profiles/categories): refresh the header too.
  app.renderAll = function () {
    renderChrome();
    return app.render();
  };

  // Header controls that only the signed-in administrator sees.
  function renderChrome() {
    const admin = FB.auth.isAdmin();
    document.querySelectorAll('[data-admin-only]').forEach((el) => { el.hidden = !admin; });
    document.querySelectorAll('[data-reader-only]').forEach((el) => { el.hidden = admin; });
    if (admin) {
      renderActor();
      renderNav();
    }
  }

  function renderActor() {
    const me = FB.api.ctx.me;
    const profiles = [...FB.api.ctx.profiles.values()].sort((a, b) => a.display_name.localeCompare(b.display_name));
    const options = profiles.map((p) => ({ value: p.id, label: p.display_name, detail: (p.kind === 'page' ? 'Page' : 'Person') + ' \u00b7 @' + p.handle }));
    const combo = FB.ui.combo({ name: 'actor', options, value: me ? me.id : '' });
    combo.id = 'actor-select';
    combo.addEventListener('change', () => {
      if (!FB.auth.isAdmin()) return;
      FB.api.setMe(combo.value);
      FB.ui.flash('Now acting as ' + FB.api.ctx.me.display_name + '.');
      renderNav();
      app.render();
    });
    $('#actor-slot').replaceChildren(combo);
  }

  // With an empty database there is no profile to act as yet (import a file or create one in Admin).
  function renderNav() {
    const me = FB.api.ctx.me;
    $('#nav-profile').setAttribute('href', me ? '#/profile/' + me.handle : '#/admin/profiles');
  }

  app.init = async function () {
    try {
      await FB.api.init();
    } catch (err) {
      return fail(err);
    }
    renderChrome();
    FB.auth.onChange(() => {
      renderChrome();
      app.render();
    });

    $('#sign-out').addEventListener('click', async () => {
      try {
        await FB.auth.signOut();
      } catch (err) {
        return FB.ui.flash(err.message || 'Could not sign out.', 'error');
      }
      if (location.hash !== '#/') location.hash = '#/';
    });

    $('#search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = $('#search-input').value.trim();
      location.hash = q ? '#/search/' + encodeURIComponent(q) : '#/';
    });

    // Top-bar dropdowns: open on hover (mouse) or on click/tap; close on a choice, Escape or a click elsewhere.
    const menus = [...document.querySelectorAll('.nav-menu')];
    const closeMenus = (except) => menus.forEach((m) => {
      if (m === except) return;
      m.classList.remove('open');
      m.querySelector('button').setAttribute('aria-expanded', 'false');
    });
    menus.forEach((m) => {
      const btn = m.querySelector('button');
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeMenus(m);
        const open = m.classList.toggle('open');
        btn.setAttribute('aria-expanded', String(open));
      });
      m.querySelectorAll('.nav-sub a').forEach((a) => a.addEventListener('click', () => closeMenus()));
    });
    document.addEventListener('click', () => closeMenus());
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenus(); });

    window.addEventListener('hashchange', () => {
      const m = /^\/search\/(.*)$/.exec(currentPath());
      if (!m) $('#search-input').value = '';
      app.render();
    });
    app.render();
  };

  app.init();
})();
