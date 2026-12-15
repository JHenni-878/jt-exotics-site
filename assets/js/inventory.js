/* Inventory page: tabs, the two max sliders, search, sort, the count line and the grid.
 *
 * The cars and every rule about them come from JT (jt.js); cards, the packed grid, text links and the phone
 * text bar come from JT.ui (ui.js). This file keeps what the visitor chose (tab, max down, max monthly, search,
 * sort), mirrors it in the address so a filtered view can be shared and Back brings it back, and redraws only
 * what changed. The controls are never redrawn, so focus stays where the visitor left it.
 *
 * With no car on the floor (none at all, or only sold ones) the filters give way to the restocking sign and
 * the open bays, with whatever has sold shown under them.
 */
(function () {
  'use strict';
  const JT = window.JT, doc = document;
  const $ = (sel, el) => (el || doc).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || doc).querySelectorAll(sel));
  const page = $('[data-inv]');
  if (!JT || !JT.ui || !page) return;

  const el = {
    now: $('[data-inv-now]', page), floor: $('[data-inv-floor]', page), vacant: $('[data-inv-vacant]', page), ask: $('[data-inv-ask]'),
    bar: $('.sticky-bar', page), list: $('[data-inv-tabs]', page), tabs: $$('[data-inv-tabs] [data-tab]', page), panel: $('#inv-panel'),
    slot: $('.inv__slot', page), notes: $$('[data-inv-note]', page),
    range: { down: $('[data-inv-range="down"]', page), mo: $('[data-inv-range="mo"]', page) },
    out: { down: $('[data-inv-out="down"]', page), mo: $('[data-inv-out="mo"]', page) },
    find: $('[data-inv-find]', page), toggle: $('[data-inv-find-toggle]', page),
    q: $('#inv-q'), clear: $('[data-inv-clear]', page), sort: $('#inv-sort'),
    count: $('[data-inv-count]', page), filtered: $('[data-inv-filtered]', page), live: $('[data-inv-live]', page), budget: $('[data-inv-budget]', page), resets: $$('[data-inv-reset]', page),
    grid: $('[data-inv-grid]', page), none: $('[data-inv-none]', page),
    gone: $('[data-inv-gone]'), goneCount: $('[data-inv-gone-count]'), goneGrid: $('[data-inv-gone-grid]'),
    noneTitle: $('[data-inv-none-title]', page), noneLine: $('[data-inv-none-line]', page),
    noneText: $('[data-inv-none-text]', page), noneLabel: $('[data-inv-none-label]', page)
  };

  /* Slider stops: close together where the cars are, wider apart above. One place past the last stop is "Any". */
  const steps = (from, to, by) => { const out = []; for (let v = from; v <= to; v += by) out.push(v); return out; };
  const STOPS = {
    down: steps(2000, 30000, 1000).concat(steps(32500, 60000, 2500), steps(65000, 100000, 5000)),
    mo: steps(500, 5000, 250).concat(steps(5500, 10000, 500))
  };
  const KINDS = ['down', 'mo'];
  const upTo = (kind, v) => (v === null ? 'Any' : 'Up to ' + JT.money(v) + (kind === 'mo' ? '/mo' : ''));

  const TAB_IDS = JT.TABS.map(t => t.id), SORT_IDS = JT.SORTS.map(s => s.id);
  /* No line here says "available": every one of these tabs but the last two can hold a car with a deposit pending,
   * and the line under the title already gives the one true "{n} available now". */
  const COUNT = {
    all: n => n + (n === 1 ? ' vehicle' : ' vehicles'),
    lease: n => n + ' to lease', both: n => n + ' lease-or-buy', sale: n => n + ' for sale',
    soon: n => n + ' coming soon', sold: n => n + ' recently closed'
  };
  const EMPTY_TAB = { soon: 'Nothing on deck right&nbsp;now.', sold: 'Nothing closed&nbsp;yet.' };

  /* tab is '' until one is asked for, in the address or by a tap: the page then opens on `opening`.
   * sort is '' until the visitor picks one: each tab then has its own order (Sold shows the biggest first). */
  const state = { tab: '', down: null, mo: null, q: '', sort: '' };
  let opening = 'all';   // All, or Coming Soon when that is where the only cars are
  const tabNow = () => state.tab || opening;
  const autoSort = () => (tabNow() === 'sold' ? 'down-desc' : 'default');
  let ready = false;     // JT.ready has resolved: the list can be trusted
  let arriving = true;   // nothing has been drawn yet
  const drawn = new Map(); // what each grid is showing, as one string, so the same answer is not drawn twice
  let said = null;       // the last thing the live region was given
  let barKey = null;     // what the phone text bar was last told to say
  let fresh = true;      // the page was opened, not reloaded or come back to
  let backTo = null;     // the place in the list to give back after Back, when the browser could not
  let touched = false;   // the visitor has scrolled, tapped or typed since the page opened
  let sayTimer = 0, urlTimer = 0;
  const calm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  /* ---------------------------------------- the address */
  /* A cap from the address lands on the first stop at or above it; past the last stop there is no cap. */
  function snap(kind, v) {
    const n = JT.parseMoney(v);
    if (n === null) return null;
    const hit = STOPS[kind].filter(s => s >= n)[0];
    return hit === undefined ? null : hit;
  }
  function readUrl() {
    let p;
    try { p = new URLSearchParams(location.search); } catch (e) { return; }
    const tab = p.get('tab'), sort = p.get('sort');
    state.tab = TAB_IDS.indexOf(tab) === -1 ? '' : tab;
    state.sort = SORT_IDS.indexOf(sort) === -1 ? '' : sort;
    state.down = snap('down', p.get('down'));
    state.mo = snap('mo', p.get('mo'));
    state.q = String(p.get('q') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  }
  function writeUrl() {
    clearTimeout(urlTimer);
    let u;
    try { u = new URL(location.href); } catch (e) { return; }
    const put = (k, v) => { if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); };
    put('tab', state.tab === opening ? '' : state.tab);
    put('down', state.down);
    put('mo', state.mo);
    put('q', state.q.trim());
    put('sort', state.sort);
    const next = u.pathname + u.search + u.hash;
    if (next === location.pathname + location.search + location.hash) return;
    try { history.replaceState(history.state, '', next); } catch (e) { /* the browser's limit on rewrites: the next change tries again */ }
  }
  /* A dragged slider changes many times a second, and browsers cap how often the address may be rewritten. */
  function saveUrl() {
    clearTimeout(urlTimer);
    urlTimer = setTimeout(writeUrl, 250);
  }

  /* ---------------------------------------- controls */
  const budgetOn = () => JT.slidersApply(tabNow()) && (state.down !== null || state.mo !== null);
  const filtering = () => budgetOn() || !!state.q.trim();

  function paintRange(kind) {
    const input = el.range[kind], stops = STOPS[kind];
    if (!input) return;
    const i = Number(input.value), text = upTo(kind, i >= stops.length ? null : stops[i]);
    input.style.setProperty('--fill', (i / stops.length).toFixed(4));
    input.setAttribute('aria-valuetext', text);
    if (el.out[kind] && el.out[kind].textContent !== text) el.out[kind].textContent = text;
  }

  function centreTab(tab, smooth) {
    if (!el.list || !tab) return;
    const a = el.list.getBoundingClientRect(), b = tab.getBoundingClientRect();
    const left = el.list.scrollLeft + (b.left + b.width / 2) - (a.left + a.width / 2);
    if (el.list.scrollTo) el.list.scrollTo({ left: left, behavior: smooth && !calm.matches ? 'smooth' : 'auto' });
    else el.list.scrollLeft = left;
  }

  function openFind(open) {
    if (!el.find || !el.toggle) return;
    el.find.classList.toggle('is-open', open);
    el.toggle.setAttribute('aria-expanded', String(open));
  }

  /* Puts every control where the state says. Only what differs is written. */
  function paintControls(smooth) {
    const tab = tabNow();
    el.tabs.forEach(t => {
      const on = t.getAttribute('data-tab') === tab;
      if (t.getAttribute('aria-selected') !== String(on)) t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (on) centreTab(t, smooth);
    });
    if (el.panel) el.panel.setAttribute('aria-labelledby', 'inv-tab-' + tab);
    const ranged = JT.slidersApply(tab);
    if (el.slot) el.slot.classList.toggle('is-off', !ranged);
    el.notes.forEach(n => { n.hidden = ranged || n.getAttribute('data-inv-note') !== tab; });
    KINDS.forEach(kind => {
      const input = el.range[kind], stops = STOPS[kind];
      if (!input) return;
      const i = state[kind] === null ? stops.length : stops.indexOf(state[kind]);
      input.min = 0;
      input.max = stops.length;
      if (Number(input.value) !== i) input.value = i;
      paintRange(kind);
    });
    if (el.q && el.q.value.trim() !== state.q.trim()) el.q.value = state.q;
    if (el.clear) el.clear.hidden = !state.q;
    if (el.sort && el.sort.value !== (state.sort || autoSort())) el.sort.value = state.sort || autoSort();
    if (state.q.trim() || state.sort) openFind(true);
  }

  /* ---------------------------------------- drawing */
  const setText = (node, s) => { if (node && node.textContent !== s) node.textContent = s; };
  const show = (node, on) => { if (node && node.hidden === on) node.hidden = !on; };

  /* Told to a screen reader once things have settled, never on the first draw and never twice. */
  function say(text) {
    clearTimeout(sayTimer);
    if (said === null) { said = text; return; }
    sayTimer = setTimeout(() => {
      if (text !== said) { said = text; setText(el.live, text); }
    }, 500);
  }

  /* A grid again, with focus put back on the same car when the visitor was inside it. */
  function mount(grid, cars, heading, force) {
    const key = cars.map(c => c.slug).join('|');
    if (!grid || (!force && key === drawn.get(grid))) return;
    const a = doc.activeElement, inside = a && grid.contains(a);
    const save = inside && a.getAttribute('data-garage-toggle'), href = inside && a.getAttribute('href');
    JT.ui.mountCards(grid, cars, { heading: heading });
    drawn.set(grid, key);
    if (!inside) return;
    const again = save
      ? $$('[data-garage-toggle]', grid).filter(b => b.getAttribute('data-garage-toggle') === save)[0]
      : $$('a[href]', grid).filter(l => l.getAttribute('href') === href)[0];
    if (again) again.focus({ preventScroll: true });
  }

  /* The phone text bar carries the budget while a slider is set, wherever the visitor is in the list. */
  function paintBar(vacant) {
    const on = !vacant && budgetOn(), bits = [];
    if (on && state.down !== null) bits.push(JT.money(state.down) + ' down');
    if (on && state.mo !== null) bits.push(JT.money(state.mo) + '/mo');
    const key = vacant ? 'vacant' : bits.join(' · ');
    if (key === barKey) return;
    barKey = key;
    if (vacant) JT.ui.setTextBar({ body: JT.msg.emptyHunt() });
    else if (on) JT.ui.setTextBar({ label: 'Text Jude this budget', sub: key, body: JT.msg.budget(state.down, state.mo) });
    else JT.ui.setTextBar({});
  }

  function paintNone(cars, tab, tabTotal) {
    const ranged = budgetOn(), q = state.q.trim();
    /* The sliders are what emptied it when the same tab and search have cars without them. */
    const byRange = ranged && JT.filter(cars, { tab: tab, q: q }).length > 0;
    const narrowed = tabTotal > 0;
    el.noneTitle.innerHTML = byRange ? 'Nothing in that range&nbsp;yet.' : (!narrowed && EMPTY_TAB[tab]) || 'Nothing here right&nbsp;now.';
    el.noneLine.textContent = byRange
      ? "Widen the sliders, or tell Jude your numbers and he'll find the car."
      : "New cars land every week. Tell Jude what you're hunting.";
    setText(el.noneLabel, byRange ? 'Text Jude this budget' : 'Text Jude');
    JT.ui.textLink(el.noneText, byRange ? JT.msg.budget(state.down, state.mo) : null);
    return el.noneTitle.textContent + ' ' + el.noneLine.textContent;
  }

  function render(force) {
    if (!ready) return;
    const first = arriving;
    arriving = false;
    page.classList.remove('is-holding');
    /* The floor is empty when every car on the board is sold, or there are none. The sold ones are then
     * shown under the open bays, where "See what's sold" on the home page lands. */
    const cars = JT.inventory(), sold = cars.filter(c => c.kind === 'sold'), vacant = sold.length === cars.length;
    show(el.floor, !vacant);
    show(el.vacant, vacant);
    show(el.gone, vacant && sold.length > 0);
    show(el.ask, !vacant);
    show(el.now, !vacant);
    paintBar(vacant);
    if (vacant) {
      if (!sold.length) return;
      setText(el.goneCount, COUNT.sold(sold.length));
      mount(el.goneGrid, JT.sort(sold, 'default', 'sold'), 'h3', force);
      if (first && state.tab === 'sold' && fresh && !touched && el.gone.scrollIntoView) el.gone.scrollIntoView();
      return;
    }

    const lead = JT.counts(cars).all ? 'all' : 'soon';
    if (lead !== opening) { opening = lead; paintControls(); }
    const tab = tabNow();
    const caps = { maxDown: state.down, maxMonthly: state.mo, q: state.q };
    const inTab = id => JT.filter(cars, Object.assign({ tab: id }, caps));
    el.tabs.forEach(t => {
      const n = inTab(t.getAttribute('data-tab')).length;
      const badge = $('.tab__n', t);
      setText(badge, n ? String(n) : '');
      show(badge, n > 0);
    });
    const open = cars.filter(c => c.status === 'AVAILABLE' && c.kind !== 'soon' && c.kind !== 'sold').length;
    setText(el.now, open ? open + ' available now' : '');

    const list = state.sort ? JT.sort(inTab(tab), state.sort) : JT.sort(inTab(tab), 'default', tab);
    const tabTotal = JT.filter(cars, { tab: tab }).length;
    const narrowed = list.length > 0 && list.length < tabTotal;
    const line = list.length ? COUNT[tab](list.length) : '';
    setText(el.count, line);
    show(el.filtered, narrowed);
    /* One Reset at a time: beside the count line, or in the empty block when nothing is left to count. */
    el.resets.forEach(b => show(b, filtering() && (list.length > 0) === !el.none.contains(b)));
    show(el.budget, budgetOn() && list.length > 0);
    if (budgetOn()) JT.ui.textLink(el.budget, JT.msg.budget(state.down, state.mo));

    show(el.grid, list.length > 0);
    show(el.none, !list.length);
    if (list.length) { mount(el.grid, list, 'h2', force); say(narrowed ? line + ' · filtered' : line); }
    else say(paintNone(cars, tab, tabTotal));
  }

  /* ---------------------------------------- what the visitor does */
  /* Deep in the list the tab row is stuck under the header. A new tab starts from its top, filters in view. */
  function toFloorTop() {
    if (!el.floor || !el.bar) return;
    const y = el.floor.getBoundingClientRect().top + window.pageYOffset - (parseFloat(getComputedStyle(el.bar).top) || 0);
    if (window.pageYOffset > y + 1) window.scrollTo(0, y);
  }

  function setTab(id, smooth) {
    if (TAB_IDS.indexOf(id) === -1) return;
    const changed = id !== tabNow();
    state.tab = id;
    paintControls(smooth);
    if (changed) render();
    toFloorTop();
    writeUrl();
  }

  function reset() {
    state.down = state.mo = null;
    state.q = '';
    paintControls();
    render();
    writeUrl();
    /* The button that was pressed has just gone: hand focus to the tab that is showing. */
    const a = doc.activeElement, on = el.tabs.filter(t => t.getAttribute('aria-selected') === 'true')[0];
    if (on && (!a || a === doc.body || a.hidden || (a.closest && a.closest('[hidden]')))) on.focus({ preventScroll: true });
  }

  function wire() {
    el.tabs.forEach(t => t.addEventListener('click', () => setTab(t.getAttribute('data-tab'), true)));
    if (el.list) {
      el.list.addEventListener('keydown', e => {
        const i = el.tabs.indexOf(doc.activeElement), n = el.tabs.length;
        if (i === -1 || e.altKey || e.ctrlKey || e.metaKey) return;
        const j = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
        if (j === -1) return;
        e.preventDefault();
        el.tabs[j].focus({ preventScroll: true });
        setTab(el.tabs[j].getAttribute('data-tab'), true);
      });
    }

    KINDS.forEach(kind => {
      const input = el.range[kind], stops = STOPS[kind];
      if (!input) return;
      input.addEventListener('input', () => {
        const i = Number(input.value);
        state[kind] = i >= stops.length ? null : stops[i];
        paintRange(kind);
        render();
        saveUrl();
      });
      input.addEventListener('change', writeUrl);
    });

    if (el.q) {
      el.q.addEventListener('input', () => {
        state.q = el.q.value;
        if (el.clear) el.clear.hidden = !state.q;
        render();
        saveUrl();
      });
      /* Go on the phone keyboard puts the keyboard away, so the cars can be seen. */
      el.q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); el.q.blur(); writeUrl(); } });
    }
    if (el.clear) {
      el.clear.addEventListener('click', () => {
        state.q = '';
        el.q.value = '';
        el.clear.hidden = true;
        el.q.focus();
        render();
        writeUrl();
      });
    }
    if (el.sort) {
      el.sort.addEventListener('change', () => {
        const pick = el.sort.value;
        state.sort = SORT_IDS.indexOf(pick) === -1 || pick === autoSort() ? '' : pick;
        render();
        writeUrl();
      });
    }
    if (el.toggle) {
      el.toggle.addEventListener('click', () => {
        const open = el.toggle.getAttribute('aria-expanded') !== 'true';
        /* While a search or a sort is in force the row stays out: what is narrowing the list is never hidden. */
        if (open || !(state.q.trim() || state.sort)) openFind(open);
        if (el.toggle.getAttribute('aria-expanded') === 'true' && el.q) el.q.focus();
      });
    }
    el.resets.forEach(b => b.addEventListener('click', reset));

    /* Back from a car page, or a page restored whole from the browser's cache: the address is the truth. */
    window.addEventListener('pageshow', () => { readUrl(); paintControls(); render(); });
    /* On the way out the address is brought up to date and the place in the list is kept with it. */
    window.addEventListener('pagehide', () => {
      writeUrl();
      try { history.replaceState(Object.assign({}, history.state, { invY: Math.round(window.pageYOffset) }), ''); } catch (e) { /* nowhere to keep it */ }
    });
    ['touchstart', 'wheel', 'mousedown', 'keydown'].forEach(type => {
      window.addEventListener(type, () => { touched = true; }, { capture: true, once: true, passive: true });
    });
  }

  /* ---------------------------------------- start */
  /* Coming back from a car page the browser returns the visitor to their place in the list, as long as the
   * list is as long as it was by then. When the cars land later than that, the place kept on the way out is
   * given back once they are drawn, unless the visitor has already moved. */
  try {
    const nav = performance.getEntriesByType('navigation')[0], kept = history.state && history.state.invY;
    fresh = !nav || nav.type === 'navigate';
    if (nav && nav.type === 'back_forward' && typeof kept === 'number') backTo = kept;
  } catch (e) { backTo = null; }

  /* The page arrives with its filters held back (is-holding). With nothing built into the site that could be on
   * the floor, the empty floor is the likely answer, and filters shown now would only be taken away a moment
   * later: the build has marked that page (html[data-floor="clear"]) and it stands as the empty floor from its
   * first paint (inventory.css). With a car already known the filters come out at once and the empty floor
   * steps aside; otherwise the first draw settles it. */
  if (JT.inventory().some(c => c.kind !== 'sold')) { show(el.vacant, false); page.classList.remove('is-holding'); }

  readUrl();
  paintControls();
  wire();
  JT.onChange(() => render(true));
  JT.ready.then(() => {
    ready = true;
    render(true);
    if (backTo !== null && !touched && Math.abs(window.pageYOffset - backTo) > 2) window.scrollTo(0, backTo);
  });
})();
