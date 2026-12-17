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
 *     ---
 *     A paragraph. **Bold**, *italic*, [a link](/inventory/), [text us](text:).
 *
 *     ## A heading
 *     - a list item
 *     1. a numbered item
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

/* Returns { html, headings: [{ level, text, id }] }. */
function render(body) {
  const blocks = String(body).trim().split(/\n\s*\n/);
  const headings = [];
  const used = {};
  const html = blocks.map(block => {
    const lines = block.split('\n').map(l => l.trimEnd()).filter(l => l.trim() !== '');
    if (!lines.length) return '';
    const h = lines[0].match(/^(#{2,3})\s+(.*)$/);
    if (h && lines.length === 1) {
      const level = h[1].length;
      let id = slugify(h[2]) || 'section';
      if (used[id]) id += '-' + (++used[id]); else used[id] = 1;
      headings.push({ level, text: h[2], id });
      return '<h' + level + ' id="' + id + '">' + inline(h[2]) + '</h' + level + '>';
    }
    if (lines.every(l => /^\s*[-*]\s+/.test(l))) return '<ul>\n' + lines.map(l => '  <li>' + inline(l.replace(/^\s*[-*]\s+/, '')) + '</li>').join('\n') + '\n</ul>';
    if (lines.every(l => /^\s*\d+[.)]\s+/.test(l))) return '<ol>\n' + lines.map(l => '  <li>' + inline(l.replace(/^\s*\d+[.)]\s+/, '')) + '</li>').join('\n') + '\n</ol>';
    return '<p>' + inline(lines.join(' ')) + '</p>';
  }).filter(Boolean).join('\n');
  return { html, headings };
}

module.exports = { parse, render, inline, esc, slugify };
