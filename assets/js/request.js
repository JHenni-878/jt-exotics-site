/* Request a Vehicle: the fields write a text to JT Exotics as the visitor types, and the button opens it.
 *
 * The button is an ordinary text link (CONTRACT.md 8.4): ui.js sends it straight to Messages on a phone and opens
 * the text sheet at a desk. This file keeps the link's message current (JT.msg.request), stops the click while the
 * name, the car or either budget is missing, and then brings up "Your text is ready" with the ways to send it by hand.
 * Nothing leaves the page. sessionStorage keeps the answers for this tab, so they are still there on the way back.
 */
(function () {
  'use strict';
  const JT = window.JT, ui = JT && JT.ui, form = document.querySelector('[data-rq]');
  if (!ui || !form) return;

  const $ = sel => form.querySelector(sel);
  const $$ = sel => Array.from(form.querySelectorAll(sel));
  const KEY = 'jt.request.v1';
  const TYPED = ['name', 'want', 'city'], PICKED = ['down', 'monthly', 'when'], NEEDED = ['name', 'want', 'down', 'monthly'];
  const field = { name: $('#rq-name'), want: $('#rq-want'), city: $('#rq-city') };
  const error = { name: $('#rq-name-err'), want: $('#rq-want-err'), down: $('#rq-down-err'), monthly: $('#rq-monthly-err') };
  const fields = $('[data-rq-fields]'), bay = $('[data-rq-bay]'), label = $('[data-rq-label]');
  const ready = $('[data-rq-ready]'), readyTitle = $('[data-rq-ready-title]'), more = $('[data-rq-more]'), go = $('[data-rq-go]');
  const barLink = document.querySelector('[data-textbar-link]'), status = $('[data-text-status]');
  /* One column: the fields fold away for the finished text (request.css). Side by side they stay. */
  const stacked = window.matchMedia('(max-width: 767.98px)');
  /* One text node, rewritten in place: the text changes on every keystroke without adding or removing nodes. */
  const message = $('[data-text-message]').appendChild(document.createTextNode(''));
  let applied = '';     // the ?want= this tab has already put in the field
  let opened = false;   // "Your text is ready" is showing

  const radios = name => $$('input[type="radio"]').filter(r => r.name === name);
  const picked = name => { const r = radios(name).filter(x => x.checked)[0]; return r ? r.value : ''; };
  /* A typed field is filled when it holds more than spaces; a picked one (the two budgets) when one answer is on. */
  const filled = name => (field[name] ? field[name].value.trim() !== '' : picked(name) !== '');
  const read = () => ({
    name: field.name.value, want: field.want.value, city: field.city.value,
    down: picked('down'), monthly: picked('monthly'), when: picked('when')
  });

  /* ---------------------------------------- kept for this tab only */
  function kept() {
    try { const o = JSON.parse(sessionStorage.getItem(KEY)); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  }
  function keep() {
    try { sessionStorage.setItem(KEY, JSON.stringify(Object.assign(read(), { from: applied, opened: opened }))); } catch (e) { /* storage is off: the form works the same */ }
  }
  /* What they typed last time, then ?want= from the address. A new ?want= wins over an old answer once:
   * after that the field is theirs, and a reload does not undo what they changed. */
  function restore() {
    const was = kept();
    let want = '', nav = null;
    try { want = new URLSearchParams(location.search).get('want') || ''; } catch (e) { want = ''; }
    want = want.replace(/\s+/g, ' ').trim().slice(0, field.want.maxLength > 0 ? field.want.maxLength : 300);
    TYPED.forEach(k => { if (typeof was[k] === 'string' && was[k]) field[k].value = was[k]; });
    PICKED.forEach(k => radios(k).forEach(r => { if (r.value === was[k]) r.checked = true; }));
    applied = typeof was.from === 'string' ? was.from : '';
    const fresh = want !== '' && want !== applied;
    if (fresh) { field.want.value = want; applied = want; }
    /* A reload, or the way back to this page, returns to the finished text when that is where they left it.
     * Arriving any other way starts at the fields, with their answers in them. */
    try { nav = performance.getEntriesByType('navigation')[0]; } catch (e) { nav = null; }
    const again = !!nav && (nav.type === 'reload' || nav.type === 'back_forward');
    if (was.opened === true && again && !fresh && NEEDED.every(filled)) showReady(true);
  }

  /* ---------------------------------------- the text, as it stands */
  function write() {
    const body = JT.msg.request(read()), ok = NEEDED.every(filled);
    if (message.nodeValue !== body) message.nodeValue = body;
    $$('[data-rq-send]').forEach(a => ui.textLink(a, body));
    /* The phone's text bar reads "Text us" on every page. Here it sends the request once there is one to send. */
    ui.textLink(barLink, ok ? body : null);
    bay.classList.toggle('is-lit', ok);
  }

  /* ---------------------------------------- what is missing */
  /* The same pattern for a typed field and a budget: aria-invalid on the control (every answer of a budget), and
   * its error, which each of them names in aria-describedby. */
  function flag(name, bad) {
    (field[name] ? [field[name]] : radios(name)).forEach(c => {
      if (bad) c.setAttribute('aria-invalid', 'true'); else c.removeAttribute('aria-invalid');
    });
    error[name].hidden = !bad;
  }
  /* Marks every needed field that is empty and returns the control to send focus to (for a budget its first
   * answer), or null when the text can go. */
  function firstMissing() {
    const missing = NEEDED.filter(k => !filled(k));
    NEEDED.forEach(k => flag(k, missing.indexOf(k) !== -1));
    if (!missing.length) return null;
    return field[missing[0]] || radios(missing[0])[0];
  }

  /* ---------------------------------------- "Your text is ready" */
  /* The heading, the number to send it to, Copy and the Instagram link come up around the text.
   * The bay is an open one, its floor marked out, only while the text is being written. */
  function showReady(on) {
    opened = on;
    form.classList.toggle('is-ready', on);
    bay.classList.toggle('bay--open', !on);
    ready.hidden = !on;
    more.hidden = !on;
    label.hidden = on;
    /* Back to writing: the next "ready" is news again. Copy writes its own result here too. */
    if (!on) status.textContent = '';
  }

  /* ---------------------------------------- wiring */
  /* After anything in the fields has changed. A finished text has a name and a car in it: take either back out
   * and it is being written again. */
  function sync() {
    if (opened && !NEEDED.every(filled)) showReady(false);
    write();
    keep();
  }
  function onEdit(e) {
    const name = e.target && e.target.name;
    if (error[name] && filled(name)) flag(name, false);
    sync();
  }
  form.addEventListener('input', onEdit);
  form.addEventListener('change', onEdit);
  form.addEventListener('submit', e => e.preventDefault());

  /* Runs before ui.js sees the click. A prevented click is left alone there, so nothing opens while a field
   * is missing; otherwise the link carries on as any text link does, with the finished text behind it. */
  go.addEventListener('click', e => {
    const missing = firstMissing();
    if (missing) {
      e.preventDefault();
      showReady(false);
      keep();
      missing.focus();
      return;
    }
    const first = !opened;
    write();
    showReady(true);
    keep();
    /* In one column the form has just folded away: the finished text comes to the top, and reading starts there.
     * Side by side the fields stay where they are, so the ready heading beside them is announced instead. */
    if (first && stacked.matches) {
      readyTitle.focus({ preventScroll: true });
      form.scrollIntoView();
    } else if (first) {
      status.textContent = readyTitle.textContent.replace(/\s+/g, ' ');
    }
  });

  /* Enter in a one-line field: from the name on to the car, from anywhere else the same as the button.
   * Space on the button does what Enter does there: it is a link, and it looks like a button. */
  form.addEventListener('keydown', e => {
    const t = e.target;
    if (!t || e.isComposing || e.keyCode === 229 || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Enter' && !e.shiftKey && t.tagName === 'INPUT') {
      e.preventDefault();
      if (t === field.name) field.want.focus(); else go.click();
    } else if (e.key === ' ' && t === go) {
      e.preventDefault();
      if (!e.repeat) go.click();
    }
  });

  $('[data-rq-edit]').addEventListener('click', () => {
    showReady(false);
    keep();
    fields.focus({ preventScroll: true });
    form.scrollIntoView();
  });

  /* Coming back to the page, the browser may have put the fields back itself: the text follows them. */
  window.addEventListener('pageshow', sync);

  restore();
  sync();
})();
