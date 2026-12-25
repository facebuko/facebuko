/* Images for sharing a post, drawn on a canvas (nothing is uploaded anywhere):
 *   ui.shareImages.story(post) -> Blob   a 1080x1920 (9:16) PNG for Facebook and Instagram Stories
 *   ui.shareImages.cover(post) -> { blob, url }   a 1200x630 link-preview cover that follows the author's cover photo
 *   ui.shareImages.profileStory(profile, stats) / profileCover(profile): the same two images for a profile page
 *   ui.shareImages.groupStory(group, memberCount) / groupCover(group): and for a group page
 * Story rules (Meta): 9:16 at 1080x1920, and the top and bottom 14% (about 250 px) are left free of text because
 * the app draws its own controls there. The whole comment thread is drawn; type shrinks to fit, and only when it
 * cannot fit at the smallest size are the last comments replaced by a "+N more comments" line. */
(function () {
  'use strict';
  const FB = window.FB;
  const ui = (FB.ui = FB.ui || {});

  const FONT = '"Lucida Grande", Tahoma, Verdana, Arial, sans-serif';
  const COVER_COLORS = { 1: ['#6d84b4', '#7a90bc'], 2: ['#7f9a6a', '#8ba676'], 3: ['#c47a5a', '#cf8767'], 4: ['#8a6b9e', '#9777ab'], 5: ['#4a8f8f', '#579c9c'], 6: ['#b85a73', '#c46880'], 7: ['#b8934a', '#c4a057'], 8: ['#7d8790', '#8a949c'] };
  const AVATAR_COLORS = ['#3b5998', '#5b7a3d', '#b5532d', '#7a4b8f', '#1f7a7a', '#a8324f', '#9a6b00', '#5c6670'];
  const STORY = { w: 1080, h: 1920, safe: 250 };

  // Images are loaded with CORS so the canvas is never tainted; one that cannot be loaded that way is left out.
  function load(src) {
    return new Promise((resolve) => {
      const url = src ? FB.media.imageUrl(src) : '';
      if (!url) return resolve(null);
      const img = new Image();
      if (!/^data:/i.test(url)) img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  // An uploaded clip as a video element positioned on its first frame (null if it cannot be read).
  function loadVideo(src) {
    return new Promise((resolve) => {
      const url = FB.media.videoFileUrl(src);
      if (!url) return resolve(null);
      const v = document.createElement('video');
      v.preload = 'auto';
      v.playsInline = true;
      v.muted = true;
      if (!/^data:/i.test(url)) v.crossOrigin = 'anonymous';
      const done = (ok) => resolve(ok ? v : null);
      v.addEventListener('error', () => done(false), { once: true });
      v.addEventListener('loadeddata', () => {
        if (!isFinite(v.duration)) {
          // Recorded clips (webm) often carry no length; seeking far past the end makes the browser work it out.
          v.addEventListener('timeupdate', () => {
            if (!isFinite(v.duration)) return;
            v.addEventListener('seeked', () => done(true), { once: true });
            v.currentTime = 0.01;
          }, { once: true });
          v.currentTime = 1e7;
          setTimeout(() => done(true), 3000);
          return;
        }
        v.addEventListener('seeked', () => done(true), { once: true });
        v.currentTime = 0.01;
      }, { once: true });
      v.src = url;
    });
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Draws the image scaled to fill the box, cropped around its centre.
  function cropFill(ctx, img, x, y, w, h) {
    const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const sw = w / s;
    const sh = h / s;
    ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
  }

  // The profile's cover photo, or its cover colours when there is none.
  function paintCover(ctx, x, y, w, h, profile, img) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    const c = COVER_COLORS[profile.cover_class] || COVER_COLORS[1];
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, c[0]);
    g.addColorStop(1, c[1]);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    if (img) cropFill(ctx, img, x, y, w, h);
    ctx.restore();
  }

  // Facebuko avatars are flat squares (photo, or initials on the profile's colour).
  function paintAvatar(ctx, x, y, size, profile, img) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, size, size);
    ctx.clip();
    ctx.fillStyle = AVATAR_COLORS[(profile.avatar_class || 1) - 1] || AVATAR_COLORS[0];
    ctx.fillRect(x, y, size, size);
    if (img) cropFill(ctx, img, x, y, size, size);
    else {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold ' + Math.round(size * 0.36) + 'px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(FB.initials(profile.display_name), x + size / 2, y + size / 2 + 2);
    }
    ctx.restore();
  }

  function wrap(ctx, text, maxW) {
    const out = [];
    String(text || '').split('\n').forEach((par) => {
      let line = '';
      par.split(/\s+/).filter(Boolean).forEach((word) => {
        while (ctx.measureText(word).width > maxW) { // a word wider than the box is broken
          let n = word.length;
          while (n > 1 && ctx.measureText(word.slice(0, n)).width > maxW) n--;
          if (line) { out.push(line); line = ''; }
          out.push(word.slice(0, n));
          word = word.slice(n);
        }
        const t = line ? line + ' ' + word : word;
        if (line && ctx.measureText(t).width > maxW) { out.push(line); line = word; } else line = t;
      });
      out.push(line);
    });
    while (out.length && out[out.length - 1] === '') out.pop();
    return out;
  }

  // A wrapped paragraph: { h, draw(ctx, x, y) }.
  function para(ctx, text, size, weight, color, maxW, maxLines) {
    const font = weight + ' ' + size + 'px ' + FONT;
    ctx.font = font;
    let lines = wrap(ctx, text, maxW);
    if (maxLines && lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      lines[maxLines - 1] = lines[maxLines - 1].slice(0, -2) + '\u2026';
    }
    const lh = Math.round(size * 1.32);
    return {
      h: lines.length * lh,
      draw(c, x, y) {
        c.font = font;
        c.fillStyle = color;
        lines.forEach((l, i) => c.fillText(l, x, y + i * lh + size));
      }
    };
  }

  function inlinePhrasePara(ctx, prefix, suffix, size, maxW, maxLines, prefixColor, prefixWeight, suffixColor, suffixWeight) {
    const font = 'normal ' + size + 'px ' + FONT;
    ctx.font = font;
    const text = prefix + suffix;
    let lines = wrap(ctx, text, maxW);
    if (maxLines && lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      lines[maxLines - 1] = lines[maxLines - 1].slice(0, -2) + '\u2026';
    }
    const lh = Math.round(size * 1.32);
    return {
      h: lines.length * lh,
      draw(c, x, y) {
        let remaining = prefix.length;
        lines.forEach((line, i) => {
          const first = line.slice(0, Math.min(remaining, line.length));
          const rest = line.slice(first.length);
          let left = x;
          if (first) {
            c.font = prefixWeight + ' ' + size + 'px ' + FONT;
            c.fillStyle = prefixColor;
            c.fillText(first, left, y + i * lh + size);
            left += c.measureText(first).width;
            remaining -= first.length;
          }
          if (rest) {
            c.font = suffixWeight + ' ' + size + 'px ' + FONT;
            c.fillStyle = suffixColor;
            c.fillText(rest, left, y + i * lh + size);
          }
        });
      }
    };
  }

  function friendPhrasePara(ctx, name, size, maxW) {
    const measure = (fontSize) => {
      ctx.font = 'normal ' + fontSize + 'px ' + FONT;
      const start = ctx.measureText('and ').width;
      const end = ctx.measureText(' are now friends').width;
      ctx.font = 'bold ' + fontSize + 'px ' + FONT;
      const person = ctx.measureText(name).width;
      return { start, person, end, total: start + person + end };
    };
    let fontSize = size;
    let widths = measure(fontSize);
    if (widths.total > maxW) {
      fontSize = Math.max(8, Math.floor(fontSize * maxW / widths.total));
      widths = measure(fontSize);
    }
    return {
      h: Math.round(fontSize * 1.32),
      draw(c, x, y) {
        const baseline = y + fontSize;
        c.font = 'normal ' + fontSize + 'px ' + FONT;
        c.fillStyle = '#333';
        c.fillText('and ', x, baseline);
        c.font = 'bold ' + fontSize + 'px ' + FONT;
        c.fillStyle = '#3b5998';
        c.fillText(name, x + widths.start, baseline);
        c.font = 'normal ' + fontSize + 'px ' + FONT;
        c.fillStyle = '#333';
        c.fillText(' are now friends', x + widths.start + widths.person, baseline);
      }
    };
  }

  // "A and B are now friends." with both names bold blue; shrinks only when the line is wider than maxW.
  function friendsLinePara(ctx, a, b, size, maxW) {
    const parts = [[a, true], [' and ', false], [b, true], [' are now friends.', false]];
    const measure = (fs) => parts.map(([t, bold]) => {
      ctx.font = (bold ? 'bold ' : 'normal ') + fs + 'px ' + FONT;
      return ctx.measureText(t).width;
    });
    let fs = size;
    let w = measure(fs);
    const total = w.reduce((n, v) => n + v, 0);
    if (total > maxW) {
      fs = Math.max(8, Math.floor((fs * maxW) / total));
      w = measure(fs);
    }
    return {
      h: Math.round(fs * 1.32),
      draw(c, x, y) {
        c.textAlign = 'left';
        let left = x;
        parts.forEach(([t, bold], i) => {
          c.font = (bold ? 'bold ' : 'normal ') + fs + 'px ' + FONT;
          c.fillStyle = bold ? '#3b5998' : '#333';
          c.fillText(t, left, y + fs);
          left += w[i];
        });
      }
    };
  }

  const mediaSrc = (post) => {
    const m = post.media || {};
    return m.picture || (m.images && m.images[0] && m.images[0].url) || m.cover || m.image || '';
  };
  // Gallery photos in the same arrangement as the post (ui.gallery), as one picture; null unless there are 2 or more.
  async function galleryImage(post, W) {
    const m = post.media || {};
    const all = m.images || [];
    const n = all.length;
    if (n < 2 || post.kind === 'carousel') return null;
    const layout = m.layout;
    const duo = layout === 'duo';
    const side = layout === 'side' && n >= 3;
    const shown = duo ? 2 : side ? 3 : Math.min(n, 4);
    const g = 6;
    const half = Math.floor((W - g) / 2);
    const third = Math.floor((W - 2 * g) / 3);
    let rects; // [x, y, w, h] per shown photo
    if (duo) {
      const h = Math.round((half * 4) / 3);
      rects = [[0, 0, half, h], [half + g, 0, half, h]];
    } else if (n === 2) {
      rects = [[0, 0, half, half], [half + g, 0, half, half]];
    } else if (side) {
      rects = [[0, 0, half, 2 * half + g], [half + g, 0, half, half], [half + g, half + g, half, half]];
    } else if (layout === 'grid' && n >= 4) {
      rects = [[0, 0, half, half], [half + g, 0, half, half], [0, half + g, half, half], [half + g, half + g, half, half]];
    } else if (n === 3) {
      const wide = Math.round((W * 9) / 16);
      rects = [[0, 0, W, wide], [0, wide + g, half, half], [half + g, wide + g, half, half]];
    } else {
      const wide = Math.round((W * 9) / 16);
      rects = [[0, 0, W, wide], [0, wide + g, third, third], [third + g, wide + g, third, third], [2 * (third + g), wide + g, third, third]];
    }
    const imgs = await Promise.all(all.slice(0, shown).map((im) => load(im.url)));
    const H = Math.max(...rects.map((r) => r[1] + r[3]));
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext('2d');
    c.fillStyle = '#e9ebee';
    c.fillRect(0, 0, W, H);
    rects.forEach(([x, y, w, h], i) => {
      c.save();
      c.beginPath();
      c.rect(x, y, w, h);
      c.clip();
      if (imgs[i]) cropFill(c, imgs[i], x, y, w, h);
      c.restore();
    });
    const extra = n - shown;
    if (extra > 0) {
      const [x, y, w, h] = rects[shown - 1];
      c.fillStyle = 'rgba(0, 0, 0, .55)';
      c.fillRect(x, y, w, h);
      c.fillStyle = '#fff';
      c.font = 'bold 72px ' + FONT;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('+' + extra, x + w / 2, y + h / 2);
    }
    return imgs.some(Boolean) ? canvas : null;
  }
  // Like FB.markup.plain, but line breaks (and blank lines) are kept.
  const plainLines = (text, max) => {
    const s = String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/\*\*?|`/g, '')
      .replace(/^[>-]\s+/gm, '')
      .split('\n').map((l) => l.replace(/[^\S\n]+/g, ' ').trim()).join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return max && s.length > max ? s.slice(0, max - 1).trimEnd() + '\u2026' : s;
  };
  const captionOf = (post) => {
    const m = post.media || {};
    return plainLines(post.body || '', 700) || FB.markup.plain(m.headline || m.text || m.title || '');
  };
  const shareAction = (post) => {
    const clean = FB.media.clean(post);
    if (!clean) return null;
    if (clean.kind === 'activity') return { kind: 'activity', text: 'is ' + clean.media.action + ' ' + clean.media.object, action: clean.media.action, object: clean.media.object };
    if (clean.kind === 'feeling') {
      const f = FB.media.feelingInfo(clean.media.feeling);
      return f ? { kind: 'feeling', text: 'is ' + f.emoji + ' feeling ' + f.label, emoji: f.emoji, label: f.label } : null;
    }
    if (clean.kind === 'checkin') return { kind: 'checkin', text: 'checked in at ' + clean.media.place, place: clean.media.place, address: clean.media.address };
    if (clean.kind === 'wrote') {
      const ctx = FB.api.ctx;
      const target = clean.media.to_type === 'group' ? ctx.groups.get(clean.media.to_id) : ctx.profiles.get(clean.media.to_id);
      const name = target && (target.display_name || target.name);
      return name ? { kind: 'wrote', text: '@' + name } : null;
    }
    if (clean.kind === 'follow') {
      const target = FB.api.ctx.profiles.get(clean.media.follow_id);
      return target ? { kind: 'follow', name: target.display_name, profile: target } : null;
    }
    if (clean.kind === 'join') {
      const g = FB.api.ctx.groups.get(clean.media.group_id);
      return g ? { kind: 'join', name: g.name, text: 'joined the ' + g.name + ' group', profile: asProfile(g), members: (FB.api.ctx.membersOf.get(g.id) || []).length } : null;
    }
    if (clean.kind === 'friend') {
      const target = FB.api.ctx.profiles.get(clean.media.friend_id);
      return target ? { kind: 'friend', name: target.display_name, profile: target } : null;
    }
    return null;
  };
  // Top-level comments in order, each followed by its replies.
  const orderedComments = (post) => {
    const all = post.comments || [];
    const tops = all.filter((c) => !c.parent_id).sort(FB.byDateAsc);
    return tops.flatMap((c) => [c, ...all.filter((r) => r.parent_id === c.id).sort(FB.byDateAsc)]);
  };
  // A comment's picture is drawn when it loaded (a GIF shows its first frame); otherwise a text marker stands in for it.
  const commentText = (c, pics) => {
    const alt = String(c.gif_alt || '').trim();
    const pic = pics && pics.get(c.id);
    return [
      plainLines(c.body || '', 300),
      c.image_url && !(pic && c.image_url) ? '[photo]' : '',
      c.gif_url ? (pic ? (alt ? '*' + alt + '*' : '') : (alt ? '*' + alt + '* [GIF]' : '[GIF]')) : ''
    ].filter(Boolean).join(' ');
  };

  function toBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The image could not be created.'))), type, quality);
      } catch (e) {
        reject(new Error('The image could not be created.'));
      }
    });
  }

  /* ---------------- Story: 1080 x 1920 ---------------- */
  /* The post and its comments as drawable parts, shared by the Story and the Reels video.
   * plan(s, limit, capLines) -> { items, gap, h, rows, rgap, headCount }: items are { h, draw(ctx, x, y) } in order; the
   * comment box is items[headCount] (present when rows.length), with one { h, draw } per comment in rows. */
  // The "Breaking News" art card (see ui.breaking and css/media.css) drawn as a square of side w.
  function breakingCard(ctx, m, authorName, w, img) {
    const cq = w / 100;
    const accent = { red: ['#d3112a', '#fff'], blue: ['#1457c7', '#fff'], gold: ['#e0a100', '#111'] }[m.accent] || ['#d3112a', '#fff'];
    const when = new Date(m.asof);
    const time = when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const day = when.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const hs = Math.round((m.headline.length <= 30 ? 9.5 : m.headline.length <= 60 ? 6.6 : 5.2) * cq);
    const subSize = Math.round(3.9 * cq);
    const footSize = Math.round(3.2 * cq);
    const tagSize = Math.round(3.5 * cq);
    const padX = 6 * cq;
    const inner = w - padX * 2;
    ctx.font = '900 ' + hs + 'px ' + FONT;
    const hLines = wrap(ctx, m.headline.toUpperCase(), inner);
    const hlh = Math.round(hs * 1.12);
    ctx.font = 'normal ' + subSize + 'px ' + FONT;
    const sLines = m.sub ? wrap(ctx, m.sub, inner - 3.4 * cq) : [];
    const slh = Math.round(subSize * 1.3);
    const source = m.source || authorName || '';
    const footH = Math.round(footSize * 1.2 + 6 * cq);
    return {
      h: w,
      draw(c, x, y) {
        c.save();
        c.beginPath();
        c.rect(x, y, w, w);
        c.clip();
        const g = c.createLinearGradient(x, y, x + w * 0.35, y + w);
        g.addColorStop(0, '#0f2a63');
        g.addColorStop(1, '#050b1c');
        c.fillStyle = g;
        c.fillRect(x, y, w, w);
        if (img) {
          cropFill(c, img, x, y, w, w);
          const o = c.createLinearGradient(0, y, 0, y + w);
          o.addColorStop(0, 'rgba(3, 8, 24, .6)');
          o.addColorStop(1, 'rgba(3, 8, 24, .82)');
          c.fillStyle = o;
          c.fillRect(x, y, w, w);
          // a subtle extra shade behind the headline so white text stays readable on bright photos
          const band = c.createLinearGradient(0, y + w * 0.15, 0, y + w * 0.9);
          band.addColorStop(0, 'rgba(0, 0, 0, 0)');
          band.addColorStop(0.35, 'rgba(0, 0, 0, .28)');
          band.addColorStop(0.65, 'rgba(0, 0, 0, .28)');
          band.addColorStop(1, 'rgba(0, 0, 0, 0)');
          c.fillStyle = band;
          c.fillRect(x, y + w * 0.15, w, w * 0.75);
        }
        c.textAlign = 'left';
        c.textBaseline = 'alphabetic';
        // tag
        const tagText = 'BREAKING NEWS';
        c.font = 'bold ' + tagSize + 'px ' + FONT;
        const tw = c.measureText(tagText.split('').join('\u200a')).width;
        const tx = x;
        const ty = y + 5.5 * cq;
        const tH = tagSize + 3.2 * cq;
        const tW = 4.5 * cq + 2 * cq + tagSize * 0.6 + tw + 7 * cq;
        c.fillStyle = accent[0];
        c.beginPath();
        c.moveTo(tx, ty);
        c.lineTo(tx + tW, ty);
        c.lineTo(tx + tW * 0.93, ty + tH);
        c.lineTo(tx, ty + tH);
        c.closePath();
        c.fill();
        c.fillStyle = accent[1];
        c.beginPath();
        c.arc(tx + 4.5 * cq + cq, ty + tH / 2, cq, 0, Math.PI * 2);
        c.fill();
        c.fillText(tagText.split('').join('\u200a'), tx + 4.5 * cq + 4 * cq, ty + tH / 2 + tagSize * 0.35);
        // headline and subhead, centred vertically between the tag and the footer
        const bodyH = hLines.length * hlh + (sLines.length ? 3 * cq + sLines.length * slh : 0);
        const areaTop = ty + tH;
        const areaH = w - footH - (areaTop - y);
        let by = areaTop + Math.max(0, (areaH - bodyH) / 2);
        c.font = '900 ' + hs + 'px ' + FONT;
        c.fillStyle = '#fff';
        c.shadowColor = 'rgba(0, 0, 0, .5)';
        c.shadowBlur = 6;
        hLines.forEach((l, i) => c.fillText(l, x + padX, by + i * hlh + hs));
        c.shadowBlur = 0;
        by += hLines.length * hlh;
        if (sLines.length) {
          by += 3 * cq;
          c.fillStyle = accent[0];
          c.fillRect(x + padX, by, cq, sLines.length * slh);
          c.font = 'normal ' + subSize + 'px ' + FONT;
          c.fillStyle = '#e6ebf7';
          sLines.forEach((l, i) => c.fillText(l, x + padX + 3.4 * cq, by + i * slh + subSize));
        }
        // footer
        c.fillStyle = accent[0];
        c.fillRect(x, y + w - footH, w, footH);
        c.fillStyle = accent[1];
        c.font = 'bold ' + footSize + 'px ' + FONT;
        const when2 = 'AS OF ' + time.toUpperCase() + ' \u00b7 ' + day.toUpperCase();
        const ww = c.measureText(when2).width;
        let src = source.toUpperCase();
        while (src.length > 1 && c.measureText(src).width > inner - ww - 3 * cq) src = src.slice(0, -2) + '\u2026';
        const fy = y + w - footH / 2 + footSize * 0.35;
        c.fillText(src, x + padX, fy);
        c.fillText(when2, x + w - padX - ww, fy);
        c.restore();
      }
    };
  }

  async function thread(post, ctx, cardW, pad, opts) {
    const author = post.author;
    const frameOf = (post.kind === 'carousel' && post.media && post.media.images && post.media.images.length > 1) ? post.media : null;
    const carSlides = frameOf ? await Promise.all(frameOf.images.map((im) => load(im.url))) : null;
    const videoEl = post.kind === 'video' && post.media && post.media.file ? await loadVideo(post.media.file) : null;
    const car = { pos: 0, n: carSlides ? carSlides.length : 0 }; // pos = which slide is showing (fractional while swiping); the Reels video moves it
    const breaking = (FB.media.clean(post) || {}).kind === 'breaking' ? FB.media.clean(post).media : null;
    const shared = (FB.media.clean(post) || {}).kind === 'share' ? FB.media.clean(post).media : null;
    const breakingImg = breaking && breaking.image ? await load(breaking.image) : null;
    const friendTarget = ['friend', 'follow', 'join'].includes((shareAction(post) || {}).kind) ? shareAction(post).profile : null;
    const [avatarImg, single, gallery, friendImg] = await Promise.all([load(ui.photoOf(author)), load(mediaSrc(post)), galleryImage(post, 1000), friendTarget ? load(ui.photoOf(friendTarget)) : null]);
    const mediaImg = gallery ? { naturalWidth: gallery.width, naturalHeight: gallery.height, canvas: gallery } : single;
    const comments = orderedComments(post);
    const people = new Map();
    comments.forEach((c) => people.set(c.author.id || c.author.handle, c.author));
    const faces = new Map();
    await Promise.all([...people].map(async ([k, p]) => faces.set(k, await load(ui.photoOf(p)))));
    const pics = new Map();
    await Promise.all(comments.map(async (c) => {
      const img = await load(c.image_url || c.gif_url);
      if (img) pics.set(c.id, img);
    }));
    const PAD = pad;
    const INNER = cardW - pad * 2;
    const caption = captionOf(post);
    const action = shareAction(post);
    const wroteTo = action && action.kind === 'wrote' ? action : null;
    const follows = action && (action.kind === 'follow' || action.kind === 'join') ? action : null;
    const friends = action && action.kind === 'friend' ? action : null;
    const headerAction = null;
    const checkin = action && action.kind === 'checkin' ? action : null;
    const cleaned = FB.media.clean(post);
    // Plain header phrases the feed shows after the author's name.
    const plainAction = !cleaned ? null
      : cleaned.kind === 'avatar' ? ' has updated their profile picture'
      : cleaned.kind === 'photo' ? (opts && opts.photoAsVideo ? ' added a new video' : ' added a new photo')
      : cleaned.kind === 'gallery' ? ' added ' + cleaned.media.images.length + ' new photos'
      : cleaned.kind === 'video' ? ' shared a video'
      : cleaned.kind === 'music' ? ' shared a song' : null;
    // "A and B" / "A follows B" / "A joined the G group" in the header, names bold blue.
    const headParts = friends ? [[author.display_name, 'bold'], [' and ', 'normal'], [friends.name, 'bold']]
      : plainAction ? [[author.display_name, 'bold'], [plainAction, 'normal']]
      : action && action.kind === 'activity' ? [[author.display_name, 'bold'], [' is ' + action.action + ' ', 'normal'], [action.object, 'strong']]
      : action && action.kind === 'feeling' ? [[author.display_name, 'bold'], [' is ' + action.emoji + ' feeling ' + action.label, 'normal']]
      : checkin ? [[author.display_name, 'bold'], [' checked in at ', 'normal'], [checkin.place, 'strong']]
      : follows && follows.kind === 'join' ? [[author.display_name, 'bold'], [' joined the ', 'normal'], [follows.name, 'bold'], [' group', 'normal']]
      : follows ? [[author.display_name, 'bold'], [' follows ', 'normal'], [follows.name, 'bold']] : null;

    // s = type scale, limit = how many comments are drawn, capLines = caption line cap (0 = none).
    const plan = (s, limit, capLines) => {
      const items = [];
      const actionX = 136;
      const actionSize = Math.round(26 * s);
      const actionLine = headerAction ? para(ctx, headerAction.text, actionSize, 'normal', '#333', INNER - actionX) : null;
      const authorHeaderHeight = actionLine ? Math.max(110, 104 + actionLine.h + 8) : 110;
      items.push({
        h: authorHeaderHeight,
        draw(c, x, y) {
          c.fillStyle = '#fff';
          c.fillRect(x - 3, y - 3, 116, 116);
          c.strokeStyle = '#d8dfea';
          c.lineWidth = 2;
          c.strokeRect(x - 3, y - 3, 116, 116);
          if (friends) {
            // Half-half profile box: the middle of each photo fills its half.
            c.save();
            c.beginPath();
            c.rect(x, y, 55, 110);
            c.clip();
            paintAvatar(c, x - 27.5, y, 110, author, avatarImg);
            c.restore();
            c.save();
            c.beginPath();
            c.rect(x + 55, y, 55, 110);
            c.clip();
            paintAvatar(c, x + 27.5, y, 110, friends.profile, friendImg);
            c.restore();
          } else paintAvatar(c, x, y, 110, author, avatarImg);
          c.textAlign = 'left';
          c.textBaseline = 'alphabetic';
          if (headParts) {
            const room = INNER - actionX;
            const parts = headParts;
            const widthAt = (fs) => parts.reduce((n, [t, w]) => ((c.font = (w === 'normal' ? 'normal' : 'bold') + ' ' + fs + 'px ' + FONT), n + c.measureText(t).width), 0);
            let fs = 38;
            const total = widthAt(fs);
            if (total > room) fs = Math.max(14, Math.floor((fs * room) / total));
            let left = x + actionX;
            parts.forEach(([t, w]) => {
              c.font = (w === 'normal' ? 'normal' : 'bold') + ' ' + fs + 'px ' + FONT;
              c.fillStyle = w === 'bold' ? '#3b5998' : '#333';
              c.fillText(t, left, y + 48);
              left += c.measureText(t).width;
            });
          } else {
            c.font = 'bold 38px ' + FONT;
            c.fillStyle = '#3b5998';
            c.fillText(author.display_name, x + 136, y + 48);
          }
          c.font = '26px ' + FONT;
          c.fillStyle = '#808080';
          c.fillText(FB.fullDate(post.created_at), x + 136, y + 88);
          if (actionLine) {
            actionLine.draw(c, x + actionX, y + 103);
          }
        }
      });
      if (post.title) items.push(para(ctx, post.title, Math.round(40 * s), 'bold', '#222', INNER, capLines));
      if (wroteTo) {
        const captionSize = Math.round(36 * s);
        items.push(inlinePhrasePara(ctx, wroteTo.text, caption ? ' ' + caption : '', captionSize, INNER, capLines, '#3b5998', 'bold', '#333', 'normal'));
      } else if (follows) {
        const captionSize = Math.round(36 * s);
        if (caption) items.push(para(ctx, caption, captionSize, 'normal', '#333', INNER, capLines));
        // The followed profile's card, as in the feed: photo, name, tagline and location.
        const t = follows.profile;
        const tl = [follows.kind === 'join' ? FB.plural(follows.members, 'member') + (t.location ? ' \u00b7 ' + t.location : '') : '', follows.kind === 'join' ? '' : t.tagline, follows.kind === 'join' ? t.tagline : t.location].filter(Boolean).map((v) => para(ctx, v, Math.round(26 * s), 'normal', '#808080', INNER - 160, 2));
        const nameSize = Math.round(36 * s);
        const ch = Math.max(110, 52 + tl.reduce((n, p) => n + p.h, 0)) + 32;
        items.push({
          h: ch,
          draw(c, x, y) {
            c.fillStyle = '#f7f7f7';
            c.fillRect(x, y, INNER, ch);
            c.strokeStyle = '#d8dfea';
            c.lineWidth = 2;
            c.strokeRect(x + 1, y + 1, INNER - 2, ch - 2);
            paintAvatar(c, x + 16, y + 16, 110, t, friendImg);
            c.textAlign = 'left';
            c.textBaseline = 'alphabetic';
            c.font = 'bold ' + nameSize + 'px ' + FONT;
            c.fillStyle = '#3b5998';
            c.fillText(t.display_name, x + 144, y + 16 + nameSize);
            let ty = y + 16 + Math.round(nameSize * 1.32) + 4;
            tl.forEach((p) => { p.draw(c, x + 144, ty); ty += p.h; });
          }
        });
      } else if (checkin) {
        const captionSize = Math.round(36 * s);
        if (caption) items.push(para(ctx, caption, captionSize, 'normal', '#333', INNER, capLines));
        // The feed's check-in card: a small map with a pin, then the place and address.
        const mapW = 200;
        const pl = para(ctx, checkin.place, Math.round(34 * s), 'bold', '#3b5998', INNER - mapW - 40, 2);
        const al = checkin.address ? para(ctx, checkin.address, Math.round(26 * s), 'normal', '#808080', INNER - mapW - 40, 2) : null;
        const ch = Math.max(150, pl.h + (al ? al.h : 0) + 40);
        items.push({
          h: ch,
          draw(c, x, y) {
            c.fillStyle = '#f7f7f7';
            c.fillRect(x, y, INNER, ch);
            c.save();
            c.beginPath();
            c.rect(x, y, mapW, ch);
            c.clip();
            c.fillStyle = '#dfe8d2';
            c.fillRect(x, y, mapW, ch);
            c.strokeStyle = 'rgba(255,255,255,.75)';
            c.lineWidth = 4;
            for (let gx = x; gx < x + mapW; gx += 44) { c.beginPath(); c.moveTo(gx, y); c.lineTo(gx, y + ch); c.stroke(); }
            for (let gy = y; gy < y + ch; gy += 44) { c.beginPath(); c.moveTo(x, gy); c.lineTo(x + mapW, gy); c.stroke(); }
            c.strokeStyle = '#b6d2ee';
            c.lineWidth = 24;
            c.beginPath();
            c.moveTo(x + mapW * 0.3, y);
            c.lineTo(x + mapW * 0.7, y + ch);
            c.stroke();
            // Pin: a teardrop with a white centre.
            const px = x + mapW / 2;
            const py = y + ch / 2 - 6;
            c.fillStyle = '#d4302b';
            c.strokeStyle = '#fff';
            c.lineWidth = 4;
            c.beginPath();
            c.arc(px, py, 24, Math.PI * 0.8, Math.PI * 2.2);
            c.lineTo(px, py + 46);
            c.closePath();
            c.fill();
            c.stroke();
            c.fillStyle = '#fff';
            c.beginPath();
            c.arc(px, py, 8, 0, Math.PI * 2);
            c.fill();
            c.restore();
            c.strokeStyle = '#d8dfea';
            c.lineWidth = 2;
            c.strokeRect(x + 1, y + 1, INNER - 2, ch - 2);
            const total = pl.h + (al ? al.h : 0);
            let ty = y + (ch - total) / 2;
            pl.draw(c, x + mapW + 24, ty);
            if (al) al.draw(c, x + mapW + 24, ty + pl.h);
          }
        });
      } else if (friends) {
        const captionSize = Math.round(36 * s);
        items.push(friendsLinePara(ctx, author.display_name, friends.name, captionSize, INNER));
        if (caption) items.push(para(ctx, caption, captionSize, 'normal', '#333', INNER, capLines));
      } else if (caption) items.push(para(ctx, caption, Math.round(36 * s), 'normal', '#333', INNER, capLines));
      if (breaking) {
        const card = breakingCard(ctx, breaking, author.display_name, Math.min(INNER, Math.round(760 * s)), breakingImg);
        items.push({ h: card.h, draw: (c, x, y) => card.draw(c, x + (INNER - card.h) / 2, y) });
      } else if (carSlides) {
        // The slides side by side in the post's frame; a swipe slides the strip sideways.
        const ratio = { portrait: 5 / 4, landscape: 9 / 16 }[frameOf.shape] || 1;
        const fh = Math.min(Math.round(INNER * ratio), Math.round(700 * s));
        const fw = Math.round(fh / ratio);
        const sgap = 16;
        items.push({
          h: fh,
          draw(c, x, y) {
            const left = x + (INNER - fw) / 2;
            c.save();
            roundRect(c, left, y, fw, fh, 14);
            c.clip();
            c.fillStyle = '#e9ebee';
            c.fillRect(left, y, fw, fh);
            carSlides.forEach((img, i) => {
              const dx = (i - car.pos) * (fw + sgap);
              if (!img || Math.abs(dx) >= fw) return;
              c.save();
              c.beginPath();
              c.rect(left + Math.max(0, dx), y, fw - Math.abs(dx), fh);
              c.clip();
              cropFill(c, img, left + dx, y, fw, fh);
              c.restore();
            });
            c.restore();
          }
        });
      } else if (post.kind === 'music' && post.media && post.media.title) {
        // The feed's music attachment: art with a play icon on the left, details on the right.
        const m = post.media;
        const art = 200;
        const tw = INNER - art - 52;
        const lines = [
          para(ctx, m.title, Math.round(34 * s), 'bold', '#3b5998', tw, 2),
          m.artist ? para(ctx, 'by ' + m.artist, Math.round(28 * s), 'normal', '#333', tw, 1) : null,
          m.album ? para(ctx, m.album, Math.round(26 * s), 'normal', '#808080', tw, 1) : null
        ].filter(Boolean);
        const link = m.link ? para(ctx, 'Listen to the full song', Math.round(26 * s), 'normal', '#3b5998', tw, 1) : null;
        const barH = m.audio_url ? 22 : 0;
        const textH = lines.reduce((n, p) => n + p.h, 0) + (link ? link.h + 8 : 0) + (barH ? barH + 12 : 0);
        const ch = Math.max(art, textH) + 32;
        items.push({
          h: ch,
          draw(c, x, y) {
            c.fillStyle = '#f7f7f7';
            c.fillRect(x, y, INNER, ch);
            c.strokeStyle = '#d8dfea';
            c.lineWidth = 2;
            c.strokeRect(x + 1, y + 1, INNER - 2, ch - 2);
            const ax = x + 16;
            const ay = y + 16;
            c.save();
            c.beginPath();
            c.rect(ax, ay, art, art);
            c.clip();
            if (single) cropFill(c, single, ax, ay, art, art);
            else {
              const g = c.createLinearGradient(ax, ay, ax + art, ay + art);
              g.addColorStop(0, '#6d84b4');
              g.addColorStop(1, '#29447e');
              c.fillStyle = g;
              c.fillRect(ax, ay, art, art);
              c.fillStyle = 'rgba(255,255,255,.5)';
              c.font = '100px ' + FONT;
              c.textAlign = 'center';
              c.textBaseline = 'middle';
              c.fillText('\u266a', ax + art / 2, ay + art / 2);
            }
            c.restore();
            // Play icon: a dark disc with a white ring and triangle.
            const cx = ax + art / 2;
            const cy = ay + art / 2;
            c.fillStyle = 'rgba(0,0,0,.62)';
            c.strokeStyle = '#fff';
            c.lineWidth = 4;
            c.beginPath();
            c.arc(cx, cy, 40, 0, Math.PI * 2);
            c.fill();
            c.stroke();
            c.fillStyle = '#fff';
            c.beginPath();
            c.moveTo(cx - 10, cy - 20);
            c.lineTo(cx - 10, cy + 20);
            c.lineTo(cx + 22, cy);
            c.closePath();
            c.fill();
            const tx = x + art + 36;
            let ty = y + 16;
            lines.forEach((p) => { p.draw(c, tx, ty); ty += p.h; });
            if (barH) {
              const by = y + ch - 16 - (link ? link.h + 8 : 0) - barH + 8;
              c.fillStyle = '#d8dfea';
              c.fillRect(tx, by, tw, 12);
            }
            if (link) link.draw(c, tx, y + ch - 16 - link.h);
          }
        });
      } else if (videoEl && videoEl.videoWidth) {
        // The uploaded clip, scaled to fit and never cropped; the Reels video plays it in place.
        const ratio = videoEl.videoHeight / videoEl.videoWidth;
        const vh = Math.min(Math.round(INNER * ratio), Math.round(780 * s));
        const vw = Math.round(vh / ratio);
        items.push({
          videoFrame: true,
          h: vh,
          width: vw,
          draw(c, x, y) {
            c.save();
            roundRect(c, x + (INNER - vw) / 2, y, vw, vh, 14);
            c.clip();
            c.fillStyle = '#000';
            c.fillRect(x + (INNER - vw) / 2, y, vw, vh);
            c.drawImage(videoEl, x + (INNER - vw) / 2, y, vw, vh);
            c.restore();
          }
        });
      } else if (post.kind === 'video' && post.media && (post.media.provider || post.media.file)) {
        // No video file is reachable, so a player card stands in for it.
        const orient = post.media.orientation;
        const ratio = { portrait: 16 / 9, landscape: 9 / 16, wide: 9 / 16, square: 1, fourfive: 5 / 4 }[orient] || 9 / 16;
        const vh = Math.min(Math.round(INNER * ratio), Math.round(780 * s));
        const vw = Math.round(vh / ratio);
        const pname = FB.media.providerName(post.media.provider) || 'Uploaded';
        items.push({
          h: vh,
          draw(c, x, y) {
            const left = x + (INNER - vw) / 2;
            const grad = c.createLinearGradient(left, y, left + vw, y + vh);
            grad.addColorStop(0, '#2b2b2b');
            grad.addColorStop(1, '#0d0d0d');
            c.save();
            roundRect(c, left, y, vw, vh, 14);
            c.clip();
            c.fillStyle = grad;
            c.fillRect(left, y, vw, vh);
            c.restore();
            const cx = left + vw / 2;
            const cy = y + vh / 2;
            c.fillStyle = 'rgba(255,255,255,.18)';
            c.beginPath();
            c.arc(cx, cy, 80, 0, Math.PI * 2);
            c.fill();
            c.fillStyle = '#fff';
            c.beginPath();
            c.moveTo(cx - 20, cy - 36);
            c.lineTo(cx + 40, cy);
            c.lineTo(cx - 20, cy + 36);
            c.closePath();
            c.fill();
            c.textAlign = 'center';
            c.textBaseline = 'alphabetic';
            c.font = 'bold 32px ' + FONT;
            c.fillText(pname, cx, cy + 140);
            c.textAlign = 'left';
          }
        });
      } else if (mediaImg) {
        const ratio = mediaImg.naturalHeight / mediaImg.naturalWidth;
        if (mediaImg.canvas) {
          // The whole gallery, scaled down (never cropped) when it is too tall for the space.
          const gh = Math.min(Math.round(INNER * ratio), Math.round(900 * s));
          const gw = Math.round(gh / ratio);
          items.push({
            h: gh,
            draw(c, x, y) {
              c.drawImage(mediaImg.canvas, x + (INNER - gw) / 2, y, gw, gh);
            }
          });
        } else {
        // One photo is never cropped: it is scaled down to fit and centred.
        const ih = Math.min(Math.round(INNER * ratio), Math.round(700 * s));
        const iw = Math.round(ih / ratio);
        items.push({
          h: ih,
          draw(c, x, y) {
            c.save();
            roundRect(c, x + (INNER - iw) / 2, y, iw, ih, 14);
            c.clip();
            c.drawImage(mediaImg, x + (INNER - iw) / 2, y, iw, ih);
            c.restore();
          }
        });
        }
      }
      if (shared) {
        // The title / source / address box of a shared post or link, under the media like in the feed.
        const bp = 20;
        const bw = INNER - bp * 2;
        let host = '';
        try { host = new URL(shared.url).hostname.replace(/^www\./, ''); } catch (e) { host = ''; }
        const parts = [
          shared.title ? para(ctx, shared.title, Math.round(34 * s), 'bold', '#222', bw, 3) : null,
          para(ctx, shared.source === host || !shared.source ? host : shared.source + ' \u00b7 ' + host, Math.round(26 * s), 'normal', '#808080', bw, 2),
          shared.excerpt ? para(ctx, shared.excerpt, Math.round(28 * s), 'normal', '#333', bw, 4) : null
        ].filter(Boolean);
        const ph = parts.reduce((n, p) => n + p.h, 0) + (parts.length - 1) * 6 + bp * 2;
        items.push({
          h: ph,
          draw(c, x, y) {
            c.fillStyle = '#f7f7f7';
            c.fillRect(x, y, INNER, ph);
            c.strokeStyle = '#d8dfea';
            c.lineWidth = 2;
            c.strokeRect(x + 1, y + 1, INNER - 2, ph - 2);
            let py = y + bp;
            parts.forEach((p) => { p.draw(c, x + bp, py); py += p.h + 6; });
          }
        });
      }
      const likes = (post.likes || []).length;
      items.push(para(ctx, FB.plural(likes, 'like') + ' \u00b7 ' + FB.plural(comments.length, 'comment'), Math.round(28 * s), 'bold', '#808080', INNER));
      const headCount = items.length;
      // Comments sit in Facebuko's grey comment box, each with its square avatar on the left.
      const rows = comments.slice(0, limit).map((cm) => {
        const indent = cm.parent_id ? Math.round(72 * s) : 0;
        const face = Math.round(64 * s);
        const tx = indent + face + 16;
        const bw = INNER - 24 - tx;
        const name = para(ctx, cm.author.display_name, Math.round(28 * s), 'bold', '#3b5998', bw);
        const text = commentText(cm, pics);
        const body = text ? para(ctx, text, Math.round(28 * s), 'normal', '#333', bw) : { h: 0, draw() {} };
        const pic = pics.get(cm.id);
        // The whole picture, scaled to fit the comment's width (and a height cap), never cropped.
        let pw = 0;
        let ph = 0;
        if (pic) {
          const k = Math.min(1, bw / pic.naturalWidth, Math.round(420 * s) / pic.naturalHeight);
          pw = Math.round(pic.naturalWidth * k);
          ph = Math.round(pic.naturalHeight * k);
        }
        const picGap = pic ? 8 : 0;
        const cl = opts && opts.commentLikes ? (cm.likes || []).length : 0;
        const meta = para(ctx, FB.fullDate(cm.created_at) + (cl ? ' \u00b7 ' + FB.plural(cl, 'like') : ''), Math.round(22 * s), 'normal', '#808080', bw);
        const rh = Math.max(face, name.h + body.h + picGap + ph + meta.h + 4);
        return {
          h: rh,
          mine: !!(post.author.id && cm.author.id === post.author.id),
          who: cm.author.id || cm.author.handle,
          person: cm.author,
          text: FB.markup.plain(cm.body || '', 300),
          pic: !!pic,
          draw(c, x, y) {
            paintAvatar(c, x + indent, y, face, cm.author, faces.get(cm.author.id || cm.author.handle));
            name.draw(c, x + tx, y);
            body.draw(c, x + tx, y + name.h);
            if (pic) c.drawImage(pic, x + tx, y + name.h + body.h + picGap, pw, ph);
            meta.draw(c, x + tx, y + name.h + body.h + picGap + ph + 4);
          }
        };
      });
      const rgap = Math.round(14 * s);
      if (rows.length) {
        const bh = rows.reduce((n, r) => n + r.h, 0) + rgap * (rows.length - 1) + 24;
        items.push({
          h: bh,
          draw(c, x, y) {
            c.fillStyle = '#edeff4';
            c.fillRect(x, y, INNER, bh);
            c.fillStyle = '#d8dfea';
            c.fillRect(x, y, INNER, 2);
            let ry = y + 12;
            rows.forEach((r) => {
              r.draw(c, x + 12, ry);
              ry += r.h + rgap;
            });
          }
        });
      }
      if (limit < comments.length) items.push(para(ctx, '+' + FB.plural(comments.length - limit, 'more comment'), Math.round(28 * s), 'bold', '#808080', INNER));
      items.push({
        h: Math.round(30 * s),
        draw(c, x, y) {
          c.save();
          c.font = 'bold ' + Math.round(26 * s) + 'px ' + FONT;
          c.fillStyle = '#3b5998';
          c.textAlign = 'center';
          c.textBaseline = 'top';
          c.fillText('Visit: facebuko.com for more.', x + INNER / 2, y);
          c.restore();
        }
      });
      const gap = Math.round(20 * s);
      // Used by the Reels video: the counts line for n comments, the "+N more" line, and the author's comment box while typing.
      const stats = (n, l) => para(ctx, FB.plural(l === undefined ? likes : l, 'like') + ' \u00b7 ' + FB.plural(n, 'comment'), Math.round(28 * s), 'bold', '#808080', INNER);
      const more = (n) => para(ctx, '+' + FB.plural(n, 'more comment'), Math.round(28 * s), 'bold', '#808080', INNER);
      const composer = (text, person) => {
        const typist = person || author;
        const size = Math.round(28 * s);
        const face = Math.round(64 * s);
        const tx = face + 16;
        const bw = INNER - 24 - tx;
        ctx.font = 'normal ' + size + 'px ' + FONT;
        const lines = wrap(ctx, text, bw - 24);
        const lh = Math.round(size * 1.32);
        const boxH = Math.max(face, lines.length * lh + 24);
        const bt = Math.round(40 * s);
        return {
          h: boxH + 12 + bt,
          draw(c, x, y, typed, caret, pressed) {
            paintAvatar(c, x, y, face, typist, typist === author ? avatarImg : faces.get(typist.id || typist.handle));
            c.fillStyle = '#fff';
            c.fillRect(x + tx, y, bw, boxH);
            c.strokeStyle = '#bdc7d8';
            c.lineWidth = 2;
            c.strokeRect(x + tx, y, bw, boxH);
            c.textAlign = 'left';
            c.textBaseline = 'alphabetic';
            c.font = 'normal ' + size + 'px ' + FONT;
            let left = typed;
            let endX = x + tx + 12;
            let endY = y + 12;
            if (!typed) {
              c.fillStyle = '#999';
              c.fillText('Write a comment...', x + tx + 12, y + 12 + size);
            } else {
              c.fillStyle = '#333';
              for (let i = 0; i < lines.length && left > 0; i++) {
                const part = lines[i].slice(0, left);
                c.fillText(part, x + tx + 12, y + 12 + i * lh + size);
                endX = x + tx + 12 + c.measureText(part).width;
                endY = y + 12 + i * lh;
                left -= lines[i].length + 1;
              }
            }
            if (caret) {
              c.fillStyle = '#333';
              c.fillRect(Math.round(endX) + 1, endY + 2, 2, size);
            }
            const bwid = Math.round(130 * s);
            const bx = x + tx + bw - bwid;
            const by = y + boxH + 12 + (pressed ? 2 : 0);
            const g = c.createLinearGradient(0, by, 0, by + bt);
            g.addColorStop(0, pressed ? '#3b5998' : '#6d84b4');
            g.addColorStop(1, pressed ? '#2a4378' : '#3b5998');
            c.fillStyle = g;
            c.fillRect(bx, by, bwid, bt);
            c.fillStyle = '#fff';
            c.font = 'bold ' + Math.round(24 * s) + 'px ' + FONT;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText('Comment', bx + bwid / 2, by + bt / 2);
          }
        };
      };
      return { items, gap, h: PAD * 2 + items.reduce((n, i) => n + i.h, 0) + gap * (items.length - 1), rows, rgap, headCount, stats, more, composer, likes };
    };
    return { plan, count: comments.length, carousel: carSlides ? car : null, video: videoEl && videoEl.videoWidth ? videoEl : null };
  }

  // The largest type scale at which the whole thread fits in `avail` px; past the smallest, the last comments are replaced by a count.
  function fit(t, avail, scales) {
    let p = null;
    for (const s of scales) {
      p = t.plan(s, t.count, 0);
      if (p.h <= avail) return p;
    }
    const small = scales[scales.length - 1];
    for (let limit = t.count - 1; limit >= 0; limit--) {
      p = t.plan(small, limit, 12);
      if (p.h <= avail) break;
    }
    return p;
  }

  async function story(post) {
    const author = post.author;
    const canvas = document.createElement('canvas');
    canvas.width = STORY.w;
    canvas.height = STORY.h;
    const ctx = canvas.getContext('2d');
    const avail = STORY.h - STORY.safe * 2;
    const CARD_X = 60;
    const CARD_W = STORY.w - CARD_X * 2;
    const PAD = 36;
    const [coverImg, t] = await Promise.all([load(ui.coverOf(author)), thread(post, ctx, CARD_W, PAD)]);
    const p = fit(t, avail, [1, 0.9, 0.8, 0.7, 0.6, 0.5]);

    paintCover(ctx, 0, 0, STORY.w, STORY.h, author, coverImg);
    ctx.fillStyle = 'rgba(0, 0, 0, .45)';
    ctx.fillRect(0, 0, STORY.w, STORY.h);
    const top = STORY.safe + Math.max(0, Math.round((avail - p.h) / 2));
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, .35)';
    ctx.shadowBlur = 40;
    ctx.fillStyle = '#fff';
    roundRect(ctx, CARD_X, top, CARD_W, Math.min(p.h, avail), 28);
    ctx.fill();
    ctx.restore();
    let y = top + PAD;
    p.items.forEach((item) => {
      item.draw(ctx, CARD_X + PAD, y);
      y += item.h + p.gap;
    });
    return toBlob(canvas, 'image/png');
  }

  /* ---------------- link cover: 1200 x 630 ----------------
   * The preview image of a shared link (Open Graph): the post's featured photo (the first one of an album) as the
   * background, or the author's profile cover when it has none, with the author's profile box and a post snippet. */
  async function cover(post) {
    const author = post.author;
    const W = 1200;
    const H = 630;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const [photo, coverImg, avatarImg] = await Promise.all([load(mediaSrc(post)), load(ui.coverOf(author)), load(ui.photoOf(author))]);
    if (photo) cropFill(ctx, photo, 0, 0, W, H);
    else paintCover(ctx, 0, 0, W, H, author, coverImg);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(0, 0, 0, .2)');
    g.addColorStop(1, 'rgba(0, 0, 0, .72)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.font = 'bold 34px ' + FONT;
    ctx.fillStyle = 'rgba(255, 255, 255, .9)';
    ctx.fillText('facebuko', 60, 78);

    ctx.fillStyle = '#fff';
    ctx.fillRect(54, 254, 164, 164);
    paintAvatar(ctx, 60, 260, 152, author, avatarImg);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, .5)';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 56px ' + FONT;
    ctx.fillText(author.display_name, 246, 332);
    ctx.font = '30px ' + FONT;
    ctx.fillText('@' + author.handle, 246, 376);
    const action = shareAction(post);
    const wroteTo = action && action.kind === 'wrote' ? action : null;
    const follows = action && action.kind === 'follow' ? action : null;
    const friends = action && action.kind === 'friend' ? action : null;
    const snippet = wroteTo
      ? [wroteTo.text, FB.markup.plain(post.body || '', 700)].filter(Boolean).join(' ')
      : follows
      ? 'follows ' + follows.name
      : friends
      ? 'and ' + friends.name + ' are now friends'
      : [action ? action.text : '', post.title || captionOf(post)].filter(Boolean).join('\n');
    para(ctx, snippet || 'A post by ' + author.display_name, 34, 'normal', '#fff', W - 120, friends ? 1 : 2).draw(ctx, 60, 440);
    ctx.restore();
    const blob = await toBlob(canvas, 'image/jpeg', 0.88);
    return { blob, url: canvas.toDataURL('image/jpeg', 0.85) };
  }

  const monthYear = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  // Groups are drawn with the profile images: asProfile() gives a group the fields they read.
  const kindLabel = (p) => (p.kind === 'group' ? 'Group' : FB.KINDS[p.kind]);
  const asProfile = (g) => ({ display_name: g.name, handle: g.slug, tagline: g.tagline, bio: g.bio, location: g.location, avatar_class: g.avatar_class, cover_class: g.cover_class, photo: g.photo, cover: g.cover, created_at: g.created_at, kind: 'group' });
  const profileFacts = (profile) => [
    kindLabel(profile),
    profile.location ? (profile.kind === 'group' ? 'Based in ' : 'Lives in ') + profile.location : '',
    profile.website ? profile.website.replace(/^https?:\/\//, '').replace(/\/$/, '') : '',
    profile.created_at ? (profile.kind === 'group' ? 'Created ' : 'Joined ') + monthYear(profile.created_at) : ''
  ].filter(Boolean);
  const profileText = (profile) => profile.tagline || FB.markup.plain(profile.bio || '', 200) || kindLabel(profile) + ' on Facebuko';
  const handleLine = (profile) => (profile.kind === 'group' ? 'Group' : '@' + profile.handle);

  /* ---------------- profile link cover: 1200 x 630 ---------------- */
  async function profileCover(profile) {
    const W = 1200;
    const H = 630;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const [coverImg, avatarImg] = await Promise.all([load(ui.coverOf(profile)), load(ui.photoOf(profile))]);
    paintCover(ctx, 0, 0, W, H, profile, coverImg);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(0, 0, 0, .2)');
    g.addColorStop(1, 'rgba(0, 0, 0, .72)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = 'bold 34px ' + FONT;
    ctx.fillStyle = 'rgba(255, 255, 255, .9)';
    ctx.fillText('facebuko', 60, 78);

    ctx.fillStyle = '#fff';
    ctx.fillRect(54, 254, 164, 164);
    paintAvatar(ctx, 60, 260, 152, profile, avatarImg);
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, .5)';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 56px ' + FONT;
    ctx.fillText(profile.display_name, 246, 332);
    ctx.font = '30px ' + FONT;
    ctx.fillText(profile.kind === 'group' ? 'Group' : '@' + profile.handle + ' \u00b7 ' + FB.KINDS[profile.kind], 246, 376);
    para(ctx, profileText(profile), 34, 'normal', '#fff', W - 120, 2).draw(ctx, 60, 440);
    ctx.restore();
    const blob = await toBlob(canvas, 'image/jpeg', 0.88);
    return { blob, url: canvas.toDataURL('image/jpeg', 0.85) };
  }

  /* ---------------- profile Story: 1080 x 1920 ----------------
   * The profile card (name, tagline, bio, facts and the stat tiles) on the profile's cover, inside the safe zone. */
  async function profileStory(profile, stats, opts) {
    const [coverImg, avatarImg] = await Promise.all([load(ui.coverOf(profile)), load(ui.photoOf(profile))]);
    const canvas = document.createElement('canvas');
    canvas.width = STORY.w;
    canvas.height = STORY.h;
    const ctx = canvas.getContext('2d');
    const avail = STORY.h - STORY.safe * 2;
    const CARD_X = 60;
    const CARD_W = STORY.w - CARD_X * 2;
    const PAD = 36;
    const INNER = CARD_W - PAD * 2;
    const tiles = (opts && opts.tiles) || (ui.profileTiles || []).map((t) => ({ n: stats ? stats[t[0]] || 0 : 0, label: ui.tileLabel(t, stats || {}) }));

    const plan = (s, capLines) => {
      const items = [{
        h: 110,
        draw(c, x, y) {
          c.fillStyle = '#fff';
          c.fillRect(x - 3, y - 3, 116, 116);
          c.strokeStyle = '#d8dfea';
          c.lineWidth = 2;
          c.strokeRect(x - 3, y - 3, 116, 116);
          paintAvatar(c, x, y, 110, profile, avatarImg);
          c.textAlign = 'left';
          c.textBaseline = 'alphabetic';
          c.font = 'bold 38px ' + FONT;
          c.fillStyle = '#3b5998';
          c.fillText(profile.display_name, x + 136, y + 48);
          c.font = '26px ' + FONT;
          c.fillStyle = '#808080';
          c.fillText(handleLine(profile), x + 136, y + 88);
        }
      }];
      if (profile.tagline) items.push(para(ctx, profile.tagline, Math.round(40 * s), 'bold', '#222', INNER, capLines));
      if (profile.bio) items.push(para(ctx, FB.markup.plain(profile.bio, 0), Math.round(34 * s), 'normal', '#333', INNER, capLines));
      items.push(para(ctx, profileFacts(profile).join('\n'), Math.round(30 * s), 'normal', '#555', INNER));
      if (tiles.length) {
        const cols = 3;
        const gapT = 14;
        const tw = Math.floor((INNER - gapT * (cols - 1)) / cols);
        const th = Math.round(120 * s);
        const rows = Math.ceil(tiles.length / cols);
        items.push({
          h: rows * th + (rows - 1) * gapT,
          draw(c, x, y) {
            tiles.forEach((t, i) => {
              const tx = x + (i % cols) * (tw + gapT);
              const ty = y + Math.floor(i / cols) * (th + gapT);
              c.fillStyle = '#edeff4';
              c.fillRect(tx, ty, tw, th);
              c.strokeStyle = '#d8dfea';
              c.lineWidth = 2;
              c.strokeRect(tx, ty, tw, th);
              c.textAlign = 'left';
              c.textBaseline = 'alphabetic';
              c.fillStyle = '#3b5998';
              c.font = 'bold ' + Math.round(44 * s) + 'px ' + FONT;
              c.fillText(String(t.n), tx + 16, ty + Math.round(52 * s));
              c.fillStyle = '#808080';
              c.font = Math.round(24 * s) + 'px ' + FONT;
              c.fillText(t.label, tx + 16, ty + Math.round(92 * s));
            });
          }
        });
      }
      items.push({
        h: Math.round(30 * s),
        draw(c, x, y) {
          c.save();
          c.font = 'bold ' + Math.round(26 * s) + 'px ' + FONT;
          c.fillStyle = '#3b5998';
          c.textAlign = 'center';
          c.textBaseline = 'top';
          c.fillText('Visit: facebuko.com for more.', x + INNER / 2, y);
          c.restore();
        }
      });
      const gap = Math.round(24 * s);
      return { items, gap, h: PAD * 2 + items.reduce((n, i) => n + i.h, 0) + gap * (items.length - 1) };
    };

    let p = null;
    for (const s of [1, 0.9, 0.8, 0.7, 0.6, 0.5]) {
      p = plan(s, 0);
      if (p.h <= avail) break;
    }
    if (p.h > avail) p = plan(0.5, 10); // a very long bio is cut to fit

    paintCover(ctx, 0, 0, STORY.w, STORY.h, profile, coverImg);
    ctx.fillStyle = 'rgba(0, 0, 0, .45)';
    ctx.fillRect(0, 0, STORY.w, STORY.h);
    const top = STORY.safe + Math.max(0, Math.round((avail - p.h) / 2));
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, .35)';
    ctx.shadowBlur = 40;
    ctx.fillStyle = '#fff';
    roundRect(ctx, CARD_X, top, CARD_W, Math.min(p.h, avail), 28);
    ctx.fill();
    ctx.restore();
    let y = top + PAD;
    p.items.forEach((item) => {
      item.draw(ctx, CARD_X + PAD, y);
      y += item.h + p.gap;
    });
    return toBlob(canvas, 'image/png');
  }

  // A group's link cover and Story; the Story has one tile, the number of members.
  const groupCover = (group) => profileCover(asProfile(group));
  const groupStory = (group, members) => profileStory(asProfile(group), null, { tiles: [{ n: members, label: members === 1 ? 'Member' : 'Members' }] });

  ui.shareImages = { story, cover, profileStory, profileCover, groupStory, groupCover, STORY, kit: { thread, fit, load, loadVideo, cropFill, paintCover, roundRect, mediaSrc, FONT } };
})();
