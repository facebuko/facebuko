/* @mention suggestions: type "@" in a post or comment box and pick a person or
 * page. Inserts "@handle ", which the markup turns into a link and which the
 * service layer saves as the post's mentions. Groups cannot be mentioned. */
(function () {
  'use strict';
  const FB = window.FB;
  const h = FB.h;
  const ui = (FB.ui = FB.ui || {});

  ui.mentionable = function (ta) {
    const list = h('ul', { class: 'mention-list', role: 'listbox', 'aria-label': 'People and pages', hidden: true });
    const listId = FB.nextId('mentions');
    list.id = listId;
    ta.setAttribute('aria-autocomplete', 'list');
    ta.setAttribute('aria-controls', listId);
    let items = [];
    let active = 0;
    let start = -1;

    const hide = () => {
      list.hidden = true;
      items = [];
    };

    // The "@text" being typed just before the caret, if any.
    function typing() {
      const before = ta.value.slice(0, ta.selectionStart);
      const m = /(^|[^\p{L}\p{N}_])@([A-Za-z0-9_]*)$/u.exec(before);
      return m ? { q: m[2].toLowerCase(), start: ta.selectionStart - m[2].length - 1 } : null;
    }

    function place() {
      const r = ta.getBoundingClientRect();
      list.style.left = Math.max(4, r.left) + 'px';
      list.style.minWidth = Math.min(260, r.width) + 'px';
      const below = r.bottom + 4;
      list.style.top = (below + list.offsetHeight > window.innerHeight && r.top > list.offsetHeight ? r.top - list.offsetHeight - 4 : below) + 'px';
    }

    function paint() {
      list.replaceChildren(
        ...items.map((p, i) =>
          h('li', { class: 'mention-item' + (i === active ? ' active' : ''), role: 'option', 'aria-selected': String(i === active), onmousedown: (e) => { e.preventDefault(); pick(p); } },
            h('span', { class: `avatar avatar-xs av-${p.avatar_class || 1}`, 'aria-hidden': 'true' }, FB.initials(p.display_name)),
            h('span', { class: 'mention-name' }, p.display_name),
            h('span', { class: 'mention-meta' }, '@' + p.handle + ' \u00b7 ' + FB.KINDS[p.kind]))));
    }

    function refresh() {
      const t = typing();
      if (!t) return hide();
      const rank = (p) => (p.handle.startsWith(t.q) || p.display_name.toLowerCase().startsWith(t.q) ? 0 : 1);
      items = [...FB.api.ctx.profiles.values()]
        .filter((p) => !t.q || p.handle.includes(t.q) || p.display_name.toLowerCase().includes(t.q))
        .sort((a, b) => rank(a) - rank(b) || a.display_name.localeCompare(b.display_name))
        .slice(0, 6);
      if (!items.length) return hide();
      start = t.start;
      active = 0;
      if (!list.isConnected) document.body.append(list);
      list.hidden = false;
      paint();
      place();
    }

    function pick(p) {
      ta.setRangeText('@' + p.handle + ' ', start, ta.selectionStart, 'end');
      hide();
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.focus();
    }

    ta.addEventListener('input', refresh);
    ta.addEventListener('click', refresh);
    ta.addEventListener('blur', hide);
    window.addEventListener('scroll', () => !list.hidden && place(), { passive: true });
    // Registered before the caller's own key handlers, so Enter picks a suggestion instead of sending.
    ta.addEventListener('keydown', (e) => {
      if (list.hidden || !items.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        active = (active + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
        paint();
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        e.stopImmediatePropagation();
        pick(items[active]);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        hide();
      }
    });
    return ta;
  };
})();
