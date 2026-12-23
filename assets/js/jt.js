/* JT Exotics — core data layer.
 *
 * What lives here: config, the inventory (Google Sheet + baked list), the rules that turn a sheet row
 * into a car, tabs / filters / sort, the pre-typed text messages, and the garage (shortlist) store.
 * What does not: rendering. Pages and ui.js draw things; this file only knows data.
 *
 * Loaded in the browser as window.JT. The pure functions are also exported for Node (tools/test.js,
 * tools/build.js), so nothing at the top level may touch window/document without checking first.
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JT = api;
})(typeof window !== 'undefined' ? window : globalThis, function (win) {
  'use strict';

  var hasDOM = typeof document !== 'undefined' && typeof location !== 'undefined';

  /* ------------------------------------------------------------------ config */
  var SHEET_ID = '1JdXCV43l9LTBkZpHnSqv3rE7XFT3qaYMopGLRacW9e8';
  var config = {
    phoneE164: '+18329956761',
    phoneDisplay: '832-995-6761',
    igHandle: 'exoticsbyjt',
    igUrl: 'https://instagram.com/exoticsbyjt',
    igDmUrl: 'https://ig.me/m/exoticsbyjt',
    siteUrl: 'https://jtexotics.co',
    sheetId: SHEET_ID,
    /* Tried in order. A response only counts when its first row has a "Car" column.
     * export = the cells exactly as typed (the truth). gviz = the old site's endpoint, kept as the fallback:
     * it guesses a type per column and silently blanks cells that do not fit, so it is second choice. */
    sheetUrls: [
      'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/export?format=csv',
      'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/gviz/tq?tqx=out:csv&headers=1'
    ],
    readyTimeoutMs: 2500,        // how long pages wait for the sheet before showing the baked list
    readyTimeoutEmptyMs: 7000,   // ...and how long when the baked list is empty (nothing else to show)
    cacheFreshMs: 5 * 60 * 1000, // a session cache younger than this is trusted for first paint
    cacheRevalidateMs: 45 * 1000 // ...and re-checked in the background once it is older than this
  };

  var STATUS_LABEL = { 'AVAILABLE': 'Available', 'PENDING': 'Deposit Pending', 'SOLD': 'Sold', 'COMING SOON': 'Coming Soon' };
  var TABS = [
    { id: 'all', label: 'All' },
    { id: 'both', label: 'Lease & Buy' },
    { id: 'lease', label: 'Lease' },
    { id: 'sale', label: 'For Sale Only' },
    { id: 'soon', label: 'Coming Soon' },
    { id: 'sold', label: 'Sold' }
  ];
  var SORTS = [
    { id: 'default', label: 'Lowest down' },
    { id: 'down-desc', label: 'Highest down' },
    { id: 'monthly-asc', label: 'Lowest monthly' },
    { id: 'newest', label: 'Just added' }
  ];

  /* ------------------------------------------------------------- pure helpers */
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* "24995", "$24,995", "24,995.00", "25k", 24995 -> 24995. Blank, zero or no number -> null. */
  function parseMoney(v) {
    if (v === null || v === undefined) return null;
    var s = String(v).replace(/[$,\s]/g, '');
    var m = s.match(/^(\d+(?:\.\d+)?)(k)?/i);
    if (!m) return null;
    var n = parseFloat(m[1]);
    if (m[2]) n *= 1000;
    n = Math.round(n);
    return n > 0 ? n : null;
  }

  /* What a price cell shows: "$12,345", the text as typed when it is words ("Call"), or "Ask" when blank. */
  function money(v) {
    var n = parseMoney(v);
    if (n !== null) return '$' + n.toLocaleString('en-US');
    var s = String(v === null || v === undefined ? '' : v).trim();
    return /[a-z]/i.test(s) ? s : 'Ask';
  }

  function slugify(s) {
    var out = String(s === null || s === undefined ? '' : s).toLowerCase();
    if (out.normalize) out = out.normalize('NFKD').replace(/[̀-ͯ]/g, '');
    out = out.replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return out || 'car';
  }

  /* "urusw-1.jpg" -> "urusw"; used to tell two cars with the same name apart. */
  function photoStem(file) {
    return slugify(String(file || '').replace(/\.[a-z0-9]+$/i, '').replace(/[-_ ]\d+$/, ''));
  }

  function nameKey(s) { return String(s || '').trim().toLowerCase(); }

  /* RFC-4180-ish CSV: quoted fields, doubled quotes, commas and newlines inside quotes, CRLF. Blank rows dropped. */
  function parseCSV(text) {
    text = String(text === null || text === undefined ? '' : text).replace(/^﻿/, '');
    var rows = [], row = [], field = '', inQ = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (inQ) {
        if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
        else field += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') { row.push(field); field = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.some(function (f) { return f.trim() !== ''; })) rows.push(row);
        row = [];
      } else field += ch;
    }
    row.push(field);
    if (row.some(function (f) { return f.trim() !== ''; })) rows.push(row);
    return rows;
  }

  /* Sheet CSV -> raw rows. Returns null when the response is not our sheet (no "Car" header),
   * and [] when the sheet is valid but has no cars: the sheet is the truth, an empty sheet means an empty lot. */
  function parseSheet(text) {
    var rows = parseCSV(text);
    if (!rows.length) return null;
    var head = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
    var col = function (n) { return head.indexOf(n); };
    var iC = col('car');
    if (iC < 0) return null;
    var iS = col('status'), iD = col('down'), iM = col('monthly'), iT = col('term'), iMi = col('miles'),
        iCi = col('city'), iP = col('photos'), iN = col('notes'), iSale = col('sale');
    var get = function (r, i) { return i >= 0 && r[i] !== undefined && r[i] !== null ? String(r[i]).trim() : ''; };
    var out = [];
    rows.slice(1).forEach(function (r, idx) {
      var car = get(r, iC);
      if (!car) return;
      var term = get(r, iT);
      out.push({
        status: (get(r, iS) || 'AVAILABLE').toUpperCase(),
        car: car,
        down: get(r, iD),
        monthly: get(r, iM),
        term: term || 'Flexible — ask',
        miles: get(r, iMi),
        city: get(r, iCi),
        photoCell: get(r, iP),
        note: get(r, iN),
        sale: /^for sale/i.test(term),
        salePrice: get(r, iSale),
        order: idx
      });
    });
    return out;
  }

  /* Baked entries (assets/js/inventory-data.js, or the local demo list) -> the same raw-row shape. */
  function fromBaked(baked) {
    var out = [];
    (baked || []).forEach(function (b, idx) {
      if (!b || !String(b.car || '').trim()) return;
      var term = String(b.term === null || b.term === undefined ? '' : b.term).trim();
      var str = function (v) { return v === null || v === undefined ? '' : String(v).trim(); };
      out.push({
        status: (str(b.status) || 'AVAILABLE').toUpperCase(),
        car: str(b.car),
        down: str(b.down),
        monthly: str(b.monthly),
        term: term || 'Flexible — ask',
        miles: str(b.miles),
        city: str(b.city),
        photoCell: '',
        photos: Array.isArray(b.photos) ? b.photos.slice() : [],
        photosFromCell: false,
        note: str(b.note),
        sale: !!b.sale || /^for sale/i.test(term),
        salePrice: str(b.salePrice),
        order: idx,
        slug: str(b.slug),
        focus: str(b.focus),
        featured: !!b.featured,
        video: str(b.video),
        silent: b.silent === true
      });
    });
    return out;
  }

  /* Give sheet rows their photos (and the baked-only extras) from the baked list, matched by car name.
   * A row with its own Photos cell keeps those photos. Rows that share a name take the baked entries
   * of that name in order, skipping any entry a Photos cell already points at. When a name has fewer
   * photo sets than rows, the rows that are not sold are served first: a car on the floor must never
   * lose its photos to a sold row that happens to sit above it in the sheet.
   * knows(file), when given, says whether a photo named in a Photos cell is really on the site. A name it
   * does not know is dropped (the row does not fall back to the baked photos: its cell asked for a set of
   * its own), so a stale cell shows "Photos coming" instead of a broken image, and a sold row left with
   * nothing disappears like any other sold car without photos. */
  function mergeBaked(rows, baked, knows) {
    var byName = {};
    (baked || []).forEach(function (b) {
      if (!b || !b.car) return;
      var k = nameKey(b.car);
      (byName[k] = byName[k] || []).push({ b: b, used: false });
    });
    rows = rows || [];
    var cells = rows.map(function (r) {
      return r.photoCell ? String(r.photoCell).split(',').map(function (s) { return s.trim(); }).filter(Boolean) : [];
    });
    var match = [], shared = [];
    rows.forEach(function (r, i) {                       // pass 1: rows that name their own photos
      if (!cells[i].length) return;
      var list = byName[nameKey(r.car)] || [];
      for (var j = 0; j < list.length; j++) {
        var ph = list[j].b.photos;
        if (!list[j].used && Array.isArray(ph) && ph[0] === cells[i][0]) { list[j].used = true; match[i] = list[j].b; break; }
      }
    });
    var sold = function (i) { return String(rows[i].status || '').toUpperCase() === 'SOLD'; };
    var groups = {};                                     // pass 2: everyone else, name by name
    rows.forEach(function (r, i) {
      if (cells[i].length) return;
      var k = nameKey(r.car);
      if (byName[k]) (groups[k] = groups[k] || []).push(i);
    });
    Object.keys(groups).forEach(function (k) {
      var free = byName[k].filter(function (e) { return !e.used; });
      var idx = groups[k];                               // sheet order
      if (free.length < idx.length) {                    // not enough sets to go round: unsold rows first
        idx = idx.filter(function (i) { return !sold(i); }).concat(idx.filter(sold));
      }
      idx.forEach(function (i) {
        var e = free.shift();
        if (e) { e.used = true; match[i] = e.b; }
        else if (!sold(i)) { match[i] = byName[k][0].b; shared[i] = true; }   // more unsold rows than sets: share the first set's photos, not its clip
      });
    });
    return rows.map(function (r, i) {
      var b = match[i] || null;
      var copy = {};
      for (var key in r) if (Object.prototype.hasOwnProperty.call(r, key)) copy[key] = r[key];
      copy.photos = cells[i].length ? (typeof knows === 'function' ? cells[i].filter(function (f) { return knows(f); }) : cells[i])
        : (b && Array.isArray(b.photos) ? b.photos.slice() : []);
      copy.photosFromCell = cells[i].length > 0;
      copy.slug = (b && b.slug) ? String(b.slug) : '';
      copy.focus = (b && b.focus) ? String(b.focus) : '';
      copy.featured = !!(b && b.featured);
      copy.video = (b && b.video && !shared[i]) ? String(b.video).trim() : '';
      copy.silent = !!copy.video && b.silent === true;   // the clip's own flag travels with it, and only with it
      return copy;
    });
  }

  function kindOf(c) {
    if (c.status === 'SOLD') return 'sold';
    if (c.status === 'COMING SOON' || (c.downNum === null && c.moNum === null)) return 'soon';
    if (c.sale) return 'sale';
    if (c.saleNum !== null) return 'both';
    return 'lease';
  }

  /* Unique, stable slugs. Explicit baked slugs are reserved first. Same-name cars are told apart by their
   * photo set when it came from the sheet's Photos cell, otherwise by position (-2, -3). */
  function assignSlugs(cars) {
    var used = {};
    var claim = function (s) {
      var out = s, n = 2;
      while (used[out]) out = s + '-' + (n++);
      used[out] = true;
      return out;
    };
    var groups = {};
    cars.forEach(function (c) {
      if (c.slug) { c.slug = claim(slugify(c.slug)); c._slugSet = true; }
      else { var b = slugify(c.car); (groups[b] = groups[b] || []).push(c); }
    });
    cars.forEach(function (c) {
      if (c._slugSet) { delete c._slugSet; return; }
      var base = slugify(c.car);
      var clash = groups[base].length > 1 || used[base];
      if (clash && c.photosFromCell && c.photos && c.photos[0]) {
        var stem = photoStem(c.photos[0]);
        c.slug = claim(stem && base.indexOf(stem) === -1 ? base + '-' + stem : base);
      } else c.slug = claim(base);
    });
    return cars;
  }

  /* Raw rows (already carrying photos) -> finished cars with the derived fields every page relies on.
   * A sold car with no photos is left out altogether: a "Sold" badge on an empty frame tells a visitor
   * nothing, and it means rows parked as SOLD in the sheet (an old board, a car whose photos were
   * cleared out) drop off the site on their own and never count as sales. */
  function finalize(list) {
    var cars = (list || []).map(function (r, i) {
      var c = {
        status: String(r.status || 'AVAILABLE').toUpperCase(),
        car: String(r.car || '').trim(),
        down: r.down === null || r.down === undefined ? '' : String(r.down),
        monthly: r.monthly === null || r.monthly === undefined ? '' : String(r.monthly),
        term: r.term || 'Flexible — ask',
        miles: r.miles || '',
        city: r.city || '',
        photos: Array.isArray(r.photos) ? r.photos.filter(Boolean) : [],
        photosFromCell: !!r.photosFromCell,
        note: r.note || '',
        sale: !!r.sale,
        salePrice: r.salePrice === null || r.salePrice === undefined ? '' : String(r.salePrice),
        order: typeof r.order === 'number' ? r.order : i,
        slug: r.slug || '',
        focus: r.focus || '',
        featured: !!r.featured,
        video: r.video ? String(r.video).trim() : '',
        silent: r.silent === true && !!String(r.video || '').trim()   // a clip with no sound track (only with a clip)
      };
      c.downNum = parseMoney(c.down);
      c.moNum = parseMoney(c.monthly);
      c.saleNum = parseMoney(c.salePrice);
      c.kind = kindOf(c);
      return c;
    }).filter(function (c) { return c.car && !(c.status === 'SOLD' && !c.photos.length); });
    return assignSlugs(cars);
  }

  /* A status Jude invents in the sheet ("ON HOLD") is shown as he typed it, in title case. */
  function statusLabel(c) {
    var s = String((c && c.status) || 'AVAILABLE');
    return STATUS_LABEL[s] || s.toLowerCase().replace(/(^|[\s-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
  }
  /* For styling: 'available' | 'pending' | 'soon' | 'sold' | 'other'. */
  function statusTone(c) {
    var s = c && c.status;
    return s === 'AVAILABLE' ? 'available' : s === 'PENDING' ? 'pending' : s === 'COMING SOON' ? 'soon' : s === 'SOLD' ? 'sold' : 'other';
  }
  function statusRank(c) { return c.status === 'AVAILABLE' ? 0 : c.status === 'COMING SOON' ? 1 : c.status === 'SOLD' ? 4 : 2; }

  function counts(cars) {
    var n = { all: 0, both: 0, lease: 0, sale: 0, soon: 0, sold: 0 };
    (cars || []).forEach(function (c) {
      n[c.kind] = (n[c.kind] || 0) + 1;
      if (c.kind !== 'sold' && c.kind !== 'soon') n.all++;
    });
    return n;
  }

  function inTab(c, tab) { return !tab || tab === 'all' ? (c.kind !== 'sold' && c.kind !== 'soon') : c.kind === tab; }
  function slidersApply(tab) { return !tab || tab === 'all' || tab === 'both' || tab === 'lease'; }
  /* Sliders are lease filters: sale-only and sold cars ignore them, cars with no numbers always show. */
  function inRange(c, maxDown, maxMonthly) {
    if (c.kind === 'sale' || c.kind === 'sold') return true;
    if (c.downNum === null && c.moNum === null) return true;
    if (typeof maxDown === 'number' && isFinite(maxDown) && c.downNum !== null && c.downNum > maxDown) return false;
    if (typeof maxMonthly === 'number' && isFinite(maxMonthly) && c.moNum !== null && c.moNum > maxMonthly) return false;
    return true;
  }
  function matches(c, q) {
    var words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    var hay = (c.car + ' ' + c.city).toLowerCase();
    return words.every(function (w) { return hay.indexOf(w) !== -1; });
  }
  /* opts: { tab, maxDown, maxMonthly, q }. A missing / non-finite max means no cap. */
  function filter(cars, opts) {
    opts = opts || {};
    var tab = opts.tab || 'all';
    var ranged = slidersApply(tab);
    return (cars || []).filter(function (c) {
      return inTab(c, tab) && (!ranged || inRange(c, opts.maxDown, opts.maxMonthly)) && matches(c, opts.q);
    });
  }

  var BIG = 9e15;
  /* mode: 'default' (lowest down) | 'down-desc' | 'monthly-asc' | 'newest'. Status always groups first
   * (available, coming soon, deposit pending, sold). The Sold tab defaults to highest down first. */
  function sort(cars, mode, tab) {
    var key;
    if ((!mode || mode === 'default') && tab === 'sold') mode = 'down-desc';
    if (mode === 'down-desc') key = function (c) { return c.downNum === null ? BIG : -c.downNum; };
    else if (mode === 'monthly-asc') key = function (c) { return c.moNum === null ? BIG : c.moNum; };
    else if (mode === 'newest') key = function (c) { return -c.order; };
    else key = function (c) { return c.downNum === null ? BIG : c.downNum; };
    return (cars || []).map(function (c, i) { return { c: c, i: i }; }).sort(function (a, b) {
      return (statusRank(a.c) - statusRank(b.c)) || (key(a.c) - key(b.c)) || (a.i - b.i);
    }).map(function (x) { return x.c; });
  }

  /* Cars a visitor can act on today, with at least one photo. */
  function showable(c) { return c.status !== 'SOLD' && (c.kind === 'lease' || c.kind === 'both' || c.kind === 'sale') && c.photos.length > 0; }
  function priceKey(c) { return (c.kind === 'sale' ? 1e9 : 0) + (c.downNum === null ? 9e8 : c.downNum); }

  /* Home page picks: anything flagged featured first, then a spread from the cheapest to the priciest
   * so the range shows. Available cars only; a deposit-pending car is never featured. */
  function pickFeatured(cars, n) {
    n = n || 6;
    var pool = (cars || []).filter(function (c) { return showable(c) && c.status === 'AVAILABLE'; });
    var picks = pool.filter(function (c) { return c.featured; }).slice(0, n);
    var rest = pool.filter(function (c) { return !c.featured; }).sort(function (a, b) { return priceKey(a) - priceKey(b) || a.order - b.order; });
    var k = n - picks.length;
    if (k <= 0) return picks;
    if (rest.length <= k) return picks.concat(rest);
    var seen = {};
    for (var i = 0; i < k; i++) {
      var idx = k === 1 ? 0 : Math.round(i * (rest.length - 1) / (k - 1));
      while (seen[idx] && idx < rest.length - 1) idx++;
      if (!seen[idx]) { seen[idx] = true; picks.push(rest[idx]); }
    }
    return picks;
  }

  /* "More on the floor": other available cars closest in price to this one. */
  function similar(car, cars, n) {
    n = n || 4;
    var ref = car ? priceKey(car) : 0;
    return (cars || []).filter(function (c) { return c !== car && (!car || c.slug !== car.slug) && showable(c) && c.status === 'AVAILABLE'; })
      .map(function (c, i) { return { c: c, d: Math.abs(priceKey(c) - ref), i: i }; })
      .sort(function (a, b) { return a.d - b.d || a.i - b.i; })
      .slice(0, n).map(function (x) { return x.c; });
  }

  /* Where the cars on the floor are, for a "Cars in Miami · Phoenix · Dallas" line: the town part of each
   * available car's city, most cars first, at most n. Empty when nothing is available. */
  function cities(cars, n) {
    var seen = {}, list = [];
    (cars || []).forEach(function (c) {
      if (c.status !== 'AVAILABLE') return;
      var town = String(c.city || '').split(',')[0].replace(/\s+/g, ' ').trim();
      if (!town) return;
      var k = town.toLowerCase();
      if (!seen[k]) { seen[k] = { town: town, n: 0, i: list.length }; list.push(seen[k]); }
      seen[k].n++;
    });
    return list.sort(function (a, b) { return b.n - a.n || a.i - b.i; }).slice(0, n || 3).map(function (x) { return x.town; });
  }

  /* ------------------------------------------------------------------- clips */
  /* A car's clip: the baked entry's video:"<stem>.mp4", published as vid/<stem>.mp4 with its poster vid/<stem>.jpg.
   * { src, poster, silent } under base, or null when the car has no clip or the name is not a plain file name.
   * silent is true when the entry says silent:true: the clip has no sound track, so the viewer offers no Sound button. */
  var CLIP_NAME = /^[a-z0-9][a-z0-9._-]*\.mp4$/i;
  function clipFor(c, base) {
    var file = c && c.video ? String(c.video).trim() : '';
    if (!CLIP_NAME.test(file)) return null;
    return { src: base + file, poster: base + file.replace(/\.mp4$/i, '.jpg'), silent: c.silent === true };
  }
  /* The cars the clips feed shows: every car with a clip that is not sold, flagged cars first, then the way the
   * floor groups them (available, coming soon, deposit pending), lowest price first, then list order. */
  function watchList(list) {
    return (list || []).filter(function (c) { return c && c.status !== 'SOLD' && !!clipFor(c, '/'); })
      .map(function (c, i) { return { c: c, i: i }; })
      .sort(function (a, b) {
        return ((b.c.featured ? 1 : 0) - (a.c.featured ? 1 : 0)) || (statusRank(a.c) - statusRank(b.c)) ||
          (priceKey(a.c) - priceKey(b.c)) || (a.c.order - b.c.order) || (a.i - b.i);
      }).map(function (x) { return x.c; });
  }

  /* ---------------------------------------------------------------- messages */
  /* '?&body=' is the one spelling both iPhone and Android open with the number AND the message filled in. */
  function sms(body) { return 'sms:' + config.phoneE164 + '?&body=' + encodeURIComponent(body); }
  /* What a QR code should hold so a phone camera offers "send a message": the SMSTO form, not a link. */
  function smsQr(body) { return 'SMSTO:' + config.phoneE164 + ':' + String(body === null || body === undefined ? '' : body); }
  var tel = 'tel:' + config.phoneE164;
  var clean = function (s) { return String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').trim(); };
  var noNumbers = function (c) { return c.downNum === null && c.moNum === null; };
  var msg = {
    general: function () { return 'Yo Jude! Came from your site, looking at the inventory.'; },
    emptyHunt: function () { return 'Yo Jude! Looking for a car — can you help me find one?'; },
    car: function (c) {
      var n = c.car;
      if (c.status === 'SOLD') return 'Yo Jude! I missed the ' + n + '. Got anything like it?';
      if (c.status === 'PENDING') return "Yo Jude! I'm interested in the " + n + '. Let me know if it frees up.';
      if (c.status === 'COMING SOON') return 'Yo Jude! I want first dibs on the ' + n + '. What are the numbers?';
      if (noNumbers(c)) return 'Yo Jude! What are the numbers on the ' + n + '?';
      return "Yo Jude! I'm interested in the " + n + '. Is it still available?';
    },
    garage: function (cars) {
      cars = (cars || []).filter(Boolean);
      if (!cars.length) return msg.general();
      if (cars.length === 1) return msg.car(cars[0]);
      return "Yo Jude! I'm looking at these: " + cars.map(function (c) { return c.car; }).join(', ') + ". What's still available?";
    },
    /* "Text us this budget" beside the inventory sliders: whichever of the two caps the visitor set. */
    budget: function (down, monthly) {
      var d = parseMoney(down), m = parseMoney(monthly);
      if (d === null && m === null) return msg.emptyHunt();
      var have = d !== null && m !== null ? "I've got about " + money(d) + ' down and want to stay around ' + money(m) + ' a month'
        : d !== null ? "I've got about " + money(d) + ' down'
        : 'I want to stay around ' + money(m) + ' a month';
      return 'Yo Jude! ' + have + '. What can I get into?';
    },
    /* An "open bay" prompt on an empty floor. Pass the thing with its article: hunt('a G-Wagon'). */
    hunt: function (what) {
      what = clean(what).replace(/[.!?\s]+$/, '');
      return what ? "Yo Jude! I'm hunting " + what + '. What do you have coming?' : msg.emptyHunt();
    },
    /* fields: { name, want, city, down, monthly, when } — everything but name and want is optional. */
    request: function (f) {
      f = f || {};
      var skip = function (v) { v = clean(v); return !v || /^not sure/i.test(v); };
      var want = clean(f.want).replace(/[.!?\s]+$/, '');
      var name = clean(f.name).replace(/[.!?\s]+$/, '');
      var out = 'Yo Jude! ' + (name ? 'My name is ' + name + '. ' : '') + "I'm looking for " + (want || 'a car') + '.';
      if (!skip(f.city)) out += ' Trying to get it in ' + clean(f.city).replace(/[.\s]+$/, '') + '.';
      if (!skip(f.down)) {
        var d = budgetChoice(f.down);
        out += ' Working with ' + (d.over ? d.amount + ' or more' : 'about ' + d.amount) + ' down.';
      }
      if (!skip(f.monthly)) {
        var m = budgetChoice(f.monthly);
        out += m.over ? ' Can do ' + m.amount + ' or more a month.' : ' Looking to stay around ' + m.amount + ' a month.';
      }
      if (!skip(f.when)) out += ' Timing: ' + clean(f.when).toLowerCase() + '.';
      return out;
    },
    /* An owner who wants to lease a car out. fields: { name, car, miles, city, owe, buyout, why }; only what was
     * filled in is said, and it always ends on the question the reply answers. */
    owner: function (f) {
      f = f || {};
      var name = clean(f.name).replace(/[.!?\s]+$/, '');
      var car = clean(f.car).replace(/[.!?\s]+$/, '').replace(/^(?:my|a|an|the)\s+/i, '');
      /* "Where is the car?" is often answered "In Miami": the sentence has its own "in". */
      var miles = ownerMiles(f.miles), city = clean(f.city).replace(/[.\s]+$/, '').replace(/^in\s+/i, '');
      var out = 'Yo Jude! ' + (name ? 'My name is ' + name + '. ' : '') + 'I want to lease out my ' + (car || 'car') + '.';
      if (miles && city) out += ' It has ' + miles + " miles and it's in " + city + '.';
      else if (miles) out += ' It has ' + miles + ' miles.';
      else if (city) out += " It's in " + city + '.';
      ['owe', 'buyout', 'why'].forEach(function (k) { var say = ownerSay(k, f[k]); if (say) out += ' ' + say; });
      return out + ' What numbers could it do?';
    }
  };

  /* The request form's budget choices (Revision 1: luxury and exotic only, so no "Under" and no "Not sure yet").
   * request/index.html draws exactly these, and tools/test.js checks that every pair reads like a person wrote it. */
  var BUDGETS = {
    down: ['$15K–$25K', '$25K–$35K', '$35K–$50K', '$50K+'],
    monthly: ['$2,000–$3,000', '$3,000–$5,000', '$5,000+']
  };
  /* A budget choice, so the text reads like a person wrote it: "$50K+" or "$50K or more" -> over ("$50K or more"),
   * a range -> about ("about $15K–$25K"). */
  function budgetChoice(v) {
    v = clean(v).replace(/[.\s]+$/, '');
    var m = /^(.+?)\s*\+$/.exec(v) || /^(.+?)\s+or\s+more$/i.exec(v);
    return m ? { over: true, amount: m[1] } : { over: false, amount: v };
  }

  /* The owner form's tap-to-pick answers (the Lease Out Your Car page), in the order the form shows them. Each is the
   * value of its radio button; OWNER_SAY is the sentence that answer adds to the text, and '' adds nothing. */
  var OWNER = {
    owe: ['No', 'Yes'],
    buyout: ['Yes, lease to own', 'Lease only', 'Not sure yet'],
    why: ['It sits too much', 'Put it to work', 'Make some money', 'Cover its costs', 'Something else']
  };
  var OWNER_SAY = {
    owe: { 'No': "I don't owe anything on it.", 'Yes': 'I still owe on it.' },
    buyout: { 'Yes, lease to own': "I'm open to a buyout.", 'Lease only': 'I want a lease only, no buyout.', 'Not sure yet': '' },
    why: { 'It sits too much': "It doesn't get driven enough.", 'Put it to work': 'I want to put it to work.',
      'Make some money': 'I want to make some money with it.', 'Cover its costs': 'I want it to cover its costs.', 'Something else': '' }
  };
  function ownerSay(group, v) {
    v = clean(v);
    return Object.prototype.hasOwnProperty.call(OWNER_SAY[group], v) ? OWNER_SAY[group][v] : '';
  }
  /* The miles as a person would type them: "12400" -> "12,400"; "about 12k" stays as written; a trailing "miles" goes,
   * because the sentence says it. */
  function ownerMiles(v) {
    /* "12k miles now", "12,400 miles on it": nothing after the unit is kept, since the sentence says "miles" itself. */
    var s = clean(v).replace(/[.!?\s]+$/, '').replace(/(\d\s*k?\+?)\s*(?:miles?|mi)\b.*$/i, '$1')
      .replace(/\s*(?:miles?|mi)$/i, '').replace(/[.!?\s]+$/, '');
    var digits = s.replace(/[,\s]/g, '');
    return /^\d{1,7}$/.test(digits) ? Number(digits).toLocaleString('en-US') : s;
  }

  /* ------------------------------------------------------------ runtime state */
  var BAKED = (win && Array.isArray(win.JT_BAKED)) ? win.JT_BAKED : [];
  var IMG_BASE = '/img/', THUMB_BASE = '/img/t/', VID_BASE = '/vid/';
  var photoMeta = (win && win.JT_PHOTO_META) || {};

  var cars = finalize(fromBaked(BAKED));
  var bakedSlugs = {};
  cars.forEach(function (c) { bakedSlugs[c.slug] = true; });
  var source = 'baked';
  var isReady = false, resolveReady;
  var ready = new Promise(function (res) { resolveReady = res; });
  var listeners = [];

  function signature(list) {
    return JSON.stringify(list.map(function (c) {
      return [c.slug, c.status, c.car, c.down, c.monthly, c.term, c.miles, c.city, c.photos, c.note, c.sale, c.salePrice, c.focus, c.featured, c.video, c.silent];
    }));
  }
  function commit(list, src) {
    var next = finalize(list);
    var changed = signature(next) !== signature(cars);
    cars = next; source = src;
    if (!isReady) { isReady = true; resolveReady(cars); }
    else if (changed) listeners.slice().forEach(function (fn) { try { fn(cars); } catch (e) { if (typeof console !== 'undefined') console.error(e); } });
  }
  function settle() { if (!isReady) { isReady = true; resolveReady(cars); } }

  var CACHE_KEY = 'jt.inv.v2';
  function readCache() {
    try {
      var c = JSON.parse(sessionStorage.getItem(CACHE_KEY));
      if (c && typeof c.t === 'number' && Array.isArray(c.rows)) return c;
    } catch (e) {}
    return null;
  }
  function writeCache(rows) { try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), rows: rows })); } catch (e) {} }

  function fetchSheet() {
    var urls = config.sheetUrls.slice();
    var tryNext = function () {
      if (!urls.length) return Promise.resolve(null);
      var u = urls.shift();
      return fetch(u + (u.indexOf('?') === -1 ? '?' : '&') + 't=' + Date.now(), { cache: 'no-store' })
        .then(function (res) { return res.ok ? res.text() : null; })
        .then(function (text) { var rows = text === null ? null : parseSheet(text); return rows || tryNext(); })
        .catch(function () { return tryNext(); });
    };
    return tryNext();
  }
  var inflight = null;
  function refresh() {
    if (!hasDOM || preview === 'demo' || preview === 'bare' || preview === 'empty' || preview === 'baked') return Promise.resolve(cars);
    if (inflight) return inflight;
    inflight = fetchSheet().then(function (rows) {
      inflight = null;
      if (rows) { writeCache(rows); commit(mergeBaked(rows, BAKED, knownPhoto), 'sheet'); }
      else settle(); // sheet unreachable: whatever we already show (cache or baked) stands
      return cars;
    });
    return inflight;
  }

  /* --- local preview modes: only ever active on localhost ---
   * ?preview=demo   sample cars from the git-ignored /_preview/ folder (the default on localhost)
   * ?preview=bare   the same sample cars with their photos taken away: how a car looks before its photos are in
   * ?preview=empty  zero cars
   * ?preview=baked  only the cars in inventory-data.js, no sheet
   * ?preview=live   exactly what the public site does
   * The choice is remembered in localStorage. On any other host none of this runs. */
  var isLocal = hasDOM && (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /\.localhost$/.test(location.hostname));
  var preview = null, previewNote = '';
  if (isLocal) {
    var want = null;
    try { want = new URLSearchParams(location.search).get('preview'); } catch (e) {}
    var MODES = { demo: 1, bare: 1, empty: 1, baked: 1, live: 1 };
    if (!MODES[want]) want = null;
    var saved = null;
    try { if (want) localStorage.setItem('jt.preview', want); saved = localStorage.getItem('jt.preview'); } catch (e) {}
    preview = want || (MODES[saved] ? saved : 'demo');
  }
  /* Promise<boolean>: did the file load? A file already asked for is not asked for again. */
  var loading = {};
  function loadScript(src) {
    if (loading[src]) return loading[src];
    return (loading[src] = new Promise(function (res) {
      var s = document.createElement('script');
      s.src = src; s.onload = function () { res(true); }; s.onerror = function () { delete loading[src]; s.remove(); res(false); };
      document.head.appendChild(s);
    }));
  }
  function loadStyle(href) {
    if (loading[href]) return loading[href];
    return (loading[href] = new Promise(function (res) {
      var l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = href; l.onload = function () { res(true); }; l.onerror = function () { delete loading[href]; l.remove(); res(false); };
      document.head.appendChild(l);
    }));
  }
  function startLive() {
    var c = readCache();
    var age = c ? Date.now() - c.t : Infinity;
    if (c && age >= 0 && age < config.cacheFreshMs) {
      commit(mergeBaked(c.rows, BAKED, knownPhoto), 'cache');
      if (age > config.cacheRevalidateMs) refresh();
    } else {
      setTimeout(settle, cars.length ? config.readyTimeoutMs : config.readyTimeoutEmptyMs);
      refresh();
    }
  }
  function start() {
    if (!hasDOM) return;
    if (preview === 'empty') { commit([], 'empty'); return; }
    if (preview === 'baked') { settle(); return; }   // only what is in inventory-data.js: how new cars look before the sheet is switched
    if (preview === 'demo' || preview === 'bare') {
      Promise.all([loadScript('/_preview/photo-meta.js'), loadScript('/_preview/demo-inventory.js')]).then(function () {
        if (Array.isArray(win.JT_DEMO)) {
          IMG_BASE = '/_preview/img/'; THUMB_BASE = '/_preview/img/t/'; VID_BASE = '/_preview/vid/';
          photoMeta = win.JT_DEMO_PHOTO_META || {};
          var rows = fromBaked(win.JT_DEMO);
          if (preview === 'bare') rows.forEach(function (r) { r.photos = []; });
          commit(rows, 'demo');
        } else {
          preview = 'live'; previewNote = 'no sample data found in /_preview/, showing the live sheet';
          startLive();
        }
      });
      return;
    }
    startLive();
    /* Coming back through the back/forward cache: re-check the sheet if what we show is getting old. */
    win.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      var c = readCache();
      if (!c || Date.now() - c.t > config.cacheRevalidateMs) refresh();
    });
  }

  /* Is a photo named in the sheet really on the site? Yes when the build has measured it (photo-meta.js lists
   * every file in img/), and for a full web address, which cannot be checked from here. */
  function knownPhoto(file) {
    file = String(file || '');
    return /^https?:\/\//i.test(file) || Object.prototype.hasOwnProperty.call(photoMeta, file);
  }
  /* { src, thumb, w, h, tw, th } for a photo filename (w/h = full size, tw/th = card-photo size).
   * thumb and the sizes are null for a full web address and for a file the build has not measured,
   * so callers must cope without them. */
  function photo(file) {
    file = String(file || '');
    var none = { src: file, thumb: null, w: null, h: null, tw: null, th: null };
    if (!file || /^https?:\/\//i.test(file)) return none;   // no file: src is '' (draw the no-photo state)
    var m = photoMeta[file] || null;
    var f = encodeURI(file);
    if (!m) { none.src = IMG_BASE + f; return none; }
    return { src: IMG_BASE + f, thumb: m[2] ? THUMB_BASE + f : null, w: m[0], h: m[1], tw: m[2] || null, th: m[3] || null };
  }
  function bySlug(slug) {
    slug = String(slug || '').toLowerCase();
    for (var i = 0; i < cars.length; i++) if (cars[i].slug === slug) return cars[i];
    return null;
  }
  function carUrl(c) {
    var slug = typeof c === 'string' ? c : (c && c.slug) || '';
    if (bakedSlugs[slug] && source !== 'demo') return '/cars/' + slug + '/';
    return '/cars/?c=' + encodeURIComponent(slug);
  }

  /* ------------------------------------------------------------------ garage */
  var GARAGE_KEY = 'jt.garage.v1', GARAGE_MAX = 12;
  var garageListeners = [];
  /* When the browser refuses to store (storage off, quota full), the garage is kept in memory for this page. */
  var garageHeld = null;
  function garageRead() {
    if (garageHeld) return garageHeld.slice();
    try { var a = JSON.parse(localStorage.getItem(GARAGE_KEY)); return Array.isArray(a) ? a.filter(function (s) { return typeof s === 'string'; }).slice(0, GARAGE_MAX) : []; }
    catch (e) { return []; }
  }
  function garageWrite(a) {
    a = a.slice(0, GARAGE_MAX);
    try { localStorage.setItem(GARAGE_KEY, JSON.stringify(a)); garageHeld = null; } catch (e) { garageHeld = a; }
    garageListeners.slice().forEach(function (fn) { try { fn(a.slice()); } catch (e) {} });
  }
  var garage = {
    slugs: garageRead,
    has: function (slug) { return garageRead().indexOf(slug) !== -1; },
    /* Returns true when the car is now saved, false when it was removed. */
    toggle: function (slug) {
      var a = garageRead(), i = a.indexOf(slug);
      if (i === -1) { a.unshift(slug); garageWrite(a); return true; }
      a.splice(i, 1); garageWrite(a); return false;
    },
    remove: function (slug) { var a = garageRead(), i = a.indexOf(slug); if (i !== -1) { a.splice(i, 1); garageWrite(a); } },
    clear: function () { garageWrite([]); },
    /* Saved cars that are still on the board, in saved order. */
    cars: function () { return garageRead().map(bySlug).filter(Boolean); },
    onChange: function (fn) { garageListeners.push(fn); }
  };
  if (hasDOM) win.addEventListener('storage', function (e) { if (e.key === GARAGE_KEY) garageListeners.slice().forEach(function (fn) { try { fn(garageRead()); } catch (err) {} }); });

  var api = {
    config: config, TABS: TABS, SORTS: SORTS, BUDGETS: BUDGETS, OWNER: OWNER,
    ready: ready,
    inventory: function () { return cars; },
    source: function () { return source; },
    onChange: function (fn) { listeners.push(fn); },
    refresh: refresh,
    bySlug: bySlug, carUrl: carUrl, photo: photo,
    clip: function (c) { return clipFor(c, VID_BASE); }, watchList: watchList,
    loadScript: loadScript, loadStyle: loadStyle,
    counts: counts, filter: filter, sort: sort, slidersApply: slidersApply,
    pickFeatured: pickFeatured, similar: similar, cities: cities,
    money: money, parseMoney: parseMoney, statusLabel: statusLabel, statusTone: statusTone, esc: esc,
    sms: sms, smsQr: smsQr, tel: tel, msg: msg,
    garage: garage,
    isLocal: isLocal,
    get preview() { return preview; },
    get previewNote() { return previewNote; },
    /* internals, exported for tools/test.js and tools/build.js */
    _: { parseCSV: parseCSV, parseSheet: parseSheet, fromBaked: fromBaked, mergeBaked: mergeBaked, finalize: finalize,
         slugify: slugify, photoStem: photoStem, parseMoney: parseMoney, clipFor: clipFor, signature: signature }
  };

  start();
  return api;
});
