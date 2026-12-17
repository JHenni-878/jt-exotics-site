/* The guides' Markdown, and only as much of it as a guide needs. No dependencies.
 *
 * A guide is a file in tools/guides/<slug>.md:
 *
 *     ---
 *     title: Lamborghini Urus lease to own: what to know first
 *     description: One or two sentences. Google shows it under the title, and it is the lede on the page.
 *     date: 2026-12-17
 *     updated: 2026-12-20          (optional)
 *     kicker: Model guide          (optional; the small line above the title)
 *     image: urus20w-1.jpg         (optional; a photo in img/, shown under the title and used for link previews)
 *     alt: A white Lamborghini Urus in a dark studio      (needed with image)
 *     cars: urus                   (optional; a row of live cars whose name has this word, "g63|g550" for either,
 *                                   "all" for the featured cars; with no match it shows the featured cars)
 *     ---
 *     A paragraph. **Bold**, *italic*, [a link](/inventory/), [text us](text:).
 *
 *     ## A heading
 *     - a list item
 *     1. a numbered item          (numbered lists show as steps; start an item with **A title.** to give it one)
 *
 *     > A pull quote: one line, set large.
 *
 *     :::compare                  (two boxes side by side: the first is what we don't ask for, the second what we do)
 *     ### The bank wants
 *     - Pay stubs
 *     ### Lease to own asks for
 *     - Your down payment
 *     :::
 *
 *     :::need                     (a list shown as numbered tiles; two to four items)
 *     - **A driver's license.** Any state.
 *     :::
 *
 *     :::note Real talk           (a boxed aside; the words after "note" are its label)
 *     Paragraphs and lists.
 *     :::
 *
 *     :::faq                      (questions that open on a tap)
 *     ### The question?
 *     The answer, in paragraphs or a list.
 *     :::
 *
 * [words](text:) is a text-us link that opens the site's text sheet, the same as every other "Text us" link.
 * Blocks are separated by a blank line. HTML typed into a guide is shown as text, never run. */
'use strict';

const SMS = 'sms:+18329956761?&amp;body=Yo%20Jude!%20Came%20from%20your%20site%2C%20looking%20at%20the%20inventory.';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function parse(src) {
  const text = String(src).replace(/\r\n?/g, '\n');
  const fm = text.match(/^---\n([\s\S]*?)\n---\n?/);
  const meta = {};
  if (fm) fm[1].split('\n').forEach(line => {
    const m = line.match(/^([a-zA-Z]+):\s*(.*?)\s*$/);
    if (m) meta[m[1]] = m[2];
  });
  return { meta, body: fm ? text.slice(fm[0].length) : text };
}

