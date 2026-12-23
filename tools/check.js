#!/usr/bin/env node
/* JT Exotics site check. Run before every push:   node tools/check.js
 * Exits 1 if any rule that must never break is broken. No dependencies.
 *
 * Rules (each one exists because breaking it costs money, privacy or credibility):
 *   index        Google may list every page: no page carries noindex but the 404 page and cars/index.html (the
 *                template for a car that is only in the sheet), which must; robots.txt allows the site and names
 *                the sitemap; sitemap.xml lists every listable page and nothing that does not exist
 *                (noindex came off on Dec 17 2026, Jude's call)
 *   wording      none of the words the business must not use about itself appear anywhere that is served
 *   phone        the only phone number on the site is the business line
 *   prices       no price is typed into a page: prices only ever come from the inventory data
 *   links        every local link, script, stylesheet and image a page points at exists
 *   preview      the local-only sample data (_preview/) is not tracked and not referenced by pages
 *   external     no third-party scripts but Cloudflare's visitor-stats beacon; the only outside stylesheet is Google Fonts
 *   structure    every page has a title, description, viewport, language, link-preview image and at most one h1
 *   syntax       every script parses
 *   video        every clip a car names is in vid/ with its poster, nothing else is in vid/, each clip meets the
 *                clip spec (tools/lib/mp4.js), a car says silent:true exactly when its clip has no sound, and the
 *                clips' labels carry no price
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
const { BANNED, NOT_US, OURS, PHONE } = require('./lib/rules');
textFiles.forEach(f => {
  const text = read(f);
  text.split('\n').forEach((line, i) => {
    const said = NOT_US.reduce((l, re) => l.replace(re, ' '), line);
    BANNED.forEach(re => { const m = said.match(re); if (m) bad('wording', rel(f) + ':' + (i + 1), 'uses "' + m[0] + '"'); });
  });
});

/* ---- phone --------------------------------------------------------------------------------- */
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
 * plus a page's own fixed lines (the request page's minimums). How It Works carries no dollar amounts, so any
 * amount typed there fails. */
const ALLOWED_MONEY = ['$800 to $1,400', '$15K–$25K', '$25K–$35K', '$35K–$50K', '$50K+', '$2,000–$3,000', '$3,000–$5,000', '$5,000+'];
const PAGE_MONEY = {
  'request/index.html': ['$15,000 down and $2,000 a month']
};
/* The owner page says nothing about what a car makes or what the service costs: those are worked out per car, by
 * text. So no dollar amount at all (not even the ones allowed elsewhere) and no percentage. */
