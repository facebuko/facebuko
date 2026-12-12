/* Sample content: people, brands and organizations that post, comment and like.
 * Timestamps are relative to "now" so the feed always looks fresh. */
(function () {
  'use strict';
  const FB = window.FB;

  const CATEGORIES = [
    ['news', 'Community News'],
    ['food-drink', 'Food & Drink'],
    ['tech', 'Tech'],
    ['events', 'Events'],
    ['lifestyle', 'Lifestyle'],
    ['random', 'Random']
  ];

  const PROFILES = [
    { handle: 'maria', display_name: 'Maria Santos', kind: 'person', tagline: 'Coffee. Code. Repeat.', bio: 'Front-end developer who believes the web is best when it is simple. Weekend barista wannabe.', location: 'Cebu City', website: 'https://example.com/maria', avatar_class: 1, cover_class: 1, joined: '520d' },
    { handle: 'juan', display_name: 'Juan dela Cruz', kind: 'person', tagline: 'Chasing sunsets with a camera', bio: 'Part-time photographer, full-time dreamer. Tricycle rides are my favorite commute.', location: 'Manila', website: '', avatar_class: 3, cover_class: 2, joined: '510d' },
    { handle: 'ana', display_name: 'Ana Reyes', kind: 'person', tagline: 'Barangay health worker', bio: 'Helping neighbors stay healthy, one check-up at a time. Plant mom on the side.', location: 'Davao City', website: '', avatar_class: 2, cover_class: 3, joined: '500d' },
    { handle: 'pedro', display_name: 'Pedro Penduko', kind: 'person', tagline: 'Weekend cyclist, daily snacker', bio: 'If there is a hill, I am probably climbing it slowly.', location: 'Baguio', website: '', avatar_class: 4, cover_class: 4, joined: '495d' },
    { handle: 'lea', display_name: 'Lea Bautista', kind: 'person', tagline: 'Library nerd', bio: 'Reads everything, returns most of it on time.', location: 'Iloilo City', website: 'https://example.com/lea', avatar_class: 6, cover_class: 2, joined: '490d' },
    { handle: 'carlo', display_name: 'Carlo Mendoza', kind: 'person', tagline: 'Full-stack dev, part-time tinkerer', bio: 'Building small things for the web. Opinions about databases available on request.', location: 'Quezon City', website: 'https://example.com/carlo', avatar_class: 5, cover_class: 1, joined: '485d' },
    { handle: 'kapekuya', display_name: 'Kape Kuya', kind: 'page', tagline: 'Small-batch barako, big-hearted service', bio: 'Local coffee roasters since 2014. Beans from Benguet, Batangas and Sagada.', location: 'Cebu City', website: 'https://example.com/kapekuya', avatar_class: 3, cover_class: 3, joined: '530d' },
    { handle: 'sarisari', display_name: 'Sari-Sari Online', kind: 'page', tagline: 'Your neighborhood store, now online', bio: 'Groceries, load, and everyday essentials delivered within the barangay.', location: 'Manila', website: 'https://example.com/sarisari', avatar_class: 7, cover_class: 4, joined: '525d' },
    { handle: 'cyclingclub', display_name: 'Cebu Cycling Club', kind: 'page', tagline: 'Ride together, regroup at every climb', bio: 'A friendly community of road and hybrid riders. All levels welcome.', location: 'Cebu City', website: '', avatar_class: 8, cover_class: 1, joined: '540d' },
    { handle: 'sanroque', display_name: 'Barangay San Roque Updates', kind: 'page', tagline: 'Official announcements for residents', bio: 'News, advisories and programs from the barangay hall.', location: 'Davao City', website: '', avatar_class: 2, cover_class: 3, joined: '540d' },
    { handle: 'libraryph', display_name: 'Iloilo Public Library', kind: 'page', tagline: 'Free books. Free ideas.', bio: 'Open Monday to Saturday. Children\'s Corner, study rooms and a very good reading nook.', location: 'Iloilo City', website: 'https://example.com/library', avatar_class: 4, cover_class: 2, joined: '540d' }
  ];

  // after: how long after the post/parent the comment was written.
  const POSTS = [
    {
      by: 'kapekuya', cat: 'food-drink', ago: '35m',
      body: '**Fresh batch alert!** Our *Benguet barako* just came out of the roaster. The first 20 cups today are P20 off.\n\n- Pour-over\n- Iced spanish latte\n- Barako shot\n\n#kape #freshroast',
      likes: ['maria', 'juan', 'carlo', 'ana', 'pedro'],
      comments: [
        { by: 'maria', after: '9m', text: 'Heading there after work! Save me a cup, @kapekuya', likes: ['kapekuya'], replies: [
          { by: 'kapekuya', after: '4m', text: 'Noted, Maria! We will keep one for you.', likes: ['maria'] }
        ] },
        { by: 'juan', after: '14m', text: 'Is the spanish latte still available in the large size?', replies: [
          { by: 'kapekuya', after: '3m', text: 'Yes, 16oz for P130.', likes: ['juan'] }
        ] }
      ]
    },
    {
      by: 'sanroque', cat: 'news', ago: '2h',
      body: '**Advisory:** Water interruption this Saturday, 8:00 AM to 2:00 PM, affecting Purok 1 to 4. Please store water ahead of time.\n\n> Stay safe and check on your elderly neighbors.\n\n#advisory #sanroque',
      likes: ['ana', 'juan', 'pedro'],
      comments: [
        { by: 'ana', after: '12m', text: 'Thank you for the heads up! I will tell the Purok 3 group chat.', likes: ['sanroque'] },
        { by: 'pedro', after: '25m', text: 'Will the water tanker still be available?', replies: [
          { by: 'sanroque', after: '8m', text: 'Yes, near the barangay hall from 9 AM.' }
        ] }
      ]
    },
    {
      by: 'carlo', cat: 'tech', ago: '5h',
      body: 'Finally moved my side project\'s storage from localStorage to a real database. Lesson learned: keep your data access behind **one interface** so swapping the backend is boring.\n\n#webdev #javascript #supabase',
      likes: ['maria', 'lea'],
      comments: [
        { by: 'maria', after: '20m', text: 'Boring is the goal. Nicely done!', likes: ['carlo'] },
        { by: 'lea', after: '45m', text: 'Do you have a write-up? I would love to read it.', replies: [
          { by: 'carlo', after: '15m', text: 'Working on it, will post it this weekend.' }
        ] }
      ]
    },
    {
      by: 'cyclingclub', cat: 'events', ago: '8h',
      body: '**Sunday Ride: Transcentral Loop**\nMeet-up at 5:30 AM, Plaza Independencia. 60 km at a moderate pace, regroup at every climb.\n\nBring: helmet, 2 bottles, spare tube.\n\nRSVP by commenting below. #cycling #events #cebu',
      likes: ['pedro', 'juan', 'maria', 'ana', 'carlo'],
      comments: [
        { by: 'pedro', after: '18m', text: 'In! Bringing my brother too.' },
        { by: 'juan', after: '35m', text: 'Count me in. Is it okay for a hybrid bike?', replies: [
          { by: 'cyclingclub', after: '10m', text: 'Absolutely, @juan. We ride at a pace everyone can keep.', likes: ['juan', 'pedro'] }
        ] },
        { by: 'ana', after: '1h', text: 'Cannot join this time, but safe ride everyone!' }
      ]
    },
    {
      by: 'lea', cat: 'lifestyle', ago: '1d',
      body: 'The reading nook at the library is open again after the renovation. *Smells like new paint and old books.* Best combo. #books #library',
      likes: ['libraryph', 'maria', 'ana'],
      comments: [
        { by: 'libraryph', after: '30m', text: 'Thank you for visiting, Lea! Extended hours start Monday.', likes: ['lea'] }
      ]
    },
    {
      by: 'sarisari', cat: 'lifestyle', ago: '1d 3h',
      body: '**Weekend promo!** Buy any 3 canned goods, get a free pack of noodles. While supplies last. #promo #sarisari',
      likes: ['juan', 'ana'],
      comments: [
        { by: 'juan', after: '40m', text: 'Does this apply to delivery orders too?', replies: [
          { by: 'sarisari', after: '12m', text: 'Yes! Free delivery within the barangay.' }
        ] }
      ]
    },
    {
      by: 'maria', cat: 'tech', ago: '1d 6h',
      body: 'Hot take: you do not need a framework to build a decent blog. HTML, CSS and a sprinkle of JavaScript go a very long way. #webdev #html #css',
      likes: ['carlo', 'lea', 'juan'],
      comments: [
        { by: 'carlo', after: '15m', text: 'Agree. The platform has gotten really good.' },
        { by: 'pedro', after: '50m', text: 'Agree, but my CSS still looks like 2010.', replies: [
          { by: 'maria', after: '9m', text: 'That is a feature, not a bug.', likes: ['pedro', 'carlo'] }
        ] }
      ]
    },
    {
      by: 'juan', cat: 'random', ago: '2d',
      body: 'Sunset over the bay today. No filter, no edit, just luck. #photography #sunset',
      likes: ['maria', 'ana', 'lea', 'pedro', 'carlo'],
      comments: [
        { by: 'maria', after: '10m', text: 'Wow, this is gorgeous!' },
        { by: 'ana', after: '30m', text: 'Where was this taken?', replies: [
          { by: 'juan', after: '6m', text: 'Near the Baywalk, around 5:45 PM.' }
        ] }
      ]
    },
    {
      by: 'ana', cat: 'news', ago: '2d 4h',
      body: 'Free blood-pressure checks at the barangay health center every Tuesday and Thursday, 8 to 11 AM. Bring your health card if you have one. #health #community',
      likes: ['sanroque', 'maria', 'juan'],
      comments: [
        { by: 'sanroque', after: '20m', text: 'Thank you for volunteering, @ana!' }
      ]
    },
    {
      by: 'pedro', cat: 'events', ago: '3d',
      body: 'Anyone up for a night-market food crawl on Friday? I will bring the appetite, you bring the recommendations. #food #nightmarket',
      likes: ['juan', 'maria', 'kapekuya'],
      comments: [
        { by: 'juan', after: '25m', text: 'I am in. Meet at the entrance at 7?' },
        { by: 'lea', after: '2h', text: 'Bring me back some takoyaki!' }
      ]
    },
    {
      by: 'libraryph', cat: 'events', ago: '3d 6h',
      body: '**Storytelling Saturday** for kids ages 5 to 10. 10:00 AM at the Children\'s Corner. Free admission. #kids #library #events',
      likes: ['lea', 'ana'],
      comments: [
        { by: 'ana', after: '1h', text: 'My niece will love this!' }
      ]
    },
    {
      by: 'kapekuya', cat: 'lifestyle', ago: '4d',
      title: 'Why we roast in small batches',
      body: 'Small batches mean fresher coffee and more control over the roast profile. Here is what we do differently:\n\n- Roast to order, three times a week\n- Rest beans for 5 days before shipping\n- Tasting notes on every bag\n\nCurious? Read more at https://example.com/small-batch. #kape #coffee',
      likes: ['carlo', 'maria', 'lea'],
      comments: [
        { by: 'lea', after: '1h', text: 'The tasting notes on the bag are my favorite part.' }
      ]
    },
    {
      by: 'carlo', cat: 'tech', ago: '5d',
      body: 'Tip: store dates as ISO 8601 strings (UTC) and format them only when displaying. Future you will be grateful. #webdev #tips',
      likes: ['maria', 'lea'],
      comments: []
    },
    {
      by: 'sanroque', cat: 'news', ago: '6d',
      body: 'Reminder: clean-up drive this Sunday at the creekside. Gloves and sacks provided. #cleanup #sanroque',
      likes: ['ana', 'pedro', 'juan'],
      comments: []
    },
    {
      by: 'kapekuya', cat: 'food-drink', ago: '32d',
      body: 'We are opening a **second corner** at the Ayala terrace this weekend. First 50 customers get a free tasting flight. #kape #opening',
      likes: ['maria', 'juan', 'lea'],
      comments: [
        { by: 'maria', after: '1h', text: 'Congratulations! Will drop by on Saturday.', likes: ['kapekuya'] }
      ]
    },
    {
      by: 'maria', cat: 'tech', ago: '34d',
      body: 'Shipped my first no-framework blog today. HTML for structure, CSS for looks, a little JavaScript for the rest. #webdev #html',
      likes: ['carlo', 'lea'],
      comments: [
        { by: 'carlo', after: '2h', text: 'Boring tech wins again.' }
      ]
    },
    {
      by: 'cyclingclub', cat: 'events', ago: '78d',
      body: '**Ride recap:** 42 riders, 3 flat tires, zero complaints. Thank you to everyone who joined the season opener! #cycling #cebu',
      likes: ['pedro', 'juan', 'ana'],
      comments: [
        { by: 'pedro', after: '3h', text: 'Best ride of the year so far.' }
      ]
    },
    {
      by: 'maria', cat: 'lifestyle', ago: '165d',
      body: 'Tried cold brew for the first time. I regret every year I waited. #kape #coffee',
      likes: ['kapekuya', 'juan'],
      comments: []
    },
    {
      by: 'kapekuya', cat: 'lifestyle', ago: '410d',
      body: 'Our very first Sagada harvest has arrived. *Fruity, a little floral, and gone fast.* Thank you for the early support! #kape #sagada',
      likes: ['maria', 'carlo', 'lea', 'ana'],
      comments: [
        { by: 'lea', after: '5h', text: 'Still thinking about that first bag.' }
      ]
    },
    {
      by: 'maria', cat: 'random', ago: '430d',
      body: 'Hello, Facebuko! Setting up my profile and figuring out where everything is. #firstpost',
      likes: ['juan', 'ana', 'pedro'],
      comments: [
        { by: 'juan', after: '1h', text: 'Welcome aboard, Maria!' }
      ]
    }
  ];

  function toMs(str) {
    let ms = 0;
    for (const m of String(str).matchAll(/(\d+)\s*([dhm])/g)) {
      ms += Number(m[1]) * { d: 864e5, h: 36e5, m: 6e4 }[m[2]];
    }
    return ms;
  }

  // Offline sample "photo": a gradient landscape with a label (cropped to squares by the gallery).
  // Pass w and h to give it a real natural size (used to demo "original size" in the carousel lightbox).
  function art(label, hue, pw, ph) {
    const w = pw || 900;
    const h = ph || 600;
    const sx = w / 900;
    const sy = h / 600;
    const size = pw ? ` width='${w}' height='${h}'` : '';
    const svg =
      `<svg xmlns='http://www.w3.org/2000/svg'${size} viewBox='0 0 ${w} ${h}'>` +
      `<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='hsl(${hue},62%,64%)'/><stop offset='1' stop-color='hsl(${(hue + 45) % 360},66%,36%)'/></linearGradient></defs>` +
      `<rect width='${w}' height='${h}' fill='url(#g)'/><circle cx='${Math.round(640 * sx)}' cy='${Math.round(170 * sy)}' r='${Math.round(80 * Math.min(sx, sy))}' fill='rgba(255,255,255,.4)'/>` +
      `<path d='M0 ${h} L${Math.round(230 * sx)} ${Math.round(330 * sy)} L${Math.round(380 * sx)} ${Math.round(470 * sy)} L${Math.round(580 * sx)} ${Math.round(300 * sy)} L${w} ${h} Z' fill='rgba(0,0,0,.28)'/>` +
      `<text x='${w / 2}' y='${Math.round(555 * sy)}' font-family='Arial,sans-serif' font-size='${Math.round(46 * Math.min(sx, sy))}' fill='white' text-anchor='middle'>${label}${pw ? ` (${w}x${h})` : ''}</text></svg>`;
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }
  const photos = (prefix, count, hue) => Array.from({ length: count }, (_, i) => ({ url: art(`${prefix} ${i + 1}`, (hue + i * 23) % 360) }));
  // Carousel photos with different original sizes (landscape, portrait and square mixed).
  const SIZES = [[1600, 1067], [1200, 1500], [1400, 1400], [1800, 1000], [1000, 1250]];
  const sized = (prefix, count, hue) => Array.from({ length: count }, (_, i) => ({ url: art(`${prefix} ${i + 1}`, (hue + i * 31) % 360, ...SIZES[i % SIZES.length]) }));

  // A few seconds of a simple melody as an 8 kHz WAV data URI, so the player works without any file.
  function jingle() {
    const rate = 8000;
    const notes = [523, 659, 784, 659, 523, 392, 523, 659, 784, 1047, 784, 523];
    const per = Math.floor(rate * 0.3);
    const data = new Uint8Array(notes.length * per);
    notes.forEach((f, n) => {
      for (let i = 0; i < per; i++) {
        const env = Math.min(1, i / 120, (per - i) / 400);
        data[n * per + i] = 128 + Math.round(Math.sin((2 * Math.PI * f * i) / rate) * 70 * env);
      }
    });
    const head = new Uint8Array(44);
    const dv = new DataView(head.buffer);
    const tag = (o, s) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
    tag(0, 'RIFF'); dv.setUint32(4, 36 + data.length, true); tag(8, 'WAVE'); tag(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, rate, true); dv.setUint32(28, rate, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true);
    tag(36, 'data'); dv.setUint32(40, data.length, true);
    let bin = '';
    for (const part of [head, data]) for (let i = 0; i < part.length; i += 8192) bin += String.fromCharCode(...part.subarray(i, i + 8192));
    return 'data:audio/wav;base64,' + btoa(bin);
  }

  // Tiny animated GIFs for sample comments (16x16 pixel art, 8-color palette). A clear code every
  // 4 pixels keeps the LZW code size fixed at 4 bits, so no real compression logic is needed.
  function pixelGif(frames, palette, delay) {
    const bytes = [];
    const put = (...b) => bytes.push(...b);
    const word = (n) => put(n & 255, n >> 8);
    put(...[...'GIF89a'].map((c) => c.charCodeAt(0)));
    word(16); word(16); put(0xf2, 0, 0);
    for (let i = 0; i < 8; i++) put(...(palette[i] || [0, 0, 0]));
    put(0x21, 0xff, 0x0b, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0); // loop forever
    for (const frame of frames) {
      put(0x21, 0xf9, 4, 4); word(delay); put(0, 0);
      put(0x2c); word(0); word(0); word(16); word(16); put(0, 3);
      const data = [];
      let cur = 0;
      let bits = 0;
      const emit = (code) => {
        cur |= code << bits;
        bits += 4;
        while (bits >= 8) {
          data.push(cur & 255);
          cur >>= 8;
          bits -= 8;
        }
      };
      frame.forEach((px, i) => {
        if (i % 4 === 0) emit(8); // clear code
        emit(px);
      });
      emit(9); // end of information
      if (bits) data.push(cur & 255);
      for (let i = 0; i < data.length; i += 255) {
        const chunk = data.slice(i, i + 255);
        put(chunk.length, ...chunk);
      }
      put(0);
    }
    put(0x3b);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return 'data:image/gif;base64,' + btoa(bin);
  }
  const bitmap = (rows, on, off) => rows.join('').split('').map((c) => (c === '#' ? on : off));
  const PALETTE = [[16, 24, 48], [226, 43, 69], [255, 150, 170], [255, 208, 40], [255, 255, 255]];
  const HEART = ['................', '..####....####..', '.######..######.', '################', '################', '################', '################', '.##############.', '..############..', '...##########...', '....########....', '.....######.....', '......####......', '.......##.......', '................', '................'];
  const SPARKLE = ['.......##.......', '.......##.......', '.......##.......', '......####......', '......####......', '...##########...', '################', '################', '...##########...', '......####......', '......####......', '.......##.......', '.......##.......', '.......##.......', '................', '................'];
  const GIF_ALTS = { heart: 'A pixel heart that pulses', star: 'A pixel sparkle that twinkles' };
  const GIFS = {
    heart: pixelGif([bitmap(HEART, 1, 0), bitmap(HEART, 2, 0)], PALETTE, 45),
    star: pixelGif([bitmap(SPARKLE, 3, 0), bitmap(SPARKLE, 4, 0)], PALETTE, 35)
  };

  // Posts of every type. `friend` names a profile handle; it becomes media.friend_id when built.
  const MEDIA_POSTS = [
    // Comments can be GIFs (comment `gif` names one of GIFS).
    {
      by: 'maria', cat: 'random', ago: '25m',
      body: 'Friday! Who else is counting down the hours? #weekend',
      likes: ['carlo', 'juan', 'lea'],
      comments: [
        { by: 'carlo', after: '4m', text: 'Same here!', gif: 'heart' },
        { by: 'juan', after: '9m', text: '', gif: 'star' },
        { by: 'lea', after: '15m', text: 'Coffee break soon.' }
      ]
    },
    {
      by: 'kapekuya', cat: 'food-drink', ago: '2h 20m',
      body: 'Fresh pastries just out of the oven. Come early! #kape',
      likes: ['maria', 'pedro', 'lea'],
      comments: [
        { by: 'maria', after: '6m', text: 'On my way!', gif: 'heart' },
        { by: 'pedro', after: '12m', text: '', gif: 'star' }
      ]
    },
    {
      by: 'juan', cat: 'random', ago: '50m', kind: 'photo',
      body: 'Golden hour from the pier. No filter, just luck. #photography #sunset',
      media: { images: [{ url: art('Golden hour', 28), alt: 'Orange sunset over the bay' }] },
      likes: ['maria', 'ana', 'lea'],
      comments: [{ by: 'maria', after: '8m', text: 'Gorgeous!', likes: ['juan'] }]
    },
    {
      by: 'cyclingclub', cat: 'events', ago: '3h', kind: 'gallery',
      body: '**Transcentral Loop recap!** Thank you to everyone who rode. Swipe through the photos. #cycling #cebu',
      media: { layout: 'hero', images: photos('Ride', 7, 200) },
      likes: ['pedro', 'juan', 'maria', 'ana'],
      comments: [
        { by: 'pedro', after: '12m', text: 'Look at that climb at the end!' },
        { by: 'juan', after: '30m', text: 'Photo 3 is my favorite.' }
      ]
    },
    {
      by: 'libraryph', cat: 'lifestyle', ago: '6h', kind: 'gallery',
      body: 'The reading nook after its makeover. Come by and have a look! #library #books',
      media: { layout: 'grid', images: photos('Library', 6, 20) },
      likes: ['lea', 'ana'],
      comments: [{ by: 'lea', after: '40m', text: 'The new shelves are beautiful.' }]
    },
    {
      by: 'kapekuya', cat: 'food-drink', ago: '9h', kind: 'gallery',
      body: 'Four of our favorite pours this week. #kape #coffee',
      media: { layout: 'hero', images: photos('Pour', 4, 30) },
      likes: ['maria', 'carlo'],
      comments: []
    },
    {
      by: 'kapekuya', cat: 'food-drink', ago: '2h 20m', kind: 'carousel',
      body: 'This week\u2019s menu, one slide at a time. Double-click any photo to see it full size. #kape #coffee',
      media: { shape: 'square', images: sized('Menu', 5, 30) },
      likes: ['maria', 'carlo', 'lea'],
      comments: [{ by: 'carlo', after: '15m', text: 'Slide 3, please!' }]
    },
    {
      by: 'juan', cat: 'events', ago: '5h 40m', kind: 'carousel',
      body: 'Portrait shots from the weekend ride. Tap the corner icon for the original. #cycling #cebu',
      media: { shape: 'portrait', images: sized('Ride', 4, 190) },
      likes: ['pedro', 'ana'],
      comments: []
    },
    {
      by: 'libraryph', cat: 'lifestyle', ago: '8h 10m', kind: 'carousel',
      body: 'A wide look around the library. #library #books',
      media: { shape: 'landscape', images: sized('Library', 5, 330) },
      likes: ['lea', 'maria'],
      comments: [{ by: 'lea', after: '50m', text: 'Love the reading nook.' }]
    },
    {
      by: 'maria', cat: 'tech', ago: '11h', kind: 'video',
      body: 'Watching this again for the animation. So much character in a free short film. #animation',
      media: { provider: 'youtube', ref: 'aqz-KE-bpKQ', orientation: 'landscape' },
      likes: ['carlo', 'lea', 'juan'],
      comments: [{ by: 'carlo', after: '25m', text: 'A classic. Made with open-source tools too.' }]
    },
    {
      by: 'carlo', cat: 'tech', ago: '14h', kind: 'video',
      body: 'Portrait layout preview: vertical videos (Shorts, Reels, TikTok) get a narrow, tall player. #webdev',
      media: { provider: 'youtube', ref: 'aqz-KE-bpKQ', orientation: 'portrait' },
      likes: ['maria'],
      comments: []
    },
    {
      by: 'maria', cat: 'lifestyle', ago: '17h', kind: 'music',
      body: 'On repeat while coding. Press play! #music',
      media: { title: 'Facebuko Sample Jingle', artist: 'The Offline Band', album: 'Demo Tapes, Vol. 1', cover: art('Demo Tapes', 330), audio_url: jingle(), link: '' },
      likes: ['juan', 'lea', 'carlo'],
      comments: [{ by: 'lea', after: '20m', text: 'Catchy! Hummed it all afternoon.' }]
    },
    {
      by: 'lea', cat: 'lifestyle', ago: '1d 2h', kind: 'music',
      body: 'My reading playlist, track one.',
      media: { title: 'Rainy Day Pages', artist: 'Quiet Library', album: 'Slow Chapters', cover: '', audio_url: '', link: 'https://example.com/rainy-day-pages' },
      likes: ['maria'],
      comments: []
    },
    {
      by: 'pedro', cat: 'events', ago: '2h', kind: 'checkin',
      body: 'Pilgrimage stop on today\u2019s ride. #cebu',
      media: { place: 'Magellan\u2019s Cross', address: 'Magallanes Street, Cebu City' },
      likes: ['juan', 'maria', 'cyclingclub'],
      comments: [{ by: 'juan', after: '15m', text: 'Save me some halo-halo!' }]
    },
    {
      by: 'ana', cat: 'news', ago: '1d 5h', kind: 'checkin',
      body: 'Health check day. Come say hi!',
      media: { place: 'Barangay San Roque Health Center', address: 'Davao City' },
      likes: ['sanroque', 'juan'],
      comments: [{ by: 'sanroque', after: '1h', text: 'Thank you for your service, Ana!' }]
    },
    {
      by: 'kapekuya', cat: 'food-drink', ago: '2d 3h', kind: 'checkin',
      body: 'Second branch, first morning. The line already wraps around the terrace.',
      media: { place: 'Kape Kuya, Ayala Terrace', address: 'Cebu Business Park, Cebu City' },
      likes: ['maria', 'lea', 'juan', 'carlo'],
      comments: [{ by: 'maria', after: '10m', text: 'Coming Saturday!' }]
    },
    {
      by: 'maria', cat: 'random', ago: '4h', kind: 'friend',
      body: '',
      media: { friend: 'lea' },
      likes: ['lea', 'juan'],
      comments: [{ by: 'lea', after: '5m', text: 'Finally! Great to be connected.' }]
    },
    {
      by: 'juan', cat: 'random', ago: '1d 8h', kind: 'friend',
      body: 'Met on the cycling ride.',
      media: { friend: 'pedro' },
      likes: ['pedro', 'maria'],
      comments: []
    },
    {
      by: 'carlo', cat: 'tech', ago: '3d 2h', kind: 'friend',
      body: '',
      media: { friend: 'maria' },
      likes: ['maria'],
      comments: [{ by: 'maria', after: '30m', text: 'Welcome to the friend list!' }]
    },
    {
      by: 'ana', cat: 'news', ago: '5h', kind: 'gallery',
      body: '**Health Day highlights!** Over 80 neighbors came for free check-ups. Thank you, volunteers! #health #community',
      media: { layout: 'hero', images: photos('Health Day', 5, 150) },
      likes: ['sanroque', 'juan', 'maria', 'lea'],
      comments: [
        { by: 'sanroque', after: '20m', text: 'Proud of our volunteers!' },
        { by: 'pedro', after: '1h', text: 'Great turnout. See you next month.' }
      ]
    },
    {
      by: 'sarisari', cat: 'lifestyle', ago: '7h', kind: 'photo',
      body: 'New stock just landed: rice, noodles and canned goods. Free delivery within the barangay! #promo #sarisari',
      media: { images: [{ url: art('Fresh stock', 45), alt: 'Shelves stocked with groceries' }] },
      likes: ['ana', 'juan'],
      comments: [{ by: 'ana', after: '15m', text: 'Ordering this afternoon.' }]
    },
    {
      by: 'sanroque', cat: 'news', ago: '10h', kind: 'checkin',
      body: 'Clean-up drive underway. Come join us with gloves and sacks! #cleanup #sanroque',
      media: { place: 'Creekside, Barangay San Roque', address: 'Davao City' },
      likes: ['ana', 'pedro', 'juan', 'maria'],
      comments: [{ by: 'ana', after: '10m', text: 'On my way with extra sacks.' }]
    },
    {
      by: 'cyclingclub', cat: 'events', ago: '1d 4h', kind: 'checkin',
      body: 'Meeting point for Sunday\u2019s ride. Arrive by 5:15 AM. #cycling',
      media: { place: 'Plaza Independencia', address: 'Cebu City' },
      likes: ['pedro', 'juan'],
      comments: []
    },
    {
      by: 'pedro', cat: 'lifestyle', ago: '1d 10h', kind: 'music',
      body: 'Climb playlist, track one. Works every time. #cycling #music',
      media: { title: 'Hill Climb Anthem', artist: 'Cadence Collective', album: 'Summit Sessions', cover: art('Summit', 200), audio_url: '', link: 'https://example.com/hill-climb-anthem' },
      likes: ['cyclingclub', 'juan', 'maria'],
      comments: [{ by: 'juan', after: '25m', text: 'Adding this to my ride list.' }]
    },
    {
      by: 'lea', cat: 'random', ago: '2d 1h', kind: 'friend',
      body: 'Book club regular!',
      media: { friend: 'carlo' },
      likes: ['carlo', 'maria'],
      comments: [{ by: 'carlo', after: '12m', text: 'Glad to be here, Lea.' }]
    },
    {
      by: 'libraryph', cat: 'events', ago: '2d 6h', kind: 'video',
      body: 'Movie afternoon at the Children\u2019s Corner this Saturday: a short animated film for all ages. #kids #library',
      media: { provider: 'youtube', ref: 'aqz-KE-bpKQ', orientation: 'landscape' },
      likes: ['lea', 'ana'],
      comments: [{ by: 'ana', after: '40m', text: 'My niece is coming!' }]
    },
    {
      by: 'juan', cat: 'random', ago: '3d 4h', kind: 'gallery',
      body: 'Three frames from the bay walk. #photography',
      media: { layout: 'side', images: photos('Bay walk', 3, 190) },
      likes: ['maria', 'ana', 'lea', 'pedro'],
      comments: [{ by: 'maria', after: '18m', text: 'The third one is my favorite.' }]
    },
    {
      by: 'kapekuya', cat: 'lifestyle', ago: '3d 9h', kind: 'friend',
      body: 'Our neighborhood store partner!',
      media: { friend: 'sarisari' },
      likes: ['sarisari', 'maria'],
      comments: [{ by: 'sarisari', after: '20m', text: 'Happy to be neighbors, Kape Kuya!' }]
    },
    {
      by: 'carlo', cat: 'tech', ago: '4d', kind: 'photo',
      body: 'Current desk setup: one monitor, one keyboard, zero frameworks. #webdev',
      media: { images: [{ url: art('Desk setup', 260), alt: 'A tidy desk with a monitor and keyboard' }] },
      likes: ['maria', 'lea'],
      comments: []
    },
    {
      by: 'maria', cat: 'tech', ago: '1h 30m', kind: 'share',
      body: 'Exactly what I have been saying. Worth a read. #webdev',
      media: {
        what: 'post', url: 'https://example.com/blog/no-framework-blogs', source: 'Example Dev Blog',
        title: 'You might not need a framework for your blog',
        excerpt: 'Plain HTML, a little CSS and a sprinkle of JavaScript can carry a blog a surprisingly long way.',
        images: [{ url: art('Dev Blog', 215) }]
      },
      likes: ['carlo', 'lea', 'juan'],
      comments: [{ by: 'carlo', after: '14m', text: 'Sharing this with my team.' }]
    },
    {
      by: 'juan', cat: 'random', ago: '4h 20m', kind: 'share',
      body: 'This one stopped me in my tracks.',
      media: { what: 'photo', url: 'https://example.com/photos/sunrise-bay', source: 'Example Travel', title: 'Sunrise on the bay', excerpt: 'Photo by a reader, shared with permission.', images: [{ url: art('Sunrise', 12) }] },
      likes: ['maria', 'ana'],
      comments: [{ by: 'ana', after: '9m', text: 'Beautiful light.' }]
    },
    {
      by: 'cyclingclub', cat: 'events', ago: '1d 6h', kind: 'share',
      body: 'Scenic routes to add to your list. #cycling #cebu',
      media: { what: 'gallery', url: 'https://example.com/cebu/trails', source: 'Cebu Tourism Board', title: 'Five trails around Cebu', excerpt: 'From coastal roads to mountain climbs.', layout: 'hero', images: photos('Trail', 3, 100) },
      likes: ['pedro', 'juan', 'maria'],
      comments: [{ by: 'pedro', after: '20m', text: 'The coastal road is my favorite.' }]
    },
    {
      by: 'lea', cat: 'lifestyle', ago: '2d 8h', kind: 'share',
      body: 'Adding half of these to my list already.',
      media: { what: 'link', url: 'https://example.com/books/rainy-season-reads', source: 'Example Books', title: '10 books to read this rainy season', excerpt: 'Cozy picks for when the weather keeps you indoors.', images: [{ url: art('Reading list', 345) }] },
      likes: ['maria', 'libraryph'],
      comments: [{ by: 'libraryph', after: '35m', text: 'We have several of these on the shelf!' }]
    },
    {
      by: 'sanroque', cat: 'news', ago: '3d 5h', kind: 'share',
      body: 'Please read and share with your neighbors.',
      media: { what: 'post', url: 'https://example.com/cho/dengue-reminders', source: 'City Health Office', title: 'Dengue prevention reminders', excerpt: 'Clear stagnant water, cover containers and use repellent. Seek care early if fever lasts more than two days.' },
      likes: ['ana', 'pedro', 'juan', 'lea'],
      comments: [{ by: 'ana', after: '25m', text: 'Posting this at the health center too.' }]
    },
    {
      by: 'maria', cat: 'tech', ago: '2h 10m', kind: 'quote', body: '',
      media: { text: 'Plain HTML ages better than any framework.', by: 'Maria Santos', bg: 1 },
      likes: ['carlo', 'lea', 'juan'],
      comments: [{ by: 'carlo', after: '9m', text: 'Printing this one out.' }]
    },
    {
      by: 'pedro', cat: 'lifestyle', ago: '6h 40m', kind: 'quote', body: 'Sunday motto. #cycling',
      media: { text: 'Every hill is just a conversation with your legs.', by: 'Pedro Penduko', bg: 3 },
      likes: ['juan', 'cyclingclub'],
      comments: []
    },
    {
      by: 'kapekuya', cat: 'food-drink', ago: '1d 2h', kind: 'quote', body: '',
      media: { text: 'Great coffee is patience in a cup.', by: 'Kape Kuya', bg: 8 },
      likes: ['maria', 'lea', 'carlo'],
      comments: [{ by: 'lea', after: '15m', text: 'So true.' }]
    },
    {
      by: 'lea', cat: 'lifestyle', ago: '2d 4h', kind: 'quote', body: '',
      media: { text: 'A good book is a quiet neighbor.', by: '', bg: 4 },
      likes: ['maria', 'libraryph'],
      comments: []
    },
    {
      by: 'ana', cat: 'news', ago: '3d 10h', kind: 'quote', body: 'Reminder for the week.',
      media: { text: 'Healthy neighborhoods start with good neighbors.', by: 'Barangay health worker', bg: 2 },
      likes: ['sanroque', 'pedro'],
      comments: []
    },
    {
      by: 'maria', cat: 'tech', ago: '55m', kind: 'milestone',
      body: 'First week done. Grateful for a team that loves plain HTML as much as I do! #newjob',
      media: { title: 'Started a new job at Cebu Web Studio', category: 'work', whenAgo: '2d', place: 'Cebu City' },
      likes: ['carlo', 'lea', 'juan', 'kapekuya'],
      comments: [{ by: 'carlo', after: '8m', text: 'Congratulations, Maria! Well deserved.' }, { by: 'kapekuya', after: '20m', text: 'First coffee is on us!' }]
    },
    {
      by: 'pedro', cat: 'events', ago: '5h', kind: 'milestone',
      body: 'Legs are jelly but the view was worth every meter. #cycling',
      media: { title: 'Finished the Transcentral Loop', category: 'travel', whenAgo: '1d', place: 'Cebu', image: art('Summit view', 205) },
      likes: ['juan', 'cyclingclub', 'maria'],
      comments: [{ by: 'cyclingclub', after: '15m', text: 'Proud of you, Pedro!' }]
    },
    {
      by: 'kapekuya', cat: 'food-drink', ago: '1d 5h', kind: 'milestone',
      body: 'Thank you to everyone who lined up on opening day. #kape',
      media: { title: 'Opened our second branch', category: 'work', whenAgo: '4d', place: 'Ayala Terrace, Cebu City', image: art('Second branch', 25) },
      likes: ['maria', 'lea', 'carlo', 'juan'],
      comments: [{ by: 'lea', after: '30m', text: 'Congratulations!' }]
    },
    {
      by: 'juan', cat: 'random', ago: '2d 6h', kind: 'milestone',
      body: 'Certificate in hand. On to the next frame. #photography',
      media: { title: 'Completed a photography course', category: 'education', whenAgo: '12d', place: 'Manila', image: art('Graduation', 48) },
      likes: ['maria', 'ana', 'lea'],
      comments: []
    },
    {
      by: 'lea', cat: 'lifestyle', ago: '3d 9h', kind: 'milestone',
      body: 'Ten minutes from the library. Dangerous for my wallet.',
      media: { title: 'Moved to a new apartment', category: 'home', whenAgo: '30d', place: 'Iloilo City' },
      likes: ['libraryph', 'maria'],
      comments: [{ by: 'libraryph', after: '40m', text: 'Welcome to the neighborhood, Lea!' }]
    },
    {
      by: 'ana', cat: 'news', ago: '4d 4h', kind: 'milestone',
      body: 'Ten years of check-ups, home visits and very long Tuesdays. Thank you, neighbors. #health #community',
      media: { title: 'Ten years as a barangay health worker', category: 'health', whenAgo: '20d', place: 'Davao City' },
      likes: ['sanroque', 'pedro', 'juan', 'maria'],
      comments: [{ by: 'sanroque', after: '1h', text: 'Salamat, Ana. The barangay is lucky to have you.' }]
    },
    // Feelings: "Maria is 😊 feeling excited" (media.feeling is an id from FB.media.FEELINGS).
    {
      by: 'maria', cat: 'random', ago: '18m', kind: 'feeling',
      body: 'New week, new projects!',
      media: { feeling: 'excited' },
      likes: ['carlo', 'lea'],
      comments: [{ by: 'carlo', after: '5m', text: 'Go get it!' }]
    },
    {
      by: 'pedro', cat: 'lifestyle', ago: '3h 45m', kind: 'feeling',
      body: 'Legs are jelly after the Transcentral Loop. #cycling',
      media: { feeling: 'tired' },
      likes: ['juan', 'cyclingclub'],
      comments: [{ by: 'cyclingclub', after: '12m', text: 'Rest up, champ!' }]
    },
    {
      by: 'lea', cat: 'lifestyle', ago: '6h 20m', kind: 'feeling',
      body: 'Our book swap sold out of tote bags. Thank you, everyone!',
      media: { feeling: 'thankful' },
      likes: ['libraryph', 'maria', 'carlo'],
      comments: []
    },
    {
      by: 'juan', cat: 'random', ago: '1d 3h', kind: 'feeling', body: '',
      media: { feeling: 'relaxed' },
      likes: ['maria', 'ana'],
      comments: [{ by: 'ana', after: '20m', text: 'Enjoy the quiet.' }]
    },
    {
      by: 'ana', cat: 'news', ago: '1d 14h', kind: 'feeling',
      body: 'Ten years of service and we are still going strong. #health',
      media: { feeling: 'proud' },
      likes: ['sanroque', 'pedro', 'juan'],
      comments: []
    },
    {
      by: 'carlo', cat: 'tech', ago: '2d 5h', kind: 'feeling',
      body: 'Shipping the new layout before the weekend. #webdev',
      media: { feeling: 'determined' },
      likes: ['maria'],
      comments: []
    },
    // Breaking News art cards (square, news-page style).
    {
      by: 'sanroque', cat: 'news', ago: '3h 5m', kind: 'breaking',
      body: 'Please share with your neighbors. #advisory #sanroque',
      media: { headline: 'Water interruption in Purok 1 to 4 this Saturday, 8 AM to 2 PM', sub: 'Residents are advised to store water ahead of time', source: 'Barangay San Roque Updates', accent: 'red', asofAgo: '3h' },
      likes: ['ana', 'pedro', 'juan', 'maria'],
      comments: [{ by: 'ana', after: '7m', text: 'Thank you for the update!' }]
    },
    {
      by: 'cyclingclub', cat: 'events', ago: '9h 30m', kind: 'breaking',
      body: 'Ride plans for Sunday are moved. Details in the group. #cycling #cebu',
      media: { headline: 'Transcentral Road closed for repairs until Friday', sub: 'Riders advised to take the coastal route', source: 'Cebu Cycling Club', accent: 'blue', asofAgo: '9h', image: art('Road works', 215) },
      likes: ['pedro', 'juan'],
      comments: [{ by: 'pedro', after: '11m', text: 'Coastal route it is.' }]
    },
    {
      by: 'kapekuya', cat: 'food-drink', ago: '1d 7h', kind: 'breaking',
      body: '',
      media: { headline: 'Free barako tasting this Saturday at Ayala Terrace', sub: 'First 50 guests get a free tasting flight', source: 'Kape Kuya', accent: 'gold', asofAgo: '1d 7h' },
      likes: ['maria', 'lea', 'carlo'],
      comments: []
    },
    {
      by: 'ana', cat: 'news', ago: '2d 7h', kind: 'breaking',
      body: 'Walk-ins welcome. #health #community',
      media: { headline: 'Free blood pressure checks every Tuesday and Thursday', sub: 'Barangay health center, 8 to 11 AM', source: 'San Roque Health Center', accent: 'blue', asofAgo: '2d 7h' },
      likes: ['sanroque', 'juan', 'maria'],
      comments: []
    },
    // Posts written to someone else's timeline ("Juan > Maria") or to a group ("Pedro > Cebu Cyclists").
    {
      by: 'juan', cat: 'random', ago: '40m', kind: 'wrote',
      body: 'Congrats on the new job, Maria! Coffee this weekend?',
      media: { to: 'maria' },
      likes: ['maria', 'carlo'],
      comments: [{ by: 'maria', after: '6m', text: 'Absolutely! Saturday morning?' }]
    },
    {
      by: 'carlo', cat: 'tech', ago: '3h 10m', kind: 'wrote',
      body: 'Your no-framework blog post inspired my weekend project. #webdev',
      media: { to: 'maria' },
      likes: ['maria', 'lea'],
      comments: []
    },
    {
      by: 'maria', cat: 'food-drink', ago: '1d 9h', kind: 'wrote',
      body: 'Saturday\u2019s pour-over was perfect, @kapekuya. Thank you!',
      media: { to: 'kapekuya' },
      likes: ['kapekuya', 'lea'],
      comments: [{ by: 'kapekuya', after: '12m', text: 'See you next Saturday, Maria!' }]
    },
    {
      by: 'pedro', cat: 'events', ago: '5h 20m', kind: 'wrote',
      body: 'Who is up for the Sunday loop? I will bring spare tubes. #cycling',
      media: { toGroup: 'cebu-cyclists' },
      likes: ['cyclingclub', 'juan', 'maria'],
      comments: [{ by: 'juan', after: '10m', text: 'Count me in!' }]
    },
    {
      by: 'lea', cat: 'lifestyle', ago: '1d 6h', kind: 'wrote',
      body: 'Book swap next Saturday at the library. Bring one, take one!',
      media: { toGroup: 'iloilo-book-lovers' },
      likes: ['libraryph', 'maria', 'carlo'],
      comments: [{ by: 'libraryph', after: '25m', text: 'We will have a table ready.' }]
    },
    {
      by: 'ana', cat: 'news', ago: '2d 9h', kind: 'wrote',
      body: 'The health check schedule is on the barangay board. Please share with your neighbors.',
      media: { toGroup: 'san-roque-neighbors' },
      likes: ['sanroque', 'pedro'],
      comments: []
    },
    {
      by: 'kapekuya', cat: 'food-drink', ago: '2d 2h', kind: 'wrote',
      body: 'New Sagada beans arrive Friday. Tasting session on Saturday!',
      media: { toGroup: 'cebu-coffee-club' },
      likes: ['maria', 'lea', 'carlo'],
      comments: [{ by: 'lea', after: '18m', text: 'Saving the date.' }]
    },
    // Posts that mention people and pages with @handle.
    {
      by: 'kapekuya', cat: 'food-drink', ago: '4h 40m',
      body: 'Huge thanks to @maria and @juan for the photos at today\u2019s tasting! #kape',
      likes: ['maria', 'juan', 'lea'],
      comments: [{ by: 'juan', after: '9m', text: 'Happy to help, @kapekuya!' }]
    },
    {
      by: 'carlo', cat: 'tech', ago: '7h 15m',
      body: 'Pairing with @maria on the blog layout tonight. #webdev',
      likes: ['maria'],
      comments: []
    },
    {
      by: 'cyclingclub', cat: 'events', ago: '1d 11h',
      body: 'Shout-out to @pedro for leading the Sunday loop and to @kapekuya for the post-ride coffee! #cycling',
      likes: ['pedro', 'kapekuya', 'juan'],
      comments: [{ by: 'pedro', after: '14m', text: 'Thanks, team!' }]
    },
    {
      by: 'ana', cat: 'news', ago: '3d 12h',
      body: 'Thank you @sanroque for sharing the clinic schedule with everyone.',
      likes: ['sanroque', 'maria'],
      comments: []
    },
    // "Joined" activities: a member joining a group (media.group is the group's slug).
    {
      by: 'pedro', cat: 'events', ago: '3h 30m', kind: 'join', body: '',
      media: { group: 'cebu-cyclists' },
      likes: ['cyclingclub', 'juan'],
      comments: [{ by: 'juan', after: '6m', text: 'Welcome to the group, Pedro!' }]
    },
    {
      by: 'ana', cat: 'news', ago: '8h', kind: 'join', body: '',
      media: { group: 'san-roque-neighbors' },
      likes: ['sanroque', 'pedro'],
      comments: [{ by: 'sanroque', after: '12m', text: 'Welcome, Ana!' }]
    },
    {
      by: 'lea', cat: 'lifestyle', ago: '1d 12h', kind: 'join', body: 'Always up for a good book recommendation.',
      media: { group: 'iloilo-book-lovers' },
      likes: ['libraryph', 'maria'],
      comments: []
    },
    {
      by: 'kapekuya', cat: 'food-drink', ago: '2d 12h', kind: 'join', body: '',
      media: { group: 'cebu-coffee-club' },
      likes: ['maria', 'carlo'],
      comments: [{ by: 'maria', after: '10m', text: 'Great to have you here!' }]
    },
    {
      by: 'maria', cat: 'tech', ago: '3d 8h', kind: 'join', body: 'Excited to learn with everyone.',
      media: { group: 'web-dev-pinoys' },
      likes: ['carlo', 'lea'],
      comments: []
    },
    {
      by: 'sarisari', cat: 'news', ago: '4d 6h', kind: 'join', body: '',
      media: { group: 'san-roque-neighbors' },
      likes: ['sanroque', 'ana'],
      comments: []
    }
  ];

  // Groups are not profiles or pages: they collect people and pages as members, and a group's
  // page shows a News Feed of its members' posts. A profile can belong to several groups.
  const GROUPS = [
    { slug: 'cebu-cyclists', name: 'Cebu Cyclists', tagline: 'Group rides, route tips and weekend plans', bio: 'For everyone who loves two wheels around Cebu. Share routes, organize rides and cheer each other on.', location: 'Cebu City', avatar_class: 8, cover_class: 1, created: '500d', members: ['cyclingclub', 'pedro', 'juan', 'maria', 'ana', 'kapekuya'] },
    { slug: 'san-roque-neighbors', name: 'San Roque Neighbors', tagline: 'Barangay news and neighborly help', bio: 'Announcements, volunteer drives and lost-and-found for Barangay San Roque residents.', location: 'Davao City', avatar_class: 2, cover_class: 3, created: '495d', members: ['sanroque', 'ana', 'pedro', 'juan', 'sarisari'] },
    { slug: 'iloilo-book-lovers', name: 'Iloilo Book Lovers', tagline: 'Reading lists, book swaps and story hours', bio: 'A friendly corner for readers in and around Iloilo City.', location: 'Iloilo City', avatar_class: 4, cover_class: 2, created: '490d', members: ['libraryph', 'lea', 'maria', 'carlo'] },
    { slug: 'cebu-coffee-club', name: 'Cebu Coffee Club', tagline: 'Beans, brews and the best cafes in town', bio: 'Roasters, baristas and coffee fans swapping recommendations and tasting notes.', location: 'Cebu City', avatar_class: 3, cover_class: 4, created: '480d', members: ['kapekuya', 'maria', 'carlo', 'lea', 'juan', 'pedro', 'sarisari'] },
    { slug: 'web-dev-pinoys', name: 'Web Dev Pinoys', tagline: 'Build for the web, simply', bio: 'Developers sharing tips, small projects and lessons learned. Plain HTML and CSS welcome.', location: 'Philippines', avatar_class: 5, cover_class: 1, created: '470d', members: ['carlo', 'maria', 'lea'] }
  ];

  FB.seed = {
    version: 11, // bump to merge new sample content into existing local data once
    defaultActor: 'maria',

    build() {
      const now = Date.now();
      let n = 0;
      const nid = () => '00000000-0000-4000-8000-' + (++n).toString(16).padStart(12, '0');
      const iso = (ms) => new Date(Math.min(ms, now - 60000)).toISOString();

      const db = { profiles: [], categories: [], groups: [], group_members: [], posts: [], comments: [], likes: [], activities: [] };
      const byHandle = {};

      for (const p of PROFILES) {
        const { joined, ...rest } = p;
        const row = { id: nid(), ...rest, created_at: iso(now - toMs(joined)) };
        byHandle[p.handle] = row;
        db.profiles.push(row);
      }

      const catBySlug = {};
      for (const [slug, name] of CATEGORIES) {
        const row = { id: nid(), slug, name, created_at: iso(now - toMs('150d')) };
        catBySlug[slug] = row;
        db.categories.push(row);
      }

      const groupBySlug = {};
      for (const g of GROUPS) {
        const { members, created, ...rest } = g;
        const row = { id: nid(), ...rest, created_at: iso(now - toMs(created)) };
        groupBySlug[g.slug] = row;
        db.groups.push(row);
      }
      const joinedAt = {}; // "slug:handle" -> when a "joined" post says they joined

      const like = (who, type, targetId, postId, at) => {
        const profile = byHandle[who];
        db.likes.push({ id: nid(), profile_id: profile.id, target_type: type, target_id: targetId, created_at: iso(at) });
        db.activities.push({ id: nid(), actor_id: profile.id, verb: 'liked', target_type: type, target_id: targetId, post_id: postId, created_at: iso(at) });
      };

      const addComment = (post, c, parent, parentAt) => {
        const at = parentAt + toMs(c.after);
        const row = { id: nid(), post_id: post.id, author_id: byHandle[c.by].id, parent_id: parent ? parent.id : null, body: c.text, ...(c.gif ? { gif_url: GIFS[c.gif], gif_alt: GIF_ALTS[c.gif] } : {}), created_at: iso(at) };
        db.comments.push(row);
        db.activities.push({ id: nid(), actor_id: row.author_id, verb: parent ? 'replied' : 'commented', target_type: 'comment', target_id: row.id, post_id: post.id, created_at: row.created_at });
        (c.likes || []).forEach((who, i) => like(who, 'comment', row.id, post.id, at + (i + 1) * toMs('6m')));
        (c.replies || []).forEach((r) => addComment(post, r, row, at));
      };

      for (const p of POSTS.concat(MEDIA_POSTS)) {
        const at = now - toMs(p.ago);
        const media = p.media ? { ...p.media } : {};
        if (media.friend) media.friend_id = byHandle[media.friend].id;
        delete media.friend;
        if (media.group) {
          media.group_id = groupBySlug[media.group].id;
          joinedAt[media.group + ':' + p.by] = at;
        }
        delete media.group;
        if (media.to) {
          media.to_type = 'profile';
          media.to_id = byHandle[media.to].id;
          delete media.to;
        }
        if (media.toGroup) {
          media.to_type = 'group';
          media.to_id = groupBySlug[media.toGroup].id;
          delete media.toGroup;
        }
        if (media.whenAgo) {
          media.when = new Date(now - toMs(media.whenAgo)).toISOString().slice(0, 10); // milestone date
          delete media.whenAgo;
        }
        if (media.asofAgo) {
          media.asof = new Date(now - toMs(media.asofAgo)).toISOString(); // breaking news "as of" time
          delete media.asofAgo;
        }
        const post = {
          id: nid(),
          author_id: byHandle[p.by].id,
          category_id: catBySlug[p.cat].id,
          title: p.title || null,
          body: p.body,
          tags: FB.tags.extract(p.body),
          kind: p.kind || 'status',
          media,
          mentions: FB.mentions.ids(p.body, (hd) => byHandle[hd]),
          created_at: iso(at),
          updated_at: iso(at)
        };
        db.posts.push(post);
        db.activities.push({ id: nid(), actor_id: post.author_id, verb: 'posted', target_type: 'post', target_id: post.id, post_id: post.id, created_at: post.created_at });
        p.likes.forEach((who, i) => like(who, 'post', post.id, post.id, at + (i + 1) * toMs('7m')));
        p.comments.forEach((c) => addComment(post, c, null, at));
      }

      // Memberships: a person or page can belong to many groups.
      for (const g of GROUPS) {
        for (const handle of g.members) {
          const when = joinedAt[g.slug + ':' + handle] || now - toMs(g.created) + toMs('5d');
          db.group_members.push({ id: nid(), group_id: groupBySlug[g.slug].id, profile_id: byHandle[handle].id, created_at: iso(when) });
        }
      }

      return db;
    }
  };
})();
