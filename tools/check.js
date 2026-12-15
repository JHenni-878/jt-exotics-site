#!/usr/bin/env node
/* JT Exotics site check. Run before every push:   node tools/check.js
 * Exits 1 if any rule that must never break is broken. No dependencies.
 *
 * Rules (each one exists because breaking it costs money, privacy or credibility):
 *   noindex      every page carries the noindex tag (it stays until the lease-facilitator licence is filed)
 *   wording      none of the words the business must not use about itself appear anywhere that is served
 *   phone        the only phone number on the site is the business line
 *   prices       no price is typed into a page: prices only ever come from the inventory data
 *   links        every local link, script, stylesheet and image a page points at exists
 *   preview      the local-only sample data (_preview/) is not tracked and not referenced by pages
 *   external     no third-party scripts; the only outside stylesheet is Google Fonts
 *   structure    every page has a title, description, viewport, language, link-preview image and at most one h1
 *   syntax       every script parses
 *   build        the generated files are up to date (tools/build.js --check)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const ROOT = path.join(__dirname, '..');
const rel = p => path.relative(ROOT, p).split(path.sep).join('/');
const read = p => fs.readFileSync(p, 'utf8');
const exists = p => fs.existsSync(p);

const problems = [];
const warnings = [];
const bad = (rule, file, msg) => problems.push('[' + rule + '] ' + file + ': ' + msg);
const warn = (rule, file, msg) => warnings.push('[' + rule + '] ' + file + ': ' + msg);

const SKIP = new Set(['.git', 'node_modules', '_preview', 'tools', 'docs']);
function walk(dir, out) {
  out = out || [];
  fs.readdirSync(dir, { withFileTypes: true }).forEach(d => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) { if (!SKIP.has(d.name) && d.name !== 't') walk(p, out); }
    else out.push(p);
  });
  return out;
}
const served = walk(ROOT).filter(f => !/(^|\/)\.[^/]+$/.test(rel(f)) && rel(f) !== 'README.md');
const pages = served.filter(f => /\.html$/i.test(f));
const textFiles = served.filter(f => /\.(html|js|css|json|txt|xml|webmanifest|svg)$/i.test(f));
const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/* ---- wording ------------------------------------------------------------------------------- */
const BANNED = [/\blicensed\b/i, /\bauthori[sz]ed\b/i, /\bguaranteed\b/i, /\bapproved\b/i, /\bdealerships?\b/i, /\bdealers?\b/i,
  /\bfinanc/i, /\blenders?\b/i, /\bloans?\b/i];
/* The sentences where a banned word is about someone else, not JT Exotics (Revision 1, How It Works):
 * "Who it's not for" (a dealership) and option 3 (no loan to pay off). */
const NOT_US = [/a dealership will give you/gi, /No loan to pay off/g];
textFiles.forEach(f => {
  const text = read(f);
  text.split('\n').forEach((line, i) => {
    const said = NOT_US.reduce((l, re) => l.replace(re, ' '), line);
    BANNED.forEach(re => { const m = said.match(re); if (m) bad('wording', rel(f) + ':' + (i + 1), 'uses "' + m[0] + '"'); });
  });
});

/* ---- phone --------------------------------------------------------------------------------- */
const OURS = '8329956761';
const PHONE = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)\s?|\b\d{3}[\s.-])\d{3}[\s.-]\d{4}\b|\+1\d{10}\b|(?:tel|sms):\+?\d{7,}/g;
textFiles.forEach(f => {
  const text = read(f);
  let m;
  PHONE.lastIndex = 0;
  while ((m = PHONE.exec(text))) {
    const digits = m[0].replace(/\D/g, '');
    if (digits.slice(-10) !== OURS) bad('phone', rel(f) + ':' + lineOf(text, m.index), 'has a phone number that is not the business line: ' + m[0]);
  }
});

/* ---- pages --------------------------------------------------------------------------------- */
/* Amounts that are wording, not car prices: the delivery range and the request form's budget choices on every page,
 * plus a page's own fixed lines (Revision 1: the request page's minimums and How It Works' worked example). */
