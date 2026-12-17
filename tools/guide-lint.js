#!/usr/bin/env node
/* Checks guides before they go up:   node tools/guide-lint.js <guide.md> [more.md ...]
 * With no files it checks every guide in tools/guides/. Exits 1 if any rule breaks. No dependencies.
 *
 * A draft that passes here will pass the site check once it is in tools/guides/ and built. The rules:
 *   format    title, description and a date like 2026-12-17 at the top; sections start with "## "; the file name is
 *             lowercase words joined by dashes (it becomes /guides/<name>/); an image: is a photo in img/ and has an
 *             alt:; every ::: box is one tools/lib/md.js knows and is closed
 *   wording   none of the words the business must not use about itself (tools/lib/rules.js); "no income check"
 *             wherever "no credit check" is said; Jude's name stays off (it belongs only in the texts and on
 *             How It Works); nothing that says owners count on a buyer defaulting
 *   prices    no dollar amount at all: prices only ever come from the inventory data, and no buyout math
 *   phone     the only phone number is the business line
 *   links     every local link points at a page that exists on the site
 *   length    a title Google can show whole (about 65 characters before " — JT Exotics" is added), a description of
 *             70 to 170 characters, and a body of at least 350 words (thin pages hurt the whole site)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const md = require('./lib/md');
const { BANNED, NOT_US, OURS, PHONE, MONEY } = require('./lib/rules');

const ROOT = path.join(__dirname, '..');
let files = process.argv.slice(2);
if (!files.length) {
  const dir = path.join(ROOT, 'tools/guides');
  files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /\.md$/i.test(f) && f[0] !== '_').map(f => path.join(dir, f)) : [];
}

function exists(local) {
  let p = local.split('#')[0].split('?')[0];
  if (!p) return true;
  if (/^\/guides\/[a-z0-9-]+\/$/.test(p)) {
    const slug = p.split('/')[2];
    if (fs.existsSync(path.join(ROOT, 'tools/guides', slug + '.md'))) return true;
  }
  const full = path.join(ROOT, p);
  if (!fs.existsSync(full)) return false;
  return fs.statSync(full).isDirectory() ? fs.existsSync(path.join(full, 'index.html')) : true;
}

let failed = 0;
files.forEach(file => {
  const problems = [];
  const warns = [];
  const name = path.basename(file);
  const src = fs.readFileSync(file, 'utf8');
  const { meta, body } = md.parse(src);
  const text = [meta.title || '', meta.description || '', body].join('\n');

  if (!/^[a-z0-9]+(-[a-z0-9]+)*\.md$/.test(name)) problems.push('format: name the file in lowercase words joined by dashes, ending .md');
  ['title', 'description', 'date'].forEach(k => { if (!meta[k]) problems.push('format: needs "' + k + ':" at the top, between the --- lines'); });
  if (meta.date && !/^\d{4}-\d{2}-\d{2}$/.test(meta.date)) problems.push('format: date must look like 2026-12-17');
  if (/^#\s/m.test(body)) problems.push('format: uses a "# " heading; sections start with "## "');
  md.render(body).problems.forEach(p => problems.push('format: ' + p));
  if (meta.image) {
    if (!exists('/img/' + meta.image) || /[\/]/.test(meta.image)) problems.push('format: image ' + meta.image + ' is not a photo in site/img/');
    if (!meta.alt) problems.push('format: image needs "alt:" too, a few words saying what the photo shows');
  } else warns.push('format: no "image:"; a photo from the board under the title makes the guide (and its link preview) much stronger');
  if (meta.cars && !/^[a-z0-9 -]+(\|[a-z0-9 -]+)*$/i.test(meta.cars)) problems.push('format: cars: is words joined by | (like "g63|g550"), or "all"');

  text.split('\n').forEach((line, i) => {
    const said = NOT_US.reduce((l, re) => l.replace(re, ' '), line);
    BANNED.forEach(re => { const m = said.match(re); if (m) problems.push('wording: line ' + (i + 1) + ' uses "' + m[0] + '"'); });
    const money = line.match(MONEY);
    if (money) problems.push('prices: line ' + (i + 1) + ' has a dollar amount (' + money[0].trim() + '). No prices or buyout math in a guide; link the car instead');
    if (/\bjude\b/i.test(line.replace(/\(text:\)/g, ''))) problems.push('wording: line ' + (i + 1) + ' names Jude; say "we" or "JT Exotics"');
    if (/\bdefault/i.test(line) && /\bowner/i.test(line)) warns.push('wording: line ' + (i + 1) + ' mentions owners and default together; never say owners count on a buyer defaulting');
  });
  if (/no credit check/i.test(text) && !/no income check/i.test(text)) problems.push('wording: says "no credit check" without "no income check"');

  PHONE.lastIndex = 0;
  let m;
  while ((m = PHONE.exec(text))) if (m[0].replace(/\D/g, '').slice(-10) !== OURS) problems.push('phone: has a number that is not the business line: ' + m[0]);

  const linkRe = /\[[^\]]+\]\(([^)\s]+)\)/g;
  while ((m = linkRe.exec(body))) {
    const url = m[1];
    if (url === 'text:') continue;
    if (/^https?:\/\//i.test(url)) { if (/github\.io/i.test(url)) problems.push('links: points at the github.io address'); else warns.push('links: links out to ' + url); continue; }
    if (url[0] !== '/') { problems.push('links: "' + url + '" must start with / (or be a full https:// address, or text:)'); continue; }
    if (!exists(url)) problems.push('links: ' + url + ' does not exist on the site');
  }

  if (meta.title && meta.title.length > 65) warns.push('length: the title is ' + meta.title.length + ' characters; Google cuts it off past about 65');
  if (meta.description && (meta.description.length < 70 || meta.description.length > 170)) warns.push('length: the description is ' + meta.description.length + ' characters; aim for 70 to 170');
  const words = body.replace(/^:::.*$/gm, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').split(/\s+/).filter(w => /\w/.test(w)).length;
  if (words < 350) problems.push('length: the body is ' + words + ' words; a guide needs at least 350 to be worth a page');

  console.log((problems.length ? '✗ ' : '✓ ') + path.relative(process.cwd(), file) + '  (' + words + ' words)');
  problems.forEach(p => console.log('    ✗ ' + p));
  warns.forEach(w => console.log('    ! ' + w));
  if (problems.length) failed++;
});
if (!files.length) console.log('No guides to check.');
process.exit(failed ? 1 : 0);