const NO_MONEY = new Set(['lease-out-your-car/index.html']);
const stripCode = html => html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
const decode = s => s.replace(/&nbsp;|&#160;/g, ' ').replace(/&ndash;/g, '–').replace(/&#8211;/g, '–').replace(/&amp;/g, '&').replace(/&#36;/g, '$');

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
    /* Cloudflare Web Analytics: visitor counts with no cookies, set up in the Cloudflare account that holds the domain. */
    const beacon = host === 'static.cloudflareinsights.com' && /^\/beacon\.min\.js$/.test(new URL(url.replace(/^\/\//, 'https://')).pathname);
    if (kind === 'script' && !beacon) bad('external', file, 'loads a script from ' + host);
    else if (kind === 'style' && !fontHost) bad('external', file, 'loads a stylesheet from ' + host);
    else if (kind === 'img') bad('external', file, 'loads an image from ' + host);
    else if (kind === 'a' && !/(^|\.)instagram\.com$|^ig\.me$/.test(host)) warn('external', file, 'links out to ' + host);
    return;
  }
  if (url[0] !== '/') { bad('links', file, 'uses a relative address "' + url + '": start local addresses with / so they work from every folder'); return; }
  if (/^\/_preview\//.test(url)) { bad('preview', file, 'points at local-only preview data: ' + url); return; }
  if (!resolveLocal(url)) bad('links', file, url + ' does not exist');
}

/* The pages Google must never list: the not-found page, and the template a sheet-only car is shown in. */
const UNLISTED = new Set(['404.html', 'cars/index.html']);

pages.forEach(f => {
  const name = rel(f);
  const html = read(f);
  const hidden = /<meta\s+name=["']robots["']\s+content=["'][^"']*noindex[^"']*["']/i.test(html);
  if (UNLISTED.has(name) && !hidden) bad('index', name, 'must carry <meta name="robots" content="noindex"> (Google should never list it)');
  if (!UNLISTED.has(name) && hidden) bad('index', name, 'carries noindex, so Google will never list it. Take it out (the site is open to Google since Dec 17 2026)');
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
  if (NO_MONEY.has(name)) {
    const amount = decode(stripCode(html).replace(/<[^>]+>/g, ' ')).match(/\$\s?\d[\d,.]*\s?[kK]?|\d[\d,.]*\s?(?:%|percent\b)|\b\d[\d,.]*\s?(?:grand|dollars|bucks)\b/i);
    if (amount) bad('prices', name, 'has an amount on the owner page (' + amount[0].trim() + '). That page carries no dollar amounts and no percentages: numbers are worked out per car, by text.');
  }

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

/* ---- robots.txt + sitemap.xml ----------------------------------------------------------------- */
(function checkIndex() {
  const robotsFile = path.join(ROOT, 'robots.txt');
  if (!exists(robotsFile)) bad('index', 'robots.txt', 'is missing');
  else {
    const robots = read(robotsFile);
    if (/^\s*Disallow:\s*\/\s*$/im.test(robots)) bad('index', 'robots.txt', 'blocks the whole site (Disallow: /)');
    if (!/^\s*Sitemap:\s*https:\/\/jtexotics\.co\/sitemap\.xml\s*$/im.test(robots)) bad('index', 'robots.txt', 'must name the sitemap: Sitemap: https://jtexotics.co/sitemap.xml');
  }
  const mapFile = path.join(ROOT, 'sitemap.xml');
  if (!exists(mapFile)) { bad('index', 'sitemap.xml', 'is missing (node tools/build.js writes it)'); return; }
  const locs = (read(mapFile).match(/<loc>[^<]+<\/loc>/g) || []).map(l => l.replace(/<\/?loc>/g, ''));
  const listed = new Set();
  locs.forEach(u => {
    if (!/^https:\/\/jtexotics\.co\//.test(u)) { bad('index', 'sitemap.xml', 'lists an address off the site: ' + u); return; }
    const p = u.replace(/^https:\/\/jtexotics\.co/, '');
    listed.add(p);
    if (!resolveLocal(p)) bad('index', 'sitemap.xml', 'lists ' + u + ', which does not exist');
    else if (UNLISTED.has(rel(path.join(ROOT, p, /\/$/.test(p) ? 'index.html' : '')))) bad('index', 'sitemap.xml', 'lists ' + u + ', which Google must not list');
  });
  pages.map(rel).filter(n => /(^|\/)index\.html$/.test(n) && !UNLISTED.has(n)).forEach(n => {
    const p = '/' + n.replace(/index\.html$/, '');
    if (!listed.has(p)) bad('index', 'sitemap.xml', 'leaves out ' + p + ' (run: node tools/build.js)');
  });
})();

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

/* ---- clips: vid/<stem>.mp4 + vid/<stem>.jpg for every video:"<stem>.mp4" in the baked list ------- */
/* With no video field and no vid/ folder there is nothing to look at, and nothing here is loaded. */
(function checkClips() {
  const vidDir = path.join(ROOT, 'vid');
  const dataFile = path.join(ROOT, 'assets/js/inventory-data.js');
  let baked = [];
  try {
    const sandbox = { window: {} };
    require('vm').runInNewContext(read(dataFile), sandbox, { filename: dataFile });
    baked = Array.isArray(sandbox.window.JT_BAKED) ? sandbox.window.JT_BAKED : [];
  } catch (e) { return; }   // the build reports a broken inventory file
  const named = {};
  const listing = exists(vidDir) ? fs.readdirSync(vidDir) : [];
  /* Exact names only: the Mac's disk ignores case, GitHub Pages does not. */
  const has = (f, where) => {
    if (listing.indexOf(f) >= 0) return true;
    const near = listing.find(x => x.toLowerCase() === f.toLowerCase());
    if (near) { named[near] = where; if (f in silent) silent[near] = silent[f]; bad('video', where, 'names vid/' + f + ' but the file is vid/' + near + ' (the case must match exactly)'); }
    else bad('video', where, (/\.jpg$/i.test(f) ? 'has no poster vid/' : 'names vid/') + f + (/\.jpg$/i.test(f) ? '' : ', which does not exist'));
    return false;
  };
  const silent = {};   // clip file -> does its car say silent:true
  baked.forEach((b, i) => {
    if (!b) return;
    const where = 'assets/js/inventory-data.js entry ' + (i + 1) + (b.car ? ' (' + b.car + ')' : '');
    const quiet = b.silent !== undefined && b.silent !== null && b.silent !== false;
    if (quiet && b.silent !== true) bad('video', where, 'silent must be true or left out (got ' + JSON.stringify(b.silent) + ')');
    if (b.video === undefined || b.video === null || b.video === '') {
      if (b.silent === true) bad('video', where, 'says silent:true but has no video; silent:true goes only next to video:"<stem>.mp4"');
      return;
    }
    const file = String(b.video).trim();
    if (!/^[a-z0-9][a-z0-9._-]*\.mp4$/i.test(file)) { bad('video', where, 'video must be a plain file name ending in .mp4, like "m4csl.mp4" (got "' + b.video + '")'); return; }
    const poster = file.replace(/\.mp4$/i, '.jpg');
    if (named[file]) bad('video', where, 'uses the clip ' + file + ', which ' + named[file] + ' already uses');
    named[file] = where;
    named[poster] = where;
    silent[file] = b.silent === true;
    has(file, where);
    has(poster, where);
  });
  const files = listing.filter(f => f !== '.DS_Store');
  files.forEach(f => {
    if (f[0] === '.') bad('video', 'vid/' + f, 'is a hidden file (a stopped tools/video.js run leaves these behind); delete it, GitHub Pages would publish it');
    else if (!named[f]) bad('video', 'vid/' + f, 'is not named by any car in inventory-data.js (remove it, or add video:"' + f.replace(/\.jpg$/i, '.mp4') + '" to its car)');
  });
  const clips = files.filter(f => /\.mp4$/i.test(f) && named[f]);
  if (!clips.length) return;
  let mp4 = null;
  try { mp4 = require('./lib/mp4.js'); } catch (e) {
    bad('video', 'tools/lib/mp4.js', 'is missing or does not load, so the ' + clips.length + ' clip(s) in vid/ cannot be checked: ' + String(e.message || e).split('\n')[0]);
    return;
  }
  clips.forEach(f => {
    const file = path.join(vidDir, f);
    let r;
    try { r = mp4.inspect(file); } catch (e) { bad('video', 'vid/' + f, 'could not be read: ' + e.message); return; }
    if (!r || !r.ok) (r && r.problems && r.problems.length ? r.problems : ['does not meet the clip spec']).forEach(p => bad('video', 'vid/' + f, p));
    else if (r.bytes > 6 * 1024 * 1024) warn('video', 'vid/' + f, 'is ' + (r.bytes / 1048576).toFixed(1) + ' MB; aim for 6 MB or less so it starts fast on a phone');
    /* The flag must match the file: the viewer hides its Sound button on a silent:true clip, and shows it on any other.
       Only once the clip's tracks were read: a file that is not an MP4 at all has no sound to judge. */
    const tracksRead = r && (r.videoCodec || r.duration);
    if (tracksRead && r.audioCodec && silent[f]) bad('video', named[f], 'says silent:true but the clip has sound: remove silent:true, or remake the clip without sound');
    else if (tracksRead && !r.audioCodec && !silent[f]) bad('video', 'vid/' + f, 'has no sound: add silent:true to its car, so the viewer hides the Sound button. Its car is ' + named[f]);
    const poster = path.join(vidDir, f.replace(/\.mp4$/i, '.jpg'));
    if (!exists(poster)) return;
    const size = jpegWidthHeight(fs.readFileSync(poster));
    const leak = jpegHiddenData(fs.readFileSync(poster));
    if (leak) bad('video', 'vid/' + path.basename(poster), 'carries ' + leak + '; remake it with tools/video.js, which writes a clean poster');
    if (!size) bad('video', 'vid/' + path.basename(poster), 'is not a JPEG');
    else {
      if (size[0] !== 720) bad('video', 'vid/' + path.basename(poster), 'is ' + size[0] + ' px wide; a poster is 720 px wide');
      if (r && r.width && r.height && Math.abs(size[1] / size[0] - r.height / r.width) > 0.02) {
        bad('video', 'vid/' + path.basename(poster), 'is ' + size[0] + 'x' + size[1] + ', not the shape of its clip (' + r.width + 'x' + r.height + ')');
      }
    }
  });
})();
/* [width, height] of a JPEG, or null when it is not one. */
function jpegWidthHeight(buf) {
  if (buf.length < 4 || buf[0] !== 0xFF || buf[1] !== 0xD8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xFF) { i++; continue; }
    const m = buf[i + 1];
    if (m === 0xFF) { i++; continue; }
    if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
    if (m === 0xD9 || m === 0xDA) break;
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}
/* "location data" or "camera make/model" when a JPEG's EXIF (or XMP) holds them, else null. */
function jpegHiddenData(buf) {
  if (buf.length < 4 || buf[0] !== 0xFF || buf[1] !== 0xD8) return null;
  const found = [];
  let i = 2;
  while (i + 4 < buf.length) {
    if (buf[i] !== 0xFF) { i++; continue; }
    const m = buf[i + 1];
    if (m === 0xFF) { i++; continue; }
    if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
    if (m === 0xD9 || m === 0xDA) break;
    const len = buf.readUInt16BE(i + 2), seg = buf.subarray(i + 4, Math.min(buf.length, i + 2 + len));
    if (m === 0xE1 && seg.subarray(0, 6).toString('latin1') === 'Exif\0\0') {
      try {
        const t = seg.subarray(6), le = t.toString('latin1', 0, 2) === 'II';
        const u16 = o => (le ? t.readUInt16LE(o) : t.readUInt16BE(o)), u32 = o => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
        const ifd = u32(4), n = u16(ifd);
        for (let k = 0; k < n; k++) {
          const tag = u16(ifd + 2 + k * 12);
          if (tag === 0x8825) found.push('location data');
          if (tag === 0x010F || tag === 0x0110) found.push('camera make/model');
        }
      } catch (e) { /* a short or odd EXIF block: nothing more to read */ }
    } else if (m === 0xE1) {
      const x = seg.toString('latin1');
      if (/exif:GPS|GPSLatitude|GPSLongitude/.test(x)) found.push('location data');
      if (/tiff:Make|tiff:Model/.test(x)) found.push('camera make/model');
    }
    i += 2 + len;
  }
  return found.length ? Array.from(new Set(found)).join(' and ') : null;
}
/* The clips' own words (labels, aria labels) are fixed text: a price there would be typed, not from the data. */
['assets/js/watch.js', 'assets/css/watch.css'].forEach(n => {
  const f = path.join(ROOT, n);
  if (!exists(f)) return;
  const code = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
  (code.match(/(['"`])(?:(?!\1)[^\\\n]|\\.)*\1/g) || []).forEach(str => {
    const m = str.match(/\$\s?\d[\d,.]*\s?[kK]?/);
    if (m) bad('video', n, 'has a price typed into a label (' + m[0] + '). Prices come from the inventory data only.');
  });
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
