/* Post kinds and their media: validation, normalization and embed parsing.
 *
 * Everything stored in posts.media passes through normalize(), and everything
 * rendered passes through clean() again, so imported or hand-edited data can
 * never smuggle in scripts, odd URL schemes or raw embed HTML.
 *
 * Provider videos keep only { provider, ref, orientation }; uploaded clips
 * use a data URL or a direct HTTPS MP4/WebM address. */
(function () {
  'use strict';
  const FB = window.FB;

  const KINDS = [
    ['status', 'Status'],
    ['feeling', 'Feeling'],
    ['wrote', 'Write to'],
    ['quote', 'Quote'],
    ['breaking', 'Breaking News'],
    ['photo', 'Photo'],
    ['avatar', 'Avatar update'],
    ['gallery', 'Gallery'],
    ['carousel', 'Carousel'],
    ['video', 'Video'],
    ['music', 'Music'],
    ['activity', 'Activity'],
    ['checkin', 'Check-in'],
    ['milestone', 'Milestone'],
    ['friend', 'Friend'],
    ['follow', 'Follows'],
    ['join', 'Joined'],
    ['share', 'Shared']
  ];
  const KIND_IDS = KINDS.map((k) => k[0]);
  const SHARE_WHAT = ['post', 'photo', 'gallery', 'link'];
  const MAX_GALLERY = 24;
  // Media posts that can tag people or pages: media.tagged is a list of profile ids.
  const TAGGABLE = ['photo', 'video', 'gallery', 'carousel'];
  const MAX_TAGGED = 50;
  const QUOTE_MAX = 200;
  const QUOTE_BACKGROUNDS = 8;
  const BREAKING_ACCENTS = [['red', 'Red'], ['blue', 'Blue'], ['gold', 'Gold']];
  // Frame every carousel slide is cropped to (the original image is kept for the lightbox).
  const CAROUSEL_SHAPES = [['square', 'Square (1:1)'], ['portrait', 'Portrait (4:5)'], ['landscape', 'Landscape (16:9)']];
  // Feelings offered in the picker: [id, emoji, label]. Only these ids are accepted.
  const FEELINGS = [
    ['happy', '\u{1F60A}', 'happy'], ['excited', '\u{1F929}', 'excited'], ['loved', '\u{1F970}', 'loved'], ['inlove', '\u{1F60D}', 'in love'],
    ['blessed', '\u{1F607}', 'blessed'], ['thankful', '\u{1F64F}', 'thankful'], ['proud', '\u{1F3C6}', 'proud'], ['hopeful', '\u{1F91E}', 'hopeful'],
    ['motivated', '\u{1F4AA}', 'motivated'], ['determined', '\u{1F624}', 'determined'], ['inspired', '\u{1F4A1}', 'inspired'], ['creative', '\u{1F3A8}', 'creative'],
    ['relaxed', '\u{1F60C}', 'relaxed'], ['peaceful', '\u{1F54A}\uFE0F', 'peaceful'], ['cool', '\u{1F60E}', 'cool'], ['lucky', '\u{1F340}', 'lucky'],
    ['festive', '\u{1F389}', 'festive'], ['amused', '\u{1F604}', 'amused'], ['silly', '\u{1F92A}', 'silly'], ['surprised', '\u{1F632}', 'surprised'],
    ['nostalgic', '\u{1F570}\uFE0F', 'nostalgic'], ['hungry', '\u{1F37D}\uFE0F', 'hungry'], ['tired', '\u{1F634}', 'tired'], ['sick', '\u{1F912}', 'sick'], ['distorted', '\u{1FAEA}', 'distorted'],
    ['confused', '\u{1F615}', 'confused'], ['worried', '\u{1F61F}', 'worried'], ['sad', '\u{1F622}', 'sad'], ['angry', '\u{1F620}', 'angry'], ['annoyed', '\u{1F612}', 'annoyed']
  ];
  const ACTIVITIES = [
    ['watching', 'Watching'],
    ['eating', 'Eating'],
    ['drinking', 'Drinking'],
    ['traveling to', 'Traveling to'],
    ['listening to', 'Listening to'],
    ['looking for', 'Looking for'],
    ['reading', 'Reading'],
    ['playing', 'Playing'],
    ['supporting', 'Supporting'],
    ['celebrating', 'Celebrating']
  ];
  const feelingInfo = (id) => {
    const f = FEELINGS.find((x) => x[0] === id);
    return f ? { emoji: f[1], label: f[2] } : null;
  };
  // Same life-event groups Facebook offers for milestones.
  const MILESTONES = [
    ['work', 'Work'],
    ['education', 'Education'],
    ['family', 'Family & relationships'],
    ['home', 'Home & living'],
    ['health', 'Health & wellness'],
    ['travel', 'Travel & experiences'],
    ['other', 'Other']
  ];

  const DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp|svg\+xml)[;,]/i;
  const DATA_AUDIO = /^data:audio\/(?:wav|x-wav|mpeg|mp3|ogg|webm|mp4)[;,]/i;
  const DATA_VIDEO = /^data:video\/(?:mp4|webm);/i;
  const MAX_VIDEO_CHARS = 7000000; // about 5 MB of video once base64-encoded

  const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  // hero: wide photo on top; grid: 2x2 squares; side: tall portrait on the left, squares on the right.
  const layoutOf = (raw) => (['grid', 'side', 'duo'].includes(raw.layout) ? raw.layout : 'hero');

  function httpsUrl(value) {
    try {
      const u = new URL(String(value || '').trim());
      return u.protocol === 'https:' ? u.href : '';
    } catch (e) {
      return '';
    }
  }
  const imageUrl = (v) => (DATA_IMAGE.test(String(v || '').trim()) ? String(v).trim() : httpsUrl(v));
  const audioUrl = (v) => (DATA_AUDIO.test(String(v || '').trim()) ? String(v).trim() : httpsUrl(v));

  // A direct link to an animated GIF: https, ending in .gif (or .gif/.webp on Giphy and Tenor).
  const DATA_GIF = /^data:image\/gif[;,]/i;
  const GIF_HOSTS = /(^|\.)(giphy\.com|tenor\.com)$/i;
  function gifUrl(value) {
    const s = String(value || '').trim();
    if (DATA_GIF.test(s)) return s;
    const href = httpsUrl(s);
    if (!href) return '';
    const u = new URL(href);
    return /\.gif$/i.test(u.pathname) || (GIF_HOSTS.test(u.hostname) && /\.(gif|webp)$/i.test(u.pathname)) ? href : '';
  }

  /* ---------------- video embeds ---------------- */
  const REF_OK = {
    youtube: /^[\w-]{11}$/,
    instagram: /^(?:p|reel|tv)\/[\w-]+$/,
    tiktok: /^\d{8,25}$/
  };
  const PROVIDER_NAMES = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' };

  const youtube = (id, short) => (REF_OK.youtube.test(id || '') ? { provider: 'youtube', ref: id, orientation: short ? 'portrait' : 'landscape' } : null);

  function fromUrl(raw) {
    let u;
    try {
      u = new URL(raw.replace(/&amp;/g, '&'));
    } catch (e) {
      return null;
    }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase().replace(/^(?:www|m)\./, '');
    const path = u.pathname;
    let m;
    if (host === 'youtu.be') return youtube(path.slice(1).split('/')[0], false);
    if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
      if ((m = path.match(/^\/shorts\/([\w-]{11})/))) return youtube(m[1], true);
      if ((m = path.match(/^\/(?:embed|live|v)\/([\w-]{11})/))) return youtube(m[1], false);
      return path === '/watch' ? youtube(u.searchParams.get('v'), false) : null;
    }
    if (host === 'instagram.com') {
      m = path.match(/^\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]+)/);
      return m ? { provider: 'instagram', ref: (m[1] === 'reels' ? 'reel' : m[1]) + '/' + m[2], orientation: 'portrait' } : null;
    }
    if (host === 'tiktok.com') {
      m = path.match(/\/(?:video|embed(?:\/v2)?)\/(\d{8,25})/);
      return m ? { provider: 'tiktok', ref: m[1], orientation: 'portrait' } : null;
    }
    return null;
  }

  // Accepts a plain link or a pasted embed snippet; returns { provider, ref, orientation } or null.
  function parseEmbed(input) {
    const text = String(input || '').trim();
    if (!text) return null;
    const id = text.match(/data-video-id=["'](\d{8,25})["']/);
    if (id) return { provider: 'tiktok', ref: id[1], orientation: 'portrait' };
    const urls = /^https?:\/\/\S+$/i.test(text) ? [text] : text.match(/https?:\/\/[^\s"'<>]+/g) || [];
    for (const raw of urls) {
      const hit = fromUrl(raw);
      if (hit) return hit;
    }
    return null;
  }

  function videoFileUrl(value) {
    const text = String(value || '').trim();
    if (DATA_VIDEO.test(text)) return text;
    const href = httpsUrl(text);
    return href && /\.(?:mp4|webm)$/i.test(new URL(href).pathname) ? href : '';
  }

  const embedSrc = (m, autoplay) =>
    ({
      youtube: 'https://www.youtube-nocookie.com/embed/' + m.ref + '?rel=0&playsinline=1' + (autoplay ? '&autoplay=1' : ''),
      instagram: 'https://www.instagram.com/' + m.ref + '/embed/',
      tiktok: 'https://www.tiktok.com/embed/v2/' + m.ref
    })[m.provider];

  const watchUrl = (m) =>
    ({
      youtube: 'https://www.youtube.com/watch?v=' + m.ref,
      instagram: 'https://www.instagram.com/' + m.ref + '/',
      tiktok: 'https://www.tiktok.com/@/video/' + m.ref
    })[m.provider];

  /* ---------------- normalize / clean ---------------- */
  function imagesFrom(raw) {
    const list = Array.isArray(raw.images) ? raw.images.map((i) => (i && i.url) || i) : String(raw.urls || '').split(/\s+/).filter(Boolean);
    return list.map((v, i) => {
      const url = imageUrl(v);
      if (!url) throw new Error(`Image link ${i + 1} must be a valid https:// address.`);
      return { url };
    });
  }

  // Returns a safe media object for `kind`, or throws an Error with a friendly message.
  function normalize(kind, raw) {
    raw = raw || {};
    const out = normalizeKind(kind, raw);
    if (TAGGABLE.includes(kind)) {
      const list = Array.isArray(raw.tagged) ? raw.tagged : String(raw.tagged || '').split(',');
      const tagged = [...new Set(list.map((v) => String(v).trim()).filter((v) => /^[\w-]{8,64}$/.test(v)))].slice(0, MAX_TAGGED);
      if (tagged.length) out.tagged = tagged;
    }
    const given = clip(raw.cite, 2000);
    if (given) {
      out.cite = citeLink(given);
      if (!out.cite) throw new Error('The source must be an https:// address or a link to a profile, group or post on this site.');
    }
    return out;
  }

  // A post's optional source: an external https address or an internal profile / group / post link.
  const INTERNAL_LINK = /^#\/(?:profile|group|post)\/[\w-]+$/;
  const citeLink = (v) => (INTERNAL_LINK.test(clip(v, 2000)) ? clip(v, 2000) : httpsUrl(v));

  function normalizeKind(kind, raw) {
    switch (kind) {
      case 'status':
        return {};
      case 'photo':
      case 'avatar': {
        const url = imageUrl(raw.url || (Array.isArray(raw.images) && raw.images[0] && raw.images[0].url));
        if (!url) throw new Error('Upload a photo.');
        if (kind === 'avatar' && !/^data:image\/(?:png|jpe?g|gif|webp);/i.test(url)) throw new Error('Upload a profile picture.');
        return { images: [{ url, alt: clip(raw.alt || (raw.images && raw.images[0] && raw.images[0].alt), 200) }] };
      }
      case 'gallery': {
        const images = imagesFrom(raw);
        if (images.length < 2) throw new Error('A gallery needs at least 2 images (one https:// link per line).');
        if (images.length > MAX_GALLERY) throw new Error(`A gallery can have at most ${MAX_GALLERY} images.`);
        return { images, layout: layoutOf(raw) };
      }
      case 'carousel': {
        const images = imagesFrom(raw);
        if (images.length < 2) throw new Error('A carousel needs at least 2 photos (one https:// link per line).');
        if (images.length > MAX_GALLERY) throw new Error(`A carousel can have at most ${MAX_GALLERY} photos.`);
        return { images, shape: CAROUSEL_SHAPES.some((s) => s[0] === raw.shape) ? raw.shape : 'square' };
      }
      case 'video': {
        const input = String(raw.input || '').trim();
        let hit = parseEmbed(input);
        const inputFile = videoFileUrl(input);
        if (!hit && REF_OK[raw.provider] && REF_OK[raw.provider].test(String(raw.ref || ''))) hit = { provider: raw.provider, ref: raw.ref, orientation: 'landscape' };
        const attached = String(raw.file || '').trim();
        const attachedFile = videoFileUrl(attached);
        if (attached && !attachedFile) throw new Error('The uploaded video must be an MP4 or WebM file.');
        if (!hit && !inputFile && (input || !attachedFile)) throw new Error('Paste a YouTube, Instagram or TikTok link, a direct MP4 or WebM address, or its embed code.');
        const SHAPES = ['landscape', 'portrait', 'square', 'fourfive', 'wide'];
        const orientation = SHAPES.includes(raw.orientation) ? raw.orientation : (hit ? hit.orientation : 'landscape');
        const out = { orientation };
        if (hit) {
          out.provider = hit.provider;
          out.ref = hit.ref;
        }
        // Uploaded clips can be data URLs or direct MP4/WebM addresses.
        const file = inputFile || attachedFile;
        if (file) {
          if (DATA_VIDEO.test(file) && file.length > MAX_VIDEO_CHARS) throw new Error('The uploaded video is too large (5 MB at most).');
          out.file = file;
        }
        return out;
      }
      case 'music': {
        const m = { title: clip(raw.title, 120), artist: clip(raw.artist, 120), album: clip(raw.album, 120), cover: '', audio_url: '', link: '' };
        if (!m.title) throw new Error('Enter the song title.');
        for (const [key, fn, label] of [['cover', imageUrl, 'cover image'], ['audio_url', audioUrl, 'audio file'], ['link', httpsUrl, 'song link']]) {
          if (clip(raw[key], 2000) && !(m[key] = fn(raw[key]))) throw new Error(`The ${label} must be a valid https:// address.`);
        }
        // Credit for the cover image (where it was found); only kept alongside a cover.
        const credit = clip(raw.cover_source, 2000);
        if (credit && m.cover) {
          m.cover_source = citeLink(credit);
          if (!m.cover_source) throw new Error('The cover image source must be an https:// address or a link on this site.');
        }
        return m;
      }
      case 'checkin': {
        const place = clip(raw.place, 120);
        if (!place) throw new Error('Enter the place you checked in to.');
        return { place, address: clip(raw.address, 160) };
      }
      case 'activity': {
        const action = ACTIVITIES.some((a) => a[0] === raw.action) ? raw.action : '';
        const object = clip(raw.object, 120);
        if (!action) throw new Error('Choose what you are doing.');
        if (!object) throw new Error('Enter the object or place for this activity.');
        return { action, object };
      }
      case 'friend': {
        const id = String(raw.friend_id || '');
        if (!/^[\w-]{8,64}$/.test(id)) throw new Error('Choose who was added as a friend.');
        return { friend_id: id };
      }
      case 'follow': {
        const id = String(raw.follow_id || '');
        if (!/^[\w-]{8,64}$/.test(id)) throw new Error('Choose who is being followed.');
        return { follow_id: id };
      }
      case 'feeling': {
        // "Maria is 😊 feeling happy": the emoji and wording come from the fixed list, only the id is stored.
        if (!feelingInfo(raw.feeling)) throw new Error('Pick how you are feeling.');
        return { feeling: raw.feeling };
      }
      case 'breaking': {
        // A square news art card: headline, optional subhead, source and an "as of" time.
        const headline = clip(raw.headline, 120);
        if (!headline) throw new Error('Enter the breaking news headline.');
        const when = raw.asof ? new Date(raw.asof) : new Date();
        if (isNaN(when)) throw new Error('Enter a valid time for "as of".');
        const accent = BREAKING_ACCENTS.some((a) => a[0] === raw.accent) ? raw.accent : 'red';
        let image = '';
        if (clip(raw.image, 2000) && !(image = imageUrl(raw.image))) throw new Error('The background photo must be a valid https:// address.');
        const out = { headline, sub: clip(raw.sub, 160), source: clip(raw.source, 60), accent, asof: when.toISOString(), image };
        // Where the news was lifted from, and where the background photo came from (links, each announced as "cites").
        const news = clip(raw.news_source, 2000);
        if (news && !(out.news_source = citeLink(news))) throw new Error('The news source must be an https:// address or a link on this site.');
        const credit = clip(raw.image_source, 2000);
        if (credit && image && !(out.image_source = citeLink(credit))) throw new Error('The background photo source must be an https:// address or a link on this site.');
        return out;
      }
      case 'wrote': {
        // A post written to someone else's timeline ("Maria > Juan") or to a group ("Maria > Cebu Cyclists").
        const to_type = raw.to_type === 'group' || raw.to_type === 'profile' ? raw.to_type : '';
        const to_id = String(raw.to_id || '');
        if (!to_type || !/^[\w-]{8,64}$/.test(to_id)) throw new Error('Choose who, or which group, you are writing to.');
        return { to_type, to_id };
      }
      case 'milestone': {
        // A life event: what happened, which kind, when, and optionally where and a photo.
        const title = clip(raw.title, 100);
        if (!title) throw new Error('Enter the milestone, for example "Started a new job".');
        const when = String(raw.when || '').trim();
        const parsed = new Date(when + 'T00:00:00Z');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(when) || isNaN(parsed) || parsed.toISOString().slice(0, 10) !== when) throw new Error('Enter the date it happened.');
        const category = MILESTONES.some((c) => c[0] === raw.category) ? raw.category : 'other';
        let image = '';
        if (clip(raw.image, 2000) && !(image = imageUrl(raw.image))) throw new Error('The photo must be a valid https:// address.');
        return { title, category, when, place: clip(raw.place, 120), image };
      }
      case 'quote': {
        // A short line shown as a heading on a colored background, with optional attribution.
        const text = clip(raw.text, QUOTE_MAX);
        if (!text) throw new Error('Write the quote.');
        const bg = Math.min(QUOTE_BACKGROUNDS, Math.max(1, parseInt(raw.bg, 10) || 1));
        return { text, by: clip(raw.by, 80), bg };
      }
      case 'join': {
        const id = String(raw.group_id || '');
        if (!/^[\w-]{8,64}$/.test(id)) throw new Error('Choose the group that was joined.');
        return { group_id: id };
      }
      case 'share': {
        // Something re-shared from outside: a post, photo, gallery or link, credited to its source.
        const what = SHARE_WHAT.includes(raw.what) ? raw.what : 'link';
        const url = httpsUrl(raw.url);
        if (!url) throw new Error('Enter the https:// address of the original.');
        const host = new URL(url).hostname.replace(/^www\./, '');
        const out = { what, url, source: clip(raw.source, 80) || host, title: clip(raw.title, 160), excerpt: clip(raw.excerpt, 400), images: [] };
        const given = Array.isArray(raw.images) ? raw.images.length : String(raw.urls || '').trim();
        const images = given ? imagesFrom(raw) : [];
        if (what === 'photo') {
          if (!images.length) throw new Error('Add a link to the photo you are sharing.');
          out.images = images.slice(0, 1);
        } else if (what === 'gallery') {
          if (images.length < 2) throw new Error('A shared gallery needs at least 2 image links (one per line).');
          if (images.length > MAX_GALLERY) throw new Error(`A gallery can have at most ${MAX_GALLERY} images.`);
          out.images = images;
          out.layout = layoutOf(raw);
        } else {
          if (!out.title) throw new Error('Enter a title for the shared ' + what + '.');
          out.images = images.slice(0, 1); // optional thumbnail
          out.picture = imageUrl(raw.picture); // optional uploaded media shown above the title box
        }
        return out;
      }
      default:
        throw new Error('Unknown post type.');
    }
  }

  function checkPost(kind, body) {
    if ((kind === 'status' || kind === 'wrote') && !String(body || '').trim()) throw new Error('A post needs some text.');
  }

  // Safe { kind, media } for rendering, or null when the stored data is unusable.
  function clean(post) {
    const kind = KIND_IDS.includes(post.kind) ? post.kind : 'status';
    try {
      return { kind, media: normalize(kind, post.media) };
    } catch (e) {
      return null;
    }
  }

  // One-line description used by the activity ticker and the admin table.
  function summary(post, nameOf) {
    const c = clean(post);
    if (!c) return '';
    const m = c.media;
    switch (c.kind) {
      case 'photo':
        return 'added a photo';
      case 'avatar':
        return 'updated their profile picture';
      case 'gallery':
        return 'added ' + m.images.length + ' photos';
      case 'carousel':
        return 'shared a carousel of ' + m.images.length + ' photos';
      case 'video':
        return m.provider ? 'shared a ' + PROVIDER_NAMES[m.provider] + ' video' : 'shared a video';
      case 'music':
        return 'shared the song \u201c' + m.title + '\u201d';
      case 'checkin':
        return 'checked in at ' + m.place;
      case 'activity':
        return 'is ' + m.action + ' ' + m.object;
      case 'friend':
        return 'now friends with ' + ((nameOf && nameOf(m.friend_id)) || 'a friend');
      case 'follow':
        return 'follows ' + ((nameOf && nameOf(m.follow_id)) || 'a profile');
      case 'feeling': {
        const f = feelingInfo(m.feeling);
        return 'is feeling ' + f.label + ' ' + f.emoji;
      }
      case 'breaking':
        return 'shared breaking news: \u201c' + (m.headline.length > 60 ? m.headline.slice(0, 59) + '\u2026' : m.headline) + '\u201d';
      case 'wrote':
        return 'wrote a post to ' + ((nameOf && nameOf(m.to_id)) || 'someone');
      case 'milestone':
        return 'reached a milestone: \u201c' + m.title + '\u201d';
      case 'quote':
        return 'shared the quote \u201c' + (m.text.length > 60 ? m.text.slice(0, 59) + '\u2026' : m.text) + '\u201d';
      case 'join':
        return 'joined the ' + ((nameOf && nameOf(m.group_id)) || 'a') + ' group';
      case 'share':
        return 'shared a ' + m.what + ' from ' + m.source;
      default:
        return '';
    }
  }

  // Labels of what a post (published or draft) still needs. Only the fields the form treats as required count:
  // the text of a status post, a category and tags. Optional fields (title, source, kind-specific extras) never do.
  function missingFields(post) {
    const m = post.media || {};
    const out = [];
    const needsText = post.kind === 'status';
    if (m.draft) {
      if (needsText && !String(post.body || '').trim()) out.push('Text');
      if (!(m.category_ids && m.category_ids.length)) out.push('Category');
      if (!String(m.tags || '').trim()) out.push('Tags');
      return out;
    }
    if (needsText && !String(post.body || '').trim()) out.push('Text');
    if (!(post.categories && post.categories.length)) out.push('Category');
    if (!(post.tags && post.tags.length)) out.push('Tags');
    return out;
  }

  FB.media = {
    missingFields,
    KINDS,
    MAX_GALLERY,
    TAGGABLE,
    QUOTE_MAX,
    QUOTE_BACKGROUNDS,
    MILESTONES,
    BREAKING_ACCENTS,
    CAROUSEL_SHAPES,
    FEELINGS,
    ACTIVITIES,
    feelingInfo,
    providerName: (p) => PROVIDER_NAMES[p] || p,
    parseEmbed,
    videoFileUrl,
    embedSrc,
    watchUrl,
    normalize,
    citeLink,
    checkPost,
    clean,
    summary,
    gifUrl,
    imageUrl
  };
})();
