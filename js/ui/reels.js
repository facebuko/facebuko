/* Reels video of a post, drawn on a canvas and recorded in the browser (nothing is uploaded anywhere):
 *   ui.reels.render(post, { onProgress(0..1), signal }) -> Promise<{ blob, ext, mime, seconds, width, height }>
 * Vertical 1080x1920 (9:16). The background is the blurred, scaled link-cover photo of the post (first photo of an album), else the
 * author's photo, else the author's cover. The card is laid out for the whole conversation and placed (centred) by
 * that final height; it first shows the post alone and each comment is then appended below it, with its likes.
 * Timing: the post holds 1 s, the first comment 1 s, every later comment 0.5 s, then the video rests on the end. */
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
  const HOLD_POST = 1;
  const HOLD_FIRST = 1;
  const HOLD_NEXT = 0.5;
  const HOLD_END = 2.5;
  const BITRATE = 12000000; // near-lossless for flat, mostly still frames, yet small once encoded
  const FORMATS = [
    ['video/mp4;codecs=avc1.640028', 'mp4'],
    ['video/mp4', 'mp4'],
    ['video/webm;codecs=vp9', 'webm'],
    ['video/webm;codecs=vp8', 'webm'],
    ['video/webm', 'webm']
  ];

  const clamp = (n) => Math.max(0, Math.min(1, n));
  const ease = (n) => 1 - Math.pow(1 - clamp(n), 3);
  const abortError = () => { const e = new Error('Cancelled.'); e.name = 'AbortError'; return e; };

  function supportedFormat() {
    if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return null;
    const f = FORMATS.find(([mime]) => MediaRecorder.isTypeSupported(mime));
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

  async function prepare(post) {
    const K = ui.shareImages.kit;
    const probe = document.createElement('canvas').getContext('2d');
    const [bg, t] = await Promise.all([background(post), K.thread(post, probe, CARD_W, PAD, { commentLikes: true })]);
    const plan = K.fit(t, H - MARGIN * 2, [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4]);
    const at = []; // when each comment starts to appear
    let time = HOLD_POST;
    plan.rows.forEach((r, i) => {
      at.push(time);
      time += i === 0 ? HOLD_FIRST : HOLD_NEXT;
    });
    const seconds = Math.max(HOLD_POST, at.length ? at[at.length - 1] : 0) + HOLD_END;
    return { bg, plan, at, seconds };
  }

  // One frame at time t (seconds): the card grows downward as comments are appended; its top stays where the full thread puts it.
  function frame(ctx, s, t) {
    const { plan, at } = s;
    const { rows, rgap, gap, headCount } = plan;
    const inner = CARD_W - PAD * 2;
    const x0 = (W - CARD_W) / 2;
    const top = Math.round((H - plan.h) / 2);
    ctx.globalAlpha = 1;
    ctx.drawImage(s.bg, 0, 0);

    const alpha = ease(t / FADE);
    const rv = at.map((a) => ease((t - a) / FADE));
    const head = plan.items.slice(0, headCount);
    const tail = plan.items.slice(headCount + (rows.length ? 1 : 0));
    const pos = [];
    let ry = 12;
    rows.forEach((r, i) => {
      if (i > 0) ry += rgap * rv[i];
      pos.push(ry);
      ry += r.h * rv[i];
    });
    const boxH = rv.length && rv[0] > 0 ? ry + 12 : 0;

    const segs = head.map((it) => ({ h: it.h, gap, it }));
    if (boxH) segs.push({ h: boxH, gap: gap * rv[0], box: true });
    tail.forEach((it) => segs.push({ h: it.h, gap, it }));
    const total = PAD * 2 + segs.reduce((n, g, i) => n + g.h + (i ? g.gap : 0), 0);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(0, 0, 0, .35)';
    ctx.shadowBlur = 40;
    ctx.fillStyle = '#fff';
    ui.shareImages.kit.roundRect(ctx, x0, top, CARD_W, total, 28);
    ctx.fill();
    ctx.restore();

    let y = top + PAD;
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
        rows.forEach((r, k) => {
          if (rv[k] <= 0) return;
          ctx.globalAlpha = alpha * rv[k];
          r.draw(ctx, x + 12, y + pos[k] + (1 - rv[k]) * 16);
        });
      } else g.it.draw(ctx, x, y);
      ctx.restore();
      y += g.h;
    });
  }

  async function render(post, opts) {
    const o = opts || {};
    const format = supportedFormat();
    if (!format) throw new Error('This browser cannot record video. Use a recent Chrome, Edge or Firefox.');
    if (o.signal && o.signal.aborted) throw abortError();
    const s = await prepare(post);
    if (o.signal && o.signal.aborted) throw abortError();

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    frame(ctx, s, 0);
    const stream = canvas.captureStream(FPS);
    const rec = new MediaRecorder(stream, { mimeType: format.mime, videoBitsPerSecond: BITRATE });
    const chunks = [];
    rec.addEventListener('dataavailable', (e) => { if (e.data && e.data.size) chunks.push(e.data); });

    return new Promise((resolve, reject) => {
      let timer = null;
      let cancelled = false;
      const stop = () => { clearInterval(timer); stream.getTracks().forEach((tr) => tr.stop()); };
      rec.addEventListener('error', (e) => { stop(); reject((e && e.error) || new Error('The video could not be recorded.')); });
      rec.addEventListener('stop', () => {
        stop();
        if (cancelled) return reject(abortError());
        resolve({ blob: new Blob(chunks, { type: format.mime.split(';')[0] }), ext: format.ext, mime: format.mime, seconds: s.seconds, width: W, height: H });
      });
      if (o.signal) o.signal.addEventListener('abort', () => { cancelled = true; if (rec.state !== 'inactive') rec.stop(); else { stop(); reject(abortError()); } });
      rec.start(1000);
      const t0 = performance.now();
      // A timer rather than requestAnimationFrame, which a background tab stops completely.
      timer = setInterval(() => {
        const t = Math.min(s.seconds, (performance.now() - t0) / 1000);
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
