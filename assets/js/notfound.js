/* 404. GitHub Pages serves this page for every address the site does not have, at any depth.
 *
 * Most of the time the words in the HTML are the answer ("Wrong turn."). An address shaped like a car's page
 * (/cars/<slug>/) is the one case with more to say: a link to a car whose page was never built, was typed in
 * another case, or has been taken down. If the list of cars knows the car, the visitor is sent to its page;
 * if it does not, the sign says the car is off the board.
 */
(function () {
  'use strict';
  const JT = window.JT, bay = document.querySelector('[data-nf]');
  const hit = /^\/cars\/([^/]+)\/?(?:index\.html)?$/i.exec(location.pathname);
  if (!JT || !bay || !hit) return;

  const words = bay.querySelector('[data-nf-words]'), title = bay.querySelector('[data-nf-title]');
  const wait = document.createElement('div');
  let slug = hit[1], settled = false;
  try { slug = decodeURIComponent(slug); } catch (e) { /* not a valid escape: looked up as typed */ }

  function say() {
    bay.querySelector('[data-nf-kicker]').textContent = 'Lights off';
    title.textContent = "That one's off the board.";
    title.classList.add('sign__title--long');
    bay.querySelector('[data-nf-line]').textContent = "It sold, or the link's old.";
  }

  /* True when the visitor is on the way to the car. Its own address can be this very one, which means its page
   * is missing: the car page that takes the car from the address (/cars/?c=) can still show it. */
  function send() {
    const car = JT.bySlug(slug);
    if (!car) return false;
    const to = JT.carUrl(car);
    location.replace(to !== location.pathname ? to : '/cars/?c=' + encodeURIComponent(car.slug));
    return true;
  }

  function settle() {
    if (settled || send()) return;
    settled = true;
    wait.remove();
    bay.classList.remove('is-checking');
    bay.classList.add('bay--sold');
    words.removeAttribute('aria-busy');
    say();   // written again now that they show, so a screen reader reads them out
    document.title = "That one's off the board — JT Exotics";   // the tab says what the sign says, as the car page's does
  }

  /* Until the list is in: the words that may be needed hold their place unseen, so nothing shifts later. */
  wait.className = 'nf__wait';
  wait.setAttribute('aria-hidden', 'true');
  wait.appendChild(document.createElement('span')).className = 'skeleton';
  wait.appendChild(document.createElement('span')).className = 'skeleton';
  words.setAttribute('aria-busy', 'true');
  bay.classList.add('is-checking');
  say();
  words.appendChild(wait);

  JT.ready.then(settle);
  /* The sheet can answer after the page has given up waiting. A car that turns up then is still worth the trip,
   * unless the visitor is already in the text sheet, the menu or the garage. */
  JT.onChange(() => { if (settled && !document.querySelector('dialog[open]')) send(); });
})();
