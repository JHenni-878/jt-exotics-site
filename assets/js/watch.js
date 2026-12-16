/* JT Exotics — the clips: short vertical videos of the cars on the floor.
 *
 * Loaded on demand, with assets/css/watch.css, by JT.ui.loadWatch(), and only when a car on the list has a clip
 * (JT.watchList). Without a clip nothing here is ever fetched. Exposes window.JT.watch:
 *   rail(section, cars)    the home page's "In motion" row of tiles; an empty list hides the section again
 *   button(gallery, car)   "Watch video" over a corner of the car page's stage; null takes it away
 *   open(slug)             the full-screen viewer, at that car; true when it opened
 * Markup, hooks and states are in docs/CONTRACT.md (8.11).
 *
 * Media rules, kept everywhere below: every <video> is muted and inline (attribute and property) before it has a
 * source, shows no controls, preloads nothing and has its poster. A video gets its source only when its tile or
 * slide is the one in view (the viewer also readies the next one) and gives it back when it leaves, so a phone
 * never holds more than two decoders. One video plays at a time. Nothing plays while the tab is hidden, and the
 * row never plays behind the open viewer. With reduced motion nothing starts by itself; with Save-Data the row
 * shows posters only.
 */
(function () {
  'use strict';
  const JT = window.JT, ui = JT && JT.ui, doc = document;
  if (!ui || JT.watch) return;

  const $ = (sel, el) => (el || doc).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || doc).querySelectorAll(sel));
  const esc = JT.esc;
  const media = q => (window.matchMedia ? window.matchMedia(q) : { matches: false });
  const CALM = media('(prefers-reduced-motion: reduce)');
  const saveData = () => !!(navigator.connection && navigator.connection.saveData);
  const safely = fn => { try { return fn(); } catch (e) { if (JT.isLocal) setTimeout(() => { throw e; }, 0); } };

  const PATHS = {
    play: 'M8 5.5v13l11-6.5z',
    pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z',
    close: 'M5 5l14 14M19 5L5 19',
    up: 'M5 15l7-7 7 7',
    down: 'M5 9l7 7 7-7',
    soundOff: 'M3.5 9.5H7L11.5 6v12L7 14.5H3.5zM15.5 9.5l5 5M20.5 9.5l-5 5',
    soundOn: 'M3.5 9.5H7L11.5 6v12L7 14.5H3.5zM15 9a4.2 4.2 0 0 1 0 6M17.6 6.4a7.8 7.8 0 0 1 0 11.2'
  };
  const svg = (d, fill) => '<svg class="icon' + (fill ? ' icon--fill' : '') + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
  /* "{$X down} · {$Y/mo}", from the inventory, with the figures in the numeral face. */
  const numbers = car => esc(ui.priceLine(car, { short: true })).replace(/\$[\d,]+/g, m => '<span class="num">' + m + '</span>');

  /* ---------------------------------------- one video */
  function makeVideo(clip) {
    const v = doc.createElement('video');
    v.className = 'clip__video';
    v.muted = true;
    v.defaultMuted = true;
    v.setAttribute('muted', '');
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.controls = false;
    v.preload = 'none';
    v.setAttribute('preload', 'none');
    v.disablePictureInPicture = true;
    v.setAttribute('disablepictureinpicture', '');
    v.setAttribute('disableremoteplayback', '');
    v.setAttribute('aria-hidden', 'true');
    v.tabIndex = -1;
    if (clip.poster) v.poster = clip.poster;
    v.setAttribute('data-watch-src', clip.src);
    return v;
  }
  /* Gives the video its source (once). preload: how much to fetch ahead of playing. */
  function attach(v, preload) {
    if (preload && v.preload !== preload) v.preload = preload;
    if (!v.getAttribute('src')) v.src = v.getAttribute('data-watch-src');
  }
  /* Takes the source back, so the browser lets go of the decoder and the download. The poster shows again. */
  function release(v) {
    if (!v.paused) v.pause();
    if (v.hasAttribute('src')) {
      v.removeAttribute('src');
      v.preload = 'none';
      try { v.load(); } catch (e) { /* nothing to unload */ }
    }
  }
  /* Only one video plays on the page. */
  function only(v) { $$('video').forEach(o => { if (o !== v && !o.paused) o.pause(); }); }
  /* play() as a promise everywhere: a browser that throws, or returns nothing, still answers. */
  function tryPlay(v) {
    let p;
    try { p = v.play(); } catch (e) { return Promise.reject(e); }
    return p && typeof p.then === 'function' ? p : Promise.resolve();
  }
  /* The frame around a video says what it is doing: is-live once a picture is up, is-paused for the play glyph,
   * is-failed when the clip cannot load (its poster stays). */
  function wire(v, frame) {
    v.addEventListener('playing', () => { frame.classList.add('is-live'); frame.classList.remove('is-paused', 'is-failed'); });
    v.addEventListener('emptied', () => frame.classList.remove('is-live'));
    v.addEventListener('error', () => { if (v.getAttribute('src')) { frame.classList.add('is-failed'); frame.classList.remove('is-live'); } });
  }
  /* A missing poster leaves the frame's own tone, never a broken-image mark. */
  function posterHTML(clip, lazy) {
    return '<img class="clip__poster" src="' + esc(clip.poster) + '" alt=""' + (lazy ? ' loading="lazy"' : '') + ' decoding="async">';
  }
  doc.addEventListener('error', e => {
    const t = e.target;
    if (t && t.classList && t.classList.contains('clip__poster')) t.remove();
  }, true);

  /* ---------------------------------------- the home row */
  let row = null;   // { section, list, tiles: [{ el, car, video, frame, seen }], active, io, sig }

  const mayPlayRow = () => !CALM.matches && !saveData() && !doc.hidden && !(view && view.d.open);

  /* The tile most in view (at least 60% of it on screen; the first one on a tie) plays, muted, round and round
   * for up to three passes; then it rests on its play glyph, so nothing on the page loops for good. It starts
   * again when it comes back into view. Every other tile shows its poster and holds no source. */
  const PASSES = 3;
  function pickRow() {
    const r = row;
    if (!r) return;
    let best = null;
    r.tiles.forEach(t => { if (t.seen >= 0.6 && (!best || t.seen > best.seen + 0.01)) best = t; });
    if (best && best !== r.active) best.passes = 0;
    r.active = best;
    r.tiles.forEach(t => { if (t !== best) { release(t.video); t.frame.classList.remove('is-blocked'); } });
    if (!best) return;
    if (!mayPlayRow()) { if (!best.video.paused) best.video.pause(); return; }
    if (best.passes >= PASSES) { release(best.video); return; }
    attach(best.video, 'auto');
    best.video.loop = false;
    only(best.video);
    tryPlay(best.video).catch(err => {
      if (err && err.name === 'AbortError') return;
      if (row && row.active === best) best.frame.classList.add('is-blocked');
    });
  }

  function tileHTML(car) {
    const clip = JT.clip(car);
    return '<li class="home-watch__item">' +
      '<button class="clip" type="button" data-watch-open="' + esc(car.slug) + '" aria-label="' + esc('Watch the ' + car.car + ' video') + '">' +
      '<span class="clip-frame">' + posterHTML(clip, true) + '<span class="clip__play" aria-hidden="true">' + svg(PATHS.play, true) + '</span></span>' +
      '<span class="clip__name">' + esc(car.car) + '</span>' +
      '<span class="clip__line">' + numbers(car) + '</span>' +
      '</button></li>';
  }

  function rail(section, cars) {
    if (!section) return;
    const list = (cars || []).filter(c => c && JT.clip(c));
    const sig = list.map(c => [c.slug, c.car, c.video, c.status, c.down, c.monthly, c.salePrice, c.sale].join('~')).join('|');
    if (row && row.section === section && row.sig === sig) return;
    const box = $('[data-watch-row]', section);
    if (row) {
      if (row.io) row.io.disconnect();
      row.tiles.forEach(t => release(t.video));
      row = null;
    }
    if (!box || !list.length) {
      section.hidden = true;
      if (box) box.textContent = '';
      return;
    }
    box.innerHTML = list.map(tileHTML).join('');
    const r = { section: section, list: list, sig: sig, active: null, io: null, tiles: [] };
    $$('.clip', box).forEach((el, i) => {
      const frame = $('.clip-frame', el), video = makeVideo(JT.clip(list[i]));
      frame.insertBefore(video, $('.clip__play', frame));
      wire(video, frame);
      const t = { el: el, car: list[i], video: video, frame: frame, seen: 0, passes: 0 };
      video.addEventListener('ended', () => {
        if (row !== r || r.active !== t) return;
        t.passes++;
        try { video.currentTime = 0; } catch (e) { /* not seekable */ }
        pickRow();
      });
      r.tiles.push(t);
    });
    row = r;
    section.hidden = false;
    if ('IntersectionObserver' in window) {
      r.io = new IntersectionObserver(entries => {
        entries.forEach(e => {
          const t = r.tiles.find(x => x.el === e.target);
          if (t) t.seen = e.isIntersecting ? e.intersectionRatio : 0;
        });
        if (row === r) pickRow();
      }, { threshold: [0, 0.25, 0.5, 0.6, 0.75, 0.9, 1] });
      r.tiles.forEach(t => r.io.observe(t.el));
    }
  }

  /* ---------------------------------------- the car page button */
  function button(gallery, car) {
    if (!gallery) return;
    let b = $('[data-watch-car]', gallery);
    if (!car || car.status === 'SOLD' || !JT.clip(car)) { if (b) b.remove(); return; }
    if (!b) {
      b = doc.createElement('button');
      b.type = 'button';
      b.className = 'btn btn--secondary btn--sm watch-open';
      b.setAttribute('data-watch-car', '');
      b.innerHTML = svg(PATHS.play, true) + 'Watch video';
      gallery.insertBefore(b, gallery.firstChild);
    }
    b.setAttribute('data-watch-open', car.slug);
  }

  /* ---------------------------------------- the viewer */
  let view = null;   // { d, track, pause, sound, status, prev, next, slides, i, target, held, muted, ends, sig }

  function build() {
    const d = doc.createElement('dialog');
    d.className = 'watch';
    d.setAttribute('data-watch', '');
    d.setAttribute('aria-label', 'Videos');
    d.innerHTML =
      '<div class="watch__top">' +
        '<button class="icon-btn watch__btn" type="button" data-watch-pause aria-label="Pause" aria-pressed="false">' + svg(PATHS.pause, true) + '</button>' +
        '<button class="icon-btn watch__btn" type="button" data-watch-sound aria-label="Sound" aria-pressed="false">' + svg(PATHS.soundOff) + '</button>' +
        '<button class="icon-btn watch__btn" type="button" data-close aria-label="Close">' + svg(PATHS.close) + '</button>' +
      '</div>' +
      '<div class="watch__steps">' +
        '<button class="icon-btn watch__btn" type="button" data-watch-prev aria-label="Previous video">' + svg(PATHS.up) + '</button>' +
        '<button class="icon-btn watch__btn" type="button" data-watch-next aria-label="Next video">' + svg(PATHS.down) + '</button>' +
      '</div>' +
      '<div class="watch__track" data-watch-track tabindex="-1" autofocus></div>' +
      '<p class="visually-hidden" data-watch-status role="status" aria-live="polite"></p>';
    doc.body.appendChild(d);
    view = { d: d, track: $('[data-watch-track]', d), pause: $('[data-watch-pause]', d), sound: $('[data-watch-sound]', d), status: $('[data-watch-status]', d),
      prev: $('[data-watch-prev]', d), next: $('[data-watch-next]', d),
      slides: [], i: -1, target: null, held: false, muted: true, ends: 0, sig: '', raf: 0, scrollRaf: 0, targetTimer: 0, settleTimer: 0 };

    view.track.addEventListener('scroll', onScroll, { passive: true });
    ['touchstart', 'wheel', 'pointerdown'].forEach(type => view.track.addEventListener(type, () => { view.target = null; view.ends = 0; }, { passive: true }));
    view.track.addEventListener('click', e => {
      const t = e.target;
      if (!t.closest || t.closest('a,button')) return;
      if (t.closest('.watch__media')) { const s = slideOf(t); if (s && s === cur()) toggle(); }
    });
    /* A text control in the viewer opens the text sheet over it (at a desk) or leaves for Messages: the clip stops. */
    view.track.addEventListener('click', e => {
      if (e.target.closest && e.target.closest('[data-text],[data-text-car],[data-text-body]')) hold();
    }, true);
    /* Saving: the page's toast sits under the viewer, so the viewer says it in its own live region. */
    d.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-garage-toggle]');
      if (!b) return;
      const slug = b.getAttribute('data-garage-toggle');
      setTimeout(() => { if (view) view.status.textContent = JT.garage.has(slug) ? 'Saved to your garage' : 'Removed from your garage'; }, 0);
    });
    view.pause.addEventListener('click', toggle);
    view.sound.addEventListener('click', toggleSound);
    view.prev.addEventListener('click', () => step(-1));
    view.next.addEventListener('click', () => step(1));
    /* On the document, so the keys still work when focus has fallen to the page (a control that went inert). */
    doc.addEventListener('keydown', e => {
      if (!view || !view.d.open) return;
      const t = e.target;
      if (t !== doc.body && t !== doc.documentElement && !view.d.contains(t)) return;   // another dialog over the viewer
      onKey(e);
    });
    d.addEventListener('close', onClosed);
  }

  const cur = () => (view && view.i >= 0 ? view.slides[view.i] : null);
  const slideOf = el => { const s = el.closest && el.closest('.watch__slide'); return s && view.slides.find(x => x.el === s); };

  function slideHTML(car) {
    const clip = JT.clip(car), cta = ui.carCta(car), status = car.status !== 'AVAILABLE';
    return '<section class="watch__slide" aria-label="' + esc(car.car) + '">' +
      '<div class="watch__col">' +
        '<div class="watch__media clip-frame">' + posterHTML(clip, true) +
          '<span class="clip__play watch__play" aria-hidden="true">' + svg(PATHS.play, true) + '</span></div>' +
        '<div class="watch__bar" aria-hidden="true"><i></i></div>' +
        '<div class="watch__info">' +
          '<p class="watch__name">' + esc(car.car) + '</p>' +
          (status ? '<p class="watch__status">' + ui.badgeHTML(car, { chip: true }) + '</p>' : '') +
          '<p class="watch__price">' + numbers(car) + '</p>' +
          '<div class="watch__actions">' +
            '<a class="btn btn--primary btn--sm watch__ask" href="' + esc(JT.sms(JT.msg.car(car))) + '" data-text-car="' + esc(car.slug) + '">' +
              ui.icon('text') + '<span>' + esc(cta.label) + '</span></a>' +
            '<a class="btn btn--secondary btn--sm watch__more" href="' + esc(JT.carUrl(car)) + '">View details</a>' +
            '<button class="icon-btn watch__save" type="button" data-garage-toggle="' + esc(car.slug) + '" aria-pressed="' + JT.garage.has(car.slug) +
              '" aria-label="' + esc('Save ' + car.car + ' to your garage') + '">' + ui.icon('save') + '</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  /* The Sound button says what the viewer holds (view.muted), and is not there at all while the clip on show has
   * no sound (silent:true): hidden, so it takes no focus and is not read. The choice is kept, so the next clip with
   * sound plays the way the visitor left it. Focus on the button as it goes moves to Pause. A silent clip stays
   * muted whatever the choice. at: the slide about to be on show, before it is (open() asks before the dialog shows). */
  function syncSound(at) {
    if (!view) return;
    const on = !view.muted, s = at || cur(), quiet = !!(s && s.silent);
    if (quiet !== view.sound.hidden) {
      if (quiet && doc.activeElement === view.sound) view.pause.focus({ preventScroll: true });
      view.sound.hidden = quiet;
    }
    view.sound.setAttribute('aria-pressed', String(on));
    view.sound.innerHTML = svg(on ? PATHS.soundOn : PATHS.soundOff);
    const c = cur();
    if (c) c.video.muted = c.silent || view.muted;
  }

  /* Pause is pressed while the clip on show waits: stopped by the visitor, at rest after the pass, or refused. */
  function syncPause() {
    if (!view) return;
    const s = cur(), waits = !!s && (view.held || s.frame.classList.contains('is-paused'));
    view.pause.setAttribute('aria-pressed', String(waits));
    view.pause.innerHTML = svg(waits ? PATHS.play : PATHS.pause, true);
  }

  /* Plays the clip on show. Refused with sound: it plays muted and the button says so. Refused altogether (Low
   * Power Mode, autoplay blocked): the poster stays with its play glyph, and a tap plays. A clip that cannot
   * load shows its failed state and leaves the sound as it is. */
  function play(s) {
    const v = s.video;
    attach(v, 'auto');
    v.loop = false;
    v.muted = s.silent || view.muted;
    only(v);
    s.frame.classList.remove('is-paused');
    syncPause();
    tryPlay(v).catch(err => {
      if (cur() !== s || !view.d.open || (err && err.name === 'AbortError')) return;
      if (!v.muted && err && err.name === 'NotAllowedError') {
        view.muted = true;
        syncSound();
        tryPlay(v).catch(() => { if (cur() === s) { s.frame.classList.add('is-paused'); syncPause(); } });
      } else { s.frame.classList.add('is-paused'); syncPause(); }
    });
  }
  /* The visitor stopped the clip (a tap, a text control): it waits for them. */
  function hold() {
    const s = cur();
    if (!s) return;
    view.held = true;
    if (!s.video.paused) s.video.pause();
    s.frame.classList.add('is-paused');
    syncPause();
  }
  function toggle() {
    const s = cur();
    if (!s) return;
    if (s.video.paused || !s.video.getAttribute('src')) { view.held = false; view.ends = 0; play(s); } else hold();
  }
  /* A browser that allows sound only after a tap counts it per video. The tap that turns sound on is used to
   * allow it on every clip in the viewer (a play and an immediate pause), so the next clip keeps the sound. */
  function unlock() {
    const s = cur();
    view.slides.forEach(o => {
      if (o === s || o.unlocked || o.silent) return;   // a clip with no sound is never unmuted
      const v = o.video, was = v.paused;
      o.unlocked = true;
      if (!was) return;
      v.muted = false;
      tryPlay(v).catch(() => { /* refused or stopped: nothing was playing */ });
      v.pause();
      v.muted = true;
    });
  }
  /* While the clip on show has no sound there is nothing to turn on: the button is hidden and M does nothing. */
  function toggleSound() {
    if (!view) return;
    const at = cur();
    if (at && at.silent) return;
    view.muted = !view.muted;
    if (!view.muted) safely(unlock);
    syncSound();
    const s = cur();
    if (s && !view.muted && s.video.paused && !view.held && !CALM.matches) play(s);
  }

  /* Slide k becomes the one on show: it plays (unless motion is unwelcome: then it waits for a tap), the next one
   * gets its source ahead of time, and every other one gives its source back. Only the slide on show can take
   * focus or be read; the rest are inert. */
  function activate(k) {
    const n = view.slides.length;
    if (!n) return;
    k = Math.max(0, Math.min(n - 1, k));
    if (k === view.i) return;
    const was = doc.activeElement, from = was && view.d.contains(was) && was.closest('.watch__slide');
    view.i = k;
    view.held = false;
    syncSound();
    view.slides.forEach((s, j) => {
      const on = j === k, next = n > 1 && j === (k + 1) % n;
      s.el.inert = !on;
      if (on) s.el.removeAttribute('aria-hidden'); else s.el.setAttribute('aria-hidden', 'true');
      if (on) return;
      s.frame.classList.remove('is-paused');
      s.bar.style.transform = 'scaleX(0)';
      if (next && !CALM.matches) {
        if (!s.video.paused) s.video.pause();
        attach(s.video, 'auto');
        try { if (s.video.currentTime) s.video.currentTime = 0; } catch (e) { /* not seekable yet */ }
      } else release(s.video);
    });
    const s = view.slides[k];
    /* Focus on a control of a slide that just went inert moves to the same control on the new one (or the strip). */
    if (from && from !== s.el) {
      const kind = ['watch__ask', 'watch__more', 'watch__save'].find(c => was.classList.contains(c));
      const to = (kind && $('.' + kind, s.el)) || view.track;
      to.focus({ preventScroll: true });
    }
    s.bar.style.transform = 'scaleX(0)';
    try { if (s.video.currentTime) s.video.currentTime = 0; } catch (e) { /* not seekable yet */ }
    if (CALM.matches || doc.hidden) { if (!s.video.paused) s.video.pause(); s.frame.classList.add('is-paused'); syncPause(); }
    else play(s);
  }

  /* Moves one clip down (1) or up (-1), wrapping round. The way there scrolls smoothly when motion is welcome;
   * the jump from the last clip back to the first is made at once. */
  function go(d) {
    if (!view) return;
    const n = view.slides.length;
    if (n < 2) return;
    const k = (view.i + d + n) % n, wrap = Math.abs(k - view.i) > 1;
    view.target = k;
    clearTimeout(view.targetTimer);
    view.targetTimer = setTimeout(() => { if (view) view.target = null; }, 1500);
    view.track.scrollTo({ top: k * view.track.clientHeight, behavior: CALM.matches || wrap ? 'auto' : 'smooth' });
    activate(k);
  }
  /* A step the visitor asked for (a key, a button) starts a fresh pass. */
  function step(d) { if (view) { view.ends = 0; go(d); } }
  /* A swipe settles on a slide: that slide is on show. It counts once the strip rests on it (or 150 ms after the
   * last scroll), so a drag past halfway and back does not restart the clip. While a step is gliding to its slide
   * the ones it passes are left alone. */
  function onScroll() {
    if (!view || view.scrollRaf) return;
    view.scrollRaf = requestAnimationFrame(() => {
      view.scrollRaf = 0;
      const h = view.track.clientHeight || 1, top = view.track.scrollTop, k = Math.round(top / h);
      if (view.target !== null) { if (k === view.target) view.target = null; return; }
      clearTimeout(view.settleTimer);
      if (Math.abs(top - k * h) < 2) activate(k);
      else view.settleTimer = setTimeout(() => { if (view && view.d.open && view.target === null) activate(Math.round(view.track.scrollTop / (view.track.clientHeight || 1))); }, 150);
    });
  }

  /* A clip that ends moves on to the next. After a full pass through the list (and at least three clips) the
   * viewer rests on its play glyph, so nothing loops for good; a tap, Pause or a step starts it again. */
  const PASS_MIN = 3;
  function onEnded(s) {
    if (cur() !== s) return;
    s.bar.style.transform = 'scaleX(1)';
    view.ends++;
    if (CALM.matches || view.ends >= Math.max(view.slides.length, PASS_MIN)) { view.held = true; s.frame.classList.add('is-paused'); syncPause(); return; }
    if (view.slides.length > 1) go(1);
    else { try { s.video.currentTime = 0; } catch (e) { /* not seekable */ } play(s); }
  }

  /* The thin bar over each clip: how far through it is. */
  function tick() {
    if (!view || !view.d.open) { if (view) view.raf = 0; return; }
    const s = cur();
    if (s && s.video.duration > 0) s.bar.style.transform = 'scaleX(' + Math.min(1, s.video.currentTime / s.video.duration).toFixed(4) + ')';
    view.raf = requestAnimationFrame(tick);
  }

  function onKey(e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key, onControl = e.target.closest && e.target.closest('button,input,textarea,select,summary');
    if (k === 'ArrowDown' || k === 'PageDown') { e.preventDefault(); step(1); }
    else if (k === 'ArrowUp' || k === 'PageUp') { e.preventDefault(); step(-1); }
    else if ((k === ' ' || k === 'Spacebar') && !onControl) { e.preventDefault(); toggle(); }
    else if ((k === 'm' || k === 'M') && !e.shiftKey && !view.sound.hidden) { e.preventDefault(); toggleSound(); }   // no Sound button: M does nothing
  }

  function clear() {
    if (!view) return;
    cancelAnimationFrame(view.raf);
    view.raf = 0;
    clearTimeout(view.targetTimer);
    clearTimeout(view.settleTimer);
    view.slides.forEach(s => release(s.video));
    view.slides = [];
    view.i = -1;
    view.target = null;
    view.track.textContent = '';
  }
  /* However it closed (the button, Escape, a link followed): every clip stops and lets go, the sound goes back
   * off, and the home row may play again. Focus goes back to the tile or button that opened it (ui.js). */
  function onClosed() {
    clear();
    view.muted = true;
    view.status.textContent = '';
    syncSound();
    safely(pickRow);
  }

  const listSig = list => list.map(c => [c.slug, c.car, c.video, c.silent, c.status, c.down, c.monthly, c.salePrice, c.sale].join('~')).join('|');
  /* The slides, one per car on the list. */
  function fill(list) {
    clear();
    view.sig = listSig(list);
    view.ends = 0;
    view.track.innerHTML = list.map(slideHTML).join('');
    view.slides = $$('.watch__slide', view.track).map((el, j) => {
      const frame = $('.watch__media', el), video = makeVideo(JT.clip(list[j]));
      frame.insertBefore(video, $('.watch__play', frame));
      wire(video, frame);
      const s = { el: el, car: list[j], frame: frame, video: video, bar: $('.watch__bar > i', el), silent: JT.clip(list[j]).silent };
      video.addEventListener('ended', () => onEnded(s));
      el.inert = true;
      el.setAttribute('aria-hidden', 'true');
      return s;
    });
    view.prev.hidden = view.next.hidden = list.length < 2;
  }
  function show(at) {
    view.track.scrollTop = at * view.track.clientHeight;
    view.target = at;
    activate(at);
    view.target = null;
    if (!view.raf) view.raf = requestAnimationFrame(tick);
  }

  function open(slug) {
    const list = JT.watchList(JT.inventory());
    if (!list.length) return false;
    if (!view) build();
    if (row && row.active) { if (!row.active.video.paused) row.active.video.pause(); }
    view.muted = true;
    fill(list);
    const at = Math.max(0, list.findIndex(c => c.slug === slug));
    syncSound(view.slides[at]);   // a silent first clip: the Sound button is hidden before the viewer ever shows
    if (!ui.openDialog(view.d)) { clear(); safely(pickRow); return false; }
    if (row && row.active) release(row.active.video);
    show(at);
    return true;
  }

  /* The list changed while the viewer is open (the sheet arrived, a car sold or left): the slides are made again,
   * on the same car when it is still there, otherwise on the one that took its place. No car left: it closes. */
  function sync() {
    if (!view || !view.d.open) return;
    const list = JT.watchList(JT.inventory());
    if (listSig(list) === view.sig) return;
    if (!list.length) { ui.closeDialog(view.d); return; }
    const s = cur(), was = s ? s.car.slug : '', i = Math.max(0, view.i), focusIn = view.track.contains(doc.activeElement), held = view.held;
    fill(list);
    const at = list.findIndex(c => c.slug === was);
    show(at >= 0 ? at : Math.min(i, list.length - 1));
    if (held && at >= 0) hold();   // a clip the visitor stopped stays stopped
    if (focusIn) view.track.focus({ preventScroll: true });
  }

  /* ---------------------------------------- page-wide */
  doc.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('[data-watch-open]');
    if (!t || e.defaultPrevented || e.button) return;
    e.preventDefault();
    open(t.getAttribute('data-watch-open'));
  });
  doc.addEventListener('visibilitychange', () => safely(() => {
    if (doc.hidden) { $$('video').forEach(v => { if (!v.paused) v.pause(); }); return; }
    if (view && view.d.open) { const s = cur(); if (s && !view.held && !CALM.matches) play(s); }
    else pickRow();
  }));
  const onMotion = () => safely(() => { if (!(view && view.d.open)) pickRow(); });
  if (CALM.addEventListener) CALM.addEventListener('change', onMotion); else if (CALM.addListener) CALM.addListener(onMotion);

  JT.onChange(() => safely(sync));

  JT.watch = { rail: rail, button: button, open: open, sync: sync };
})();
