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
     * tapping a Story button opens the phone's share sheet (Instagram / Facebook / Save Image) at once; elsewhere the
     * image is put on the clipboard and the app's site is opened ---- */
    const storyReady = ui.shareImages.story(post).then((blob) => ({ blob, file: new File([blob], fileBase + '-story.png', { type: 'image/png' }) }));
    storyReady.catch(() => { /* reported when a Story button is used */ });

    async function copyImage(blob) {
      try {
        if (navigator.clipboard && window.ClipboardItem && window.isSecureContext) {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          return true;
        }
      } catch (e) { /* not allowed: the file is downloaded instead */ }
      return false;
    }

    // app: { name, webUrl (opened when there is no share sheet), phoneUrl (opens the app's story screen on a phone) }
    async function shareStory(btn, app) {
      btn.disabled = true;
      try {
        // A phone: copy the image (while the tap is still fresh), then jump straight to the app's story screen,
        // where it is offered as "Add sticker". Web pages cannot hand an image to Instagram any more directly.
        if (isPhone() && app.phoneUrl && await copyImage(storyReady.then((r) => r.blob))) {
          say('Image copied. In ' + app.name + ', tap \u201cAdd sticker\u201d (or paste) to put it in the story.');
          return void (location.href = app.phoneUrl);
        }
        const { blob, file } = await storyReady;
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title: post.author.display_name + ' on Facebuko' });
            return say('Choose ' + app.name + ' in the share sheet.');
          } catch (e) {
            if (e && e.name === 'AbortError') return say('');
          }
        }
        const copied = await copyImage(blob);
        if (!copied) download(blob, file.name);
        open(app.webUrl);
        say(copied ? 'The story image is on your clipboard. Create a story in ' + app.name + ' and paste it.' : 'Saved ' + file.name + '. Create a story in ' + app.name + ' and pick the image.');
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

    const targets = [
      { label: 'Facebook Post', mark: 'f', cls: 'fb', run: () => { open('https://www.facebook.com/sharer/sharer.php?u=' + q(url)); if (!attached) say('Facebook cannot read a preview from this link; use the cover image below.'); } },
      { label: 'Facebook Story', mark: 'f', cls: 'fb', run: (b) => shareStory(b, { name: 'Facebook', webUrl: 'https://www.facebook.com/stories/create' }) },
      { label: 'Instagram Story', mark: 'ig', cls: 'ig', run: (b) => shareStory(b, { name: 'Instagram', webUrl: 'https://www.instagram.com/', phoneUrl: 'instagram://story-camera' }) },
      { label: 'Messenger', mark: 'm', cls: 'ms', run: messenger },
      { label: 'Threads', mark: '@', cls: 'th', run: () => { open('https://www.threads.net/intent/post?text=' + q(text) + '&url=' + q(url)); if (!attached) say('Attach the cover image to your Threads post.'); } },
      { label: 'X', mark: 'X', cls: 'x', run: () => { open('https://twitter.com/intent/tweet?text=' + q(text) + '&url=' + q(url)); if (!attached) say('Attach the cover image to your post on X.'); } }
    ];
    const list = h('ul', { class: 'share-targets' }, targets.map((t) => {
      const b = h('button', { type: 'button', class: 'share-target' }, h('span', { class: 'share-mark share-' + t.cls, 'aria-hidden': 'true' }, t.mark), h('span', null, t.label));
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
})();
