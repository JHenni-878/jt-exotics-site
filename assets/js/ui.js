/* JT Exotics — shared interface behaviour, exposed as window.JT.ui.
 *
 * Loads with `defer` right after jt.js and qr.js on every page, before the page's own script. jt.js knows the
 * data; this file draws the shared pieces (badge, price, bay, card, the packed grid) and wires the shared
 * behaviour: text links and the text sheet, menu, garage, lightbox, toast, the phone text bar, the current
 * nav item, scroll reveal and the local preview ribbon. Markup, hooks and states are in docs/CONTRACT.md.
 * Text from the sheet is escaped before it enters HTML. Nothing throws when an element is missing; nothing is logged.
 */
(function () {
  'use strict';
  const JT = window.JT = window.JT || {};
  const doc = document, root = doc.documentElement, UA = navigator.userAgent;

  /* ---------------------------------------- helpers */
  const $ = (sel, el) => (el || doc).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || doc).querySelectorAll(sel));
  const esc = s => JT.esc(s);
  const media = q => (window.matchMedia ? window.matchMedia(q) : { matches: false });
  const watch = (m, fn) => { if (m.addEventListener) m.addEventListener('change', fn); else if (m.addListener) m.addListener(fn); };
  const WIDE = media('(min-width: 768px)');                    // four-column grid; no menu, no phone text bar
  const FINE = media('(hover: hover) and (pointer: fine)');    // a mouse or trackpad
  const CALM = media('(prefers-reduced-motion: reduce)');
  /* At a desk a "Text us" control opens the text sheet; on a phone it goes straight to Messages.
   * A phone with a stylus reports a fine pointer too, so the user agent gets a say. */
  const atDesk = () => FINE.matches && !/Mobi|Android|iP(hone|od)/i.test(UA);
  /* Every match of sel under el, el itself included. */
  const within = (el, sel) => (el.matches && el.matches(sel) ? [el] : []).concat($$(sel, el));
  /* Writes only when the text differs, so a second pass over the page changes nothing. */
  const setText = (el, s) => { if (el && el.textContent !== String(s)) el.textContent = s; };
  /* One broken part must not stop the rest. Locally the mistake is thrown again, out of band, so it gets seen. */
  const safely = fn => { try { return fn(); } catch (e) { if (JT.isLocal) setTimeout(() => { throw e; }, 0); } };

  /* ---------------------------------------- builders */
  const ICONS = {
    arrow: 'M4 12h15M13 6l6 6-6 6', back: 'M20 12H5M11 6l-6 6 6 6', prev: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7',
    close: 'M5 5l14 14M19 5L5 19', text: 'M4 5h16v11H10l-4 3.5V16H4z',
    call: 'M6 3h3l1.5 5-2 1.5a12 12 0 0 0 6 6l1.5-2 5 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z',
    save: 'M6.5 4h11v16.5L12 16.6l-5.5 3.9z', menu: 'M3 8.5h18M8 15.5h13',
    search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20', share: 'M12 15V4M8 7.5L12 4l4 3.5M5 12v8h14v-8',
    play: 'M8 5.5v13l11-6.5z'
  };
  const icon = name => '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="' + (ICONS[name] || '') + '"/></svg>';
  const tone = car => JT.statusTone(car);
  const priced = car => car.downNum != null || car.moNum != null;
  const headingTag = h => (/^h[2-6]$/.test(h) ? h : 'h3');
  const BLANK = '<span class="bay__blank"><span class="label">Photos coming</span></span>';
  const FOCUS = /^\d{1,3}% \d{1,3}%$/;

  function badgeHTML(car, o) {
    return '<span class="badge badge--' + tone(car) + (o && o.chip ? ' badge--chip' : '') + '">' + esc(JT.statusLabel(car)) + '</span>';
  }

  /* One line of plain text: "$25,750 down · $3,300/mo · or buy it $119,995". short leaves the sale price out. */
  function priceLine(car, o) {
    if (!priced(car)) return 'Numbers coming — ask';
    if (car.sale) return JT.money(car.down) + ' for sale';
    const bits = [];
    if (car.downNum != null) bits.push(JT.money(car.down) + ' down');
    if (car.moNum != null) bits.push(JT.money(car.monthly) + '/mo');
    if (car.saleNum != null && !(o && o.short)) bits.push('or buy it ' + JT.money(car.salePrice));
    return bits.join(' · ');
  }

  const priceCell = (label, value, wide, perMonth) => '<div class="price__cell' + (wide ? ' price__cell--wide' : '') + '"><dt>' + label +
    '</dt><dd>' + esc(value) + (perMonth ? '<small>/mo</small>' : '') + '</dd></div>';

  /* The price block in its size container. large: the car page's block. cls: extra classes for the container. */
  function priceHTML(car, o) {
    o = o || {};
    const lg = !!o.large;
    let inner;
    if (!priced(car)) inner = '<p class="price price--ask"><b>Numbers coming</b><span>' + (lg ? "Text us and we'll get them" : 'Ask us') + '</span></p>';
    else {
      inner = '<dl class="price' + (lg ? ' price--lg' : '') + '">' + (car.sale
        ? priceCell(lg ? 'Asking price' : 'For sale', JT.money(car.down), true)
        : priceCell('Down', JT.money(car.down)) + priceCell('Monthly', JT.money(car.monthly), false, car.moNum != null) +
          (car.saleNum != null ? priceCell(lg ? 'Or buy it outright' : 'Or buy it', JT.money(car.salePrice), true) : '')) + '</dl>';
    }
    return '<div class="' + (o.cls ? o.cls + ' ' : '') + 'price-box">' + inner + '</div>';
  }

  /* One lit bay with the car's photo standing in it. o: { cls, file, full, eager, alt, placard }. */
  function bayHTML(car, o) {
    o = o || {};
    const t = tone(car), first = (car.photos || [])[0] || '', file = o.file || first, p = JT.photo(file);
    let cls = 'bay bay--' + t, inner = BLANK;
    if (p.src) {
      const sized = !!(p.w && p.h), small = sized && !o.full && !!p.thumb;
      if (!sized) cls += ' bay--unsized';
      inner = '<span class="bay__plate"' + (sized ? ' style="--ar:' + (p.w / p.h).toFixed(4) + '"' : '') + '>' +
        '<span class="bay__ph" aria-hidden="true">' + esc(car.car) + '</span>' +
        '<img class="bay__img" src="' + esc(small ? p.thumb : p.src) + '"' +
        (sized ? ' width="' + (small ? p.tw : p.w) + '" height="' + (small ? p.th : p.h) + '"' : '') +
        ' alt="' + esc(o.alt || '') + '"' +
        (sized && file === first && FOCUS.test(car.focus || '') ? ' style="object-position:' + car.focus + '"' : '') +
        (o.eager ? (o.full ? ' fetchpriority="high"' : '') : ' loading="lazy"') + ' decoding="async"></span>';
    }
    if (o.placard && t === 'sold') inner += '<span class="bay__placard"><span class="display display--3">Sold</span></span>';
    return '<div class="' + cls + (o.cls ? ' ' + o.cls : '') + '">' + inner + '</div>';
  }

  /* Words for the car button and the phone text bar, by status. */
  function carCta(car) {
    const sold = car.status === 'SOLD', none = !priced(car);
    return {
      label: sold ? 'Text us for one like it' : car.status === 'PENDING' ? 'Text us to get in line'
        : car.status === 'COMING SOON' ? 'Text us for first dibs' : none ? 'Text us for the numbers' : 'Inquire about this vehicle',
      sub: sold || none ? '' : priceLine(car, { short: true })
    };
  }

  /* A landscape first photo takes a double bay. Portrait, near-square, not measured or missing: a single bay. */
  const isWide = car => { const p = JT.photo((car.photos || [])[0]); return !!(p.w && p.h && p.w / p.h >= 1.2); };

  function metaLine(car) {
    const miles = String(car.miles || '').trim();
    const bits = [car.city, /^\d/.test(miles) && !/mi/i.test(miles) ? miles + ' miles' : miles].filter(Boolean);
    return bits.length ? bits.join(' · ') : 'Shipping available';
  }

  /* A car that has a clip and is not sold carries a small Video badge on its card photo. It sits inside the card's
   * one link, as decoration; a car without a clip gets exactly the markup it always had. */
  const hasClip = car => car.status !== 'SOLD' && !!(JT.clip && JT.clip(car));
  const CLIP_BADGE = '<span class="card__video" aria-hidden="true"><svg class="icon" viewBox="0 0 24 24"><path d="' + ICONS.play + '"/></svg>Video</span>';

  /* One car's card. o: { heading: 'h3', eager: false, save: true, count: true, placard: false } */
  function card(car, o, wide) {
    const t = tone(car), h = headingTag(o.heading), n = (car.photos || []).length;
    return '<article class="card card--' + t + (wide ? ' card--wide' : '') + '">' +
      bayHTML(car, { cls: 'card__bay', eager: o.eager, placard: o.placard }) +
      '<p class="card__status">' + (o.placard && t === 'sold' ? '' : badgeHTML(car)) + '</p>' +
      '<' + h + ' class="card__name"><a class="card__link" href="' + esc(JT.carUrl(car)) + '">' + esc(car.car) + (hasClip(car) ? CLIP_BADGE : '') + '</a></' + h + '>' +
      '<p class="card__meta">' + esc(metaLine(car)) + '</p>' +
      priceHTML(car, { cls: 'card__price' }) +
      (o.count !== false && n ? '<span class="card__count">' + n + (n === 1 ? ' photo' : ' photos') + '</span>' : '') +
      (o.save !== false ? '<button class="card__save" type="button" data-garage-toggle="' + esc(car.slug) + '" aria-pressed="' +
        JT.garage.has(car.slug) + '" aria-label="' + esc('Save ' + car.car + ' to your garage') + '">' + icon('save') + '</button>' : '') +
      '</article>';
  }

  /* The request tile, and (with hunt) an empty-floor prompt that starts a text. */
  function openBayHTML(o) {
    o = o || {};
    const h = headingTag(o.heading), hunt = o.hunt;
    const span = o.span || (o.wide ? 2 : 1);
    return '<a class="card' + (span === 2 ? ' card--wide' : span === 3 ? ' card--span3' : '') + '" href="' + esc(hunt ? JT.sms(JT.msg.hunt(hunt)) : o.href || '/request/') + '"' +
      (hunt ? ' data-text="hunt" data-hunt="' + esc(hunt) + '"' : '') + '>' +
      '<div class="bay card__bay bay--open"></div>' +
      '<p class="card__status"><span class="kicker">' + esc(o.kicker == null ? 'Open bay' : o.kicker) + '</span></p>' +
      '<' + h + ' class="card__name">' + esc(o.title || "Don't see it?") + '</' + h + '>' +
      '<p class="card__meta">' + esc(o.sub == null ? "Tell us what you're hunting." : o.sub) + '</p>' +
      '<span class="card__price card__cta">' + esc(o.cta || (hunt ? 'Text us' : 'Request a Vehicle')) + ' ' + icon('arrow') + '</span></a>';
  }

  const SKELETON = '<div class="card card--skeleton" aria-hidden="true"><div class="bay card__bay skeleton"></div>' +
    '<p class="card__status"><span class="skeleton skeleton--line skeleton--short"></span></p>' +
    '<p class="card__name"><span class="skeleton skeleton--line"></span></p>' +
    '<p class="card__meta"><span class="skeleton skeleton--line skeleton--short"></span></p>' +
    '<div class="card__price price-box"><span class="skeleton"></span></div></div>';
  const skeletonHTML = n => new Array((n == null ? 4 : n) + 1).join(SKELETON);

  /* ---------------------------------------- the grid */
  /* Puts cards in rows of `cols` so that the order of the list is the order on screen.
   * shapes: one boolean per car, true = double bay. Returns [{ i, wide } | { tile: true, span, wide }].
   * A double bay that meets a row with one column left would leave a hole there. So the next single-bay car is
   * pulled forward into it, from two places on at most. When neither of the next two is single, the Open bay
   * tile may fill the hole, once per grid. Otherwise the single bay that made the row odd steps back
   * behind the doubles instead, to two places before the next single (which then pairs up with it) or to the
   * end of the list. So no cell is left empty and no car is ever pulled forward more than two places.
   * The tile fills a hole mid-grid only when the grid still ends on a full row, or when keeping it for the end
   * would set a car back more than two places (and further than spending it does).
   * There, if unused, it closes the grid across the columns the last row leaves free (`most` at most), and it is
   * left out when the last row is full. On an empty list it is drawn alone, as a double bay. */
  function pack(shapes, cols, tile, most) {
    const mid = packRows(shapes, cols, tile, true, most || cols);
    if (!mid.used || !mid.x) return mid.out;
    const end = packRows(shapes, cols, tile, false, most || cols).out;
    const back = order => Math.max.apply(null, [0].concat(order.filter(it => !it.tile).map((it, at) => at - it.i)));
    return back(end) <= Math.max(2, back(mid.out)) ? end : mid.out;
  }
  function packRows(shapes, cols, tile, midTile, most) {
    const list = shapes.map((wide, i) => ({ i: i, wide: !!wide && cols > 1 }));
    const single = (from, to) => { for (let j = from; j <= to && j < list.length; j++) if (!list[j].wide) return j; return -1; };
    const out = [];
    let x = 0, row = 0, used = false;      // x: columns taken in the current row, which starts at out[row]
    const put = it => { out.push(it); x = (x + (it.span || (it.wide ? 2 : 1))) % cols; if (!x) row = out.length; };
    for (let k = 0; k < list.length; k++) {
      if (list[k].wide && x === cols - 1) {
        let j = single(k + 1, k + 2), at = out.length - 1;
        while (at >= row && out[at].wide) at--;
        if (j >= 0) put(list.splice(j, 1)[0]);
        else if (tile && midTile && !used) { put({ tile: true, span: 1, wide: false }); used = true; }
        else if (at < row) { x = 0; row = out.length; }      // an odd row with no single in it: only with three columns
        else {
          j = single(k + 3, list.length);
          list.splice(j < 0 ? list.length : j - 2, 0, out.splice(at, 1)[0]);
          x--;
        }
      }
      put(list[k]);
    }
    const end = Math.min(most, used ? 0 : out.length ? (cols - x) % cols : 2);
    if (tile && end) put({ tile: true, span: end, wide: end === 2 });
    return { out: out, used: used, x: x };
  }

  const grids = new Map();   // every mounted grid, so it can be packed again when the column count changes

  /* Fills a .card-grid. o: { tile: true | false | {words for openBayHTML}, tileMax, eager: 4, heading, placard, save, count }. */
  function mountCards(el, cars, o) {
    if (!el) return;
    cars = Array.from(cars || []).filter(Boolean);
    o = o || {};
    const rail = el.classList.contains('card-grid--rail') && !WIDE.matches;    // one swipeable row: list order as it is
    const cols = parseInt(getComputedStyle(el).getPropertyValue('--card-cols'), 10) || 2;
    const order = rail ? cars.map((car, i) => ({ i: i, wide: isWide(car) })) : pack(cars.map(isWide), cols, o.tile !== false, o.tileMax);
    const eager = o.eager == null ? 4 : o.eager;
    let n = 0;
    el.innerHTML = order.map(it => (it.tile
      ? openBayHTML(Object.assign({ heading: o.heading }, typeof o.tile === 'object' ? o.tile : null, { span: it.span }))
      : card(cars[it.i], Object.assign({}, o, { eager: n++ < eager }), it.wide))).join('');
    el.removeAttribute('aria-busy');
    grids.set(el, { cars: cars, o: o, first: el.firstElementChild });
    upgrade(el);
  }
  /* Fills a .card-grid with n skeleton cards while JT.ready is pending. */
  function skeletonCards(el, n) {
    if (!el) return;
    grids.delete(el);
    el.setAttribute('aria-busy', 'true');
    el.innerHTML = skeletonHTML(n);
  }
  /* Two columns become four (or back): pack again, but only grids that still show what was mounted. */
  function repack() {
    grids.forEach((g, el) => {
      if (el.isConnected && g.first && el.firstElementChild === g.first) mountCards(el, g.cars, g.o);
      else grids.delete(el);
    });
  }

  /* ---------------------------------------- dialogs */
  const stack = [];                 // open dialogs, the top one last
  const cameFrom = new WeakMap();   // dialog -> the control that opened it
  let lastHit = null;               // the link or button being clicked right now

  function openDialog(d) {
    if (!d || typeof d.showModal !== 'function') return false;
    if (!d.open) {
      const a = doc.activeElement;
      cameFrom.set(d, lastHit || (a === doc.body ? null : a));
      try { d.showModal(); } catch (e) { return false; }
      stack.push(d);
    }
    root.classList.add('has-modal');
    return true;
  }
  /* What follows a dialog closing, however it closed. closeDialog runs it at once. For Escape it runs a tick
   * after the cancel event and again on the close event, which a browser may hold back while the page is hidden.
   * Running twice changes nothing, and an event that arrives after the dialog has opened again is ignored. */
  function tidy(d) {
    if (!d || !d.hasAttribute || d.open) return;
    const at = stack.indexOf(d), back = cameFrom.get(d), a = doc.activeElement;
    if (at >= 0) stack.splice(at, 1);
    cameFrom.delete(d);
    root.classList.toggle('has-modal', !!$('dialog[open]'));
    if (d.hasAttribute('data-menu')) $$('[data-menu-toggle]').forEach(b => b.setAttribute('aria-expanded', 'false'));
    if (d.hasAttribute('data-lightbox')) lightboxClear();
    /* Focus goes back to the control that opened the dialog. The browser does that itself when the control
     * had focus, but Safari does not focus a button that is tapped: there it is done from here. */
    if (back && back.isConnected && a !== back) back.focus({ preventScroll: true });
  }
  function closeDialog(d) { if (d && d.open && d.close) { d.close(); tidy(d); } }

  /* ---------------------------------------- toast, copy, share */
  let toastTimer = 0;
  function toast(message, ms) {
    const el = $('[data-toast]');
    if (!el) return;
    el.textContent = message;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-on'), ms || 2400);
  }

  /* Promise<boolean>. The Clipboard API where it is allowed, the old selection trick where it is not. */
  function copy(text) {
    text = String(text == null ? '' : text);
    const legacy = () => {
      /* Inside an open dialog the rest of the page is inert, so the helper field has to live in the dialog. */
      const host = stack[stack.length - 1] || doc.body, was = doc.activeElement, ta = doc.createElement('textarea');
      let ok = false;
      if (!host) return ok;
      ta.value = text;
      ta.readOnly = true;
      ta.className = 'visually-hidden';
      host.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      try { ok = doc.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      if (was && was.focus) was.focus({ preventScroll: true });
      return ok;
    };
    if (window.isSecureContext && navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(() => true, legacy);
    }
    return Promise.resolve(legacy());
  }

  /* Promise<boolean>. The phone's share sheet when there is one, otherwise the link is copied and a toast says so. */
  function share(data) {
    data = data || {};
    const url = data.url || location.href;
    const fallback = () => copy(url).then(ok => { toast(ok ? 'Link copied' : "Couldn't copy the link"); return ok; });
    if (!navigator.share) return fallback();
    return Promise.resolve().then(() => navigator.share({ title: data.title, text: data.text, url: url }))
      .then(() => true, e => (e && e.name === 'AbortError' ? false : fallback()));
  }

  /* ---------------------------------------- text links and the text sheet */
  const TEXT = '[data-text],[data-text-car],[data-text-body]';

  /* The message a control sends. data-text-body wins, then the car, then the kind. */
  function bodyOf(el) {
    const typed = el.getAttribute('data-text-body'), slug = el.getAttribute('data-text-car');
    if (typed) return typed;
    if (slug !== null) { const car = JT.bySlug(slug); return car ? JT.msg.car(car) : JT.msg.general(); }
    return el.getAttribute('data-text') === 'hunt' ? JT.msg.hunt(el.getAttribute('data-hunt') || '') : JT.msg.general();
  }
  function setHref(el) {
    if (el.tagName !== 'A') return;
    const href = JT.sms(bodyOf(el));
    if (el.getAttribute('href') !== href) el.setAttribute('href', href);
  }
  /* Makes el text this message (null: back to what its attributes say). sheet: true always opens the sheet. */
  function textLink(el, body, o) {
    if (!el) return;
    if (body == null) el.removeAttribute('data-text-body'); else el.setAttribute('data-text-body', body);
    if (o && o.sheet) el.setAttribute('data-text-sheet', '');
    setHref(el);
  }

  /* Sizes a freshly drawn code to a whole number of screen pixels a module, the most that fit QR_SIDE. Left to
   * stretch to any other size its modules come out uneven, two pixels wide here and three there, which is the
   * hard case for a phone's camera. False when the modules would be too fine to read off a screen at all. */
  const QR_SIDE = 244, QR_MODULE_MIN = 2;
  function fitCode(svg) {
    const units = svg.viewBox.baseVal.width, dpr = window.devicePixelRatio || 1;
    const px = Math.floor(QR_SIDE * dpr / units) / dpr;
    if (px < QR_MODULE_MIN) return false;
    svg.setAttribute('width', units * px);
    svg.setAttribute('height', units * px);
    return true;
  }

  /* Opens the text sheet with this message. Returns false when it cannot (the sms: link is then left to work). */
  function openText(body, from) {
    const d = $('[data-text-dialog]');
    if (!d) return false;
    body = body || JT.msg.general();
    const send = $('[data-text-send]', d), qrBox = $('[data-text-qr]', d), code = $('[data-text-qr-code]', d);
    let qr = false;
    setText($('[data-text-message]', d), body);
    setText($('[data-text-status]', d), '');
    if (send) send.setAttribute('href', JT.sms(body));
    if (qrBox && code) {
      code.innerHTML = '';
      /* A code to scan only helps someone at a computer. A message too long for a code simply goes without. */
      if (atDesk() && JT.qr) {
        try { code.innerHTML = JT.qr.svg(JT.smsQr(body), { label: 'Scan to text us from your phone' }); qr = fitCode(code.firstElementChild); } catch (e) { qr = false; }
        if (!qr) code.innerHTML = '';
      }
      qrBox.hidden = !qr;
    }
    d.classList.toggle('sheet--qr', qr);
    closeDialog(from && from.closest && from.closest('[data-menu]'));
    return openDialog(d);
  }

  function onTextClick(e, el) {
    const body = bodyOf(el);
    setHref(el);
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if ((el.hasAttribute('data-text-sheet') || atDesk()) && openText(body, el)) e.preventDefault();
    else if (el.tagName !== 'A') location.href = JT.sms(body);
  }

  /* [data-copy="message"] copies the [data-text-message] beside it, [data-copy="number"] the phone number.
   * The feedback stays in place (the button, and a live region): a toast would sit behind an open dialog. */
  function onCopy(btn) {
    const scope = btn.closest('dialog') || doc, number = btn.getAttribute('data-copy') === 'number';
    const label = btn.getAttribute('data-label') || btn.textContent;
    btn.setAttribute('data-label', label);
    copy(number ? JT.config.phoneDisplay : ($('[data-text-message]', scope) || btn).textContent).then(ok => {
      btn.textContent = ok ? 'Copied' : 'Copy failed';
      setText($('[data-text-status]', scope), ok ? (number ? 'Number copied' : 'Message copied') : 'Copy failed');
      clearTimeout(btn.jtTimer);
      btn.jtTimer = setTimeout(() => { btn.textContent = label; }, 1600);
    });
  }

  /* ---------------------------------------- phone text bar */
  const YIELD = ['.btn', '.slab', '.card'].map(c => TEXT.split(',').map(a => c + a).join(',')).join(',') + ',[data-textbar-yield]';
  const FIELD = 'textarea,input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit])';
  const onScreen = new Set();          // text buttons the visitor can see right now
  const watched = new WeakSet();
  let barIO = null, barLive = false, typing = false, loaded = false;

  /* The bar steps away while a text button is on screen (never two at once) and while a field has focus. */
  function syncBar() {
    const bar = $('[data-textbar]');
    if (bar) bar.classList.toggle('is-away', !barLive || typing || onScreen.size > 0);
  }
  /* The footer's bottom padding, the toast and the ribbon read the bar's real height, the line above it included. */
  function measureBar() {
    const bar = $('[data-textbar]');
    const shown = bar && !bar.hidden && getComputedStyle(bar).display !== 'none';
    root.style.setProperty('--textbar-h', (shown ? bar.offsetHeight + 1 : 0) + 'px');
  }
  function watchBar() {
    const main = $('main'), found = main ? $$(YIELD, main) : [];
    onScreen.forEach(el => { if (!el.isConnected) onScreen.delete(el); });
    if (!barIO && 'IntersectionObserver' in window) {
      barIO = new IntersectionObserver(entries => {
        entries.forEach(en => {
          if (en.isIntersecting && en.intersectionRatio >= 0.5 && en.target.isConnected) onScreen.add(en.target);
          else onScreen.delete(en.target);
        });
        barLive = true;
        syncBar();
      }, { threshold: 0.5, rootMargin: '-56px 0px 0px 0px' });
    }
    if (barIO) found.forEach(el => { if (!watched.has(el)) { watched.add(el); barIO.observe(el); } });
    /* The bar starts away. With no button to wait for, it comes in once the page's own script has had its turn. */
    if (loaded && (!barIO || !found.length)) barLive = true;
    syncBar();
  }
  /* { label, sub, body } replaces the bar's words and message. null hides the bar on this page. */
  function setTextBar(o) {
    const bar = $('[data-textbar]');
    if (!bar) return;
    bar.hidden = !o;
    if (o) {
      const sub = $('[data-textbar-sub]', bar);
      setText($('[data-textbar-label]', bar), o.label || 'Text us');
      if (sub) { setText(sub, o.sub || ''); sub.hidden = !o.sub; }
      textLink($('[data-textbar-link]', bar), o.body || null);
    }
    measureBar();
  }
  function onFieldFocus() {
    setTimeout(() => {
      const a = doc.activeElement;
      typing = !!(a && a.matches && a.matches(FIELD));
      syncBar();
    }, 0);
  }

  /* ---------------------------------------- lightbox */
  let lb = null;             // { d, track, photos, i, o, slides, pending, timer, moved } while it is open
  let drag = null;           // the finger or mouse that is down on the stage

  /* One photo in its slide, k places from the current one. Its box is known before it loads, so nothing jumps. */
  function lightboxSlide(k) {
    const n = lb.photos.length, p = JT.photo(lb.photos[(lb.i + k + n) % n]);
    const el = doc.createElement('div'), img = doc.createElement('img');
    el.className = 'lightbox__slide';
    img.className = 'lightbox__img';
    img.decoding = 'async';
    img.draggable = false;
    if (p.w && p.h) {
      img.width = p.w;
      img.height = p.h;
      img.classList.add('lightbox__img--sized');
      img.style.setProperty('--ar', (p.w / p.h).toFixed(4));
      img.style.setProperty('--w', p.w + 'px');
      /* The card photo, when the page has already loaded it, shows at once while the full photo arrives. */
      if (p.thumb && $$('img').some(im => im.complete && im.naturalWidth && im.getAttribute('src') === p.thumb)) {
        img.style.backgroundImage = 'url("' + p.thumb + '")';
      }
    }
    img.src = p.src;
    el.appendChild(img);
    return el;
  }
  /* Seats each slide, and keeps the counter, the segments and the words for screen readers in step. */
  function lightboxPlace() {
    const n = lb.photos.length, name = lb.o.name;
    Object.keys(lb.slides).forEach(k => {
      const el = lb.slides[k], now = k === '0';
      el.style.setProperty('--i', k);
      if (now) el.removeAttribute('aria-hidden'); else el.setAttribute('aria-hidden', 'true');
      el.firstChild.alt = now ? (name ? name + ', photo ' : 'Photo ') + (lb.i + 1) + ' of ' + n : '';
    });
    setText($('[data-lightbox-count]', lb.d), (lb.i + 1) + ' / ' + n);
    $$('[data-lightbox-segments] > i', lb.d).forEach((seg, i) => seg.classList.toggle('is-on', i <= lb.i));
  }
  /* Back to rest: at once after a change of photo, eased after a drag that did not go far enough. */
  function lightboxRest(eased) {
    lb.track.classList.toggle('is-sliding', !!eased);
    lb.track.style.transform = '';
    lb.track.style.opacity = '';
  }
  function lightboxFinish() {
    const done = lb && lb.pending;
    if (!done) return;
    clearTimeout(lb.timer);
    lb.pending = null;
    done();
  }
  /* Next (1) or previous (-1) photo. It wraps. The strip slides when motion is welcome; nothing waits on it. */
  function lightboxGo(dir) {
    if (!lb) return;
    lightboxFinish();
    const n = lb.photos.length, s = lb.slides;
    if (n < 2) return lightboxRest(true);
    const done = () => {
      lb.i = (lb.i + dir + n) % n;
      s[-dir].remove();
      s[-dir] = s[0];
      s[0] = s[dir];
      s[dir] = lb.track.appendChild(lightboxSlide(dir));
      lightboxPlace();
      lightboxRest(false);
      if (lb.o.onChange) safely(() => lb.o.onChange(lb.i));
    };
    if (CALM.matches) return done();
    lb.pending = done;
    lb.timer = setTimeout(lightboxFinish, 340);
    lb.track.classList.add('is-sliding');
    lb.track.style.transform = 'translate3d(calc(' + (-dir) + ' * (100% + var(--s-5))),0,0)';
  }
  function lightboxClear() {
    const was = lb;
    lb = drag = null;
    if (!was) return;
    clearTimeout(was.timer);
    was.track.remove();
    if (was.o.onClose) safely(() => was.o.onClose(was.i));
  }
  /* photos: filenames. o: { name, onChange(index), onClose(index) }. Returns false when it could not open. */
  function lightbox(photos, start, o) {
    const d = $('[data-lightbox]'), stage = d && $('[data-lightbox-stage]', d);
    photos = (photos || []).filter(Boolean);
    if (!stage || !photos.length) return false;
    lightboxClear();
    const n = photos.length, segs = $('[data-lightbox-segments]', d);
    lb = { d: d, photos: photos, o: o || {}, i: Math.min(Math.max(parseInt(start, 10) || 0, 0), n - 1), slides: {}, track: doc.createElement('div') };
    lb.track.className = 'lightbox__track';
    (n > 1 ? [-1, 0, 1] : [0]).forEach(k => { lb.slides[k] = lb.track.appendChild(lightboxSlide(k)); });
    stage.textContent = '';
    stage.appendChild(lb.track);
    if (segs) { segs.innerHTML = new Array(n + 1).join('<i></i>'); segs.hidden = n < 2; }
    $$('[data-lightbox-prev],[data-lightbox-next]', d).forEach(b => { b.hidden = n < 2; });
    d.setAttribute('aria-label', lb.o.name ? lb.o.name + ' photos' : 'Photos');
    lightboxPlace();
    if (openDialog(d)) return true;
    lightboxClear();
    return false;
  }

  /* The strip follows the finger. Sideways past 40px changes the photo, a pull down closes, anything less springs back. */
  function wireLightbox() {
    const d = $('[data-lightbox]'), stage = d && $('[data-lightbox-stage]', d), vv = window.visualViewport;
    if (!stage) return;
    const zoomed = () => !!vv && vv.scale > 1.01;
    stage.addEventListener('pointerdown', e => {
      drag = null;
      if (!lb || !e.isPrimary || e.button > 0 || zoomed()) return;
      lightboxFinish();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, axis: '' };
    });
    stage.addEventListener('pointermove', e => {
      if (!lb || !drag || e.pointerId !== drag.id) return;
      drag.dx = e.clientX - drag.x;
      drag.dy = e.clientY - drag.y;
      if (!drag.axis) {
        if (Math.abs(drag.dx) < 8 && Math.abs(drag.dy) < 8) return;
        drag.axis = Math.abs(drag.dx) >= Math.abs(drag.dy) ? 'x' : drag.dy > 0 ? 'y' : 'none';
        lb.track.classList.remove('is-sliding');
        try { stage.setPointerCapture(e.pointerId); } catch (err) { /* the pointer is already gone */ }
      }
      if (drag.axis === 'x') lb.track.style.transform = 'translate3d(' + (lb.photos.length > 1 ? drag.dx : drag.dx / 3) + 'px,0,0)';
      if (drag.axis === 'y') {
        const y = Math.max(0, drag.dy);
        lb.track.style.transform = 'translate3d(0,' + y + 'px,0)';
        lb.track.style.opacity = Math.max(0.3, 1 - y / 400);
      }
    });
    const end = e => {
      const g = drag;
      if (!lb || !g || e.pointerId !== g.id) return;
      drag = null;
      lb.moved = !!g.axis;
      if (!g.axis) return;
      if (e.type === 'pointerup' && g.axis === 'x' && Math.abs(g.dx) > 40) lightboxGo(g.dx < 0 ? 1 : -1);
      else if (e.type === 'pointerup' && g.axis === 'y' && g.dy > 90) closeDialog(d);
      else lightboxRest(true);
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    /* With a mouse, a click on the dark around the photo closes. */
    stage.addEventListener('click', e => { if (lb && FINE.matches && !lb.moved && e.target.tagName !== 'IMG') closeDialog(d); });
    stage.addEventListener('transitionend', e => { if (lb && e.target === lb.track) lightboxFinish(); });
    d.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') lightboxGo(1);
      if (e.key === 'ArrowLeft') lightboxGo(-1);
    });
    /* Zoomed in, the browser pans the photo; at rest the gestures are ours. */
    if (vv) vv.addEventListener('resize', () => { stage.style.touchAction = zoomed() ? 'auto' : ''; });
  }

  /* ---------------------------------------- garage */
  let ready = false;         // true once JT.ready has resolved

  function garageRow(car) {
    const p = JT.photo((car.photos || [])[0]), url = esc(JT.carUrl(car)), name = esc(car.car), t = tone(car);
    return '<li class="garage-item">' +
      '<a class="garage-item__thumb" href="' + url + '" tabindex="-1" aria-hidden="true">' +
      (p.src ? '<img src="' + esc(p.thumb || p.src) + '"' + (p.thumb ? ' width="' + p.tw + '" height="' + p.th + '"' : '') + ' alt="" loading="lazy" decoding="async">' : '') + '</a>' +
      '<div><a class="garage-item__name" href="' + url + '">' + name + '</a>' +
      '<p class="garage-item__price">' + esc((t === 'available' ? '' : JT.statusLabel(car) + ' · ') + priceLine(car)) + '</p></div>' +
      '<button class="garage-item__remove" type="button" data-garage-remove="' + esc(car.slug) + '" aria-label="Remove ' + name + '">Remove</button></li>';
  }
  function renderGarage() {
    const d = $('[data-garage]');
    if (!d) return;
    const cars = JT.garage.cars(), list = $('[data-garage-list]', d), empty = $('[data-garage-empty]', d), foot = $('[data-garage-foot]', d);
    const waiting = !ready && !cars.length && JT.garage.slugs().length > 0;   // saved cars the list has not told us about yet
    if (list) { list.innerHTML = cars.map(garageRow).join(''); list.hidden = !cars.length; }
    if (empty) empty.hidden = cars.length > 0 || waiting;
    if (foot) foot.hidden = !cars.length;
    textLink($('[data-garage-text]', d), cars.length ? JT.msg.garage(cars) : null);
  }
  /* Every save button for a car reads the same, wherever it is on the page. */
  function syncSaves(scope) {
    const saved = JT.garage.slugs();
    $$('[data-garage-toggle]', scope).forEach(b => {
      const on = String(saved.indexOf(b.getAttribute('data-garage-toggle')) !== -1), words = $('[data-garage-label]', b);
      if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on);
      if (words) setText(words, on === 'true' ? 'Saved' : 'Save to garage');
    });
  }
  function syncGarage() {
    const n = ready ? JT.garage.cars().length : JT.garage.slugs().length;
    syncSaves(doc);
    $$('[data-garage-open]').forEach(b => { b.setAttribute('data-count', n); b.setAttribute('aria-label', 'Garage, ' + n + ' saved'); });
    $$('[data-garage-count]').forEach(el => setText(el, n));
    renderGarage();
  }
  /* Saved cars that left the board drop out quietly, once a list worth trusting has arrived
   * (the built-in list is only what shows when the sheet cannot be reached). */
  function pruneGarage() {
    if (JT.source() === 'baked') return;
    JT.garage.slugs().forEach(slug => { if (!JT.bySlug(slug)) JT.garage.remove(slug); });
  }
  function onSave(slug) {
    toast(JT.garage.toggle(slug) ? 'Saved to your garage' : 'Removed from your garage');
  }
  /* The row leaving the list is the feedback. Focus moves to the next row, so a keyboard keeps its place. */
  function onRemove(btn) {
    const d = btn.closest('dialog') || doc, at = $$('[data-garage-remove]', d).indexOf(btn);
    JT.garage.remove(btn.getAttribute('data-garage-remove'));
    const left = $$('[data-garage-remove]', d), next = left[at] || left[at - 1] || $('[data-close]', d);
    if (next) next.focus();
  }
  function openGarage() {
    renderGarage();
    return openDialog($('[data-garage]'));
  }

  /* ---------------------------------------- nav, reveal, photos, ribbon */
  /* Marks the nav links for the section the visitor is in. A car page counts as Inventory. */
  function markNav() {
    let path = location.pathname.replace(/index\.html$/, '');
    if (path.indexOf('/cars/') === 0) path = '/inventory/';
    $$('[data-nav]').forEach(a => {
      const to = a.getAttribute('data-nav');
      if (to === '/' ? path === '/' : path.indexOf(to) === 0) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  /* Blocks marked .reveal or data-reveal fade up once as they scroll in. Only a block that starts below the
   * fold is ever hidden, only when motion is welcome, and only by this script: without it everything shows. */
  const revealed = new WeakSet();
  let revealIO = null;
  function reveal(scope) {
    if (!('IntersectionObserver' in window) || CALM.matches) return;
    within(scope && scope.querySelectorAll ? scope : doc, '.reveal,[data-reveal]').forEach(el => {
      if (revealed.has(el)) return;
      revealed.add(el);
      const r = el.getBoundingClientRect();
      if (!(r.width || r.height) || r.top < window.innerHeight) return;
      if (!revealIO) {
        revealIO = new IntersectionObserver(entries => entries.forEach(en => {
          if (!en.isIntersecting) return;
          en.target.classList.remove('is-waiting');
          revealIO.unobserve(en.target);
        }), { rootMargin: '0px 0px -40px 0px' });
      }
      el.classList.add('reveal', 'is-waiting');
      revealIO.observe(el);
    });
  }

  /* The tapped card's photo is the one that grows into the car page's photo (where the browser can do that). */
  function markPhoto(link) {
    const cardEl = link.closest('.card'), plate = cardEl && $('.bay__plate', cardEl);
    $$('.vt-photo').forEach(el => { if (el !== plate) el.classList.remove('vt-photo'); });
    if (plate) plate.classList.add('vt-photo');
  }

  /* A photo that fails to load gives way to the no-photo state; a failed reflection or garage thumb just goes. */
  function onImageError(e) {
    const img = e.target;
    if (!img || img.tagName !== 'IMG') return;
    const plate = img.classList.contains('bay__img') && img.closest('.bay__plate'), bay = plate && plate.closest('.bay');
    if (bay) bay.classList.remove('bay--unsized');
    if (plate) plate.outerHTML = BLANK;
    else if (img.classList.contains('floor__mirror') || img.closest('.garage-item__thumb')) img.remove();
  }

  /* Promise<boolean>: is the bottom fifth of this photo dark? Decides whether a stage photo gets its reflection. */
  function isDarkPhoto(img) {
    return new Promise(resolve => {
      const read = () => {
        try {
          const c = doc.createElement('canvas'), g = c.getContext('2d'), w = img.naturalWidth, h = img.naturalHeight;
          c.width = 16;
          c.height = 8;
          g.drawImage(img, 0, h * 0.8, w, h * 0.2, 0, 0, 16, 8);
          const px = g.getImageData(0, 0, 16, 8).data;
          let sum = 0;
          for (let i = 0; i < px.length; i += 4) sum += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
          resolve(sum / (px.length / 4) / 255 < 0.2);
        } catch (e) { resolve(false); }
      };
      if (!img || !img.addEventListener) resolve(false);
      else if (img.complete) { if (img.naturalWidth) read(); else resolve(false); }
      else {
        img.addEventListener('load', read, { once: true });
        img.addEventListener('error', () => resolve(false), { once: true });
      }
    });
  }

  /* Local preview only: which sample data is showing, with links to switch. Never drawn on the live site. */
  const MODES = [['demo', 'Sample cars'], ['bare', 'No photos'], ['empty', 'Empty'], ['baked', 'New cars'], ['live', 'Live sheet']];
  function ribbon() {
    if (!JT.isLocal || !doc.body) return;
    let el = $('[data-preview-ribbon]');
    if (!el) {
      el = doc.createElement('details');
      el.className = 'preview-ribbon';
      el.setAttribute('data-preview-ribbon', '');
      try { el.open = localStorage.getItem('jt.ribbon') === 'open'; } catch (e) { el.open = false; }
      el.addEventListener('toggle', () => { try { localStorage.setItem('jt.ribbon', el.open ? 'open' : 'closed'); } catch (e) { /* storage is off */ } });
      doc.body.appendChild(el);
      root.classList.add('has-ribbon');
    }
    const now = MODES.filter(m => m[0] === JT.preview)[0];
    const link = mode => { const u = new URL(location.href); u.searchParams.set('preview', mode); return u.pathname + u.search + u.hash; };
    el.innerHTML = '<summary>Preview · <b>' + esc(now ? now[1] : JT.preview) + '</b>' + (JT.previewNote ? ' <span>' + esc(JT.previewNote) + '</span>' : '') + '</summary>' +
      '<nav aria-label="Preview data">' + MODES.map(m => '<a href="' + esc(link(m[0])) + '"' + (m === now ? ' aria-current="true"' : '') + '>' + m[1] + '</a>').join('') + '</nav>';
  }

  /* ---------------------------------------- the clips (watch.js and watch.css) */
  /* Loaded only when a page has a clip to show. tools/build.js stamps both addresses with ?v=. Promise<JT.watch | null>. */
  const WATCH_FILES = ['/assets/css/watch.css?v=b4777599', '/assets/js/watch.js?v=29c502ff'];
  let watchLoad = null;
  function loadWatch() {
    if (!watchLoad) {
      watchLoad = Promise.all([JT.loadStyle(WATCH_FILES[0]), JT.loadScript(WATCH_FILES[1])])
        .then(ok => (ok[0] && ok[1] && JT.watch) || null);
      watchLoad.then(w => { if (!w) watchLoad = null; });
    }
    return watchLoad;
  }

  /* ---------------------------------------- wiring */
  /* Wires the hooks found under scope. It runs when the page loads, whenever HTML is added and when the list
   * of cars arrives; calling it yourself is only needed to have the hooks ready in the same tick. Safe to repeat. */
  function upgrade(scope) {
    scope = scope && scope.querySelectorAll ? scope : doc;
    within(scope, TEXT).forEach(setHref);
    syncSaves(scope);
    reveal(scope);
    watchBar();
  }

  function onClick(e) {
    const t = e.target;
    let el;
    if (!t || !t.closest) return;
    if ((el = t.closest('[data-close]'))) return closeDialog(el.closest('dialog'));
    if ((el = t.closest('[data-menu-toggle]'))) { if (openDialog($('[data-menu]'))) el.setAttribute('aria-expanded', 'true'); return; }
    if (t.closest('[data-garage-open]')) return openGarage();
    if ((el = t.closest('[data-garage-toggle]'))) { e.preventDefault(); return onSave(el.getAttribute('data-garage-toggle')); }
    if ((el = t.closest('[data-garage-remove]'))) return onRemove(el);
    if ((el = t.closest('[data-copy]'))) return onCopy(el);
    if ((el = t.closest('[data-lightbox-prev],[data-lightbox-next]'))) return lightboxGo(el.hasAttribute('data-lightbox-next') ? 1 : -1);
    if ((el = t.closest(TEXT))) return onTextClick(e, el);
    if ((el = t.closest('.card__link'))) markPhoto(el);
    /* Following a link out of the menu or a drawer closes it, so Back never returns to an open overlay. */
    el = t.closest('a[href]');
    const d = el && el.closest('dialog');
    if (d && /^(https?:|\/)/.test(el.getAttribute('href'))) setTimeout(() => closeDialog(d), 0);
  }
  /* Before any other click listener: which control this click is on, for as long as the click lasts. */
  function onPress(e) {
    lastHit = e.target.closest ? e.target.closest('a,button') : null;
    setTimeout(() => { lastHit = null; }, 0);
  }
  function onPointerDown(e) {
    const t = e.target, hit = t && t.closest && t.closest('a,button');
    if (!hit) return;
    if (hit.matches(TEXT)) setHref(hit);              // fresh before a long-press menu reads it
    if (hit.matches('.card__link')) markPhoto(hit);
  }
  /* A click on the dimmed page beside the sheet or the drawer closes it. A drag that ends there does not. */
  function wireBackdrops() {
    $$('[data-text-dialog],[data-garage]').forEach(d => {
      let down = false;
      d.addEventListener('pointerdown', e => { down = e.target === d; });
      d.addEventListener('click', e => { if (down && e.target === d) closeDialog(d); });
    });
  }
  function onWidth() {
    if (WIDE.matches) closeDialog($('[data-menu]'));
    repack();
    measureBar();
  }
  function onList() {
    pruneGarage();
    upgrade(doc);
    syncGarage();
    ribbon();
  }
  /* Every deferred script has run by now, the page's own included. */
  function onLoaded() {
    loaded = true;
    safely(() => upgrade(doc));
  }

  /* The web fonts' stylesheet is only preloaded in the head and is applied here. A font host that is slow to
   * answer then holds up nothing: the page paints and works in the fallback faces until the fonts land. */
  function applyFonts() {
    const hint = $('link[rel="preload"][data-fonts]');
    if (!hint) return;
    const sheet = doc.createElement('link');
    sheet.rel = 'stylesheet';
    sheet.href = hint.href;
    doc.head.appendChild(sheet);
  }

  function boot() {
    safely(applyFonts);
    /* Instagram's and Facebook's own browsers on iPhone draw a toolbar over the bottom of the page. */
    if (/iP(hone|ad|od)/.test(UA) && /Instagram|FBAN|FBAV/.test(UA)) root.style.setProperty('--textbar-lift', '50px');
    doc.addEventListener('click', onPress, true);
    doc.addEventListener('click', onClick);
    doc.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
    /* iPhone Safari only shows a button's pressed (:active) style when something on the page listens for touchstart. */
    doc.addEventListener('touchstart', () => {}, { passive: true });
    doc.addEventListener('close', e => tidy(e.target), true);
    doc.addEventListener('cancel', e => setTimeout(() => tidy(e.target), 0), true);
    doc.addEventListener('error', onImageError, true);
    doc.addEventListener('focusin', onFieldFocus);
    doc.addEventListener('focusout', onFieldFocus);
    doc.addEventListener('DOMContentLoaded', onLoaded);
    window.addEventListener('load', onLoaded);
    window.addEventListener('pageshow', e => { if (e.persisted) safely(syncGarage); });
    /* A page-to-page transition the browser decides to skip (a hidden tab, a quick second tap) rejects its own
     * promises. Nothing here waits on them, so the rejection is answered and the console stays clean. */
    ['pageswap', 'pagereveal'].forEach(type => window.addEventListener(type, e => {
      const vt = e.viewTransition;
      if (vt) [vt.ready, vt.finished, vt.updateCallbackDone].forEach(p => { if (p && p.catch) p.catch(() => {}); });
    }));
    window.addEventListener('resize', measureBar);
    watch(WIDE, () => safely(onWidth));
    [markNav, wireBackdrops, wireLightbox, ribbon, () => upgrade(doc), syncGarage, measureBar].forEach(safely);
    safely(() => {
      const bar = $('[data-textbar]');
      if (bar && 'ResizeObserver' in window) new ResizeObserver(measureBar).observe(bar);
      /* HTML a page adds later gets its hooks wired without the page having to ask. */
      if ('MutationObserver' in window && doc.body) {
        let timer = 0;
        new MutationObserver(() => {
          clearTimeout(timer);
          timer = setTimeout(() => safely(() => upgrade(doc)), 0);
        }).observe(doc.body, { childList: true, subtree: true });
      }
    });
    safely(() => {
      JT.garage.onChange(() => safely(syncGarage));
      JT.onChange(() => safely(onList));
      JT.ready.then(() => { ready = true; safely(onList); });
    });
  }

  JT.ui = {
    icon: icon, badgeHTML: badgeHTML, priceHTML: priceHTML, priceLine: priceLine, bayHTML: bayHTML, carCta: carCta,
    openBayHTML: openBayHTML, skeletonCards: skeletonCards, mountCards: mountCards,
    upgrade: upgrade, textLink: textLink, openText: openText, setTextBar: setTextBar,
    lightbox: lightbox, openGarage: openGarage, openDialog: openDialog, closeDialog: closeDialog, loadWatch: loadWatch,
    toast: toast, copy: copy, share: share, reveal: reveal, isDarkPhoto: isDarkPhoto,
    _: { pack: pack }      // the packing rule on its own, for the style guide's proof
  };

  /* As a deferred script this runs before the page's own script; loaded any other way, the page is already there. */
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', () => { boot(); onLoaded(); });
  else { boot(); if (doc.readyState === 'complete') onLoaded(); }
})();
