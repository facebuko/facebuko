/* Facebuko "markup": a tiny text syntax for posts and comments.
 * Authors write plain text; presentation lives entirely in CSS.
 *
 *   **bold**   *italic*   `code`   > quote   - list item
 *   https://links   #hashtags   @handles
 *
 * Output is built from DOM nodes (never innerHTML), so it is XSS-safe. */
(function () {
  'use strict';
  const FB = window.FB;
  const h = FB.h;

  const PATTERN = new RegExp(
    [
      /\*\*([^\s*](?:[^*]*[^\s*])?)\*\*/.source, // 1 bold
      /\*([^\s*](?:[^*]*[^\s*])?)\*/.source, //     2 italic
      /`([^`]+)`/.source, //                        3 code
      /(https?:\/\/[^\s<]+)/.source, //             4 url
      /#([\p{L}\p{N}_]+)/.source, //                5 hashtag
      /@([A-Za-z0-9_]+)/.source //                  6 mention
    ].join('|'),
    'u'
  ).source;
  const WORD = /[\p{L}\p{N}_]/u;

  const knownHandle = (handle) => {
    const map = FB.api && FB.api.ctx && FB.api.ctx.byHandle;
    return !map || !map.size || map.has(handle.toLowerCase());
  };

  function inline(text) {
    const re = new RegExp(PATTERN, 'gu');
    const out = [];
    let last = 0;
    let m;
    while ((m = re.exec(text))) {
      const prev = m.index > 0 ? text[m.index - 1] : '';
      let node;
      if (m[1] !== undefined) node = h('strong', null, inline(m[1]));
      else if (m[2] !== undefined) node = h('em', null, inline(m[2]));
      else if (m[3] !== undefined) node = h('code', null, m[3]);
      else if (m[4] !== undefined) {
        let url = m[4];
        const trail = (url.match(/[.,;:!?)\]]+$/) || [''])[0];
        if (trail) url = url.slice(0, -trail.length);
        node = [h('a', { href: url, target: '_blank', rel: 'noopener noreferrer nofollow' }, url), trail];
      } else if (m[5] !== undefined) {
        if (WORD.test(prev)) continue;
        node = h('a', { class: 'hashtag', href: '#/tag/' + encodeURIComponent(m[5].toLowerCase()) }, '#' + m[5]);
      } else {
        if (WORD.test(prev) || !knownHandle(m[6])) continue;
        node = h('a', { class: 'mention', href: '#/profile/' + m[6].toLowerCase() }, '@' + m[6]);
      }
      if (m.index > last) out.push(text.slice(last, m.index));
      out.push(node);
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }

  function joinLines(lines) {
    const out = [];
    lines.forEach((line, i) => {
      if (i) out.push(h('br'));
      out.push(inline(line));
    });
    return out;
  }

  function blocks(text) {
    const out = [];
    let cur = null;
    const flush = () => {
      if (cur) out.push(cur);
      cur = null;
    };
    for (const line of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
      if (!line.trim()) {
        flush();
        continue;
      }
      let m;
      if ((m = line.match(/^-\s+(.*)$/))) {
        if (!cur || cur.type !== 'ul') {
          flush();
          cur = { type: 'ul', items: [] };
        }
        cur.items.push(m[1]);
        continue;
      }
      let type = 'p';
      let content = line;
      if ((m = line.match(/^>\s?(.*)$/))) {
        type = 'quote';
        content = m[1];
      }
      if (!cur || cur.type !== type) {
        flush();
        cur = { type, lines: [] };
      }
      cur.lines.push(content);
    }
    flush();
    return out;
  }

  FB.markup = {
    // Block-level rendering for post bodies.
    render(text) {
      const frag = document.createDocumentFragment();
      for (const b of blocks(text)) {
        if (b.type === 'ul') frag.append(h('ul', null, b.items.map((i) => h('li', null, inline(i)))));
        else if (b.type === 'quote') frag.append(h('blockquote', null, h('p', null, joinLines(b.lines))));
        else frag.append(h('p', null, joinLines(b.lines)));
      }
      return frag;
    },
    // Inline-only rendering for comments.
    renderInline(text) {
      const frag = document.createDocumentFragment();
      FB.append(frag, joinLines(String(text || '').replace(/\r\n?/g, '\n').split('\n')));
      return frag;
    },
    // Plain-text excerpt (admin tables, activity lines).
    plain(text, max) {
      const s = String(text || '')
        .replace(/\*\*?|`/g, '')
        .replace(/^[>-]\s+/gm, '')
        .replace(/\s+/g, ' ')
        .trim();
      return max && s.length > max ? s.slice(0, max - 1).trimEnd() + '\u2026' : s;
    }
  };
})();
