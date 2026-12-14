/* Typeahead dropdowns for long lists (people, categories, tags).
 *   ui.suggest(input, { items(query, all) -> [{label, detail, value, selected}], pick(item), query?, tabPicks? })
 *       a list under any text input: it filters as you type and opens on focus.
 *   ui.combo({ name, options: [{value, label, detail}], value, placeholder }) -> element that works like a <select>:
 *       .value, a "change" event, and a hidden input named `name` for forms; type to filter or pick from the list.
 *   ui.tagSuggest(input, getTags): completes the tag being typed in a comma-separated list. */
(function () {
  'use strict';
  const FB = window.FB;
  const h = FB.h;
  const ui = (FB.ui = FB.ui || {});

  const norm = (s) => String(s || '').trim().toLowerCase();
  const filterItems = (all, q, limit) => {
    const rank = (it) => (norm(it.label).startsWith(q) ? 0 : 1);
    return all
      .filter((it) => !q || norm(it.label + ' ' + (it.detail || '')).includes(q))
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, limit || 60);
  };

  ui.suggest = function (el, opts) {
    const list = h('ul', { class: 'mention-list combo-list', role: 'listbox', hidden: true });
    list.id = FB.nextId('combo');
    el.setAttribute('aria-autocomplete', 'list');
    el.setAttribute('aria-controls', list.id);
    el.setAttribute('aria-expanded', 'false');
    let items = [];
    let active = 0;

    const place = () => {
      const r = el.getBoundingClientRect();
      list.style.left = Math.max(4, r.left) + 'px';
      list.style.minWidth = Math.max(200, r.width) + 'px';
      const below = r.bottom + 2;
      list.style.top = (below + list.offsetHeight > window.innerHeight && r.top > list.offsetHeight ? r.top - list.offsetHeight - 2 : below) + 'px';
    };
    const hide = () => {
      list.hidden = true;
      items = [];
      list.remove();
      el.setAttribute('aria-expanded', 'false');
      window.removeEventListener('scroll', place, true);
    };
    const pick = (it) => {
      hide();
      opts.pick(it);
    };
    const paint = () => {
      list.replaceChildren(...items.map((it, i) =>
        h('li', { class: 'mention-item' + (i === active ? ' active' : ''), role: 'option', 'aria-selected': String(i === active), onmousedown: (e) => { e.preventDefault(); pick(it); } },
          h('span', { class: 'mention-name' }, it.label),
          it.detail ? h('span', { class: 'mention-meta' }, it.detail) : null)));
      const a = list.children[active];
      if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest' });
    };
    const show = (all) => {
      items = opts.items(opts.query ? opts.query() : el.value, all);
      if (!items.length) return hide();
      active = Math.max(0, items.findIndex((i) => i.selected));
      if (!list.isConnected) {
        document.body.append(list);
        window.addEventListener('scroll', place, true);
      }
      list.hidden = false;
      el.setAttribute('aria-expanded', 'true');
      paint();
      place();
    };

    el.addEventListener('input', () => show(false));
    el.addEventListener('focus', () => show(true));
    el.addEventListener('click', () => show(true));
    el.addEventListener('blur', hide);
    // Registered before the caller's own key handlers, so Enter picks a suggestion instead of submitting.
    el.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && list.hidden) return show(true);
      if (list.hidden || !items.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        active = (active + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
        paint();
      } else if (e.key === 'Enter' || (e.key === 'Tab' && opts.tabPicks)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        pick(items[active]);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        hide();
      }
    });
    return { hide, show };
  };

  ui.combo = function ({ name, options, value, placeholder }) {
    const hidden = h('input', { type: 'hidden', name, value: value == null ? '' : String(value) });
    const text = h('input', { type: 'text', autocomplete: 'off', role: 'combobox', placeholder: placeholder || 'Type to search\u2026' });
    const wrap = h('span', { class: 'combo' }, text, hidden);
    const labelOf = (v) => (options.find((o) => String(o.value) === String(v)) || {}).label || '';
    text.value = labelOf(hidden.value);
    let typed = false; // an untouched box lists everyone, a typed one filters

    const choose = (o) => {
      const changed = hidden.value !== String(o.value);
      hidden.value = String(o.value);
      text.value = o.label;
      typed = false;
      if (changed) wrap.dispatchEvent(new Event('change', { bubbles: true }));
    };
    ui.suggest(text, {
      items: (q) => filterItems(options.map((o) => ({ ...o, selected: !typed && String(o.value) === hidden.value })), typed ? norm(q) : ''),
      pick: choose
    });
    text.addEventListener('input', () => { typed = true; });
    text.addEventListener('focus', () => { typed = false; text.select(); });
    text.addEventListener('blur', () => {
      typed = false;
      const exact = options.find((o) => norm(o.label) === norm(text.value));
      if (exact) choose(exact);
      else text.value = labelOf(hidden.value);
    });
    text.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
    text.addEventListener('change', (e) => e.stopPropagation());

    Object.defineProperty(wrap, 'value', { get: () => hidden.value, set: (v) => { hidden.value = v == null ? '' : String(v); text.value = labelOf(hidden.value); } });
    Object.defineProperty(wrap, 'id', { get: () => text.id, set: (v) => { text.id = v; } }); // a <label for> reaches the text box
    wrap.text = text;
    return wrap;
  };

  ui.tagSuggest = function (el, getTags) {
    const segment = () => {
      const before = el.value.slice(0, el.selectionStart);
      const i = before.lastIndexOf(',');
      return { start: i + 1, q: norm(before.slice(i + 1)).replace(/^#/, '') };
    };
    const used = () => new Set(el.value.split(',').map((t) => norm(t).replace(/^#/, '')));
    ui.suggest(el, {
      tabPicks: true,
      query: () => segment().q,
      items: (q) => {
        const have = used();
        return filterItems(getTags().filter((t) => !have.has(t)).map((t) => ({ label: t })), q);
      },
      pick: (it) => {
        const s = segment();
        const after = el.value.slice(el.selectionStart).replace(/^\s*,?\s*/, '');
        const head = el.value.slice(0, s.start).replace(/\s+$/, '');
        const lead = head ? head + ' ' : '';
        el.value = lead + it.label + ', ' + after;
        const pos = (lead + it.label + ', ').length;
        el.setSelectionRange(pos, pos);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    return el;
  };
})();
