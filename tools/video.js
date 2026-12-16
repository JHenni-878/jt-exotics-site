#!/usr/bin/env node
/* Bring a car's video clip into the site.
 *
 *     node tools/video.js "<source video>" <stem> [--start <seconds>] [--duration <seconds>] [--poster-at <seconds>]
 *
 *     node tools/video.js "../photos/2023 BMW M4 CSL/m4csl.mp4" m4csl
 *
 * Writes vid/<stem>.mp4 and its cover picture vid/<stem>.jpg, and prints the video:"..." line for the car's entry in
 * assets/js/inventory-data.js (with silent:true after it when the clip has no sound, so the viewer hides its Sound
 * button; tools/check.js fails when the flag and the file disagree). The source must be vertical 9:16 (a phone held upright, or a 1080 x 1920 edit) and
 * 45 seconds at most; --start and --duration cut a longer one down. The clip is made 720 x 1280, upright, H.264
 * with AAC sound (or none, when the source has none), set to start playing before it has finished downloading, and stripped of every piece of hidden
 * data (phones store the place a video was filmed and the phone's model; that must never reach a public site).
 * The cover is the frame at --poster-at seconds (0.7 by default): the car should be in shot by then.
 * ffmpeg is used when it is installed; otherwise the Mac's own video tools do the same job (tools/lib/clip.swift).
 * The finished clip is checked against the spec (tools/lib/mp4.js); if it fails, it is deleted and nothing is kept.
 * A stem that already has a clip is refused: a new clip gets a new stem (m4csl2) so browsers do not show the old one.
 * Then run:  node tools/build.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const os = require('os');
const crypto = require('crypto');
const { inspect, LIMIT } = require('./lib/mp4');

const ROOT = path.join(__dirname, '..');
const W = 720, H = 1280;
const AUDIO_BPS = 128000;
const TARGET_BPS = 2200000;                     // video bitrate for short clips
const BUDGET = 10 * 1024 * 1024;                // longer clips get less, so the file stays under the 12 MB limit

const argv = process.argv.slice(2);
const flags = {};
const pos = [];
const NUM = ['start', 'duration', 'poster-at'];
for (let i = 0; i < argv.length; i++) {
  const k = argv[i].slice(2);
  if (argv[i].slice(0, 2) === '--' && NUM.indexOf(k) >= 0) flags[k] = argv[++i];
  else if (argv[i].slice(0, 2) === '--') flags[k] = true;
  else pos.push(argv[i]);
}
const die = m => { console.error('✗ ' + m); process.exit(1); };
const USAGE = 'usage: node tools/video.js "<source video>" <stem> [--start <seconds>] [--duration <seconds>] [--poster-at <seconds>]';
if (pos.length < 2) die(USAGE);
Object.keys(flags).forEach(k => {
  if (NUM.indexOf(k) < 0) die('unknown option --' + k + '\n  ' + USAGE);
  if (!/^\d+(\.\d+)?$/.test(String(flags[k]))) die('--' + k + ' needs a number of seconds (got "' + flags[k] + '")');
  flags[k] = Number(flags[k]);
});

const src = path.resolve(pos[0]);
const stem = pos[1];
if (!fs.existsSync(src) || !fs.statSync(src).isFile()) die('not a file: ' + src);
if (!/^[a-z0-9]+$/.test(stem)) die('the stem must be lowercase letters and numbers only, e.g. m4csl (got "' + stem + '")');

const vidDir = path.join(ROOT, 'vid');
const out = path.join(vidDir, stem + '.mp4');
const poster = path.join(vidDir, stem + '.jpg');
if (fs.existsSync(out) || fs.existsSync(poster)) die('vid/ already has a clip named ' + stem + '. Use a new stem (' + stem + '2) so browsers do not show the old one.');

// A run that was stopped (Ctrl-C) or killed leaves nothing behind: its temporary files are removed on the way out.
// Node skips its 'exit' handlers when a signal ends it, so the signals are caught here and end the run themselves.
let cleanup = () => { try { fs.rmdirSync(vidDir); } catch (e) {} };   // only removes vid/ when it is empty
process.on('exit', () => cleanup());
const quit = sig => { console.error('\n✗ stopped (' + sig + '), so nothing was kept'); cleanup(); process.exit(130); };
process.on('SIGINT', () => quit('SIGINT'));
process.on('SIGTERM', () => quit('SIGTERM'));
process.on('SIGHUP', () => quit('SIGHUP'));
// A converter that was killed by the same Ctrl-C ends the run here.
function stopped(r) { if (r.signal) quit(r.signal); }
// Hidden leftovers of an earlier run that was killed outright (.<stem>.tmp.mp4, and the .sb- file macOS writes next to it).
const LEFTOVER = /^\.[a-z0-9]+\.tmp\./;
function sweep(dir, test) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch (e) { return; }
  names.filter(test).forEach(n => { try { fs.unlinkSync(path.join(dir, n)); } catch (e) {} });
}
sweep(vidDir, n => LEFTOVER.test(n));

const has = cmd => cp.spawnSync('/bin/sh', ['-c', 'command -v ' + cmd], { encoding: 'utf8' }).status === 0;
const useFfmpeg = has('ffmpeg') && has('ffprobe');

// The Mac's own tools: compile clip.swift once into the temp folder (fast after the first run), or run it as a script.
let swiftCmd = null;
function swift(args) {
  if (!swiftCmd) {
    if (process.platform !== 'darwin' || !has('swift')) die('neither ffmpeg nor the Mac\'s video tools are available. Install ffmpeg, or run this on a Mac with the Xcode command line tools.');
    const code = path.join(__dirname, 'lib', 'clip.swift');
    const hash = crypto.createHash('sha1').update(fs.readFileSync(code)).digest('hex').slice(0, 10);
    const bin = path.join(os.tmpdir(), 'jt-clip-' + hash);
    if (!fs.existsSync(bin)) {
      const c = cp.spawnSync('swiftc', ['-O', code, '-o', bin], { encoding: 'utf8' });
      if (c.status !== 0) { try { fs.unlinkSync(bin); } catch (e) {} }
    }
    swiftCmd = fs.existsSync(bin) ? [bin] : ['swift', code];
  }
  const r = cp.spawnSync(swiftCmd[0], swiftCmd.slice(1).concat(args), { encoding: 'utf8', maxBuffer: 1 << 24 });
  stopped(r);
  if (r.status !== 0) die('the Mac\'s video tools could not read or convert the source:\n  ' + ((r.stderr || r.stdout || '').trim() || 'exit ' + r.status));
  try { return JSON.parse(r.stdout.trim().split('\n').pop()); } catch (e) { die('unexpected output from clip.swift: ' + r.stdout); }
}

function probe() {
  if (!useFfmpeg) return swift(['probe', src]);
  const r = cp.spawnSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', src], { encoding: 'utf8' });
  if (r.status !== 0) die('ffprobe could not read the source: ' + (r.stderr || '').trim());
  const j = JSON.parse(r.stdout);
  const v = (j.streams || []).find(s => s.codec_type === 'video');
  if (!v) die('the source has no video track');
  let rot = 0;
  if (v.tags && v.tags.rotate) rot = Number(v.tags.rotate);
  (v.side_data_list || []).forEach(d => { if (typeof d.rotation === 'number') rot = d.rotation; });
  rot = ((Math.round(rot) % 360) + 360) % 360;
  const turned = rot === 90 || rot === 270;
  return { width: turned ? v.height : v.width, height: turned ? v.width : v.height, duration: Number(j.format.duration || v.duration),
           audio: (j.streams || []).some(s => s.codec_type === 'audio'), rotation: rot };
}

const info = probe();
const ratio = info.width / info.height;
if (info.width > info.height) die('the source is ' + info.width + ' x ' + info.height + ', wider than it is tall. Clips must be vertical 9:16 (export the edit at 1080 x 1920).');
if (Math.abs(ratio - LIMIT.ratio) > 0.02) die('the source is ' + info.width + ' x ' + info.height + ', not 9:16. Export the edit at 1080 x 1920 (or 720 x 1280).');
if (info.width < W) console.log('  ! the source is only ' + info.width + ' px wide; it will be enlarged to ' + W + ' and may look soft.');

const start = flags.start || 0;
if (start >= info.duration) die('--start ' + start + ' is past the end of the source (' + info.duration.toFixed(1) + ' s)');
const length = Math.min(flags.duration || Infinity, info.duration - start);
if (length > LIMIT.maxSeconds) die('the source is ' + (info.duration - start).toFixed(1) + ' s long; a clip can be ' + LIMIT.maxSeconds + ' s at most. Cut it with --duration (and --start).');
if (length < 1) die('the clip would be under a second long');
const posterAt = Math.min(flags['poster-at'] !== undefined ? flags['poster-at'] : 0.7, Math.max(0, length - 0.1));
const videoBps = Math.max(800000, Math.min(TARGET_BPS, Math.floor(BUDGET * 8 / length - (info.audio ? AUDIO_BPS : 0) - 60000)));

fs.mkdirSync(vidDir, { recursive: true });
const tmpOut = path.join(vidDir, '.' + stem + '.tmp.mp4');
const tmpPoster = path.join(vidDir, '.' + stem + '.tmp.jpg');
cleanup = () => {
  sweep(vidDir, n => n.indexOf('.' + stem + '.tmp.') === 0);
  try { fs.rmdirSync(vidDir); } catch (e) {}     // only removes vid/ when it is empty
};

console.log('  converting ' + path.basename(src) + ' (' + info.width + ' x ' + info.height + (info.rotation ? ', stored turned ' + info.rotation + '°' : '') + ', ' +
  length.toFixed(1) + ' s) with ' + (useFfmpeg ? 'ffmpeg' : 'the Mac\'s video tools') + ' ...');
if (useFfmpeg) {
  const ff = (args, what) => {
    const r = cp.spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y'].concat(args), { encoding: 'utf8', maxBuffer: 1 << 24 });
    stopped(r);
    if (r.status !== 0) die('ffmpeg could not ' + what + ':\n  ' + (r.stderr || '').trim());
  };
  ff(['-ss', String(start), '-i', src, '-t', String(length),
      '-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '-1', '-map_chapters', '-1', '-dn', '-sn',
      '-vf', 'scale=' + W + ':' + H + ':force_original_aspect_ratio=increase,crop=' + W + ':' + H + ',setsar=1',
      '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-preset', 'slow',
      '-b:v', String(videoBps), '-maxrate', String(Math.round(videoBps * 1.5)), '-bufsize', String(videoBps * 2),
      '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '44100',
      '-movflags', '+faststart', '-metadata', 'creation_time=', '-fflags', '+bitexact', tmpOut], 'convert the source');
  ff(['-ss', String(posterAt), '-i', tmpOut, '-frames:v', '1', '-q:v', '3', '-map_metadata', '-1', tmpPoster], 'take the cover picture');
} else {
  swift(['make', src, tmpOut, tmpPoster, '--width', String(W), '--height', String(H), '--bitrate', String(videoBps),
         '--start', String(start), '--duration', String(length), '--poster-at', String(posterAt)]);
}

const r = inspect(tmpOut);
if (!r.ok) die('the converted clip does not meet the spec, so nothing was kept:\n' + r.problems.map(p => '    - ' + p).join('\n'));
if (!fs.existsSync(tmpPoster) || fs.statSync(tmpPoster).size < 1000) die('the cover picture was not written, so nothing was kept');
fs.renameSync(tmpOut, out);
fs.renameSync(tmpPoster, poster);

const mb = (r.bytes / 1024 / 1024).toFixed(1);
console.log('✓ vid/' + stem + '.mp4  ' + r.width + ' x ' + r.height + ', ' + r.duration.toFixed(1) + ' s, ' + mb + ' MB, ' +
  (r.audioCodec ? 'with sound' : 'no sound') + '  + cover vid/' + stem + '.jpg (frame at ' + posterAt + ' s)');
r.warnings.forEach(w => console.log('  ! ' + w));
console.log('  Watch it start to finish before publishing: no plates, house numbers, street or dealer signs, or phone numbers.');
console.log('\nPaste into the car\'s entry in assets/js/inventory-data.js:\n');
console.log('  video:"' + stem + '.mp4",' + (r.audioCodec ? '' : ' silent:true,'));
console.log('\nThen run:  node tools/build.js');
