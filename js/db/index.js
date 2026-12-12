/* Picks the backend named in FB.config. The rest of the app only ever talks to
 * the object returned here (see js/api.js). */
(function () {
  'use strict';
  const FB = window.FB;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Could not load ' + src));
      document.head.append(s);
    });
  }

  // Looks for server.js (see the README). Returns null when the page is not served by it, e.g. opened as a file.
  async function connectServer(base) {
    if (!base || !/^https?:$/.test(location.protocol)) return null;
    try {
      const res = await fetch(base + '/db', { cache: 'no-store' });
      if (res.status !== 404 && !(res.ok && /json/.test(res.headers.get('content-type') || ''))) return null;
      const data = res.ok ? await res.json() : null;
      const put = async (name, body) => {
        const r = await fetch(base + '/' + name, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Facebuko': '1' }, body });
        if (!r.ok) throw new Error('HTTP ' + r.status);
      };
      const putBlob = async (name, blob) => {
        const r = await fetch(base + '/' + name, { method: 'PUT', headers: { 'Content-Type': blob.type || 'image/jpeg', 'X-Facebuko': '1' }, body: blob });
        if (!r.ok) throw new Error('HTTP ' + r.status);
      };
      const remove = (name) => fetch(base + '/' + name, { method: 'DELETE', headers: { 'X-Facebuko': '1' } });
      try { // the local admin's sign-in follows the data, so any browser can use it
        const a = await fetch(base + '/auth', { cache: 'no-store' });
        if (a.ok) localStorage.setItem(FB.config.auth.credentialKey, await a.text());
      } catch (e) { /* sign-in then just starts fresh in this browser */ }
      return { data, put, putBlob, remove };
    } catch (e) {
      return null;
    }
  }

  FB.createDb = async function () {
    const cfg = FB.config;
    if (cfg.backend === 'supabase') {
      if (!cfg.supabase.url || !cfg.supabase.anonKey) throw new Error('Set FB.config.supabase.url and anonKey in js/config.js.');
      if (!window.supabase) await loadScript(cfg.supabase.sdkUrl);
      return new FB.SupabaseAdapter(window.supabase.createClient(cfg.supabase.url, cfg.supabase.anonKey));
    }
    const adapter = new FB.LocalAdapter(cfg.local.storageKey);
    const server = await connectServer(cfg.local.server);
    if (server) {
      FB.remote = server;
      adapter.attach(server, server.data);
    }
    return adapter;
  };
})();
