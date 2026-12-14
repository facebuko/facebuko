/* "Share" for a post: a dialog on wide screens, a bottom sheet on phones (the same <dialog>, restyled in CSS).
 * The link is the author's profile with the post id as the target: <page>#/profile/<handle>#<post id>.
 * Opening it shows the author's timeline scrolled to that post.
 * Share to: Facebook Story and Instagram Story (a 1080x1920 image, see share-image.js), and Messenger, Threads
 * and X (the link, plus a cover image that follows the author's profile cover). */
(function () {
  'use strict';
  const FB = window.FB;
  const h = FB.h;
  const ui = (FB.ui = FB.ui || {});

  // Served by server.js (or functions/p/[id].js with Supabase): /p/<post id> carries the Open Graph preview and then
  // opens the post. Otherwise (a file or another web server) there is no page to hold the preview, so the link opens
  // the author's timeline at the post.
  const hasPreviewPage = () => !!FB.remote || (FB.config.backend === 'supabase' && !!FB.config.previewPages);
  ui.postShareUrl = (post) => (hasPreviewPage() ? location.origin + '/p/' + (post.slug || post.id) : location.href.split('#')[0] + '#/profile/' + post.author.handle + '#' + post.id);

  // Clipboard API where it exists, otherwise select the text and use the old copy command.
  async function copyText(text, field) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* fall back below */ }
    if (field) {
      field.focus();
      field.select();
    }
    try { return document.execCommand('copy'); } catch (e) { return false; }
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const open = (url) => window.open(url, '_blank', 'noopener,noreferrer');

  ui.sharePost = function (post, opts = {}) {
    // The first action in the dialog (copy, or any target) counts as one share.
    let counted = false;
    const countShare = () => {
      if (counted) return;
      counted = true;
      FB.api.track(post, 'share').then((stats) => { if (stats && opts.onShared) opts.onShared(stats); });
    };
    const url = ui.postShareUrl(post);
    const snippet = post.title || FB.markup.plain(post.body || '', 120) || 'A post by ' + post.author.display_name;
    const text = post.author.display_name + ': ' + snippet;
    const fileBase = 'facebuko-' + post.author.handle + '-' + post.id.slice(0, 8);
    const q = encodeURIComponent;

    const dialog = h('dialog', { class: 'share-dialog', 'aria-labelledby': 'share-title' });
    const close = h('button', { type: 'button', class: 'share-close', 'aria-label': 'Close' }, '\u00d7');
    const field = h('input', { type: 'text', readonly: true, value: url, 'aria-label': 'Link to this post' });
    const copy = h('button', { type: 'button', class: 'btn btn-primary' }, 'Copy link');
    const status = h('p', { class: 'share-status', role: 'status' });
    let timer = null;
    const say = (...parts) => status.replaceChildren(...parts.flat().filter((x) => x !== null && x !== undefined && x !== ''));

    copy.addEventListener('click', async () => {
      countShare();
      const ok = await copyText(url, field);
      say(ok ? 'Link copied.' : 'Press Ctrl+C to copy the link.');
      copy.textContent = ok ? 'Copied' : 'Copy link';
      if (!ok) field.select();
      clearTimeout(timer);
      timer = setTimeout(() => { copy.textContent = 'Copy link'; }, 2500);
    });
    field.addEventListener('focus', () => field.select());
    close.addEventListener('click', () => dialog.close());
    // A click on the dimmed backdrop (the dialog element itself, outside its content) closes it.
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => { clearTimeout(timer); dialog.remove(); });

    /* ---- link preview (Messenger, Threads, X read it from the link's Open Graph tags) ---- */
    let coverBlob = null;
    const attached = hasPreviewPage(); // the preview is saved and served with the link, nothing to attach
    const coverImg = h('img', { class: 'share-cover-img', alt: 'Link preview', width: 1200, height: 630 });
    const coverSave = attached ? null : h('button', { type: 'button', class: 'btn btn-small', disabled: true }, 'Save cover image');
    const coverNote = h('p', { class: 'meta' }, attached ? 'Link preview, saved with the link.'
      : 'Cover for the link (1200 \u00d7 630). Messenger, Threads and X cannot read a preview from this link, so attach this image to the post.');
    const coverBox = h('div', { class: 'share-cover', hidden: true }, coverImg, coverNote, coverSave);
    if (coverSave) coverSave.addEventListener('click', () => coverBlob && download(coverBlob, fileBase + '-cover.jpg'));
    ui.shareImages.cover(post).then(async ({ blob, url: dataUrl }) => {
      coverBlob = blob;
      coverImg.src = dataUrl;
      coverBox.hidden = false;
      if (coverSave) coverSave.disabled = false;
      // Rebuilt at share time (by the admin) so the preview always matches the post as it is now.
      else if (FB.api.canPublishCover() && !(await FB.api.publishCover(post))) coverNote.textContent = 'The link preview could not be saved; the link still works.';
    }, () => { /* no cover: the link still works */ });

    /* ---- Stories: a 1080 x 1920 image of the post with every comment. It is prepared as soon as the dialog opens, so
     * tapping a Story button opens the phone's share sheet at once and the person chooses where it goes; without a
     * share sheet the image is saved as a file ---- */
    const storyReady = ui.shareImages.story(post).then((blob) => ({ blob, file: new File([blob], fileBase + '-story.png', { type: 'image/png' }) }));
    storyReady.catch(() => { /* reported when a Story button is used */ });

    // help: what to do next with the saved file (shown when there is no share sheet)
    async function shareStory(btn, where, help) {
      btn.disabled = true;
      try {
        const { blob, file } = await storyReady;
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title: post.author.display_name + ' on Facebuko' });
            return say('Choose ' + where + ' in the share sheet.');
          } catch (e) {
            if (e && e.name === 'AbortError') return say('');
          }
        }
        download(blob, file.name);
        say('Saved ' + file.name + ' (1080 \u00d7 1920). ', help);
      } catch (err) {
        say(err.message || 'The story image could not be created.');
      } finally {
        btn.disabled = false;
      }
    }

    /* ---- link shares ---- */
    function messenger() {
      if (isPhone()) {
        location.href = 'fb-messenger://share/?link=' + q(url);
        return say('Opening Messenger\u2026');
      }
      const appId = FB.config.facebookAppId;
      if (appId) return open('https://www.facebook.com/dialog/send?app_id=' + q(appId) + '&link=' + q(url) + '&redirect_uri=' + q('https://www.facebook.com/'));
      copyText(url, field).then((ok) => {
        open('https://www.messenger.com/');
        say(ok ? 'Link copied. Paste it into a Messenger chat.' : 'Copy the link above and paste it into a Messenger chat.');
      });
    }

    const fbStories = h('a', { href: 'https://www.facebook.com/stories/create', target: '_blank', rel: 'noopener noreferrer' }, 'Open Facebook Stories');
    const targets = [
      { label: 'Facebook Post', cls: 'fb', run: () => { open('https://www.facebook.com/sharer/sharer.php?u=' + q(url)); if (!attached) say('Facebook cannot read a preview from this link; use the cover image below.'); } },
      { label: 'Facebook Story', cls: 'fb', run: (b) => shareStory(b, 'Facebook (Story)', ['Open Facebook \u2192 Create story and pick the image. ', fbStories]) },
      { label: 'Instagram Story', cls: 'ig', run: (b) => shareStory(b, 'Instagram (Story)', 'Open Instagram \u2192 + \u2192 Story and pick the image.') },
      { label: 'Messenger', cls: 'ms', run: messenger },
      { label: 'Threads', cls: 'th', run: () => { open('https://www.threads.net/intent/post?text=' + q(text) + '&url=' + q(url)); if (!attached) say('Attach the cover image to your Threads post.'); } },
      { label: 'X', cls: 'x', run: () => { open('https://twitter.com/intent/tweet?text=' + q(text) + '&url=' + q(url)); if (!attached) say('Attach the cover image to your post on X.'); } }
    ];
    const list = h('ul', { class: 'share-targets' }, targets.map((t) => {
      const b = h('button', { type: 'button', class: 'share-target' }, h('span', { class: 'share-mark share-' + t.cls, 'aria-hidden': 'true' }), h('span', null, t.label));
      b.addEventListener('click', () => { countShare(); t.run(b); });
      return h('li', null, b);
    }));

    dialog.append(
      h('div', { class: 'share-grip', 'aria-hidden': 'true' }),
      h('header', { class: 'share-head' }, h('h2', { id: 'share-title' }, 'Share'), close),
      h('div', { class: 'share-preview' }, ui.avatar(post.author, 'xs'),
        h('div', null, h('strong', null, post.author.display_name), h('p', { class: 'meta' }, snippet))),
      h('div', { class: 'share-link' }, field, copy),
      h('p', { class: 'share-sub' }, 'Share to'),
      list,
      status,
      coverBox
    );
    document.body.append(dialog);
    dialog.showModal();
    copy.focus();
  };

  // Share a person's, page's or group's page: the same dialog. The link is /u/<handle> (/g/<address> for a group) when there is a preview page.
  // `o` says what differs: { entity, name, sub, avatar, path, hash, handle, kind, cover(), publish(), story() }.
  function shareEntity(o) {
    const attached = hasPreviewPage();
    const url = attached ? location.origin + o.path + encodeURIComponent(o.handle) : location.href.split('#')[0] + o.hash + o.handle;
    const text = o.name + ' on Facebuko' + (o.tagline ? ': ' + o.tagline : '');
    const fileBase = 'facebuko-' + o.handle;
    const q = encodeURIComponent;

    const dialog = h('dialog', { class: 'share-dialog', 'aria-labelledby': 'share-title' });
    const close = h('button', { type: 'button', class: 'share-close', 'aria-label': 'Close' }, '\u00d7');
    const field = h('input', { type: 'text', readonly: true, value: url, 'aria-label': 'Link to this ' + o.kind });
    const copy = h('button', { type: 'button', class: 'btn btn-primary' }, 'Copy link');
    const status = h('p', { class: 'share-status', role: 'status' });
    const say = (...parts) => status.replaceChildren(...parts.flat().filter((x) => x !== null && x !== undefined && x !== ''));

    let coverBlob = null;
    const coverImg = h('img', { class: 'share-cover-img', alt: 'Link preview', width: 1200, height: 630 });
    const coverSave = attached ? null : h('button', { type: 'button', class: 'btn btn-small', disabled: true }, 'Save cover image');
    const coverNote = h('p', { class: 'meta' }, attached ? 'Link preview, saved with the link.'
      : 'Cover for the link (1200 \u00d7 630). Messenger, Threads and X cannot read a preview from this link, so attach this image to the post.');
    const coverBox = h('div', { class: 'share-cover', hidden: true }, coverImg, coverNote, coverSave);
    if (coverSave) coverSave.addEventListener('click', () => coverBlob && download(coverBlob, fileBase + '-cover.jpg'));
    ui.shareImages[o.coverFn](o.entity).then(async ({ blob, url: dataUrl }) => {
      coverBlob = blob;
      coverImg.src = dataUrl;
      coverBox.hidden = false;
      if (coverSave) coverSave.disabled = false;
      else if (FB.api.canPublishCover() && !(await o.publish(o.entity))) coverNote.textContent = 'The link preview could not be saved; the link still works.';
    }, () => { /* no cover: the link still works */ });

    // Stories show the stats, so they are drawn once the counts are known.
    const storyReady = o.story()
      .then((blob) => ({ blob, file: new File([blob], fileBase + '-story.png', { type: 'image/png' }) }));
    storyReady.catch(() => { /* reported when a Story button is used */ });
    async function shareStory(btn, where, help) {
      btn.disabled = true;
      try {
        const { blob, file } = await storyReady;
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title: o.name + ' on Facebuko' });
            return say('Choose ' + where + ' in the share sheet.');
          } catch (e) {
            if (e && e.name === 'AbortError') return say('');
          }
        }
        download(blob, file.name);
        say('Saved ' + file.name + ' (1080 \u00d7 1920). ', help);
      } catch (err) {
        say(err.message || 'The story image could not be created.');
      } finally {
        btn.disabled = false;
      }
    }

    let timer = null;
    copy.addEventListener('click', async () => {
      const ok = await copyText(url, field);
      say(ok ? 'Link copied.' : 'Press Ctrl+C to copy the link.');
      copy.textContent = ok ? 'Copied' : 'Copy link';
      if (!ok) field.select();
      clearTimeout(timer);
      timer = setTimeout(() => { copy.textContent = 'Copy link'; }, 2500);
    });
    field.addEventListener('focus', () => field.select());
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => { clearTimeout(timer); dialog.remove(); });

    function messenger() {
      if (isPhone()) {
        location.href = 'fb-messenger://share/?link=' + q(url);
        status.textContent = 'Opening Messenger\u2026';
        return;
      }
      const appId = FB.config.facebookAppId;
      if (appId) return open('https://www.facebook.com/dialog/send?app_id=' + q(appId) + '&link=' + q(url) + '&redirect_uri=' + q('https://www.facebook.com/'));
      copyText(url, field).then((ok) => {
        open('https://www.messenger.com/');
        status.textContent = ok ? 'Link copied. Paste it into a Messenger chat.' : 'Copy the link above and paste it into a Messenger chat.';
      });
    }

    const fbStories = h('a', { href: 'https://www.facebook.com/stories/create', target: '_blank', rel: 'noopener noreferrer' }, 'Open Facebook Stories');
    const targets = [
      { label: 'Facebook Post', cls: 'fb', run: () => { open('https://www.facebook.com/sharer/sharer.php?u=' + q(url)); if (!attached) say('Facebook cannot read a preview from this link; use the cover image below.'); } },
      { label: 'Facebook Story', cls: 'fb', run: (b) => shareStory(b, 'Facebook (Story)', ['Open Facebook \u2192 Create story and pick the image. ', fbStories]) },
      { label: 'Instagram Story', cls: 'ig', run: (b) => shareStory(b, 'Instagram (Story)', 'Open Instagram \u2192 + \u2192 Story and pick the image.') },
      { label: 'Messenger', cls: 'ms', run: messenger },
      { label: 'Threads', cls: 'th', run: () => { open('https://www.threads.net/intent/post?text=' + q(text) + '&url=' + q(url)); if (!attached) say('Attach the cover image to your Threads post.'); } },
      { label: 'X', cls: 'x', run: () => { open('https://twitter.com/intent/tweet?text=' + q(text) + '&url=' + q(url)); if (!attached) say('Attach the cover image to your post on X.'); } }
    ];
    const list = h('ul', { class: 'share-targets' }, targets.map((t) => {
      const b = h('button', { type: 'button', class: 'share-target' }, h('span', { class: 'share-mark share-' + t.cls, 'aria-hidden': 'true' }), h('span', null, t.label));
      b.addEventListener('click', () => t.run(b));
      return h('li', null, b);
    }));

    dialog.append(
      h('div', { class: 'share-grip', 'aria-hidden': 'true' }),
      h('header', { class: 'share-head' }, h('h2', { id: 'share-title' }, 'Share'), close),
      h('div', { class: 'share-preview' }, o.avatar,
        h('div', null, h('strong', null, o.name), h('p', { class: 'meta' }, o.sub))),
      h('div', { class: 'share-link' }, field, copy),
      h('p', { class: 'share-sub' }, 'Share to'),
      list,
      status,
      coverBox
    );
    document.body.append(dialog);
    dialog.showModal();
    copy.focus();
  }

  ui.shareProfile = (profile) => shareEntity({
    entity: profile, kind: 'profile', name: profile.display_name, tagline: profile.tagline, sub: profile.tagline || '@' + profile.handle,
    avatar: ui.avatar(profile, 'xs'), handle: profile.handle, path: '/u/', hash: '#/profile/', coverFn: 'profileCover',
    publish: (p) => FB.api.publishProfileCover(p),
    story: () => FB.api.profileStats(profile.id).catch(() => null).then((stats) => ui.shareImages.profileStory(profile, stats))
  });

  ui.shareGroup = (group) => {
    const members = (FB.api.ctx.membersOf.get(group.id) || []).length;
    return shareEntity({
      entity: group, kind: 'group', name: group.name, tagline: group.tagline, sub: group.tagline || 'Group \u00b7 ' + FB.plural(members, 'member'),
      avatar: ui.groupAvatar(group, 'xs'), handle: group.slug, path: '/g/', hash: '#/group/', coverFn: 'groupCover',
      publish: (g) => FB.api.publishGroupCover(g),
      story: () => ui.shareImages.groupStory(group, members)
    });
  };
})();