const ALLOWED_MONEY = ['$800 to $1,400', '$15K–$25K', '$25K–$35K', '$35K–$50K', '$50K+', '$2,000–$3,000', '$3,000–$5,000', '$5,000+'];
const PAGE_MONEY = {
  'request/index.html': ['$15,000 down and $2,000 a month'],
  'how-it-works/index.html': ['$100,000', '$40,000', '$60,000']
};
const stripCode = html => html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
const decode = s => s.replace(/&ndash;/g, '–').replace(/&#8211;/g, '–').replace(/&amp;/g, '&').replace(/&#36;/g, '$');

function resolveLocal(url) {
  let p = url.split('#')[0].split('?')[0];
  if (!p) return true;
  try { p = decodeURIComponent(p); } catch (e) {}
  const full = path.join(ROOT, p);
  if (!exists(full)) return false;
  return fs.statSync(full).isDirectory() ? exists(path.join(full, 'index.html')) : true;
}
function checkUrl(url, file, kind) {
  url = url.trim();
  if (!url || /^(#|data:|mailto:|sms:|tel:|javascript:|about:|blob:)/i.test(url)) return;
  if (/^https?:\/\//i.test(url) || /^\/\//.test(url)) {
    let host = '';
    try { host = new URL(url.replace(/^\/\//, 'https://')).hostname; } catch (e) { bad('links', file, 'unreadable address ' + url); return; }
    if (host === 'jtexotics.co' || host === 'www.jtexotics.co') {
      const local = new URL(url.replace(/^\/\//, 'https://')).pathname;
      if (!resolveLocal(local) && !/^\/assets\/og\//.test(local)) bad('links', file, url + ' does not exist in the site');
      else if (!resolveLocal(local)) warn('links', file, url + ' has not been drawn yet (run the build with Chrome available)');
      return;
    }
    if (/github\.io$/.test(host)) { bad('links', file, 'points at the github.io address, which must never be shared'); return; }
    const fontHost = host === 'fonts.googleapis.com' || host === 'fonts.gstatic.com';
    if (kind === 'script') bad('external', file, 'loads a script from ' + host);
    else if (kind === 'style' && !fontHost) bad('external', file, 'loads a stylesheet from ' + host);
    else if (kind === 'img') bad('external', file, 'loads an image from ' + host);
    else if (kind === 'a' && !/(^|\.)instagram\.com$|^ig\.me$/.test(host)) warn('external', file, 'links out to ' + host);
    return;
  }
  if (url[0] !== '/') { bad('links', file, 'uses a relative address "' + url + '": start local addresses with / so they work from every folder'); return; }
  if (/^\/_preview\//.test(url)) { bad('preview', file, 'points at local-only preview data: ' + url); return; }
  if (!resolveLocal(url)) bad('links', file, url + ' does not exist');
}

pages.forEach(f => {
  const name = rel(f);
  const html = read(f);
  if (!/<meta\s+name=["']robots["']\s+content=["'][^"']*noindex[^"']*["']/i.test(html)) bad('noindex', name, 'is missing <meta name="robots" content="noindex, nofollow">');
  if (!/<html[^>]*\slang=/i.test(html)) bad('structure', name, 'has no lang attribute on <html>');
  if (!/<title>[^<]+<\/title>/i.test(html)) bad('structure', name, 'has no <title>');
  if (!/<meta\s+name=["']viewport["']/i.test(html)) bad('structure', name, 'has no viewport tag');
  if (name !== '404.html' && !/<meta\s+name=["']description["']\s+content=["'][^"']+["']/i.test(html)) bad('structure', name, 'has no description');
  if (name !== '404.html' && !/<meta\s+property=["']og:image["']/i.test(html)) bad('structure', name, 'has no link-preview image tag (og:image)');
  const h1 = (stripCode(html).match(/<h1[\s>]/gi) || []).length;
  if (h1 > 1) bad('structure', name, 'has ' + h1 + ' h1 headings; a page gets one');
  if (h1 === 0) warn('structure', name, 'has no h1 in its static HTML');
  ['head', 'header', 'footer', 'meta'].forEach(k => {
    const open = (html.match(new RegExp('<!--\\s*jt:' + k + '\\s*-->', 'g')) || []).length;
    const close = (html.match(new RegExp('<!--\\s*/jt:' + k + '\\s*-->', 'g')) || []).length;
    if (open !== close) bad('structure', name, 'has an unclosed <!-- jt:' + k + ' --> block');
  });
  const ids = {};
  (stripCode(html).match(/\sid=["']([^"']+)["']/g) || []).forEach(s => { const id = s.replace(/^\sid=["']|["']$/g, ''); ids[id] = (ids[id] || 0) + 1; });
  Object.keys(ids).filter(id => ids[id] > 1).forEach(id => bad('structure', name, 'uses id="' + id + '" ' + ids[id] + ' times'));

  let text = decode(stripCode(html).replace(/<[^>]+>/g, ' '));
  ALLOWED_MONEY.concat(PAGE_MONEY[name] || []).forEach(a => { text = text.split(a).join(' '); });
  const price = text.match(/\$\s?\d[\d,.]*\s?[kK]?/);
  if (price) bad('prices', name, 'has a price typed into the page (' + price[0].trim() + '). Prices come from the inventory data only.');

  let m;
  /* Look at tags in the markup only: drop comments and whatever sits inside <script> / <style>. */
  const markup = html.replace(/<!--[\s\S]*?-->/g, '').replace(/(<script\b[^>]*>)[\s\S]*?(<\/script>)/gi, '$1$2').replace(/(<style\b[^>]*>)[\s\S]*?(<\/style>)/gi, '$1$2');
  const tagRe = /<(script|link|img|a|source|video|iframe|form)\b([^>]*)>/gi;
  while ((m = tagRe.exec(markup))) {
    const tag = m[1].toLowerCase(), attrs = m[2];
    const attr = n => { const a = attrs.match(new RegExp('\\s' + n + '\\s*=\\s*"([^"]*)"', 'i')) || attrs.match(new RegExp('\\s' + n + "\\s*=\\s*'([^']*)'", 'i')); return a ? a[1] : null; };
    if (tag === 'iframe') { bad('external', name, 'embeds an iframe'); continue; }
    if (tag === 'form' && attr('action') && /^https?:/i.test(attr('action'))) bad('external', name, 'has a form that posts to ' + attr('action'));
    if (tag === 'script' && attr('src') !== null) checkUrl(attr('src'), name, 'script');
    if (tag === 'link' && attr('href') !== null) {
      const r = (attr('rel') || '').toLowerCase();
      if (r.indexOf('canonical') !== -1) continue;
      checkUrl(attr('href'), name, r.indexOf('stylesheet') !== -1 ? 'style' : (r.indexOf('preconnect') !== -1 || r.indexOf('dns-prefetch') !== -1 ? 'hint' : 'asset'));
    }
    if ((tag === 'img' || tag === 'source' || tag === 'video') && attr('src')) checkUrl(attr('src'), name, 'img');
    if ((tag === 'img' || tag === 'source') && attr('srcset')) attr('srcset').split(',').forEach(s => checkUrl(s.trim().split(/\s+/)[0], name, 'img'));
    if (tag === 'video' && attr('poster')) checkUrl(attr('poster'), name, 'img');
    if (tag === 'a' && attr('href') !== null) checkUrl(attr('href'), name, 'a');
    if (tag === 'img' && attr('alt') === null) bad('structure', name, 'has an <img> with no alt text: ' + m[0].slice(0, 80));
    if (tag === 'a' && attr('target') === '_blank' && !/noopener/.test(attr('rel') || '')) bad('structure', name, 'opens a new tab without rel="noopener": ' + m[0].slice(0, 80));
  }
  const og = html.match(/<meta\s+property=["']og:image["']\s+content=["']([^"']+)["']/i);
  if (og) { if (!/^https:\/\/jtexotics\.co\//.test(og[1])) bad('structure', name, 'og:image must be a full https://jtexotics.co/ address'); else checkUrl(og[1], name, 'asset'); }
});

/* ---- stylesheets: url() references --------------------------------------------------------- */
served.filter(f => /\.css$/i.test(f)).forEach(f => {
  const css = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
  let m; const re = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
  while ((m = re.exec(css))) {
    const u = m[2].trim();
    if (/^(data:|#)/.test(u)) continue;
    if (/^https?:/i.test(u)) { bad('external', rel(f), 'loads ' + u); continue; }
    if (u[0] !== '/') { bad('links', rel(f), 'uses a relative address in url(' + u + ')'); continue; }
    if (!resolveLocal(u)) bad('links', rel(f), 'url(' + u + ') does not exist');
  }
  if (/@import/i.test(css)) bad('external', rel(f), 'uses @import; link stylesheets from the page instead');
});

/* ---- preview data stays local --------------------------------------------------------------- */
try {
  const tracked = cp.execFileSync('git', ['ls-files', '_preview'], { cwd: ROOT, encoding: 'utf8' }).trim();
  if (tracked) bad('preview', '_preview/', 'has tracked files; it must stay local: ' + tracked.split('\n').slice(0, 3).join(', '));
} catch (e) { warn('preview', '_preview/', 'could not ask git what is tracked'); }
if (!exists(path.join(ROOT, '.gitignore')) || !/^_preview\/?$/m.test(read(path.join(ROOT, '.gitignore')))) bad('preview', '.gitignore', 'must list _preview/');
textFiles.forEach(f => {
  const n = rel(f);
  if (n === 'assets/js/jt.js' || n === 'assets/js/ui.js') return;
  if (/_preview/.test(read(f))) bad('preview', n, 'mentions _preview; only jt.js and ui.js may, and only on localhost');
});
const jt = exists(path.join(ROOT, 'assets/js/jt.js')) ? read(path.join(ROOT, 'assets/js/jt.js')) : '';
if (jt && !/isLocal\s*=\s*hasDOM\s*&&/.test(jt)) bad('preview', 'assets/js/jt.js', 'the localhost guard around preview mode has changed; check that sample cars can never load on the live site');

/* ---- baked data must not carry anything private-looking ------------------------------------- */
const data = exists(path.join(ROOT, 'assets/js/inventory-data.js')) ? read(path.join(ROOT, 'assets/js/inventory-data.js')) : '';
[/\bowner\s*net\b/i, /\bmark-?up\b/i, /\bmy cut\b/i, /\bcommission\b/i, /\bVIN\b\s*[:#]/, /\bplate\b\s*[:#]/i, /\blien\b/i].forEach(re => {
  const body = data.slice(data.indexOf('window.JT_BAKED'));
  const m = body.match(re);
  if (m) bad('privacy', 'assets/js/inventory-data.js', 'contains "' + m[0] + '", which reads like private deal information');
});

/* ---- scripts parse --------------------------------------------------------------------------- */
served.filter(f => /\.js$/i.test(f)).forEach(f => {
  const r = cp.spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status !== 0) bad('syntax', rel(f), (r.stderr || '').split('\n').slice(0, 4).join(' | '));
  if (/\bdebugger\b/.test(read(f))) bad('syntax', rel(f), 'has a debugger statement');
});

/* ---- tests + build freshness ----------------------------------------------------------------- */
const t = cp.spawnSync(process.execPath, [path.join(__dirname, 'test.js')], { encoding: 'utf8' });
if (t.status !== 0) bad('tests', 'tools/test.js', (t.stdout + t.stderr).trim().split('\n').slice(-6).join(' | '));
const b = cp.spawnSync(process.execPath, [path.join(__dirname, 'build.js'), '--check'], { encoding: 'utf8' });
if (b.status !== 0) bad('build', 'tools/build.js --check', 'generated files are out of date or the build has errors. Run: node tools/build.js\n' + (b.stdout || '').trim().split('\n').filter(l => /^\s{4}|ERRORS|OUT OF DATE/.test(l)).slice(0, 14).join('\n'));

/* ---- report ---------------------------------------------------------------------------------- */
const line = '─'.repeat(60);
console.log(line);
console.log('JT Exotics check: ' + pages.length + ' pages, ' + textFiles.length + ' text files');
if (warnings.length) console.log('  notes:\n' + warnings.map(w => '    ! ' + w).join('\n'));
if (problems.length) console.log('  PROBLEMS:\n' + problems.map(p => '    ✗ ' + p).join('\n'));
else console.log('  ✓ all rules pass');
console.log(line);
process.exit(problems.length ? 1 : 0);
