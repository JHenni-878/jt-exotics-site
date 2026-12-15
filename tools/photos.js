#!/usr/bin/env node
/* Bring a car's photos into the site.
 *
 *     node tools/photos.js "<folder holding the car's photos>" <stem> [--first <n or filename>] [--append] [--no-trim] [--dry]
 *
 *     node tools/photos.js "../photos/2023 BMW M4 CSL" m4csl --first 3
 *
 * Writes img/<stem>-1.jpg, img/<stem>-2.jpg ... and prints the photos:[...] line for assets/js/inventory-data.js.
 * Every photo is turned upright, fitted inside 1600 x 1600 (never enlarged), saved as a quality-82 JPEG and
 * stripped of its hidden data (phones store the place a photo was taken; that must never reach a public site).
 * A border baked into the picture is cut off: the sliver of app background a hand-cropped screenshot keeps down
 * one side, or the bars around a letterboxed one. The site shows photos edge to edge, where a sliver reads as the
 * photo sitting off-centre. The cuts are listed so they can be checked; --no-trim leaves the pictures as they are.
 * Photo 1 is the one cards and link previews use, so pick the best three-quarter shot with --first.
 * A stem that already has photos is refused: new photos get a new stem (m4csl2) so browsers do not show stale ones.
 * Then run:  node tools/build.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const argv = process.argv.slice(2);
const flags = {};
const pos = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--first') flags.first = argv[++i];
  else if (argv[i].slice(0, 2) === '--') flags[argv[i].slice(2)] = true;
  else pos.push(argv[i]);
}
const die = m => { console.error('✗ ' + m); process.exit(1); };
if (pos.length < 2) die('usage: node tools/photos.js "<folder>" <stem> [--first <n or filename>] [--append] [--no-trim] [--dry]');

const srcDir = path.resolve(pos[0]);
const stem = pos[1];
if (!fs.existsSync(srcDir) || !fs.statSync(srcDir).isDirectory()) die('not a folder: ' + srcDir);
if (!/^[a-z0-9]+$/.test(stem)) die('the stem must be lowercase letters and numbers only, e.g. m4csl (got "' + stem + '")');

const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
let files = fs.readdirSync(srcDir).filter(f => /\.(jpe?g|png|heic|heif|webp|tiff?)$/i.test(f) && f[0] !== '.').sort(natural);
if (!files.length) die('no photos found in ' + srcDir);
if (flags.first) {
  const n = parseInt(flags.first, 10);
  const idx = String(n) === String(flags.first) ? n - 1 : files.findIndex(f => f.toLowerCase() === String(flags.first).toLowerCase());
  if (idx < 0 || idx >= files.length) die('--first ' + flags.first + ' does not match a photo (there are ' + files.length + ')');
  files.unshift(files.splice(idx, 1)[0]);
}

const imgDir = path.join(ROOT, 'img');
const existing = fs.existsSync(imgDir) ? fs.readdirSync(imgDir).filter(f => new RegExp('^' + stem + '-\\d+\\.jpg$').test(f)) : [];
let start = 1;
if (existing.length) {
  if (!flags.append) die('img/ already has ' + existing.length + ' photo(s) named ' + stem + '-N.jpg. Use a new stem (' + stem + '2), or --append to add after them.');
  start = Math.max.apply(null, existing.map(f => parseInt(f.match(/-(\d+)\.jpg$/)[1], 10))) + 1;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jt-photos-'));
const jobs = files.map((f, i) => {
  let src = path.join(srcDir, f);
  if (/\.(heic|heif|tiff?)$/i.test(f)) {             // Pillow cannot read these; macOS can
    const mid = path.join(tmp, i + '.jpg');
    if (!flags.dry) cp.spawnSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '95', src, '--out', mid]);
    src = mid;
  }
  return { from: f, src, out: path.join(imgDir, stem + '-' + (start + i) + '.jpg'), name: stem + '-' + (start + i) + '.jpg', trim: !flags['no-trim'] };
});

if (flags.dry) {
  jobs.forEach(j => console.log(j.from + '  ->  img/' + j.name));
  process.exit(0);
}
fs.mkdirSync(imgDir, { recursive: true });

/* A border is a band of one flat colour along a whole edge. A sliver (3% of the side or less) is cut wherever
 * it ends, even beside a dark part of the picture, the way an app's grey sits next to a dark interior. A thicker
 * band (letterbox bars) is cut only when it ends on a straight line across 90% of the photo, so the backdrop of
 * a studio shot, which ends on the car's outline, is left alone. Sky and dark interiors are not one flat colour.
 * The cut lands where the photo is fully itself, past the line or two where the border blends into it. */
