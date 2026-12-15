/* JT Exotics — home page.
 *
 * The static page already makes the whole pitch. Once JT.ready resolves this script puts the live floor into
 * it: the hero's cars (or the restocking bay), the count on the slab, the cities, the featured grid (or the
 * open bays), the status ledger and the sold row. It runs again whenever the list changes.
 * Every word that depends on the data is computed here; nothing about a car is typed into the page.
 *
 * Which buttons the hero offers, whether its stage is the restocking bay and which section follows are one
 * state, html[data-floor] (home.css). The build writes it from the built-in list; this script keeps it true.
 */
(function () {
  'use strict';
  const JT = window.JT, ui = JT && JT.ui, doc = document, root = doc.documentElement;
  if (!ui) return;

  const $ = sel => doc.querySelector(sel);
  const esc = JT.esc;
  const media = q => (window.matchMedia ? window.matchMedia(q) : { matches: false });
  const watch = (m, fn) => { if (m.addEventListener) m.addEventListener('change', fn); else if (m.addListener) m.addListener(fn); };
  const WIDE = media('(min-width: 768px)'), CALM = media('(prefers-reduced-motion: reduce)');
  const DWELL = 5500;           // how long each car holds the hero's stage
  const el = {};
  ['show', 'loading', 'segments', 'pause', 'count', 'quiet', 'quiet-tag', 'cities', 'floor-kicker', 'floor-title', 'grid',
    'all', 'all-label', 'real', 'ledger', 'gone', 'gone-grid'].forEach(k => { el[k] = $('[data-home-' + k + ']'); });
  if (!el.show || !el.grid) return;

  const hide = (node, yes) => { if (node) node.hidden = !!yes; };
  const setText = (node, s) => { if (node && node.textContent !== s) node.textContent = s; };
  /* '' while a car can be had today, 'spoken' when cars are listed but none can, 'clear' with no car to show. */
  const setFloor = state => { if (state) root.setAttribute('data-floor', state); else root.removeAttribute('data-floor'); };
  /* One part failing must not take the rest of the page with it. Locally the mistake is thrown again, out of band. */
  const safely = fn => { try { fn(); } catch (e) { if (JT.isLocal) setTimeout(() => { throw e; }, 0); } };

  const ratio = file => { const p = JT.photo(file); return p.w && p.h ? p.w / p.h : 0; };
  const isWide = car => ratio((car.photos || [])[0]) >= 1.2;

  /* ---------------------------------------- the hero's stage */
  /* What stands on the stage for a car: its first photo. When that is a tall phone photo and the car has
   * another, the two stand side by side in two bays, because two tall photos make one landscape frame.
   * The partner is the tall photo closest to the first one's shape, so the pair reads as a set. */
  function stageFiles(car) {
    const photos = car.photos || [], first = photos[0], r = ratio(first);
    if (!first) return [];
    if (!r || r >= 1) return [first];
    let second = null, gap = Infinity;
    photos.slice(1).forEach(f => {
      const q = ratio(f);
      if (q > 0 && q < 1 && Math.abs(q - r) < gap - .001) { second = f; gap = Math.abs(q - r); }
    });
    return second ? [first, second] : [first];
  }

  /* "$20,995 down · $2,999/mo", with the figures in the numeral face. */
  const numbers = car => esc(ui.priceLine(car, { short: true })).replace(/\$[\d,]+/g, m => '<span class="num">' + m + '</span>');

  /* One car on the stage: its bay (or two) with the status flagged on it, and its name and numbers on the
   * floor. The whole of it is one link to the car. The photos' alt text is empty because the name is in the same link. */
  function slideHTML(car) {
    const files = stageFiles(car), pair = files.length > 1;
    const bays = files.length
      ? files.map(file => ui.bayHTML(car, { cls: 'home-bay', file: file, full: WIDE.matches && !pair, eager: true })).join('')
      : ui.bayHTML(car, { cls: 'home-bay' });
    return '<a class="home-slide" href="' + esc(JT.carUrl(car)) + '">' +
      '<div class="home-stage">' + bays + '<span class="home-flag">' + ui.badgeHTML(car, { chip: true }) + '</span></div>' +
      '<div class="floor home-cap"><p class="home-cap__name">' + esc(car.car) + '</p>' +
      '<p class="home-cap__line">' + numbers(car) + '</p></div></a>';
  }

  /* A dark studio shot that fills its bay gets a faint reflection in the floor. Nothing else does. */
  function mirror(slide) {
    const bays = slide.querySelectorAll('.home-bay'), img = slide.querySelector('.bay__img'), floor = slide.querySelector('.floor');
    if (bays.length !== 1 || !img || !floor) return;
    ui.isDarkPhoto(img).then(dark => {
      const plate = img.closest('.bay__plate');
      if (!dark || !plate || !slide.isConnected || plate.offsetWidth < bays[0].offsetWidth - 1) return;
      const copy = doc.createElement('img');
      copy.className = 'floor__mirror';
      copy.alt = '';
      copy.decoding = 'async';
      copy.setAttribute('aria-hidden', 'true');
      ['width', 'height'].forEach(k => { if (img.hasAttribute(k)) copy.setAttribute(k, img.getAttribute(k)); });
      copy.src = img.currentSrc || img.src;
      floor.classList.add('floor--mirror');
      floor.insertBefore(copy, floor.firstChild);
    });
  }

  /* paused: the visitor stopped the cars (the button, or a touch on the stage), or they have all had their turn once. */
  let lead = [], slides = [], at = 0, timer = 0, sig = null, seen = true, held = false, paused = false;

  function slideAt(i) {
    if (!slides[i]) {
      el.segments.insertAdjacentHTML('beforebegin', slideHTML(lead[i]));
      slides[i] = el.segments.previousElementSibling;
      mirror(slides[i]);
    }
    return slides[i];
  }
  function showSlide(n) {
    slides.forEach((s, i) => { if (s) s.classList.toggle('is-on', i === n); });
    Array.from(el.segments.children).forEach((seg, i) => seg.classList.toggle('is-on', i <= n));
    at = n;
  }
  /* The cars take turns only while that is welcome: motion allowed, the stage on screen, the tab in front,
   * nobody pointing at or focused on the car that is up, and not stopped. They go round once, back to the first. */
  const turning = () => lead.length > 1 && !CALM.matches;
  function queue() {
    clearTimeout(timer);
    if (turning() && seen && !held && !paused && !doc.hidden) timer = setTimeout(advance, DWELL);
  }
  const PAUSE = 'M9 6v12M15 6v12', PLAY = 'M8 5.5v13l11-6.5z';
  function pause(yes) {
    paused = yes;
    if (el.pause) {
      el.pause.setAttribute('aria-pressed', String(yes));
      el.pause.querySelector('path').setAttribute('d', yes ? PLAY : PAUSE);
    }
    queue();
  }
  function advance() {
    const n = (at + 1) % lead.length, slide = slideAt(n);
    const waiting = Array.from(slide.querySelectorAll('.bay__img')).filter(img => !img.complete);
    let left = waiting.length, gone = false;
    const go = () => {
      if (gone || slides[n] !== slide) return;
      gone = true;
      showSlide(n);
      if (n === 0) pause(true); else queue();
    };
    const one = () => { if (--left <= 0) go(); };
    if (!left) return go();
    waiting.forEach(img => { img.addEventListener('load', one, { once: true }); img.addEventListener('error', one, { once: true }); });
    setTimeout(go, 6000);
  }

  /* Puts these cars on the stage. With none, the restocking bay stands there (html[data-floor="clear"]). */
  function stage(cars) {
    const next = [CALM.matches, WIDE.matches].concat(cars.map(c => [c.slug, c.status, c.down, c.monthly, (c.photos || []).join(',')].join('~'))).join('|');
    if (next === sig) return;
    sig = next;
    clearTimeout(timer);
    slides.forEach(s => { if (s) s.remove(); });
    slides = [];
    lead = cars;
    at = 0;
    hide(el.loading, true);
    el.segments.innerHTML = turning() ? cars.map(() => '<i></i>').join('') : '';
    hide(el.segments, !turning());
    hide(el.pause, !turning());
    if (!cars.length) return;
    slideAt(0);
    showSlide(0);
    queue();
  }

  /* ---------------------------------------- on the floor */
  /* The open bays that can fill the end of a short row, each one a text to Jude. */
  const HUNTS = [['a G-Wagon', /g-?\s?wagon|g\s?63|g\s?550/i], ['a Urus', /urus/i], ['a Lamborghini', /lamborghini/i],
    ['a Rolls-Royce', /rolls/i], ['a Corvette', /corvette/i]];

  /* The featured cars in the packed grid. The request tile goes in only when the rows would not come out
   * even without it, and a cell still left over at the end becomes an open bay asking what to hunt. */
  function mountFloor(cars) {
    const cols = parseInt(getComputedStyle(el.grid).getPropertyValue('--card-cols'), 10) || 2;
    const span = list => list.reduce((n, wide) => n + (wide ? 2 : 1), 0);
    ui.mountCards(el.grid, cars, { tile: span(cars.map(isWide)) % cols !== 0, tileMax: 2, eager: 0 });
    let free = (cols - span(Array.from(el.grid.children).map(c => c.classList.contains('card--wide'))) % cols) % cols;
    const names = cars.map(c => c.car).join(' ');
    let hunts = HUNTS.filter(h => !h[1].test(names));
    if (hunts.length < free) hunts = HUNTS;
    for (let i = 0; free > 0 && i < hunts.length; i++, free--) {
      el.grid.insertAdjacentHTML('beforeend', ui.openBayHTML({ hunt: hunts[i][0], title: 'Hunting ' + hunts[i][0] + '?', sub: '' }));
    }
  }

  /* With a single car to show, that car is the hero's and the grid would only repeat it: the floor shows the six
   * open-bay prompts of the empty home page instead (short bays in rows that always come out even). */
  function mountBays() {
    el.grid.innerHTML = HUNTS.map(h => ui.openBayHTML({ hunt: h[0], title: 'Hunting ' + h[0] + '?', sub: '' })).join('') +
      ui.openBayHTML({ title: 'Hunting something else?', sub: '' });
    el.grid.removeAttribute('aria-busy');
  }

  /* Already gone: the first sold cars that make one even row of four (a landscape photo takes two places).
   * While too few have sold for that, the row is as long as they are. On a phone the row is swiped. */
  function mountGone(sold) {
    const places = car => (isWide(car) ? 2 : 1);
    const even = (i, left) => {
      if (!left) return [];
      for (; i < sold.length; i++) {
        const w = places(sold[i]), rest = w <= left ? even(i + 1, left - w) : null;
        if (rest) return [sold[i]].concat(rest);
      }
      return null;
    };
    sold = sold.slice(0, 12);
    let row = even(0, 4), x = 0;
    if (!row) row = sold.filter(car => { const fits = x + places(car) <= 4; if (fits) x += places(car); return fits; });
    hide(el.gone, !row.length);
    if (row.length) ui.mountCards(el['gone-grid'], row, { tile: false, eager: 0, placard: true, save: false, count: false });
    else if (el['gone-grid']) el['gone-grid'].innerHTML = '';
  }

  /* The status ledger: a plain count per status, each shown only when above zero. */
  function ledger(n, empty) {
    const rows = [['AVAILABLE', n.available], ['PENDING', n.pending], ['COMING SOON', n.soon], ['SOLD', n.sold]].filter(r => r[1] > 0);
    el.ledger.innerHTML = rows.map(r => '<li><span class="badge badge--' + JT.statusTone({ status: r[0] }) + '"><span class="num">' + r[1] +
      '</span> ' + esc(JT.statusLabel({ status: r[0] })) + '</span></li>').join('');
    hide(el.ledger, empty || !rows.length);
  }

  /* ---------------------------------------- the whole page, from the list */
  let floorCars = null;

  function render(cars) {
    cars = cars || [];
    const live = cars.filter(c => c.kind !== 'sold'), empty = !live.length;
    const onFloor = JT.filter(cars, { tab: 'all' }), kinds = JT.counts(cars);
    const n = {
      available: onFloor.filter(c => c.status === 'AVAILABLE').length,
      pending: onFloor.filter(c => c.status === 'PENDING').length,
      soon: kinds.soon, sold: kinds.sold
    };
    /* The home page's picks; when none of the cars has photos yet, simply the first six in the usual order. */
    let picks = empty ? [] : JT.pickFeatured(cars, 6);
    if (!empty && !picks.length) picks = JT.sort(live, 'default').slice(0, 6);
    /* Landscape photos lead on the stage: it is a landscape frame. The car that leads there closes the grid
     * below, so the same photo is not the first thing in both places. A lone car is never on the grid at all. */
    const onStage = picks.filter(isWide).concat(picks.filter(c => !isWide(c)));
    const onGrid = picks.length > 1 ? picks.filter(c => c !== onStage[0]).concat(onStage[0]) : [];
    floorCars = onGrid.length ? onGrid : null;

    /* The hero. While a car can be had today the big button is the inventory, with the count on it. When none
     * can (an empty floor, or every car listed is spoken for or still on its way) the big button becomes the
     * text, and the inventory steps back to a small outline that says what it opens and never opens an empty
     * tab. The count keeps its line on the slab even with nothing to count, so the slab keeps its height. */
    safely(() => {
      setFloor(empty ? 'clear' : n.available ? '' : 'spoken');
      setText(el.count, n.available ? n.available + (n.available === 1 ? ' car' : ' cars') + ' on the floor now' : '\u00a0');
      setText(el['quiet-tag'], empty ? 'Restocking'
        : !kinds.all ? n.soon + ' coming soon'
          : n.pending === kinds.all ? n.pending + ' deposit pending' : kinds.all + ' listed');
      el.quiet.setAttribute('href', kinds.all || !kinds.soon ? '/inventory/' : '/inventory/?tab=soon');
      const towns = JT.cities(cars);
      setText(el.cities, towns.length ? 'Cars in ' + towns.join(' · ') : '');
      hide(el.cities, !towns.length);
      stage(onStage);
    });

    safely(() => {
      /* Cars that are all still on their way are not on the floor yet: the section says so. */
      const deck = !empty && !kinds.all;
      setText(el['floor-kicker'], deck ? 'Coming soon' : 'Lit right now');
      if (el['floor-title']) el['floor-title'].innerHTML = deck ? 'On&nbsp;deck' : 'On the&nbsp;floor';
      /* "View all" only when there is more to see than the cars shown here. */
      setText(el['all-label'], 'View all ' + n.available + ' available');
      hide(el.all, n.available <= onGrid.filter(c => c.status === 'AVAILABLE').length);
      el.grid.classList.toggle('card-grid--short', !empty && !onGrid.length);
      if (empty) { el.grid.innerHTML = ''; el.grid.removeAttribute('aria-busy'); } else if (onGrid.length) mountFloor(onGrid); else mountBays();
    });

    safely(() => {
      setText(el.real, cars.length ? 'listed here' : 'that lands here');
      ledger(n, empty);
    });
    safely(() => mountGone(JT.sort(cars.filter(c => c.kind === 'sold'), 'default', 'sold')));

    /* With nothing on the floor, every general Text Jude on the page asks for help finding a car instead. */
    safely(() => {
      const body = empty ? JT.msg.emptyHunt() : null;
      ui.setTextBar(body ? { body: body } : {});
      doc.querySelectorAll('#main [data-text="general"]').forEach(a => ui.textLink(a, body));
    });
  }

  /* ---------------------------------------- start */
  ui.skeletonCards(el.grid, WIDE.matches ? 4 : 2);
  /* Until the sheet answers, the page stands the way the built-in list says. With no car built in, which is
   * how the site launches, the empty floor is drawn in full at once and nothing moves when the sheet agrees.
   * A local preview with sample cars waits for them as a site with cars built in would. */
  if (JT.preview === 'demo' || JT.preview === 'bare') setFloor('');
  else if (!JT.inventory().some(c => c.kind !== 'sold')) safely(() => render(JT.inventory()));

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => { seen = entries[entries.length - 1].isIntersecting; queue(); }).observe(el.show);
  }
  doc.addEventListener('visibilitychange', queue);
  const onPause = e => el.pause && el.pause.contains(e.target);
  el.show.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { held = true; queue(); } });
  el.show.addEventListener('pointerleave', () => { held = false; queue(); });
  /* A finger on the stage stops the cars for good: whatever it came to read stays put. */
  el.show.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' && !onPause(e)) pause(true); });
  if (el.pause) el.pause.addEventListener('click', () => pause(!paused));
  el.show.addEventListener('focusin', e => { held = !onPause(e); queue(); });
  el.show.addEventListener('focusout', () => { held = false; queue(); });
  /* The car tapped on the stage: its photo is the one that grows into the car page's, where the browser can do that. */
  el.show.addEventListener('click', e => {
    const slide = e.target.closest && e.target.closest('a.home-slide'), plate = slide && slide.querySelector('.bay__plate');
    doc.querySelectorAll('.vt-photo').forEach(p => { if (p !== plate) p.classList.remove('vt-photo'); });
    if (plate) plate.classList.add('vt-photo');
  });
  /* Two columns become four: the featured grid is packed again with the right tile for the new width,
   * a moment later so that it comes after the grid's own repacking. */
  watch(WIDE, () => setTimeout(() => safely(() => { if (floorCars) mountFloor(floorCars); }), 0));
  watch(CALM, () => safely(() => { if (sig !== null) render(JT.inventory()); }));

  JT.ready.then(render);
  JT.onChange(render);
})();
