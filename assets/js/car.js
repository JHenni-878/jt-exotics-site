/* JT Exotics — car page.
 *
 * One template serves every car: cars/<slug>/ (written per car by the build, with the slug on <html data-car>)
 * and cars/?c=<slug> for a car the build has not seen yet. With no slug at all the visitor goes to the inventory.
 * A car the built-in list already knows gets its name and first photo at once, and the place of its numbers
 * is held. Status, numbers and everything else wait for JT.ready, because the sheet is the truth for those,
 * and are drawn again whenever the list changes. A slug no list knows turns the page into the off-the-board
 * sign.
 * Text from the sheet is escaped before it enters HTML.
 *
 * The stage's plan and markup (what stands on it, in which order, and its HTML) need nothing but jt.js. In Node
 * that is all this file does: it hands them to tools/test.js and stops.
 */
(function () {
  'use strict';

  /* ---------------------------------------- the stage's plan and markup */
  const BLANK = '<span class="bay__blank"><span class="label">Photos coming</span></span>';
  const FOCUS = /^\d{1,3}% \d{1,3}%$/;
  const PAIR = 0.85;          // a photo this narrow stands beside the next one on the wide stage
  const SAME = 0.06;          // shapes this close count as one, so near-identical photos never move the page
  const OPEN = 4 / 3;         // the stage's shape for a photo that has not been measured
  const FRAME = 1.5;          // the wide stage's shape, which only a photo wider than it changes
  const DOUBLE = 1.15;        // a photo this wide takes two columns of the contact sheet
  const CLIP = 0.8;           // the video slide's shape (4:5): to the stage it is a tall photo
  const VIDEO = -1;           // the video slide in the stage's order, where every photo stands as its index
  /* The play glyph of the clips' tiles (watch.js), written here so the slide never waits for the clips' files. */
  const PLAY = '<svg class="icon icon--fill" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';

  function stageKit(JT) {
    const esc = JT.esc;
    const ratio = file => { const p = JT.photo(file); return p.w && p.h ? p.w / p.h : 0; };

    /* A photo's plate, as docs/CONTRACT.md 6.4 has it. o: { stage, first, eager, alt }.
     * The stage shows the full photo with the car's name behind it; thumbnails and tiles show the card photo. */
    function plateHTML(c, file, o) {
      const p = JT.photo(file), sized = !!(p.w && p.h), small = !o.stage && sized && !!p.thumb;
      return '<span class="bay__plate' + (o.first ? ' vt-photo' : '') + '"' + (sized ? ' style="--ar:' + (p.w / p.h).toFixed(4) + '"' : '') + '>' +
        (o.stage ? '<span class="bay__ph" aria-hidden="true">' + esc(c.car) + '</span>' : '') +
        '<img class="bay__img" src="' + esc(small ? p.thumb : p.src) + '"' +
        (sized ? ' width="' + (small ? p.tw : p.w) + '" height="' + (small ? p.th : p.h) + '"' : '') +
        ' alt="' + esc(o.alt || '') + '"' +
        (o.first && sized && FOCUS.test(c.focus || '') ? ' style="object-position:' + c.focus + '"' : '') +
        (o.eager ? (o.first ? ' fetchpriority="high"' : '') : ' loading="lazy"') + ' decoding="async"></span>';
    }

    /* What stands on the stage, in order: every photo as its index, and the clip (VIDEO) second, right after the
     * first photo, when the car has one and is not sold (the rule the Watch video button follows). A car with no
     * photo gets no video slide: its stage stays the "Photos coming" one. */
    function orderOf(c) {
      const order = c.photos.map((file, i) => i);
      if (order.length && c.status !== 'SOLD' && JT.clip(c)) order.splice(1, 0, VIDEO);
      return order;
    }
    /* Photos keep their own numbers (alt text, thumbnails, the lightbox); the stage counts slides. Slide k shows
     * photo order[k] (or the clip). Photo i stands at slide stageAt(order, i); a number past the last photo means
     * the last photo, as the stage has always clamped. */
    function stageAt(order, i) {
      for (let k = order.length - 1; k > 0; k--) if (order[k] !== VIDEO && order[k] <= i) return k;
      return 0;
    }
    /* Each slide's shape, as the stage's shape logic reads it: a photo's own (0 when not measured), the clip's 4:5. */
    const ratiosOf = (c, order) => order.map(i => (i === VIDEO ? CLIP : ratio(c.photos[i])));

    /* The stage's shape for each slide on a phone (and for each view on the wide stage): its own, or that of an
     * earlier one it nearly matches. A shape the stage stands in before any photo is on it counts as the
     * earliest, so a first photo that nearly matches it leaves the stage as it stood. */
    function shapesOf(ratios, standing) {
      const seen = standing ? [standing] : [];
      return ratios.map(r => {
        const v = r || OPEN, near = seen.filter(s => Math.abs(s - v) / v <= SAME)[0];
        if (near) return near;
        seen.push(v);
        return v;
      });
    }
    /* What stands on the wide stage together: two tall slides in a row share it, anything else has it alone. */
    function viewsOf(ratios) {
      const out = [], tall = r => r > 0 && r <= PAIR;
      for (let i = 0; i < ratios.length; i++) {
        if (tall(ratios[i]) && tall(ratios[i + 1])) { out.push([i, i + 1]); i++; } else out.push([i]);
      }
      return out;
    }

    const slideHTML = (c, file, i, n, eager) => '<button class="car-slide' + (ratio(file) ? '' : ' bay--unsized') + '" type="button" data-car-open="' + i + '">' +
      plateHTML(c, file, { stage: true, first: i === 0, eager: eager, alt: n > 1 ? c.car + ', photo ' + (i + 1) + ' of ' + n : c.car }) + '</button>';
    /* The clip's plate: its poster cropped to fill a 4:5 plate, centred, with the play glyph in the middle. held:
     * drawn before the sheet is in, when the car may yet turn out sold, so the poster waits in data-src. */
    const clipPlateHTML = (c, eager, held) => '<span class="bay__plate car-clip" style="--ar:' + CLIP.toFixed(4) + '">' +
      '<img class="car-clip__poster" ' + (held ? 'data-src' : 'src') + '="' + esc(JT.clip(c).poster) + '" alt=""' + (eager ? '' : ' loading="lazy"') + ' decoding="async">' +
      '<span class="clip__play" aria-hidden="true">' + PLAY + '</span></span>';
    /* The video slide. A tap opens the clips viewer on this car (data-car-video, wired below), never the lightbox. */
    const clipSlideHTML = (c, eager, held) => '<button class="car-slide car-slide--clip" type="button" data-car-video aria-label="' +
      esc('Watch the ' + c.car + ' video') + '">' + clipPlateHTML(c, eager, held) + '</button>';

    /* The strip of slides, a view at a time (one slide, or a pair on the wide stage). lead: the slides that load
     * at once. held: the poster waits (clipPlateHTML). With no photo, the one "Photos coming" slide. */
    function trackHTML(c, order, views, lead, held) {
      const n = c.photos.length, now = k => lead.indexOf(k) !== -1;
      return order.length ? views.map(view => '<div class="car-view' + (view.length > 1 ? ' car-view--pair' : '') + '">' +
        view.map(k => (order[k] === VIDEO ? clipSlideHTML(c, now(k), held) : slideHTML(c, c.photos[order[k]], order[k], n, now(k)))).join('') + '</div>').join('')
        : '<div class="car-slide car-slide--blank">' + BLANK + '</div>';
    }

    /* The wide stage's thumbnails, one per slide: a photo's card photo, or the clip's poster with a small glyph. */
    function stripHTML(c, order, tone, held) {
      const n = c.photos.length;
      return order.length < 2 ? '' : order.map((i, k) => {
        if (i === VIDEO) {
          return '<button class="bay bay--' + tone + ' car-thumb car-thumb--clip" type="button" data-car-go="' + k + '" style="--ar:' + CLIP.toFixed(4) +
            '" aria-label="Video">' + clipPlateHTML(c, false, held) + '</button>';
        }
        const file = c.photos[i], r = ratio(file);
        return '<button class="bay bay--' + tone + ' car-thumb' + (r ? '' : ' bay--unsized') + '" type="button" data-car-go="' + k + '"' +
          (r ? ' style="--ar:' + r.toFixed(4) + '"' : '') + ' aria-label="Photo ' + (i + 1) + ' of ' + n + '">' + plateHTML(c, file, {}) + '</button>';
      }).join('');
    }

    /* The counter over the stage: "2 / 4", or "1–2 / 4" for a pair on the wide stage. on: the slides on the stage;
     * total: every slide, the video's included. */
    const countText = (on, total) => (on.length > 1 ? (on[0] + 1) + '–' + (on[on.length - 1] + 1) : String(on[0] + 1)) + ' / ' + total;

    return { ratio, plateHTML, orderOf, stageAt, ratiosOf, shapesOf, viewsOf, trackHTML, stripHTML, countText };
  }
  if (typeof window === 'undefined') {
    if (typeof module !== 'undefined' && module.exports) module.exports = Object.assign(stageKit, { VIDEO: VIDEO, CLIP: CLIP });
    return;
  }

  const JT = window.JT, ui = JT && JT.ui, doc = document, root = doc.documentElement;
  if (!ui) return;
  const { ratio, plateHTML, orderOf, stageAt, ratiosOf, shapesOf, viewsOf, trackHTML, stripHTML, countText } = stageKit(JT);

  const $ = (sel, scope) => (scope || doc).querySelector(sel);
  const $$ = (sel, scope) => Array.from((scope || doc).querySelectorAll(sel));
  const esc = JT.esc;
  const media = q => (window.matchMedia ? window.matchMedia(q) : { matches: false });
  const watch = (m, fn) => { if (m.addEventListener) m.addEventListener('change', fn); else if (m.addListener) m.addListener(fn); };
  const WIDE = media('(min-width: 768px)');                    // the framed stage with arrows and thumbnails
  const CALM = media('(prefers-reduced-motion: reduce)');
  const ANCHORS = !!(window.CSS && CSS.supports && CSS.supports('overflow-anchor', 'auto'));
  const hide = (node, yes) => { if (node) node.hidden = !!yes; };
  const setText = (node, s) => { if (node && node.textContent !== s) node.textContent = s; };
  /* Writes only when the markup differs, so a second pass over the page changes nothing. */
  const drawn = new WeakMap();
  const setHTML = (node, html) => { if (node && drawn.get(node) !== html) { drawn.set(node, html); node.innerHTML = html; return true; } return false; };
  /* One part failing must not take the rest of the page with it. Locally the mistake is thrown again, out of band. */
  const safely = fn => { try { return fn(); } catch (e) { if (JT.isLocal) setTimeout(() => { throw e; }, 0); } };

  /* ---------------------------------------- which car */
  let slug = root.getAttribute('data-car') || '';
  if (!slug) { try { slug = new URLSearchParams(location.search).get('c') || ''; } catch (e) { slug = ''; } }
  slug = slug.trim().toLowerCase();
  if (!slug) { location.replace('/inventory/'); return; }

  const el = {};
  ['page', 'top', 'back', 'badge', 'title', 'stage', 'strip', 'price', 'approval', 'state', 'cta', 'cta-label', 'share', 'save',
    'more', 'facts', 'details', 'note', 'photos', 'photos-title', 'sheet', 'next', 'similar', 'grid'].forEach(k => { el[k] = $('[data-car-' + k + ']'); });
  if (!el.page || !el.title || !el.stage || !el.cta) return;

  let car = null;       // the car on the page, null until the list knows it
  let gone = null;      // the off-the-board sign, built the first time it is needed
  let named = '';       // the name the heading shows
  let alike = '';       // what the "More on the floor" row shows

  /* ---------------------------------------- name, numbers, facts */
  /* The year stands over the name. A name that does not open with a year is set whole. */
  function drawName(c) {
    const m = /^((?:19|20)\d\d)\s+(\S.*)$/.exec(c.car);
    if (named !== c.car) {
      named = c.car;
      el.title.innerHTML = m ? '<span class="title__year">' + esc(m[1]) + '</span> ' + esc(m[2]) : esc(c.car);
      el.title.removeAttribute('aria-busy');
    }
    doc.title = c.car + ' — JT Exotics';
  }

  const STATE = {
    'PENDING': "Someone's deposit is on this one. Text us to get in line if it frees up.",
    'COMING SOON': 'On its way. Text us for first dibs.',
    'SOLD': "This one's gone. Text us for something like it."
  };

  /* The one badge on the page, the numbers, and the button with its message, all by status. */
  function drawBuy(c) {
    const cta = ui.carCta(c), line = STATE[c.status] || '';
    setHTML(el.badge, ui.badgeHTML(c));
    setHTML(el.price, ui.priceHTML(c, { large: true }));
    hide(el.approval, c.kind !== 'lease' && c.kind !== 'both');
    setText(el.state, line);
    hide(el.state, !line);
    setText(el['cta-label'], cta.label);
    ui.textLink(el.cta, null);
    ui.setTextBar({ label: cta.label, sub: cta.sub, body: JT.msg.car(c) });
  }

  /* Before the sheet is in, the built-in list already knows what shape this car's numbers take (lease, sale
   * or both). A block of that shape holds their place, with nothing in it to read, so the button under it
   * does not move when the numbers arrive. The phone's text bar already names the car; its wording by status
   * and the numbers follow with the sheet. */
  function holdNumbers(c) {
    const shape = Object.assign({}, c, { down: '0', monthly: '0', salePrice: '0' });
    setHTML(el.price, '<div class="skeleton car-hold" aria-hidden="true">' + ui.priceHTML(shape, { large: true }) + '</div>');
    hide(el.approval, c.kind !== 'lease' && c.kind !== 'both');
    ui.setTextBar({ label: el['cta-label'] ? el['cta-label'].textContent : '', body: JT.msg.car(c) });
  }

  function drawFacts(c) {
    const rows = [
      [c.sale ? 'Listing' : 'Term', c.term],
      ['Miles', c.miles || 'Ask'],
      ['Location', c.city || 'Ask'],
      c.sale ? ['Purchase', 'Outright sale'] : ['Approval', 'No credit or income check'],
      ['Shipping', 'Insured enclosed transport available']
    ];
    if (c.kind === 'both') rows.push(['Also for sale', JT.money(c.salePrice) + ' outright — lease or buy, your call']);
    setHTML(el.facts, rows.map(r => '<div><dt>' + r[0] + '</dt><dd>' + esc(r[1]) + '</dd></div>').join(''));
    hide(el.facts, false);
  }

  /* The owner's note, as written. Line breaks and middle dots mark its parts: the first part leads,
   * the rest follow as rows. A note that is one long sentence is set as plain text. */
  function drawNote(c) {
    const parts = String(c.note || '').split(/\s*(?:\r\n?|\n|·|•)\s*/).map(s => s.trim()).filter(Boolean);
    hide(el.details, !parts.length);
    if (el.more) el.more.classList.toggle('car-more--solo', !parts.length);
    if (!parts.length) { setHTML(el.note, ''); return; }
    const lead = parts.length > 1 || parts[0].length <= 90;
    setHTML(el.note, '<p class="' + (lead ? 'car-note__lead' : 'car-note__text') + '">' + esc(parts[0]) + '</p>' +
      (parts.length > 1 ? '<ul class="car-note__list">' + parts.slice(1).map(s => '<li>' + esc(s) + '</li>').join('') + '</ul>' : ''));
  }

  /* ---------------------------------------- photos: the contact sheet */
  /* "All N photos": every photo as a tile that opens the viewer. With one photo the stage already shows it all. */
  function drawSheet(c) {
    const n = c.photos.length, tone = JT.statusTone(c);
    hide(el.photos, n < 2);
    if (n < 2) { setHTML(el.sheet, ''); return; }
    setHTML(el['photos-title'], 'All ' + n + '&nbsp;photos');
    setHTML(el.sheet, c.photos.map((file, i) => {
      const r = ratio(file);
      return '<button class="bay bay--' + tone + ' car-tile' + (r >= DOUBLE ? ' car-tile--wide' : '') + (r ? '' : ' bay--unsized') +
        '" type="button" data-car-open="' + i + '" aria-label="Open photo ' + (i + 1) + ' of ' + n + '">' + plateHTML(c, file, {}) + '</button>';
    }).join(''));
  }

  /* ---------------------------------------- the stage */
  /* g.order is what stands on the stage (see orderOf): g.i, the views, shapes, slides, thumbnails and segments
   * all count its slides. g.files stays the photos alone, which is what the lightbox is given. */
  const g = { key: null, tone: '', files: [], order: [], shapes: [], frames: [], views: [], viewOf: [], slides: [], viewEls: [], thumbs: [], segs: [],
    i: 0, now: 0, timer: 0, touching: false, warm: false };
  let track = null, count = null, prev = null, next = null, floor = null, segments = null;

  /* The stage's fixed parts, written once: the strip of slides, the counter, the arrows and the floor. */
  function frame() {
    if (track) return;
    el.stage.classList.remove('skeleton');
    el.stage.innerHTML = '<div class="car-track"></div><p class="car-count num" hidden></p>' +
      '<button class="icon-btn car-arrow car-arrow--prev" type="button" data-car-step="-1" aria-label="Previous photo" hidden>' + ui.icon('prev') + '</button>' +
      '<button class="icon-btn car-arrow car-arrow--next" type="button" data-car-step="1" aria-label="Next photo" hidden>' + ui.icon('next') + '</button>' +
      '<div class="floor car-floor" aria-hidden="true"><div class="segments car-segments" hidden></div></div>';
    track = $('.car-track', el.stage);
    count = $('.car-count', el.stage);
    prev = $('.car-arrow--prev', el.stage);
    next = $('.car-arrow--next', el.stage);
    floor = $('.car-floor', el.stage);
    segments = $('.car-segments', el.stage);
    track.addEventListener('scroll', onScroll, { passive: true });
    track.addEventListener('scrollend', rest);
    track.addEventListener('touchstart', () => { g.touching = true; }, { passive: true });
    ['touchend', 'touchcancel'].forEach(type => track.addEventListener(type, () => { g.touching = false; later(); }, { passive: true }));
    el.stage.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      step(e.key === 'ArrowRight' ? 1 : -1);
    });
    /* A new width moves every slide: put the current one back in the frame. */
    if ('ResizeObserver' in window) new ResizeObserver(() => safely(align)).observe(track);
  }

  /* held: the early draw, before the sheet is in (see the end of this file). The video slide stands in its place,
   * so nothing moves when the sheet confirms it, but its poster is not fetched until then. */
  function drawGallery(c, held) {
    const files = c.photos.slice(), order = orderOf(c), n = order.length, tone = JT.statusTone(c);
    /* The clip is part of the key, so the video slide comes and goes with it (and with the car selling). */
    const key = c.car + '\n' + files.join('\n') + (order.indexOf(VIDEO) !== -1 ? '\n' + JT.clip(c).src : '');
    let had = false;
    frame();
    el.stage.className = 'bay bay--' + tone + ' car-stage';
    el.stage.setAttribute('role', 'group');
    el.stage.setAttribute('aria-label', c.car + ' photos');
    g.tone = tone;
    hide(el.strip, n < 2);
    if (setHTML(el.strip, stripHTML(c, order, tone, held))) g.thumbs = $$('.car-thumb', el.strip);
    if (key !== g.key) {
      const ratios = ratiosOf(c, order), was = g.order[g.i];
      /* What the stage already stands in: the frame on the wide stage, and on any width the first photo's
       * own shape when the page states it (car.css reads the same --car-first). */
      const stated = parseFloat(getComputedStyle(root).getPropertyValue('--car-first')) || 0;
      g.key = key;
      g.files = files;
      g.order = order;
      g.shapes = shapesOf(ratios, stated);
      g.views = viewsOf(ratios);
      g.viewOf = [];
      g.views.forEach((view, k) => view.forEach(i => { g.viewOf[i] = k; }));
      g.frames = shapesOf(g.views.map(view => (view.length > 1 ? FRAME : Math.max(FRAME, ratios[view[0]] || FRAME))), Math.max(FRAME, stated));
      /* What shows without a swipe loads now, the first photo ahead of everything; the rest wait their turn. */
      const lead = WIDE.matches ? g.views[0] || [] : [0];
      had = track.contains(doc.activeElement);
      track.innerHTML = trackHTML(c, order, g.views, lead, held);
      g.slides = n ? $$('.car-slide', track) : [];
      g.viewEls = $$('.car-view', track);
      segments.innerHTML = new Array(n + 1).join('<i></i>');
      g.segs = $$('i', segments);
      hide(segments, n < 2);
      hide(count, n < 2);
      g.now = 0;
      g.warm = false;
      /* The visitor stays on the photo (or the video) they were on when it is still there; otherwise on the same
       * place, as far as the new list reaches. */
      const at = order.indexOf(was);
      g.i = at !== -1 ? at : Math.min(g.i, Math.max(n - 1, 0));
      const first = n ? $('img', g.slides[0]) : null;
      if (first) {
        const go = () => { g.warm = true; warm(g.i); };
        if (first.complete) go(); else ['load', 'error'].forEach(type => first.addEventListener(type, go, { once: true }));
      }
    }
    if (n) seek(g.i);
    else { hide(prev, true); hide(next, true); reshape(false); mirror(); }
    /* A slide that had focus when the stage was drawn again hands it to the slide the visitor is on. */
    if (had && g.slides[g.i]) g.slides[g.i].focus({ preventScroll: true });
    /* The sheet is in and the car still has its slide: the poster may load. */
    if (!held) $$('.car-clip__poster[data-src]', track).forEach(img => { img.src = img.getAttribute('data-src'); img.removeAttribute('data-src'); });
  }

  /* The slides either side of the current one start loading before they are swiped to (the video's poster too). */
  function warm(i) {
    [i + 1, i - 1, i + 2].forEach(j => {
      const img = g.slides[j] ? $('img[loading="lazy"]', g.slides[j]) : null;
      if (img) img.loading = 'eager';
    });
  }

  /* Counter, segments, thumbnails and arrows for slide i. On the wide stage a pair of tall slides counts together. */
  function mark(i) {
    const n = g.order.length, k = g.viewOf[i] || 0, view = g.views[k] || [i], on = WIDE.matches ? view : [i];
    const held = doc.activeElement;
    g.i = i;
    setText(count, countText(on, n));
    g.segs.forEach((seg, j) => seg.classList.toggle('is-on', j <= i));
    g.thumbs.forEach((thumb, j) => {
      thumb.classList.toggle('is-on', on.indexOf(j) !== -1);
      if (j === on[0]) thumb.setAttribute('aria-current', 'true'); else thumb.removeAttribute('aria-current');
    });
    /* Only what is on the stage takes a Tab; the arrow keys bring the rest. */
    g.slides.forEach((slide, j) => { slide.tabIndex = on.indexOf(j) === -1 ? -1 : 0; });
    hide(prev, n < 2 || k === 0);
    hide(next, n < 2 || k === g.views.length - 1);
    /* An arrow that goes away while it has focus hands the focus to the other one. */
    if (held === prev && prev.hidden) next.focus({ preventScroll: true });
    if (held === next && next.hidden) prev.focus({ preventScroll: true });
    hold();
    const thumb = g.thumbs[on[0]], strip = el.strip;
    if (thumb && strip.scrollWidth > strip.clientWidth) {
      strip.scrollTo({ left: thumb.offsetLeft - (strip.clientWidth - thumb.offsetWidth) / 2, behavior: CALM.matches ? 'auto' : 'smooth' });
    }
    if (g.warm) warm(i);
  }

  /* Focus left on a slide that has gone off the stage moves to the one that is on it. */
  function hold() {
    const at = g.slides.indexOf(doc.activeElement), now = g.slides[g.i];
    if (at !== -1 && now && g.slides[at].tabIndex < 0) now.focus({ preventScroll: true });
  }

  /* Where slide i sits in the strip: on its own on a phone, in the view it stands in on the wide stage. */
  const seat = i => (WIDE.matches ? g.viewEls[g.viewOf[i]] : g.slides[i]);
  function align() {
    const node = seat(g.i);
    if (node && Math.abs(track.scrollLeft - node.offsetLeft) > 1) track.scrollLeft = node.offsetLeft;
  }
  /* Brings slide i onto the stage: eased for an arrow or a thumbnail, at once when the viewer hands a photo back. */
  function seek(i, eased) {
    const n = g.order.length;
    if (!n) return;
    i = Math.min(Math.max(i, 0), n - 1);
    const node = seat(i);
    if (node) track.scrollTo({ left: node.offsetLeft, behavior: eased && !CALM.matches ? 'smooth' : 'auto' });
    if (eased && !CALM.matches) return;
    mark(WIDE.matches ? g.views[g.viewOf[i]][0] : i);
    reshape(false);
    mirror();
  }
  function step(dir) {
    const wide = WIDE.matches, k = (wide ? g.viewOf[g.i] || 0 : g.i) + dir;
    const i = wide ? (g.views[k] || [])[0] : k;
    if (i == null || i < 0 || i >= g.order.length) return;
    seek(i, true);
  }

  function onScroll() {
    const w = track.clientWidth, n = g.order.length;
    if (!w || !n) return;
    const k = Math.round(track.scrollLeft / w);
    const i = WIDE.matches ? g.views[Math.min(k, g.views.length - 1)][0] : Math.min(k, n - 1);
    if (i !== g.i) mark(i);
    later();
  }
  function later() {
    clearTimeout(g.timer);
    g.timer = setTimeout(rest, 140);
  }
  /* The strip has come to rest on a slide (and no finger is holding it between two). */
  function rest() {
    clearTimeout(g.timer);
    if (g.touching || !g.order.length) return;
    reshape(true);
    mirror();
  }

  /* The stage takes the shape of what stands on it: on a phone the current photo's own (4:5 for the video), on the
   * wide stage the frame, or the photo's when it is wider than the frame. The change of height is instant; with
   * eased, what moved (the photo, and everything the stage pushed) glides from where it stood, by transform alone. */
  function reshape(eased) {
    const wide = WIDE.matches;
    const want = !g.order.length ? FRAME : wide ? g.frames[g.viewOf[g.i]] || FRAME : g.shapes[g.i] || OPEN;
    if (Math.abs(want - g.now) < 0.0005) return;
    const stage = el.stage, a = stage.getBoundingClientRect();
    const glide = eased && g.now > 0 && !CALM.matches && typeof stage.animate === 'function' && a.bottom > 0 && a.top < window.innerHeight;
    const plate = glide ? $('.bay__plate', g.slides[g.i]) : null, pa = plate ? plate.getBoundingClientRect() : null;
    const pushed = glide ? [floor, prev, next, el.strip, $('.car-buy', el.page), el.more, el.next, el.similar].filter(node => node && !node.hidden) : [];
    const tops = pushed.map(node => node.getBoundingClientRect().top);
    /* While it glides the browser must not also scroll the page to hold a photo still. */
    if (glide) el.page.style.overflowAnchor = 'none';
    stage.style.setProperty('--now', want.toFixed(4));
    g.now = want;
    const b = stage.getBoundingClientRect(), d = a.height - b.height;
    if (!glide) {
      /* A stage that changes height above the screen must not move what is being read. Browsers that keep a
       * scroll anchor see to that themselves; for the rest the page is scrolled by the difference. */
      if (d && a.bottom <= 0 && !ANCHORS) window.scrollBy(0, -d);
      return;
    }
    const opts = { duration: 300, easing: 'cubic-bezier(.22, .61, .2, 1)' };
    pushed.forEach((node, k) => {
      const dy = tops[k] - node.getBoundingClientRect().top;
      if (Math.abs(dy) >= 1) node.animate([{ transform: 'translate3d(0,' + dy + 'px,0)' }, { transform: 'none' }], opts);
    });
    if (plate && Math.abs(d) >= 1) {
      const pb = plate.getBoundingClientRect(), scale = pb.height ? pa.height / pb.height : 1;
      const dy = (pa.bottom - a.top) - (pb.bottom - b.top);
      track.animate([{ transform: 'translate3d(0,' + dy + 'px,0) scale(' + scale.toFixed(4) + ')' }, { transform: 'none' }], opts);
    }
    setTimeout(() => { el.page.style.overflowAnchor = ''; }, opts.duration + 40);
  }

  /* A dark photo that fills the stage from side to side is reflected in the floor. Nothing else is: not a bright
   * photo, not one standing narrow, not a pair, not the video slide (it has no photo), and not a car whose lamp
   * is low or off. */
  function mirror() {
    if (!floor) return;
    const i = g.i, file = g.files[g.order[i]], slide = g.slides[i], img = slide ? $('.bay__img', slide) : null;
    const plate = img ? img.closest('.bay__plate') : null;
    const off = () => {
      const old = $('.floor__mirror', floor);
      if (old) old.remove();
      floor.classList.remove('floor--mirror');
    };
    const pair = WIDE.matches && (g.views[g.viewOf[i]] || []).length > 1;
    if (!plate || pair || g.tone === 'sold' || g.tone === 'soon' || plate.offsetWidth < el.stage.clientWidth - 2) { off(); return; }
    ui.isDarkPhoto(img).then(dark => {
      if (g.files[g.order[g.i]] !== file || !img.isConnected) return;      // the visitor has moved on
      if (!dark) { off(); return; }
      const p = JT.photo(file);
      let glass = $('.floor__mirror', floor);
      if (!glass) {
        glass = doc.createElement('img');
        glass.className = 'floor__mirror';
        glass.alt = '';
        glass.decoding = 'async';
        glass.setAttribute('aria-hidden', 'true');
        floor.insertBefore(glass, floor.firstChild);
      }
      if (glass.getAttribute('src') !== p.src) {
        if (p.w && p.h) { glass.width = p.w; glass.height = p.h; }
        glass.src = p.src;
      }
      floor.classList.add('floor--mirror');
    });
  }

  /* ---------------------------------------- more cars, the sign, the whole page */
  /* "More on the floor": the available cars nearest in price. On a phone they are a row to swipe. From tablet up
   * the row is four columns and a landscape first photo takes two, so the nearest cars that fill it are picked. */
  function drawSimilar(c) {
    const wide = WIDE.matches;
    let list = JT.similar(c, JT.inventory(), wide ? 8 : 4), room = 4;
    if (wide) {
      list = list.filter(x => {
        const span = ratio(x.photos[0]) >= 1.2 ? 2 : 1;
        if (span > room) return false;
        room -= span;
        return true;
      });
    }
    const key = (wide ? 'w' : 'n') + JSON.stringify(list.map(x => [x.slug, x.status, x.car, x.down, x.monthly, x.salePrice, x.miles, x.city, x.photos[0]]));
    hide(el.similar, !list.length);
    if (key === alike) return;
    alike = key;
    if (list.length) ui.mountCards(el.grid, list, { tile: false, heading: 'h3', eager: 0 });
    else el.grid.textContent = '';
  }

  /* "Watch video" over a corner of the stage, for a car that has a clip and is not sold. watch.js draws the button
   * and the viewer; they are only fetched when this car has a clip. The stage's video slide is car.js's own
   * (drawGallery) and needs nothing from watch.js until it is tapped. */
  const gallery = $('[data-car-gallery]');
  function drawWatch(c) {
    if (!gallery) return;
    if (!c || c.status === 'SOLD' || !JT.clip(c)) { if (JT.watch) JT.watch.button(gallery, null); return; }
    ui.loadWatch().then(w => { if (w && car === c) safely(() => w.button(gallery, c)); });
  }

  /* The video slide opens the clips viewer on this car. A tap before the sheet is in waits for it (the car may turn
   * out sold, and then nothing is fetched), then for watch.js, and does nothing if the clip has gone meanwhile.
   * The slide takes focus first: the viewer hands focus back to what had it when it opened, and Safari does not
   * focus a button that is tapped. */
  const live = () => car && car.status !== 'SOLD' && JT.clip(car);
  function watchFrom(slide) {
    JT.ready.then(() => (live() && slide.isConnected ? ui.loadWatch() : null)).then(w => safely(() => {
      if (!w || !live() || !slide.isConnected) return;
      if (doc.activeElement !== slide) slide.focus({ preventScroll: true });
      w.open(car.slug);
    }));
  }

  /* The list is in and this car is not on it. */
  function missing() {
    car = null;
    safely(() => drawWatch(null));
    hide(el.top, true);
    hide(el.next, true);
    if (!gone) {
      gone = doc.createElement('section');
      gone.className = 'section section--top';
      gone.innerHTML = '<div class="container"><div class="bay bay--open bay--sold bay--sign bay--sign-page"><div class="sign">' +
        '<div class="sign__words"><p class="kicker">Lights off</p>' +
        '<h1 class="display display--1 sign__title--long">That one\'s off the&nbsp;board.</h1>' +
        '<p class="lede">It sold, or the link\'s&nbsp;old.</p></div>' +
        '<div class="cluster cluster--fill"><a class="btn btn--secondary" href="/inventory/">View Available Inventory</a>' +
        '<a class="btn btn--primary" href="' + esc(JT.sms(JT.msg.general())) + '" data-text="general">' + ui.icon('text') + 'Text us</a></div>' +
        '</div></div></div>';
      el.page.insertBefore(gone, el.page.firstChild);
    }
    hide(gone, false);
    doc.title = "That one's off the board — JT Exotics";
    ui.setTextBar({});
    drawSimilar(null);
  }

  function paint(c) {
    car = c;
    hide(gone, true);
    hide(el.top, false);
    hide(el.next, false);
    if (el.top) el.top.classList.remove('car-top--waiting');
    [drawName, drawGallery, drawBuy, drawFacts, drawNote, drawSheet, drawSimilar, drawWatch].forEach(draw => safely(() => draw(c)));
  }

  /* ---------------------------------------- wiring */
  el.page.addEventListener('click', e => {
    const hit = e.target.closest ? e.target.closest('[data-car-open],[data-car-go],[data-car-step],[data-car-video]') : null;
    if (!hit || !car) return;
    if (hit.hasAttribute('data-car-open')) {
      /* The lightbox gets the photos alone and works in photo numbers (data-car-open is one). It hands back the
       * photo it closed on, and the stage picks up at that photo's slide. Focus returns to the photo that opened
       * the viewer once this has run, so it is looked at again a moment later. */
      ui.lightbox(g.files, +hit.getAttribute('data-car-open'), { name: car.car, onClose: i => { seek(stageAt(g.order, i)); setTimeout(hold, 0); } });
    } else if (hit.hasAttribute('data-car-video')) watchFrom(hit);
    else if (hit.hasAttribute('data-car-go')) seek(+hit.getAttribute('data-car-go'), true);
    else step(+hit.getAttribute('data-car-step'));
  });
  /* A video poster that cannot load is removed: its plate keeps its size and tone. (ui.js sees to photos only.) */
  el.page.addEventListener('error', e => {
    const t = e.target;
    if (t && t.classList && t.classList.contains('car-clip__poster')) t.remove();
  }, true);

  /* Back to the list the visitor came from, as they left it, when that is where they came from. */
  if (el.back) {
    el.back.addEventListener('click', e => {
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || history.length < 2) return;
      let from = null;
      try { from = new URL(doc.referrer); } catch (err) { from = null; }
      if (!from || from.origin !== location.origin || !/^\/inventory\/(index\.html)?$/.test(from.pathname)) return;
      e.preventDefault();
      history.back();
    });
  }

  /* The car's own address: the public one, or this machine's while previewing. */
  if (el.share) {
    el.share.addEventListener('click', () => {
      const c = car || JT.bySlug(slug);
      ui.share({
        title: c ? c.car + ' — JT Exotics' : doc.title,
        url: c ? new URL(JT.carUrl(c), JT.isLocal ? location.origin : JT.config.siteUrl).href : location.href
      });
    });
  }

  watch(WIDE, () => safely(() => {
    if (!car) { if (gone && !gone.hidden) drawSimilar(null); return; }
    seek(g.i);
    drawSimilar(car);
  }));

  /* The button and the save toggle know their car from the first moment; ui.js keeps the message and the
   * saved state current from there. */
  el.cta.setAttribute('data-text-car', slug);
  if (el.save) {
    el.save.setAttribute('data-garage-toggle', slug);
    el.save.disabled = false;
  }
  ui.upgrade(el.page);

  /* A preview mode swaps the whole list, so only the real one is trusted before JT.ready. */
  const early = !JT.preview || JT.preview === 'live' || JT.preview === 'baked' ? JT.bySlug(slug) : null;
  if (early) {
    car = early;
    safely(() => drawName(early));
    safely(() => drawGallery(early, true));
    safely(() => holdNumbers(early));
  }
  const update = () => {
    const c = JT.bySlug(slug);
    if (c) paint(c); else missing();
  };
  JT.ready.then(() => safely(update));
  JT.onChange(() => safely(update));
})();
