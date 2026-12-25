/* Form fields for each post type. Used by the composer and the admin post form.
 * ui.kindFields(kind, existingMedia, { excludeId }) -> { el, read() } where read()
 * returns the raw media object; FB.media.normalize() validates it on save. */
(function () {
  'use strict';
  const FB = window.FB;
  const h = FB.h;
  const ui = (FB.ui = FB.ui || {});

  function labelled(label, control, hint) {
    control.id = FB.nextId('mf');
    return h('div', { class: 'field' }, h('label', { for: control.id }, label), control, hint ? h('small', { class: 'hint' }, hint) : null);
  }
  const text = (value, attrs) => h('input', { type: 'text', value: value || '', autocomplete: 'off', ...attrs });
  const choice = (options, value) => h('select', null, options.map(([v, l]) => h('option', { value: v, selected: v === value }, l)));
  const LAYOUTS = [
    ['hero', 'One wide photo on top, squares below'],
    ['side', 'One tall photo on the left, 2 squares on the right'],
    ['grid', 'Four squares (2 x 2)'],
    ['duo', 'Two portrait photos side by side, same height']
  ];

  // "Tagged (optional)": the people and pages in a photo, video, gallery or carousel. A hidden field holds the
  // ids (comma separated) so drafts can save and restore them.
  function taggedPicker(existing, excludeId) {
    const store = h('input', { type: 'hidden', value: (existing.tagged || []).join(',') });
    const chips = h('div', { class: 'chips' });
    const box = h('input', { type: 'text', autocomplete: 'off', placeholder: 'Type a name or @handle\u2026' });
    box.id = FB.nextId('mf');
    const ids = () => store.value.split(',').filter((id) => FB.api.ctx.profiles.has(id));
    const paint = () => chips.replaceChildren(...ids().map((id) => {
      const p = FB.api.ctx.profiles.get(id);
      return h('span', { class: 'chip' }, p.display_name, ' ',
        h('button', { type: 'button', class: 'chip-x', 'aria-label': 'Remove ' + p.display_name, onclick: () => { store.value = ids().filter((x) => x !== id).join(','); paint(); } }, '\u00d7'));
    }));
    store.addEventListener('input', paint);
    paint();
    ui.suggest(box, {
      items: (q) => {
        const n = q.trim().toLowerCase().replace(/^@/, '');
        const have = ids();
        return [...FB.api.ctx.profiles.values()]
          .filter((p) => p.id !== excludeId && !have.includes(p.id) && (!n || (p.display_name + ' ' + p.handle).toLowerCase().includes(n)))
          .sort((a, b) => a.display_name.localeCompare(b.display_name))
          .map((p) => ({ label: p.display_name, detail: '@' + p.handle, id: p.id }));
      },
      pick: (it) => { store.value = [...ids(), it.id].join(','); box.value = ''; paint(); }
    });
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
    const el = h('div', { class: 'field' }, h('label', { for: box.id }, 'Tagged (optional)'), chips, box, store,
      h('small', { class: 'hint' }, 'The people or pages in this post. Each one gets "was tagged" in their Recent Activity.'));
    return { el, ids };
  }

  ui.kindFields = function (kind, media, { excludeId } = {}) {
    const existing = (media && Object.keys(media).length && (FB.media.clean({ kind, media }) || {}).media) || {};
    const first = (existing.images && existing.images[0]) || {};
    const c = {};
    let rows = [];
    let read = () => ({});

    switch (kind) {
      case 'photo':
      case 'avatar': {
        // Uploaded, not linked. A hidden field holds the image so drafts can save and restore it;
        // a photo saved earlier as a link is kept until removed or replaced.
        c.url = h('input', { type: 'hidden', value: first.url || '' });
        c.alt = text(first.alt, { placeholder: 'Describe the photo (for screen readers)' });
        const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif' });
        const preview = h('span', { class: 'photo-preview' });
        const paint = () => preview.replaceChildren(c.url.value ? h('img', { class: 'cover-preview', src: c.url.value, alt: kind === 'avatar' ? 'Profile picture preview' : 'Photo preview', width: 120 }) : '');
        paint();
        c.url.addEventListener('input', paint);
        file.addEventListener('change', () => {
          if (!file.files[0]) return;
          const image = kind === 'avatar' ? ui.squareImage(file.files[0], 400) : ui.fitImage(file.files[0], 1200);
          image.then((url) => { c.url.value = url; paint(); }, (e) => ui.flash(e.message, 'error'));
        });
        const clear = h('button', { type: 'button', class: 'btn btn-small' }, 'Remove photo');
        clear.addEventListener('click', () => { c.url.value = ''; file.value = ''; paint(); });
        rows = [
          labelled(kind === 'avatar' ? 'Profile picture' : 'Photo', file, kind === 'avatar'
            ? 'Uploaded, cropped square and saved as the author\u2019s profile picture as well as in this post.'
            : 'Uploaded and stored with the post. The source is the post\u2019s Source (optional) field.'),
          h('div', { class: 'field' }, preview, ' ', clear, c.url),
          labelled('Photo description', c.alt)
        ];
        read = () => ({ url: c.url.value, alt: c.alt.value });
        break;
      }
      case 'gallery':
        c.urls = h('textarea', { rows: 5, placeholder: 'https://example.com/1.jpg\nhttps://example.com/2.jpg' }, (existing.images || []).map((i) => i.url).join('\n'));
        c.layout = choice(LAYOUTS, existing.layout || 'hero');
        rows = [
          labelled('Photo links', c.urls, `One https:// address per line (2 to ${FB.media.MAX_GALLERY}). With more photos than fit, the last square shows how many are left.`),
          labelled('Layout', c.layout, 'Most layouts need 3 or more photos (2 photos are two squares, or two portraits with the portrait layout, which shows only the first two).')
        ];
        read = () => ({ urls: c.urls.value, layout: c.layout.value });
        break;
      case 'carousel':
        c.urls = h('textarea', { rows: 5, placeholder: 'https://example.com/1.jpg\nhttps://example.com/2.jpg' }, (existing.images || []).map((i) => i.url).join('\n'));
        c.shape = choice(FB.media.CAROUSEL_SHAPES, existing.shape || 'square');
        rows = [
          labelled('Photo links', c.urls, `One https:// address per line (2 to ${FB.media.MAX_GALLERY}). Photos are linked, not uploaded, and may be any size.`),
          labelled('Slide shape', c.shape, 'Every slide is cropped to fill this frame as a thumbnail. Double-click a slide to see the photo at its original size.')
        ];
        read = () => ({ urls: c.urls.value, shape: c.shape.value });
        break;
      case 'video':
        c.input = h('textarea', { rows: 2, placeholder: 'Paste a YouTube, Instagram or TikTok link, direct MP4/WebM address, or embed code' }, existing.provider ? FB.media.watchUrl(existing) : '');
        c.orientation = choice([['', 'Automatic'], ['landscape', 'Landscape (16:9)'], ['portrait', 'Portrait (9:16)'], ['square', 'Square (1:1)'], ['fourfive', 'Portrait (4:5)'], ['wide', 'Wide (1.91:1)']], existing.orientation || '');
        // Optional clip, kept as a data URL in a hidden field (so drafts restore it).
        c.file = h('input', { type: 'hidden', value: existing.file || '' });
        const vfile = h('input', { type: 'file', accept: 'video/mp4,video/webm' });
        const vpreview = h('span', { class: 'photo-preview' });
        const vpaint = () => vpreview.replaceChildren(c.file.value ? h('video', { class: 'cover-preview', src: c.file.value, controls: true, muted: true, width: 160 }) : '');
        vpaint();
        c.file.addEventListener('input', vpaint);
        vfile.addEventListener('change', () => {
          const f = vfile.files[0];
          if (!f) return;
          if (f.size > 5 * 1024 * 1024) { vfile.value = ''; return ui.flash('Choose a video of 5 MB or less.', 'error'); }
          const rd = new FileReader();
          rd.onload = () => { c.file.value = rd.result; vpaint(); };
          rd.onerror = () => ui.flash('The video could not be read.', 'error');
          rd.readAsDataURL(f);
        });
        const vclear = h('button', { type: 'button', class: 'btn btn-small' }, 'Remove video');
        vclear.addEventListener('click', () => { c.file.value = ''; vfile.value = ''; vpaint(); });
        rows = [
          labelled('Video link, file or embed code', c.input, 'Paste a provider link or embed, or a direct MP4/WebM address from the Media Library.'),
          labelled('Shape', c.orientation, 'Automatic: Shorts, Reels and TikTok are portrait; other YouTube videos are landscape. For an Instagram post, pick its own shape (Square, 4:5, Wide) to show just the video, without Instagram\u2019s header and footer.'),
          labelled('Video file (optional)', vfile, 'MP4 or WebM, 5 MB at most. When attached it plays in the feed instead of the embed, and the Reels export plays it in full before the comments appear.'),
          h('div', { class: 'field' }, vpreview, ' ', vclear, c.file)
        ];
        read = () => ({ input: c.input.value, orientation: c.orientation.value, file: c.file.value });
        break;
      case 'music':
        c.title = text(existing.title, { placeholder: 'Song title', maxlength: 120 });
        c.artist = text(existing.artist, { placeholder: 'Artist', maxlength: 120 });
        c.album = text(existing.album, { placeholder: 'Album', maxlength: 120 });
        // The cover is uploaded (no link field). It is kept in a hidden field so drafts can save and restore it;
        // a cover that was saved earlier as a link is kept as it is until removed or replaced.
        c.upload = h('input', { type: 'hidden', value: existing.cover || '' });
        c.cover_source = text(existing.cover_source, { placeholder: 'https://\u2026 where the cover image came from' });
        const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif' });
        const preview = h('span', { class: 'photo-preview' });
        const paint = () => preview.replaceChildren(c.upload.value ? h('img', { class: 'cover-preview', src: c.upload.value, alt: 'Cover preview', width: 80, height: 80 }) : '');
        paint();
        c.upload.addEventListener('input', paint); // a restored draft sets the hidden value and fires this
        file.addEventListener('change', () => {
          if (!file.files[0]) return;
          ui.squareImage(file.files[0], 400).then((url) => { c.upload.value = url; paint(); }, (e) => ui.flash(e.message, 'error'));
        });
        const clear = h('button', { type: 'button', class: 'btn btn-small' }, 'Remove cover');
        clear.addEventListener('click', () => { c.upload.value = ''; file.value = ''; paint(); });
        c.audio_url = text(existing.audio_url, { placeholder: 'https://example.com/song.mp3' });
        c.link = text(existing.link, { placeholder: 'https://open.spotify.com/track/...' });
        rows = [
          labelled('Title', c.title), labelled('Artist', c.artist), labelled('Album', c.album),
          labelled('Cover image (optional)', file, 'Cropped to a square and stored with the post.'),
          h('div', { class: 'field' }, preview, ' ', clear, c.upload),
          labelled('Cover image source (optional)', c.cover_source, 'Where the cover came from. Adds "uploads a cover image from \u2026" to Recent Activity.'),
          labelled('Audio file link (optional)', c.audio_url, 'A direct mp3/ogg/wav address makes the play button work in the post.'),
          labelled('Song link (optional)', c.link, 'Opens in a new tab.')
        ];
        read = () => ({
          title: c.title.value, artist: c.artist.value, album: c.album.value, audio_url: c.audio_url.value, link: c.link.value,
          cover: c.upload.value, cover_source: c.cover_source.value
        });
        break;
      case 'checkin':
        c.place = text(existing.place, { placeholder: 'Where are you?', maxlength: 120 });
        c.address = text(existing.address, { placeholder: 'Address or city (optional)', maxlength: 160 });
        rows = [labelled('Place', c.place), labelled('Address', c.address)];
        read = () => ({ place: c.place.value, address: c.address.value });
        break;
      case 'activity':
        c.action = choice(FB.media.ACTIVITIES, existing.action || 'watching');
        c.object = text(existing.object, { placeholder: 'Object or place', maxlength: 120, required: true });
        rows = [labelled('Activity', c.action), labelled('Object or place', c.object)];
        read = () => ({ action: c.action.value, object: c.object.value });
        break;
      case 'friend': {
        const people = [...FB.api.ctx.profiles.values()].filter((p) => p.id !== excludeId).sort((a, b) => a.display_name.localeCompare(b.display_name));
        c.friend = ui.combo({ name: 'friend', value: existing.friend_id || '', placeholder: 'Type a name or @handle\u2026', options: people.map((p) => ({ value: p.id, label: `${p.display_name} (@${p.handle})` })) });
        rows = [labelled('Added as a friend', c.friend, 'Shows as "<author> and <this profile> are now friends".')];
        read = () => ({ friend_id: c.friend.value });
        break;
      }
      case 'follow': {
        const people = [...FB.api.ctx.profiles.values()].filter((p) => p.id !== excludeId).sort((a, b) => a.display_name.localeCompare(b.display_name));
        c.follow = ui.combo({ name: 'follow', value: existing.follow_id || '', placeholder: 'Type a name or @handle\u2026', options: people.map((p) => ({ value: p.id, label: `${p.display_name} (@${p.handle})` })) });
        rows = [labelled('Follows', c.follow, 'Shows as "<author> follows <this profile>". The order is the same in both profiles\u2019 Recent Activity.')];
        read = () => ({ follow_id: c.follow.value });
        break;
      }
      case 'feeling': {
        // A grid of emoji, each with its feeling; pick one.
        const name = FB.nextId('feel');
        const chosen = existing.feeling || '';
        const grid = h('div', { class: 'feelings', role: 'radiogroup', 'aria-label': 'How are you feeling?' },
          FB.media.FEELINGS.map(([id, emoji, label]) =>
            h('label', { class: 'feeling-option' },
              h('input', { type: 'radio', name, value: id, checked: id === chosen }),
              h('span', { class: 'feeling-pick', title: 'feeling ' + label },
                h('span', { class: 'feeling-emoji', 'aria-hidden': 'true' }, emoji),
                h('span', { class: 'feeling-label' }, label)))));
        rows = [h('fieldset', { class: 'feelings-set' }, h('legend', null, 'Feeling'), grid)];
        read = () => ({ feeling: (grid.querySelector('input:checked') || {}).value });
        break;
      }
      case 'breaking': {
        c.headline = text(existing.headline, { placeholder: 'e.g. Signal No. 3 raised over Cebu', maxlength: 120 });
        c.sub = text(existing.sub, { placeholder: 'Optional second line', maxlength: 160 });
        c.source = text(existing.source, { placeholder: 'Source name (defaults to the author)', maxlength: 60 });
        c.asof = text(FB.toInputDate(existing.asof || new Date().toISOString()), { type: 'datetime-local' });
        c.accent = choice(FB.media.BREAKING_ACCENTS, existing.accent || 'red');
        c.news_source = text(existing.news_source, { placeholder: 'https://\u2026 the news article this was lifted from' });
        // The background photo is uploaded (no link field); a hidden field holds it so drafts can save and restore it.
        // A photo saved earlier as a link is kept until removed or replaced.
        c.image = h('input', { type: 'hidden', value: existing.image || '' });
        c.image_source = text(existing.image_source, { placeholder: 'https://\u2026 where the background photo was taken or found' });
        const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif' });
        const preview = h('span', { class: 'photo-preview' });
        const paint = () => preview.replaceChildren(c.image.value ? h('img', { class: 'cover-preview', src: c.image.value, alt: 'Background photo preview', width: 120 }) : '');
        paint();
        c.image.addEventListener('input', paint);
        file.addEventListener('change', () => {
          if (!file.files[0]) return;
          ui.fitImage(file.files[0], 1000).then((url) => { c.image.value = url; paint(); }, (e) => ui.flash(e.message, 'error'));
        });
        const clear = h('button', { type: 'button', class: 'btn btn-small' }, 'Remove photo');
        clear.addEventListener('click', () => { c.image.value = ''; file.value = ''; paint(); });
        rows = [
          labelled('Headline', c.headline, 'Short and in plain words; it is shown in capital letters on a square card.'),
          labelled('Subhead', c.sub),
          labelled('Source name', c.source, 'Shown in the bottom bar; it links to the news source below when one is given.'),
          labelled('News source (optional)', c.news_source, 'The actual news source the story was lifted from. Adds "cites \u2026 as the news source" to Recent Activity.'),
          labelled('As of', c.asof, 'Shown as "As of 2:30 PM".'),
          labelled('Accent color', c.accent),
          labelled('Background photo (optional)', file, 'Uploaded and stored with the post. Without one the card uses a dark news background.'),
          h('div', { class: 'field' }, preview, ' ', clear, c.image),
          labelled('Background photo source (optional)', c.image_source, 'Where the photo was taken or found. Adds "cites \u2026 as the photo source" to Recent Activity.')
        ];
        read = () => ({ headline: c.headline.value, sub: c.sub.value, source: c.source.value, news_source: c.news_source.value, asof: c.asof.value, accent: c.accent.value, image: c.image.value, image_source: c.image_source.value });
        break;
      }
      case 'wrote': {
        // Recipient: any other person or page, or a group the author is a member of.
        const ctx = FB.api.ctx;
        const people = [...ctx.profiles.values()].filter((p) => p.id !== excludeId).sort((a, b) => a.display_name.localeCompare(b.display_name));
        const groups = [...ctx.groups.values()].filter((g) => (ctx.membersOf.get(g.id) || []).includes(excludeId)).sort((a, b) => a.name.localeCompare(b.name));
        const was = existing.to_type ? existing.to_type + ':' + existing.to_id : '';
        c.to = ui.combo({
          name: 'to',
          value: was,
          placeholder: 'Type a person, page or group\u2026',
          options: [
            ...people.map((p) => ({ value: 'profile:' + p.id, label: `${p.display_name} (@${p.handle})` })),
            ...groups.map((g) => ({ value: 'group:' + g.id, label: g.name, detail: 'Group' }))
          ]
        });
        rows = [labelled('Write to', c.to, 'Shows as "<author> \u25b8 <recipient>" and appears on the recipient\u2019s timeline or in the group. Group posts need a member as the author.')];
        read = () => {
          const [to_type, to_id] = c.to.value.split(':');
          return { to_type, to_id };
        };
        break;
      }
      case 'milestone': {
        c.title = text(existing.title, { placeholder: 'e.g. Started a new job at Cebu Web Studio', maxlength: 100 });
        c.category = choice(FB.media.MILESTONES, existing.category || 'work');
        c.when = text(existing.when || FB.toInputDate(new Date().toISOString()).slice(0, 10), { type: 'date' });
        c.place = text(existing.place, { placeholder: 'Where (optional)', maxlength: 120 });
        // Uploaded, not linked; a hidden field holds the image so drafts can save and restore it.
        // A photo saved earlier as a link is kept until removed or replaced.
        c.image = h('input', { type: 'hidden', value: existing.image || '' });
        const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif' });
        const preview = h('span', { class: 'photo-preview' });
        const paint = () => preview.replaceChildren(c.image.value ? h('img', { class: 'cover-preview', src: c.image.value, alt: 'Photo preview', width: 120 }) : '');
        paint();
        c.image.addEventListener('input', paint);
        file.addEventListener('change', () => {
          if (!file.files[0]) return;
          ui.fitImage(file.files[0], 1000).then((url) => { c.image.value = url; paint(); }, (e) => ui.flash(e.message, 'error'));
        });
        const clear = h('button', { type: 'button', class: 'btn btn-small' }, 'Remove photo');
        clear.addEventListener('click', () => { c.image.value = ''; file.value = ''; paint(); });
        rows = [
          labelled('Milestone', c.title, 'A short headline. Tell the story in the text box above.'),
          labelled('Category', c.category),
          labelled('When it happened', c.when),
          labelled('Place', c.place),
          labelled('Upload photo (optional)', file, 'Optional banner photo, stored with the post. Without one, the banner uses the category color.'),
          h('div', { class: 'field' }, preview, ' ', clear, c.image)
        ];
        read = () => ({ title: c.title.value, category: c.category.value, when: c.when.value, place: c.place.value, image: c.image.value });
        break;
      }
      case 'quote': {
        c.text = h('textarea', { rows: 3, maxlength: FB.media.QUOTE_MAX, placeholder: 'A short quote\u2026' }, existing.text || '');
        c.by = text(existing.by, { placeholder: 'Who said it (optional)', maxlength: 80 });
        const name = FB.nextId('qbg');
        const chosen = existing.bg || 1;
        const swatches = h('fieldset', { class: 'swatches' }, h('legend', null, 'Background'),
          Array.from({ length: FB.media.QUOTE_BACKGROUNDS }, (_, i) => i + 1).map((n) =>
            h('label', { class: 'swatch' }, h('input', { type: 'radio', name, value: n, checked: n === chosen }), h('span', { class: 'swatch-box q-' + n }, n))));
        rows = [labelled('Quote', c.text, `Keep it short (up to ${FB.media.QUOTE_MAX} characters). It is shown as a heading on the background you pick.`), labelled('Attribution', c.by), swatches];
        read = () => ({ text: c.text.value, by: c.by.value, bg: (swatches.querySelector('input:checked') || {}).value });
        break;
      }
      case 'join': {
        const groups = [...FB.api.ctx.groups.values()].sort((a, b) => a.name.localeCompare(b.name));
        c.group = choice([['', 'Choose a group\u2026'], ...groups.map((g) => [g.id, g.name])], existing.group_id || '');
        rows = [labelled('Group joined', c.group, 'The author becomes a member. Reads as "<author> joined the <group> group".')];
        read = () => ({ group_id: c.group.value });
        break;
      }
      case 'share': {
        c.what = choice([['link', 'a link'], ['post', 'a post'], ['photo', 'a photo'], ['gallery', 'a gallery']], existing.what || 'link');
        c.url = text(existing.url, { placeholder: 'https://example.com/the-original' });
        c.source = text(existing.source, { placeholder: 'Source name, e.g. Example News (optional)', maxlength: 80 });
        c.title = text(existing.title, { placeholder: 'Title of the original', maxlength: 160 });
        c.excerpt = h('textarea', { rows: 3, maxlength: 400, placeholder: 'A short excerpt (optional)' }, existing.excerpt || '');
        c.urls = h('textarea', { rows: 3, placeholder: 'https://example.com/1.jpg' }, (existing.images || []).map((i) => i.url).join('\n'));
        c.layout = choice(LAYOUTS, existing.layout || 'hero');
        // An optional uploaded photo shown above the title box (link or post); a hidden field holds it so drafts can save and restore it.
        c.picture = h('input', { type: 'hidden', value: existing.picture || '' });
        const pfile = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif' });
        const ppreview = h('span', { class: 'photo-preview' });
        const ppaint = () => ppreview.replaceChildren(c.picture.value ? h('img', { class: 'cover-preview', src: c.picture.value, alt: 'Media preview', width: 120 }) : '');
        ppaint();
        c.picture.addEventListener('input', ppaint);
        pfile.addEventListener('change', () => {
          if (!pfile.files[0]) return;
          ui.fitImage(pfile.files[0], 1200).then((url) => { c.picture.value = url; ppaint(); }, (e) => ui.flash(e.message, 'error'));
        });
        const pclear = h('button', { type: 'button', class: 'btn btn-small' }, 'Remove media');
        pclear.addEventListener('click', () => { c.picture.value = ''; pfile.value = ''; ppaint(); });
        rows = [
          labelled('Shared', c.what, 'Reads as "<author> shared a <type> from <source>".'),
          labelled('Original address', c.url, 'Where it came from (https://). Readers can open it from the card.'),
          labelled('Source name', c.source, 'Defaults to the website name.'),
          labelled('Title', c.title, 'Required for a link or post.'),
          labelled('Excerpt', c.excerpt),
          labelled('Media (optional)', pfile, 'For a link or post: a photo uploaded and shown above the title box, in the feed, Story and Reel.'),
          h('div', { class: 'field' }, ppreview, ' ', pclear, c.picture),
          labelled('Image links', c.urls, 'Photo: 1 link (required). Gallery: 2 or more, one per line. Link or post: an optional thumbnail.'),
          labelled('Gallery layout', c.layout, 'Only used for shared galleries.')
        ];
        read = () => ({ what: c.what.value, url: c.url.value, source: c.source.value, title: c.title.value, excerpt: c.excerpt.value, urls: c.urls.value, layout: c.layout.value, picture: c.picture.value });
        break;
      }
      default:
        break;
    }
    if (FB.media.TAGGABLE.includes(kind)) {
      const picker = taggedPicker(existing, excludeId);
      const own = read;
      rows = [...rows, picker.el];
      read = () => ({ ...own(), tagged: picker.ids() });
    }
    return { el: h('div', { class: 'kind-fields' }, rows), read };
  };
})();
