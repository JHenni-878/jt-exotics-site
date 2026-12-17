/* JT Exotics — a guide page (/guides/<slug>/, written by tools/build.js from tools/guides/*.md).
 *
 * Two small things on top of the static page:
 * 1. The reading line: a thin lamp across the top of the window that fills as you read the guide.
 * 2. "On the board now": when the guide names cars ("cars:" in its file, kept on the section as data-guide-cars),
 *    the live cards for them, from the same list as the inventory. Cars whose name has one of the words come first;
 *    the featured cars fill the rest of the row. With "all", or no match, it is the featured cars. The section stays
 *    hidden while there is no car to show. Prices on the cards come from the inventory data, never from the guide.
 */
(function () {
  'use strict';
  const doc = document, win = window;

  /* ---------------------------------------- the reading line */
  const bar = doc.querySelector('[data-guide-progress]');
  const article = doc.querySelector('.guide');
  if (bar && article) {
    let queued = false;
    const paint = () => {
      queued = false;
      const box = article.getBoundingClientRect();
      const span = box.height - win.innerHeight;
      const done = span > 0 ? Math.min(1, Math.max(0, -box.top / span)) : 1;
      bar.style.transform = 'scaleX(' + done.toFixed(4) + ')';
    };
    const queue = () => { if (!queued) { queued = true; win.requestAnimationFrame(paint); } };
    win.addEventListener('scroll', queue, { passive: true });
    win.addEventListener('resize', queue);
    paint();
  }

  /* ---------------------------------------- on the board now */
  const JT = win.JT, ui = JT && JT.ui;
  const section = doc.querySelector('[data-guide-cars]');
  const grid = section && section.querySelector('[data-guide-grid]');
  if (!ui || !section || !grid) return;

  const words = section.getAttribute('data-guide-cars').split('|').map(w => w.trim()).filter(w => w && w !== 'all');
  const WIDE = win.matchMedia ? win.matchMedia('(min-width: 768px)') : { matches: false };
  const ratio = file => { const p = JT.photo(file); return p.w && p.h ? p.w / p.h : 0; };
  const showable = c => c.status !== 'SOLD' && (c.kind === 'lease' || c.kind === 'both' || c.kind === 'sale') && c.photos && c.photos.length > 0;
  const named = c => words.some(w => String(c.car).toLowerCase().indexOf(w) !== -1);
  let drawn = '';

  function draw() {
    const all = JT.inventory().filter(showable);
    const mine = words.length ? all.filter(named).sort((a, b) => (a.status === 'AVAILABLE' ? 0 : 1) - (b.status === 'AVAILABLE' ? 0 : 1)) : [];
    const rest = JT.pickFeatured(all, 8).filter(c => mine.indexOf(c) === -1);
    let list = mine.concat(rest);
    if (WIDE.matches) {
      /* Four columns; a car with a landscape first photo takes two. Fill one row exactly. */
      let room = 4;
      list = list.filter(c => {
        const span = ratio(c.photos[0]) >= 1.2 ? 2 : 1;
        if (span > room) return false;
        room -= span;
        return true;
      });
    } else {
      list = list.slice(0, Math.max(4, mine.length));
    }
    const key = (WIDE.matches ? 'w' : 'n') + JSON.stringify(list.map(c => [c.slug, c.status, c.car, c.down, c.monthly, c.salePrice, c.miles, c.city, c.photos[0]]));
    section.hidden = !list.length;
    if (key === drawn) return;
    drawn = key;
    if (list.length) ui.mountCards(grid, list, { tile: false, heading: 'h3', eager: 0 });
    else grid.textContent = '';
  }

  const safely = () => { try { draw(); } catch (e) { if (JT.isLocal) setTimeout(() => { throw e; }, 0); } };
  JT.ready.then(safely);
  JT.onChange(safely);
  if (WIDE.addEventListener) WIDE.addEventListener('change', safely); else if (WIDE.addListener) WIDE.addListener(safely);
})();