const PY = [
  'import sys, json',
  'from PIL import Image, ImageChops, ImageOps, ImageStat',
  'def border(im):',
  '    w, h = im.size',
  '    cut = [0, 0, 0, 0]',
  '    for k, (down, far_end) in enumerate(((True, False), (False, False), (True, True), (False, True))):',
  '        n = w if down else h',
  '        at = (lambda i: n - 1 - i) if far_end else (lambda i: i)',
  '        line = (lambda i: im.crop((at(i), 0, at(i) + 1, h))) if down else (lambda i: im.crop((0, at(i), w, at(i) + 1)))',
  '        edge = ImageStat.Stat(line(0))',
  '        if max(edge.stddev) > 5: continue',
  '        colour = tuple(int(round(v)) for v in edge.mean)',
  '        r, g, b = ImageChops.difference(im, Image.new("RGB", im.size, colour)).split()',
  '        away = ImageChops.lighter(ImageChops.lighter(r, g), b)',
  '        def share(limit):',
  '            px = list(away.point(lambda v: 255 if v > limit else 0).resize((n, 1) if down else (1, n), Image.BOX).getdata())',
  '            return [px[at(i)] / 255.0 for i in range(n)]',
  '        off, clear = share(12), share(24)',
  '        band = 0',
  '        while band < n * 0.3 and off[band] <= 0.05: band += 1',
  '        if band < 2 or band >= n * 0.3: continue',
  '        peak = max(clear[band:band + 4])',
  '        if band > n * 0.03 and peak < 0.9: continue',
  '        while clear[band] < peak * 0.9: band += 1',
  '        cut[k] = band',
  '    l, t, r, b = cut',
  '    if w - l - r < w * 0.5 or h - t - b < h * 0.5: return [0, 0, 0, 0]',
  '    return cut',
  'for j in json.load(sys.stdin):',
  '    try:',
  '        im = ImageOps.exif_transpose(Image.open(j["src"]))',
  '        if im.mode != "RGB": im = im.convert("RGB")',
  '        l, t, r, b = border(im) if j.get("trim") else [0, 0, 0, 0]',
  '        if l or t or r or b: im = im.crop((l, t, im.size[0] - r, im.size[1] - b))',
  '        im.thumbnail((1600, 1600), Image.LANCZOS)',
  '        im.save(j["out"], "JPEG", quality=82, optimize=True, progressive=True)',
  '        print("ok %s %dx%d %d %d %d %d" % (j["name"], im.size[0], im.size[1], l, t, r, b), flush=True)',
  '    except Exception as e:',
  '        print("fail %s %s" % (j["from"], e), flush=True)'
].join('\n');

let ok = [];
const trimmed = [];
const py = cp.spawnSync('python3', ['-c', PY], { input: JSON.stringify(jobs), encoding: 'utf8', maxBuffer: 1 << 26 });
if (py.status === 0 && /^(ok|fail) /m.test(py.stdout || '')) {
  py.stdout.trim().split('\n').forEach(l => {
    if (l.indexOf('ok ') !== 0) { console.error('  ! could not read ' + l.slice(5)); return; }
    const bits = l.split(' ');
    ok.push(bits[1]);
    const cut = ['left', 'top', 'right', 'bottom'].map((side, i) => (Number(bits[3 + i]) ? bits[3 + i] + 'px ' + side : '')).filter(Boolean);
    if (cut.length) trimmed.push(bits[1] + ' (' + cut.join(', ') + ')');
  });
} else {
  console.error('  ! python3 with Pillow is not available, using sips. Hidden photo data (such as location) is NOT removed this way, and borders are not trimmed.');
  jobs.forEach(j => {
    const r = cp.spawnSync('sips', ['-Z', '1600', '-s', 'format', 'jpeg', '-s', 'formatOptions', '82', j.src, '--out', j.out]);
    if (r.status === 0 && fs.existsSync(j.out)) ok.push(j.name); else console.error('  ! could not convert ' + j.from);
  });
}
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
if (!ok.length) die('no photos were written');

const all = existing.concat(ok).sort(natural);
const kb = Math.round(ok.reduce((n, f) => n + fs.statSync(path.join(imgDir, f)).size, 0) / 1024);
console.log('✓ ' + ok.length + ' photo' + (ok.length === 1 ? '' : 's') + ' written to img/ (' + kb + ' KB)');
if (trimmed.length) console.log('  border trimmed off ' + trimmed.length + ': ' + trimmed.join(', ') + '\n  Look at them. If a cut took part of the picture, run again with --no-trim and a new stem.');
console.log('\nPaste into the car\'s entry in assets/js/inventory-data.js:\n');
console.log('  photos:[' + all.map(f => JSON.stringify(f)).join(',') + '],');
console.log('\nThen run:  node tools/build.js');
