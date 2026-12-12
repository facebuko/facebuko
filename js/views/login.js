/* Administrator sign-in. Reached only by typing the route (#/admin or #/login);
 * nothing in the public UI links to it. */
(function () {
  'use strict';
  const FB = window.FB;
  const h = FB.h;
  const ui = FB.ui;

  function field(label, control) {
    control.id = FB.nextId('login');
    return h('div', { class: 'field' }, h('label', { for: control.id }, label), control);
  }

  FB.views.login = () => {
    const auth = FB.auth;
    if (auth.isAdmin()) {
      location.hash = '#/admin';
      return { title: 'Admin', node: h('div', { class: 'view' }) };
    }

    const setup = auth.needsSetup();
    const min = FB.config.auth.minPasswordLength;
    const user = h('input', { type: auth.mode === 'supabase' ? 'email' : 'text', name: 'user', required: true, autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' });
    const pass = h('input', { type: 'password', name: 'pass', required: true, autocomplete: setup ? 'new-password' : 'current-password' });
    const again = setup ? h('input', { type: 'password', name: 'again', required: true, autocomplete: 'new-password' }) : null;
    const submit = h('button', { type: 'submit', class: 'btn btn-primary' }, setup ? 'Create administrator' : 'Sign in');

    const form = h('form', { class: 'form login-form' },
      field(setup ? 'Choose a username' : auth.loginLabel, user),
      field(setup ? `Choose a password (at least ${min} characters)` : 'Password', pass),
      again ? field('Confirm password', again) : null,
      h('p', { class: 'form-actions' }, submit));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (setup && pass.value !== again.value) return ui.flash('The passwords do not match.', 'error');
      submit.disabled = true;
      try {
        if (setup) await auth.setup(user.value, pass.value);
        else await auth.signIn(user.value, pass.value);
        // Signing in emits a change event; the app re-renders the Admin view.
      } catch (err) {
        ui.flash(err.message || 'Could not sign in.', 'error');
        pass.value = '';
        if (again) again.value = '';
        submit.disabled = false;
      }
    });

    return {
      title: 'Administrator sign in',
      node: h('div', { class: 'view' },
        h('header', { class: 'view-header' }, h('h1', { class: 'view-title' }, setup ? 'Set up the administrator' : 'Administrator sign in')),
        setup ? h('p', { class: 'notice' }, 'No administrator exists yet in this browser. Create one now. (Local development mode.)') : null,
        form,
        auth.mode === 'local' ? h('p', { class: 'meta' }, 'Local development login: it hides the Admin screens but is not real security. See the README to switch to Supabase.') : null)
    };
  };
})();
