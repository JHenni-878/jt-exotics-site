/* Lease Out Your Car: an owner's answers write a text to JT Exotics as they are given, and the button opens it.
 *
 * The same pattern as the request form (request.js): the button is an ordinary text link (CONTRACT.md 8.4), so ui.js
 * sends it straight to Messages on a phone and opens the text sheet at a desk. This file keeps the link's message
 * current (JT.msg.owner), stops the click while a needed answer is missing, and then brings up "Your text is ready"
 * with the ways to send it by hand. Nothing leaves the page. sessionStorage keeps the answers for this tab.
 *
 * One more thing happens here: on this page a general "Text us" (header, menu, footer, phone bar) is an owner
 * writing in, so those links open with the owner's line and not the buyer's.
 */
(function () {
  'use strict';
  const JT = window.JT, ui = JT && JT.ui, form = document.querySelector('[data-ow]');
  if (!ui || !form) return;

  const $ = sel => form.querySelector(sel);
  const $$ = sel => Array.from(form.querySelectorAll(sel));
  const KEY = 'jt.owner.v1';
  /* Typed, in the order they stand; picked; and the ones the text cannot go without. */
  const TYPED = ['name', 'car', 'miles', 'city'], PICKED = ['owe', 'buyout', 'why'], NEEDED = ['name', 'car', 'miles', 'city', 'owe'];
  const field = {}, error = {};
  TYPED.forEach(k => { field[k] = $('#ow-' + k); });
  NEEDED.forEach(k => { error[k] = $('#ow-' + k + '-err'); });
  const fields = $('[data-ow-fields]'), bay = $('[data-ow-bay]'), label = $('[data-ow-label]');
  const ready = $('[data-ow-ready]'), readyTitle = $('[data-ow-ready-title]'), next = $('[data-ow-next]');
  const more = $('[data-ow-more]'), go = $('[data-ow-go]');
  const barLink = document.querySelector('[data-textbar-link]'), status = $('[data-text-status]');
  /* What a text from this page says before the form is filled in. */
  const opener = JT.msg.owner({});
  /* One column: the fields fold away for the finished text (request.css). Side by side they stay. */
  const stacked = window.matchMedia('(max-width: 767.98px)');
  /* One text node, rewritten in place: the text changes on every keystroke without adding or removing nodes. */
  const message = $('[data-text-message]').appendChild(document.createTextNode(''));
  let opened = false;   // "Your text is ready" is showing

  const radios = name => $$('input[type="radio"]').filter(r => r.name === name);
  const picked = name => { const r = radios(name).filter(x => x.checked)[0]; return r ? r.value : ''; };
  /* A typed field is filled when it holds more than spaces; a picked one when one answer is on. */
  const filled = name => (field[name] ? field[name].value.trim() !== '' : picked(name) !== '');
  const read = () => {
    const o = {};
    TYPED.forEach(k => { o[k] = field[k].value; });
    PICKED.forEach(k => { o[k] = picked(k); });
    return o;
  };

  /* ---------------------------------------- kept for this tab only */
  function kept() {
    try { const o = JSON.parse(sessionStorage.getItem(KEY)); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  }
  function keep() {
    try { sessionStorage.setItem(KEY, JSON.stringify(Object.assign(read(), { opened: opened }))); } catch (e) { /* storage is off: the form works the same */ }
  }
  function restore() {
    const was = kept();
    let nav = null;
    TYPED.forEach(k => { if (typeof was[k] === 'string' && was[k]) field[k].value = was[k]; });
    PICKED.forEach(k => radios(k).forEach(r => { if (r.value === was[k]) r.checked = true; }));
    /* A reload, or the way back to this page, returns to the finished text when that is where they left it.
     * Arriving any other way starts at the fields, with their answers in them. */
    try { nav = performance.getEntriesByType('navigation')[0]; } catch (e) { nav = null; }
    const again = !!nav && (nav.type === 'reload' || nav.type === 'back_forward');
    if (was.opened === true && again && NEEDED.every(filled)) showReady(true);
  }

  /* ---------------------------------------- the text, as it stands */
  function write() {
    const body = JT.msg.owner(read()), ok = NEEDED.every(filled);
    if (message.nodeValue !== body) message.nodeValue = body;
    $$('[data-ow-send]').forEach(a => ui.textLink(a, body));
    /* The phone's text bar sends the finished text once there is one, and the owner's opening line until then. */
    ui.textLink(barLink, ok ? body : opener);
    bay.classList.toggle('is-lit', ok);
  }
  /* Every general text link outside the form: the header's, the menu's, the footer's, the number in the answers. */
  function general() {
    Array.from(document.querySelectorAll('[data-text="general"]')).forEach(a => {
      if (!form.contains(a) && a !== barLink) ui.textLink(a, opener);
    });
  }

  /* ---------------------------------------- what is missing */
  /* The same pattern for a typed field and a picked one: aria-invalid on the control (every answer of a group),
   * and its error, which each of them names in aria-describedby. */
  function flag(name, bad) {
    (field[name] ? [field[name]] : radios(name)).forEach(c => {
      if (bad) c.setAttribute('aria-invalid', 'true'); else c.removeAttribute('aria-invalid');
    });
    error[name].hidden = !bad;
  }
  /* Marks every needed answer that is missing and returns the control to send focus to (for a group its first
   * answer), or null when the text can go. */
  function firstMissing() {
    const missing = NEEDED.filter(k => !filled(k));
    NEEDED.forEach(k => flag(k, missing.indexOf(k) !== -1));
    if (!missing.length) return null;
    return field[missing[0]] || radios(missing[0])[0];
  }

  /* ---------------------------------------- "Your text is ready" */
  /* The heading, the number to send it to, what happens next, Copy and the Instagram link come up around the text.
   * The bay is an open one, its floor marked out, only while the text is being written. */
  function showReady(on) {
    opened = on;
    form.classList.toggle('is-ready', on);
    bay.classList.toggle('bay--open', !on);
    ready.hidden = !on;
    next.hidden = !on;
    more.hidden = !on;
    label.hidden = on;
    /* Back to writing: the next "ready" is news again. Copy writes its own result here too. */
    if (!on) status.textContent = '';
  }

  /* ---------------------------------------- wiring */
  /* After anything in the fields has changed. A finished text has every needed answer in it: take one back out
   * and it is being written again. */
  function sync() {
    if (opened && !NEEDED.every(filled)) showReady(false);
    /* Enter in the last typed field goes on to the money-owed question, or sends once that is answered:
     * the phone's key is labelled for whichever it will do. */
    field.city.enterKeyHint = picked('owe') ? 'go' : 'next';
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

  /* Runs before ui.js sees the click. A prevented click is left alone there, so nothing opens while an answer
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

  /* Enter in a typed field goes on to the next one. From the last of them it goes to the first question still to
   * answer, and once nothing needed is missing it is the same as the button, as it is from any of the answers.
   * Space on the button does what Enter does there: it is a link, and it looks like a button. */
  form.addEventListener('keydown', e => {
    const t = e.target;
    if (!t || e.isComposing || e.keyCode === 229 || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Enter' && !e.shiftKey && t.tagName === 'INPUT') {
      e.preventDefault();
      const i = TYPED.indexOf(t.name), after = i === -1 ? null : field[TYPED[i + 1]];
      const open = PICKED.filter(k => NEEDED.indexOf(k) !== -1 && !filled(k))[0];
      if (after) after.focus();
      else if (i !== -1 && open) radios(open)[0].focus();
      else go.click();
    } else if (e.key === ' ' && t === go) {
      e.preventDefault();
      if (!e.repeat) go.click();
    }
  });

  $('[data-ow-edit]').addEventListener('click', () => {
    showReady(false);
    keep();
    fields.focus({ preventScroll: true });
    form.scrollIntoView();
  });

  /* Coming back to the page, the browser may have put the fields back itself: the text follows them. */
  window.addEventListener('pageshow', sync);

  general();
  restore();
  sync();
})();
