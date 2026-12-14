/* Facebuko configuration.
 * Switch `backend` to 'supabase' (and fill in the keys) once the schema in
 * /db/schema.sql has been applied to a Supabase project. */
window.FB = window.FB || {};

FB.config = {
  backend: 'supabase', // 'local' | 'supabase'
  pageSize: 8,
  feedPageSize: 10, // posts per fetch in feeds that load as you scroll
  feedPauseEvery: 0, // 0 = keep loading while scrolling; N = pause (show "Older Posts") every N posts
  local: {
    storageKey: 'facebuko.db.v1',
    server: '/api', // used automatically when the site is opened through server.js (node server.js); '' turns it off
    sessionKey: 'facebuko.actor'
  },
  auth: {
    minPasswordLength: 12,
    // Local backend only (Supabase enforces its own limits server-side):
    sessionHours: 8,
    maxFailedAttempts: 5,
    pbkdf2Iterations: 210000,
    credentialKey: 'facebuko.auth.v1',
    sessionKey: 'facebuko.admin.session',
    lockoutKey: 'facebuko.auth.lockout'
  },
  supabase: {
    url: 'https://zvagwicsqvspegflnsyi.supabase.co',
    anonKey: 'sb_publishable_2MWtdgZN6LyEc02Am-COfA_cf5Z9bxI',
    sdkUrl: 'js/vendor/supabase.js' // self-hosted copy of @supabase/supabase-js 2.120.0 (no CDN needed)
  },
  // Supabase backend only: set to true when the site is hosted with the /p/<post id> Worker (worker/index.js on
  // Cloudflare, see DEPLOY.md). Share links then point to /p/<post id> so Facebook, X, Messenger and Threads show a card.
  previewPages: true
};
