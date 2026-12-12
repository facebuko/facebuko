/* Small DOM + formatting helpers shared by every module. */
(function () {
  'use strict';
  const FB = (window.FB = window.FB || {});

  function append(el, list) {
    for (const c of list) {
      if (c === null || c === undefined || c === false) continue;
      if (Array.isArray(c)) append(el, c);
      else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
  }

  /* h('a', { class: 'x', href: '#/' }, 'text', childNode, [more]) -> element.
   * Text is always inserted as text nodes, never as HTML. */
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    append(el, children);
    return el;
  }

  let counter = 0;
  FB.h = h;
  FB.append = append;
  FB.nextId = (prefix) => (prefix || 'fb') + '-' + ++counter;

  FB.uuid = function () {
    try {
      if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    } catch (e) { /* fall through */ }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  };

  FB.plural = (n, word, many) => n + ' ' + (n === 1 ? word : many || word + 's');

  FB.slugify = (s) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  /* ---- dates ---- */
  FB.timeAgo = function (iso) {
    const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 45) return 'just now';
    const m = Math.round(s / 60);
    if (m < 60) return FB.plural(m, 'minute') + ' ago';
    const hr = Math.round(m / 60);
    if (hr < 24) return FB.plural(hr, 'hour') + ' ago';
    const d = Math.round(hr / 24);
    if (d < 7) return FB.plural(d, 'day') + ' ago';
    return new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  };

  FB.fullDate = function (iso) {
    const d = new Date(iso);
    const date = d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '').toLowerCase();
    return date + ' at ' + time;
  };

  FB.toInputDate = function (iso) {
    const d = new Date(iso);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  FB.fromInputDate = (v) => (v ? new Date(v).toISOString() : new Date().toISOString());

  FB.initials = function (name) {
    const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
    const first = parts[0] ? Array.from(parts[0])[0] : '?';
    const second = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] : '';
    return (first + second).toUpperCase();
  };

  /* ---- tags ---- */
  const TAG_RE = /#([\p{L}\p{N}_]+)/gu;
  FB.tags = {
    // Tags are separated by commas (or new lines); spaces stay inside a tag, so "PBB Collab 3.0, jonas" -> ['pbbcollab30', 'jonas'].
    // Space-separated tags still work when each starts with #: "#kape #coffee".
    parse(input) {
      const raw = Array.isArray(input) ? input : String(input || '').split(/[,;\n]+/).flatMap((s) => s.trim().split(/\s+(?=#)/));
      const out = [];
      for (const t of raw) {
        const clean = String(t).replace(/^#+/, '').toLowerCase().replace(/[^\p{L}\p{N}_]/gu, '');
        if (clean && !out.includes(clean)) out.push(clean);
      }
      return out;
    },
    extract(body) {
      const out = [];
      for (const m of String(body || '').matchAll(TAG_RE)) {
        const t = m[1].toLowerCase();
        if (!out.includes(t)) out.push(t);
      }
      return out;
    },
    // Union of the explicit tag field and #hashtags written in the body.
    collect(body, field) {
      return FB.tags.parse([...FB.tags.parse(field), ...FB.tags.extract(body)]);
    }
  };

  /* ---- mentions: @handle in a post tags a person or page ---- */
  FB.mentions = {
    // Unique lowercase handles written as @handle (not part of an email address or word).
    handles(text) {
      const out = [];
      for (const m of String(text || '').matchAll(/(^|[^\p{L}\p{N}_])@([A-Za-z0-9_]{2,30})/gu)) {
        const h = m[2].toLowerCase();
        if (!out.includes(h)) out.push(h);
      }
      return out;
    },
    // Profile ids for the handles in `text`; `byHandle` maps a handle to a profile (or undefined).
    ids(text, byHandle) {
      const out = [];
      for (const h of FB.mentions.handles(text)) {
        const p = byHandle(h);
        if (p && !out.includes(p.id)) out.push(p.id);
      }
      return out;
    }
  };

  /* ---- misc ---- */
  FB.byDateAsc = (a, b) => a.created_at.localeCompare(b.created_at);
  FB.byDateDesc = (a, b) => b.created_at.localeCompare(a.created_at);
  FB.clone = (v) => JSON.parse(JSON.stringify(v));

  FB.KINDS = { person: 'Person', page: 'Page' };
})();
