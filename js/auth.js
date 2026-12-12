/* Administrator authentication. One interface, two implementations:
 *
 *  - SupabaseAuth: real security. Supabase Auth stores a bcrypt hash and issues
 *    signed sessions; the database's Row Level Security (db/schema.sql) is what
 *    actually stops anyone but the admin from writing.
 *  - LocalAuth: a development convenience for the localStorage backend. The
 *    password is hashed (PBKDF2) and failed logins are throttled, but everything
 *    lives in the browser, so it can NOT protect data from someone who controls
 *    that browser or edits the page. Use Supabase for anything public.
 *
 * Hiding the Admin link and gating views here is only user-interface behavior;
 * never rely on it for protection. */
(function () {
  'use strict';
  const FB = window.FB;

  class BaseAuth {
    constructor() {
      this.admin = false;
      this.listeners = [];
    }
    isAdmin() {
      return this.admin;
    }
    needsSetup() {
      return false;
    }
    onChange(fn) {
      this.listeners.push(fn);
    }
    _emit() {
      this.listeners.forEach((fn) => fn(this.admin));
    }
    _checkNewPassword(password) {
      const min = FB.config.auth.minPasswordLength;
      if (String(password || '').length < min) throw new Error(`Use a password of at least ${min} characters.`);
    }
  }

  /* ---------------- local (development only) ---------------- */
  const enc = new TextEncoder();
  const toB64 = (bytes) => btoa(String.fromCharCode(...bytes));
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  async function derive(password, salt, iterations) {
    if (!(window.crypto && crypto.subtle)) throw new Error('This browser cannot hash passwords (Web Crypto is unavailable).');
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
  }

  function sameBytes(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  class LocalAuth extends BaseAuth {
    constructor() {
      super();
      this.cfg = FB.config.auth;
      this.mode = 'local';
      this.loginLabel = 'Username';
    }

    _get(store, key) {
      try {
        return JSON.parse(store.getItem(key));
      } catch (e) {
        return null;
      }
    }
    _set(store, key, value) {
      try {
        store.setItem(key, JSON.stringify(value));
      } catch (e) { /* private mode: the session just won't survive a reload */ }
    }

    async init() {
      const s = this._get(sessionStorage, this.cfg.sessionKey);
      this.admin = !!(s && s.exp > Date.now() && this._cred());
    }

    _cred() {
      const c = this._get(localStorage, this.cfg.credentialKey);
      return c && c.hash && c.salt ? c : null;
    }

    identity() {
      const c = this._cred();
      return c ? c.username : '';
    }

    needsSetup() {
      return !this._cred();
    }

    _startSession() {
      this._set(sessionStorage, this.cfg.sessionKey, { exp: Date.now() + this.cfg.sessionHours * 3600e3 });
      this.admin = true;
      this._emit();
    }

    async _store(username, password) {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iterations = this.cfg.pbkdf2Iterations;
      const hash = await derive(password, salt, iterations);
      const cred = { username, salt: toB64(salt), hash: toB64(hash), iterations };
      this._set(localStorage, this.cfg.credentialKey, cred);
      if (FB.remote) await FB.remote.put('auth', JSON.stringify(cred)).catch(() => { /* kept in this browser only */ });
    }

    async _verify(password) {
      const c = this._cred();
      if (!c) return false;
      return sameBytes(await derive(password, fromB64(c.salt), c.iterations), fromB64(c.hash));
    }

    // First run only: choose the administrator username and password.
    async setup(username, password) {
      if (!this.needsSetup()) throw new Error('An administrator already exists.');
      username = String(username || '').trim();
      if (username.length < 3) throw new Error('Choose a username of at least 3 characters.');
      this._checkNewPassword(password);
      await this._store(username, password);
      this._startSession();
    }

    _lockRemaining() {
      const l = this._get(localStorage, this.cfg.lockoutKey);
      return l && l.until > Date.now() ? Math.ceil((l.until - Date.now()) / 1000) : 0;
    }

    _recordFailure() {
      const l = this._get(localStorage, this.cfg.lockoutKey) || { count: 0 };
      l.count += 1;
      const over = l.count - this.cfg.maxFailedAttempts;
      l.until = over >= 0 ? Date.now() + Math.min(30e3 * 2 ** over, 15 * 60e3) : 0;
      this._set(localStorage, this.cfg.lockoutKey, l);
    }

    async signIn(username, password) {
      const locked = this._lockRemaining();
      if (locked) throw new Error(`Too many failed attempts. Try again in ${locked} seconds.`);
      const c = this._cred();
      const ok = c && String(username || '').trim() === c.username && (await this._verify(password));
      if (!ok) {
        this._recordFailure();
        await wait(600);
        throw new Error('Incorrect username or password.');
      }
      try {
        localStorage.removeItem(this.cfg.lockoutKey);
      } catch (e) { /* ignore */ }
      this._startSession();
    }

    async signOut() {
      try {
        sessionStorage.removeItem(this.cfg.sessionKey);
      } catch (e) { /* ignore */ }
      this.admin = false;
      this._emit();
    }

    async changePassword(current, next) {
      if (!this.admin) throw new Error('Sign in first.');
      if (!(await this._verify(current))) throw new Error('Current password is incorrect.');
      this._checkNewPassword(next);
      await this._store(this.identity(), next);
    }
  }

  /* ---------------- Supabase (production) ---------------- */
  class SupabaseAuth extends BaseAuth {
    constructor(client) {
      super();
      this.sb = client;
      this.mode = 'supabase';
      this.loginLabel = 'Email';
      this.email = '';
    }

    async init() {
      await this._refresh();
      // Never await Supabase calls inside this callback; defer instead.
      this.sb.auth.onAuthStateChange(() => setTimeout(() => this._refresh().then((changed) => changed && this._emit()), 0));
    }

    // Admin status is decided by the database (is_admin()), not by the client.
    async _refresh() {
      const { data } = await this.sb.auth.getSession();
      const session = data && data.session;
      this.email = session && session.user ? session.user.email : '';
      let admin = false;
      if (session) {
        const res = await this.sb.rpc('is_admin');
        admin = !res.error && res.data === true;
      }
      const changed = admin !== this.admin;
      this.admin = admin;
      return changed;
    }

    identity() {
      return this.email;
    }

    async signIn(email, password) {
      const { error } = await this.sb.auth.signInWithPassword({ email: String(email || '').trim(), password });
      if (error) throw new Error('Incorrect email or password.');
      await this._refresh();
      if (!this.admin) {
        await this.sb.auth.signOut(); // valid account, but not the administrator
        throw new Error('Incorrect email or password.');
      }
      this._emit();
    }

    async signOut() {
      await this.sb.auth.signOut();
      this.admin = false;
      this.email = '';
      this._emit();
    }

    async changePassword(current, next) {
      if (!this.admin) throw new Error('Sign in first.');
      this._checkNewPassword(next);
      const check = await this.sb.auth.signInWithPassword({ email: this.email, password: current });
      if (check.error) throw new Error('Current password is incorrect.');
      const { error } = await this.sb.auth.updateUser({ password: next });
      if (error) throw new Error(error.message);
    }
  }

  FB.createAuth = (db) => (FB.config.backend === 'supabase' ? new SupabaseAuth(db.sb) : new LocalAuth());
})();
