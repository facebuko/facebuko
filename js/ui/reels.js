/* Reels video of a post, drawn on a canvas and recorded in the browser (nothing is uploaded anywhere):
 *   ui.reels.render(post, { onProgress(0..1), signal }) -> Promise<{ blob, ext, mime, seconds, width, height }>
 * Vertical 1080x1920 (9:16). The background is the blurred, scaled link-cover photo of the post (first photo of an
 * album), else the author's photo, else the author's cover. The post stays on top and its comments are appended
 * below it, one by one, with their likes; the counts line follows the comments shown so far. Type is never shrunk:
 * when the comments no longer fit, the oldest are hidden behind a "+N more comments" line and later ones take their
 * place. A comment by the post's author is first typed into a comment box and sent with its button.
 * Timing: each item stays for its reading time (about 4 words a second, plus a beat for a picture, at least 1 s for
 * the post and 0.8 s for a comment, at most 8 s), then the video rests 2.5 s on the end. */
(function () {
  'use strict';
  const FB = window.FB;
  const ui = (FB.ui = FB.ui || {});

  const W = 1080;
  const H = 1920;
  const FPS = 30;
  const CARD_W = 960;
  const PAD = 36;
  const MARGIN = 250; // the top and bottom of a Reel are covered by the app's own controls
  const FADE = 0.3;
  const PBB_PREVIEW = 1.5; // the post frame rests this long before the video expands
  const PBB_EXPAND = 1;
  const PBB_END_DELAY = 3;
  const HOLD_POST = 1; // shortest time the post or a comment stays before the next one, however little there is to read
  const HOLD_NEXT = 0.8;
  const VIDEO_HOLD = 5; // time a video post's player card stays before the comments
  const HOLD_END = 2.5;
  const HOLD_MAX = 8;
  const READ_WPS = 4; // reading speed in words per second (about 240 a minute) plus a beat to take in the picture
  const MEDIA_READ = 1.2;
  const TYPE_CPS = 16; // typing speed, characters per second
  const TYPE_MIN = 1.2;
  const TYPE_MAX = 5;
  const PRESS = 0.3; // the Comment button is pressed this long before the comment appears
  const SWIPE = 0.45; // one carousel swipe
  const SLIDE_STAY = 1; // a carousel slide rests this long (scaled by the reading speed) before the next swipe
  const CAROUSEL_END = 0.5; // the last slide rests this long before the comments start
  const BITRATE = 12000000; // near-lossless for flat, mostly still frames, yet small once encoded
  const FORMATS = [
    ['video/mp4;codecs=avc1.640028', 'mp4'],
    ['video/mp4', 'mp4'],
    ['video/webm;codecs=vp9', 'webm'],
    ['video/webm;codecs=vp8', 'webm'],
  ];
  // With sound the audio codec is named too; an MP4 that only names H.264 can end up holding Opus, which many players mishandle.
  const AUDIO_FORMATS = [
    ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'mp4'],
    ['video/webm;codecs=vp9,opus', 'webm'],
    ['video/webm;codecs=vp8,opus', 'webm']
  ];

  const clamp = (n) => Math.max(0, Math.min(1, n));
  const ease = (n) => 1 - Math.pow(1 - clamp(n), 3);
  // A swipe: starts with the finger, ends settling softly (ease-in-out).
  const swipeEase = (n) => { const p = clamp(n); return p * p * p * (p * (p * 6 - 15) + 10); };
  const sum = (a) => a.reduce((n, x) => n + x, 0);
  const abortError = () => { const e = new Error('Cancelled.'); e.name = 'AbortError'; return e; };
  const videoDuration = (video) => {
    if (video && isFinite(video.duration)) return video.duration;
    const ranges = video && video.seekable;
    return ranges && ranges.length ? ranges.end(ranges.length - 1) : 0;
  };

  function seekVideo(video, time) {
    return new Promise((resolve, reject) => {
      if (Math.abs(video.currentTime - time) < 0.001) return resolve();
      let timer;
      const finish = (fn, value) => {
        clearTimeout(timer);
        video.removeEventListener('seeked', onSeeked);
        video.removeEventListener('error', onError);
        fn(value);
      };
      const onSeeked = () => finish(resolve);
      const onError = () => finish(reject, new Error('Could not seek to the final video frame.'));
      video.addEventListener('seeked', onSeeked, { once: true });
      video.addEventListener('error', onError, { once: true });
      timer = setTimeout(() => finish(reject, new Error('Timed out seeking to the final video frame.')), 5000);
      try {
        video.currentTime = time;
      } catch (err) {
        finish(reject, err);
      }
    });
  }

  function supportedFormat(withAudio) {
    if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return null;
    const f = (withAudio ? AUDIO_FORMATS : FORMATS).find(([mime]) => MediaRecorder.isTypeSupported(mime));
    return f ? { mime: f[0], ext: f[1] } : null;
  }

  // The blurred background, drawn once.
  async function background(post) {
    const K = ui.shareImages.kit;
    const author = post.author;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    let img = null;
    for (const src of [K.mediaSrc(post), ui.photoOf(author), ui.coverOf(author)]) {
      img = await K.load(src);
      if (img) break;
    }
    if (!img) {
      K.paintCover(ctx, 0, 0, W, H, author, null);
    } else if (typeof ctx.filter === 'string') {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      ctx.filter = 'blur(50px)';
      K.cropFill(ctx, img, -W * 0.1, -H * 0.1, W * 1.2, H * 1.2); // oversized so the blur never shows the edges
      ctx.filter = 'none';
    } else { // no canvas filters (Safari): shrink and enlarge in steps, which smooths the same way
      let w = 96;
      let h = Math.round((w * H) / W);
      let src = document.createElement('canvas');
      src.width = w;
      src.height = h;
      K.cropFill(src.getContext('2d'), img, 0, 0, w, h);
      while (w < W) {
        const next = document.createElement('canvas');
        w = Math.min(W, w * 2);
        h = Math.round((w * H) / W);
        next.width = w;
        next.height = h;
        const c = next.getContext('2d');
        c.imageSmoothingQuality = 'high';
        c.drawImage(src, 0, 0, w, h);
        src = next;
      }
      ctx.drawImage(src, 0, 0, W, H);
    }
    ctx.fillStyle = 'rgba(0, 0, 0, .38)';
    ctx.fillRect(0, 0, W, H);
    return canvas;
  }

  // Everything that does not change between frames: the layout, when each comment is typed and appears, and when it is hidden.
  async function prepare(post, settings) {
    const pbbRace = !!(settings && settings.pbbRace);
    const K = ui.shareImages.kit;
    if (pbbRace && (post.kind !== 'video' || !post.media || !post.media.file)) throw new Error('PBB Race mode requires a post with an uploaded MP4 or WebM video.');
    const speed = Math.min(1, Math.max(0.5, Number(settings && settings.speed) || 1));
    const typer = settings && 'typer' in settings ? settings.typer : post.author.id || post.author.handle;
    const probe = document.createElement('canvas').getContext('2d');
    const avail = Math.min(H - 80, Math.max(H - MARGIN * 2, Number(settings && settings.maxHeight) || 0));
    const [bg, t] = await Promise.all([background(post), K.thread(post, probe, CARD_W, PAD, { commentLikes: true, photoAsVideo: !!(settings && settings.photoAsVideo) })]);

    let plan = t.plan(1, t.count, 0);
    // A caption that would leave no room for comments is cut short (the only text that is ever shortened).
    for (const cap of [16, 10, 6]) {
      const fixed = plan.h - sum(plan.rows.map((r) => r.h)) - plan.rgap * Math.max(0, plan.rows.length - 1) - (plan.rows.length ? 24 + plan.gap : 0);
      if (fixed <= avail - 400) break;
      plan = t.plan(1, t.count, cap);
    }
    const { rows, rgap, gap, headCount } = plan;
    const head = plan.items.slice(0, headCount);
    const foot = plan.items.slice(headCount + (rows.length ? 1 : 0));
    const moreH = plan.more(1).h;

    // Timeline: how long each item stays depends on how long it takes to read. An author's comment is typed first, then sent.
    const words = (text) => {
      const t = String(text || '').trim();
      if (!t) return 0;
      return Math.max(t.split(/\s+/).length, t.length / 7); // unspaced scripts count by length
    };
    const hold = (text, pic, min) => speed * Math.min(HOLD_MAX, Math.max(min, words(text) / READ_WPS + (pic ? MEDIA_READ : 0)));
    const m = post.media || {};
    const postText = [post.title, FB.markup.plain(post.body || '', 2000), m.headline, m.text, m.subhead].filter(Boolean).join(' ');
    const postPic = !!(K.mediaSrc(post) || (m.images && m.images.length));
    const at = [];
    const typeAt = [];
    const typeLen = [];
    const comps = [];
    let cur = hold(postText, postPic, HOLD_POST);
    // An uploaded clip plays in full, then the comments start; otherwise a player card stands in for the embed.
    const clip = t.video;
    const clipLen = Math.min(videoDuration(clip), 180);
    const clipAt = clipLen ? 0.5 : 0;
    if (clipLen) cur = Math.max(cur, clipAt + clipLen + 0.4);
    else if (post.kind === 'video' && post.media && post.media.provider) cur += VIDEO_HOLD * speed;
    // A carousel is swiped through slide by slide, then rests a moment on the last one before the comments start.
    const swipes = [];
    if (t.carousel) {
      for (let k = 1; k < t.carousel.n; k++) {
        swipes.push(cur);
        cur += SWIPE + (k < t.carousel.n - 1 ? SLIDE_STAY * speed : CAROUSEL_END);
      }
    }
    rows.forEach((r, i) => {
      const typed = typer && r.who === typer && r.text;
      if (typed) {
        typeAt[i] = cur;
        typeLen[i] = Math.min(TYPE_MAX, Math.max(TYPE_MIN, r.text.length / TYPE_CPS)) + FADE;
        comps[i] = plan.composer(r.text, r.person);
        at[i] = cur + typeLen[i] + PRESS;
      } else at[i] = cur;
      cur = at[i] + hold(r.text, r.pic, HOLD_NEXT);
    });
    const seconds = cur + HOLD_END + Math.max(0, Math.min(2, Number(settings && settings.endDelay) || 0));

    const cardH = (vis, comp, hidden) => {
      const parts = [];
      if (hidden) parts.push(moreH);
      vis.forEach((i) => parts.push(rows[i].h));
      if (comp !== null) parts.push(comps[comp].h);
      const box = parts.length ? 24 + sum(parts) + rgap * (parts.length - 1) : 0;
      const segs = [...head.map((it) => it.h), ...(box ? [box] : []), ...foot.map((it) => it.h)];
      return PAD * 2 + sum(segs) + gap * (segs.length - 1);
    };

    // Walk through the events in order; whenever the card would outgrow the safe area, hide the oldest comment.
    const events = [];
    rows.forEach((r, i) => {
      if (comps[i]) events.push({ time: typeAt[i], i, type: true });
      events.push({ time: at[i], i, type: false });
    });
    events.sort((a, b) => a.time - b.time);
    const hide = rows.map(() => Infinity);
    let vis = [];
    let comp = null;
    let hidden = 0;
    let peak = cardH([], null, false);
    events.forEach((e) => {
      if (e.type) comp = e.i;
      else {
        if (comp === e.i) comp = null;
        vis.push(e.i);
      }
      while (vis.length && cardH(vis, comp, hidden > 0) > avail) {
        hide[vis.shift()] = e.time;
        hidden++;
      }
      peak = Math.max(peak, cardH(vis, comp, hidden > 0));
    });
    // The card's top edge is fixed by the tallest it gets; the post then stays where it is.
    const top = Math.round((H - Math.min(peak, avail)) / 2);
    const poster = { bg, plan, head, foot, rows, clip: clipLen ? clip : null, clipLen, clipAt, at, typeAt, typeLen, comps, hide, top, seconds, swipes, car: t.carousel, stats: new Map(), moreH };
    if (!pbbRace) return poster;
    if (!clipLen || !clip.videoWidth || !clip.videoHeight) throw new Error('Could not load the uploaded video for PBB Race mode.');
    const videoIndex = head.findIndex((item) => item.videoFrame);
    if (videoIndex < 0) throw new Error('Could not find the uploaded video in the original post frame.');
    await seekVideo(clip, Math.max(0, clipLen - 0.05));
    const videoItem = head[videoIndex];
    const inner = CARD_W - PAD * 2;
    const x = (W - CARD_W) / 2 + PAD + (inner - videoItem.width) / 2;
    const y = top + PAD + sum(head.slice(0, videoIndex).map((item) => item.h + gap));
    return {
      ...poster,
      pbbRace: true,
      poster,
      clipAt: PBB_PREVIEW,
      preview: { x, y, width: videoItem.width, height: videoItem.h },
      seconds: PBB_PREVIEW + clipLen + PBB_END_DELAY
    };
  }

  function drawPbbVideo(ctx, s, t) {
    const progress = t < s.clipAt ? 0 : ease((t - s.clipAt) / PBB_EXPAND);
    const x = s.preview.x * (1 - progress);
    const y = s.preview.y * (1 - progress);
    const w = s.preview.width + (W - s.preview.width) * progress;
    const h = s.preview.height + (H - s.preview.height) * progress;
    const scale = Math.max(w / s.clip.videoWidth, h / s.clip.videoHeight);
    const drawW = s.clip.videoWidth * scale;
    const drawH = s.clip.videoHeight * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.drawImage(s.clip, x + (w - drawW) / 2, y + (h - drawH) / 2, drawW, drawH);
    ctx.restore();
  }

  // One frame at time t (seconds).
  function frame(ctx, s, t) {
    if (s.pbbRace) {
      frame(ctx, s.poster, PBB_PREVIEW);
      if (t >= s.clipAt) drawPbbVideo(ctx, s, t);
      return;
    }
    const { plan, head, foot, at, hide, comps } = s;
    const { rows, rgap, gap, headCount } = plan;
    const inner = CARD_W - PAD * 2;
    const x0 = (W - CARD_W) / 2;
    ctx.globalAlpha = 1;
    ctx.drawImage(s.bg, 0, 0);

    const alpha = ease(t / FADE);
    if (s.car) s.car.pos = sum(s.swipes.map((st) => swipeEase((t - st) / SWIPE)));
    const shown = rows.filter((r, i) => t >= at[i]).length;
    // Likes climb with each comment and reach the post's total on the last one.
    const likesTotal = plan.likes;
    const likesNow = rows.length ? Math.round((likesTotal * (shown + 1)) / (rows.length + 1)) : likesTotal;
    const key = likesNow + ':' + shown;
    if (!s.stats.has(key)) s.stats.set(key, plan.stats(shown, likesNow));
    const headItems = head.map((it, i) => (i === headCount - 1 ? s.stats.get(key) : it));

    // What goes in the comment box, in order, each with how visible it is (0..1).
    const list = [];
    const hiddenN = hide.filter((h) => t >= h).length;
    if (hiddenN) list.push({ more: hiddenN, h: s.moreH, v: ease((t - Math.min(...hide)) / FADE) });
    rows.forEach((r, i) => {
      const v = ease((t - at[i]) / FADE) * (1 - ease((t - hide[i]) / FADE));
      if (v > 0) list.push({ row: r, h: r.h, v });
    });
    comps.forEach((c, i) => {
      const v = ease((t - s.typeAt[i]) / FADE) * (1 - ease((t - at[i]) / FADE));
      if (v > 0) list.push({ comp: c, i, h: c.h, v });
    });
    let ry = 12;
    list.forEach((e, k) => {
      if (k > 0) ry += rgap * e.v;
      e.y = ry;
      ry += e.h * e.v;
    });
    const boxH = list.length ? ry + 12 : 0;
    const boxV = list.length ? Math.max(...list.map((e) => e.v)) : 0;

    const segs = headItems.map((it) => ({ h: it.h, gap, it }));
    if (boxH) segs.push({ h: boxH, gap: gap * boxV, box: true });
    foot.forEach((it) => segs.push({ h: it.h, gap, it }));
    const total = PAD * 2 + sum(segs.map((g, i) => g.h + (i ? g.gap : 0)));

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(0, 0, 0, .35)';
    ctx.shadowBlur = 40;
    ctx.fillStyle = '#fff';
    ui.shareImages.kit.roundRect(ctx, x0, s.top, CARD_W, total, 28);
    ctx.fill();
    ctx.restore();

    let y = s.top + PAD;
    const x = x0 + PAD;
    segs.forEach((g, i) => {
      if (i) y += g.gap;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (g.box) {
        ctx.beginPath();
        ctx.rect(x, y, inner, g.h);
        ctx.clip();
        ctx.fillStyle = '#edeff4';
        ctx.fillRect(x, y, inner, g.h);
        ctx.fillStyle = '#d8dfea';
        ctx.fillRect(x, y, inner, 2);
        list.forEach((e) => {
          ctx.globalAlpha = alpha * e.v;
          const ey = y + e.y + (1 - e.v) * 16;
          if (e.row) e.row.draw(ctx, x + 12, ey);
          else if (e.comp) {
            const len = rows[e.i].text.length;
            const typing = clamp((t - s.typeAt[e.i] - FADE) / (s.typeLen[e.i] - FADE));
            e.comp.draw(ctx, x + 12, ey, Math.floor(typing * len), Math.floor(t * 2.5) % 2 === 0, t >= at[e.i] - PRESS);
          } else plan.more(e.more).draw(ctx, x + 12, ey);
        });
      } else g.it.draw(ctx, x, y);
      ctx.restore();
      y += g.h;
    });
  }

  const clipLenOf = (s) => s.clipLen || (s.clip && isFinite(s.clip.duration) ? Math.min(s.clip.duration, 180) : 0);

  // The uploaded clip's own sound, routed into the recording (and not to the speakers).
  // A near-silent tone keeps the audio track fed for the whole video, so the recording never waits on it.
  async function clipAudio(clip) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      const ac = new AC();
      await Promise.race([ac.resume().catch(() => {}), new Promise((r) => setTimeout(r, 500))]);
      if (ac.state !== 'running') { ac.close().catch(() => {}); return null; }
      const dest = ac.createMediaStreamDestination();
      clip.muted = false;
      ac.createMediaElementSource(clip).connect(dest);
      const keep = ac.createOscillator();
      const gain = ac.createGain();
      gain.gain.value = 0.0001;
      keep.connect(gain);
      gain.connect(dest);
      keep.start();
      return { track: dest.stream.getAudioTracks()[0], close() { ac.close().catch(() => {}); } };
    } catch (e) { return null; }
  }

  async function render(post, opts) {
    const o = opts || {};
    const probeFormat = supportedFormat();
    if (!probeFormat) throw new Error('This browser cannot record video. Use a recent Chrome, Edge or Firefox.');
    if (o.signal && o.signal.aborted) throw abortError();
    const s = await prepare(post, o.settings);
    if (o.signal && o.signal.aborted) throw abortError();

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    frame(ctx, s, 0);
    const stream = canvas.captureStream(FPS);
    const audio = s.clip ? await clipAudio(s.clip) : null;
    if (s.clip && !audio) s.clip.muted = true;
    if (audio) stream.addTrack(audio.track);
    const format = (audio && supportedFormat(true)) || probeFormat;
    const rec = new MediaRecorder(stream, { mimeType: format.mime, videoBitsPerSecond: BITRATE });
    const chunks = [];
    rec.addEventListener('dataavailable', (e) => { if (e.data && e.data.size) chunks.push(e.data); });

    return new Promise((resolve, reject) => {
      let timer = null;
      let cancelled = false;
      const stop = () => { clearInterval(timer); if (s.clip) s.clip.pause(); if (audio) audio.close(); stream.getTracks().forEach((tr) => tr.stop()); };
      rec.addEventListener('error', (e) => { stop(); reject((e && e.error) || new Error('The video could not be recorded.')); });
      rec.addEventListener('stop', () => {
        stop();
        if (cancelled) return reject(abortError());
        resolve({ blob: new Blob(chunks, { type: format.mime.split(';')[0] }), ext: format.ext, mime: format.mime, seconds: s.seconds, width: W, height: H });
      });
      if (o.signal) o.signal.addEventListener('abort', () => { cancelled = true; if (rec.state !== 'inactive') rec.stop(); else { stop(); reject(abortError()); } });
      rec.start(1000);
      const t0 = performance.now();
      let clipStarted = false;
      // A timer rather than requestAnimationFrame, which a background tab stops completely.
      timer = setInterval(() => {
        const t = Math.min(s.seconds, (performance.now() - t0) / 1000);
        if (s.clip && !clipStarted && t >= s.clipAt) {
          clipStarted = true;
          s.clip.currentTime = 0;
          s.clip.play().catch(() => {});
        } else if (s.clip && clipStarted && s.clip.paused && !s.clip.ended && t < s.clipAt + clipLenOf(s)) {
          s.clip.play().catch(() => {}); // the browser paused it (autoplay policy, buffering): start again
        }
        frame(ctx, s, t);
        if (o.onProgress) o.onProgress(t / s.seconds);
        if (t >= s.seconds && rec.state !== 'inactive') {
          clearInterval(timer);
          setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, 150); // let the last frame reach the recorder
        }
      }, 1000 / FPS);
    });
  }

  ui.reels = { render, supported: () => !!supportedFormat(), WIDTH: W, HEIGHT: H };
})();