function inline(s) {
  let out = esc(s);
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, words, url) => {
    if (url === 'text:') return '<a class="link" href="' + SMS + '" data-text="general" data-text-sheet>' + words + '</a>';
    if (/^https?:\/\//i.test(url)) return '<a class="link" href="' + url + '" rel="noopener">' + words + '</a>';
    return '<a class="link" href="' + url + '">' + words + '</a>';
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
  return out;
}

const slugify = s => String(s).toLowerCase().replace(/&[a-z]+;/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/* Paragraphs, headings, lists and pull quotes: the plain blocks, separated by blank lines. */
function blocks(text, headings, used) {
  return String(text).trim().split(/\n\s*\n/).map(block => {
    const lines = block.split('\n').map(l => l.trimEnd()).filter(l => l.trim() !== '');
    if (!lines.length) return '';
    const h = lines[0].match(/^(#{2,3})\s+(.*)$/);
    if (h) {
      const level = h[1].length;
      let id = slugify(h[2]) || 'section';
      if (used[id]) id += '-' + (++used[id]); else used[id] = 1;
      headings.push({ level, text: h[2], id });
      const rest = lines.length > 1 ? '\n' + blocks(lines.slice(1).join('\n'), headings, used) : '';
      return '<h' + level + ' id="' + id + '">' + inline(h[2]) + '</h' + level + '>' + rest;
    }
    if (lines.every(l => /^\s*>/.test(l))) return '<blockquote class="guide-quote"><p>' + inline(lines.map(l => l.replace(/^\s*>\s?/, '')).join(' ')) + '</p></blockquote>';
    if (lines.every(l => /^\s*[-*]\s+/.test(l))) return '<ul>\n' + lines.map(l => '  <li>' + inline(l.replace(/^\s*[-*]\s+/, '')) + '</li>').join('\n') + '\n</ul>';
    if (lines.every(l => /^\s*\d+[.)]\s+/.test(l))) return '<ol class="guide-steps">\n' + lines.map(l => '  <li>' + inline(l.replace(/^\s*\d+[.)]\s+/, '')) + '</li>').join('\n') + '\n</ol>';
    return '<p>' + inline(lines.join(' ')) + '</p>';
  }).filter(Boolean).join('\n');
}

/* "### Title" lines split a box into parts: [{ title, text }]. Lines before the first title go in a part with no title. */
function parts(text) {
  const out = [];
  String(text).split('\n').forEach(line => {
    const t = line.match(/^###\s+(.*)$/);
    if (t) out.push({ title: t[1].trim(), lines: [] });
    else if (out.length) out[out.length - 1].lines.push(line);
    else if (line.trim()) out.push({ title: '', lines: [line] });
  });
  return out.map(p => ({ title: p.title, text: p.lines.join('\n').trim() }));
}

const listItems = text => String(text).split('\n').filter(l => l.trim()).map(l => l.match(/^\s*[-*]\s+(.*)$/));

function box(kind, arg, text, problems) {
  const none = [], seen = {};
  if (kind === 'compare') {
    const cols = parts(text);
    if (cols.length !== 2 || cols.some(c => !c.title)) { problems.push(':::compare needs exactly two parts, each starting with "### "'); return ''; }
    return '<div class="guide-compare">\n' + cols.map((c, i) =>
      '  <div class="guide-compare__col guide-compare__col--' + (i ? 'us' : 'them') + '">\n' +
      '    <p class="guide-compare__title">' + inline(c.title) + '</p>\n    ' + blocks(c.text, none, seen) + '\n  </div>').join('\n') + '\n</div>';
  }
  if (kind === 'need') {
    const items = listItems(text);
    if (items.some(m => !m) || items.length < 2 || items.length > 4) { problems.push(':::need takes a list of two to four "- " items and nothing else'); return ''; }
    return '<ul class="guide-need guide-need--' + items.length + '" role="list">\n' + items.map((m, i) =>
      '  <li><span class="guide-need__num" aria-hidden="true">' + String(i + 1).padStart(2, '0') + '</span><p>' + inline(m[1]) + '</p></li>').join('\n') + '\n</ul>';
  }
  if (kind === 'note') {
    return '<aside class="guide-note">\n  <p class="guide-note__label">' + inline(arg || 'Good to know') + '</p>\n  ' + blocks(text, none, seen) + '\n</aside>';
  }
  if (kind === 'faq') {
    const qs = parts(text);
    if (!qs.length || qs.some(q => !q.title || !q.text)) { problems.push(':::faq needs "### " questions, each with an answer under it'); return ''; }
    return '<div class="guide-faq">\n' + qs.map(q =>
      '  <details class="guide-faq__item">\n    <summary class="guide-faq__q">' + inline(q.title) + '</summary>\n' +
      '    <div class="guide-faq__a">' + blocks(q.text, none, seen) + '</div>\n  </details>').join('\n') + '\n</div>';
  }
  problems.push('":::' + kind + '" is not a box a guide can use (compare, need, note, faq)');
  return '';
}

/* Returns { html, headings: [{ level, text, id }], problems: [] }. A problem is a box written wrong; the build and the
 * guide check both stop on one. */
function render(body) {
  const lines = String(body).replace(/\r\n?/g, '\n').split('\n');
  const headings = [], used = {}, problems = [], out = [];
  let buf = [];
  const flush = () => { if (buf.join('').trim()) out.push(blocks(buf.join('\n'), headings, used)); buf = []; };
  for (let i = 0; i < lines.length; i++) {
    if (/^:::\s*$/.test(lines[i])) { problems.push('line ' + (i + 1) + ': a ":::" that closes no box'); continue; }
    const open = lines[i].match(/^:::\s*([a-z]+)\s*(.*?)\s*$/);
    if (!open) { buf.push(lines[i]); continue; }
    flush();
    const inner = [];
    let j = i + 1;
    while (j < lines.length && !/^:::\s*$/.test(lines[j])) {
      if (/^:::\s*[a-z]/.test(lines[j])) break;
      inner.push(lines[j++]);
    }
    if (j >= lines.length || !/^:::\s*$/.test(lines[j])) { problems.push('line ' + (i + 1) + ': ":::' + open[1] + '" is never closed with a ":::" line'); j--; }
    out.push(box(open[1], open[2], inner.join('\n'), problems));
    i = j;
  }
  flush();
  return { html: out.filter(Boolean).join('\n'), headings, problems };
}

module.exports = { parse, render, inline, esc, slugify };
