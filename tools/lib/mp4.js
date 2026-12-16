/* Reads an MP4 (or QuickTime .mov) file's boxes and checks it against the site's clip spec. No dependencies.
 *
 *     const { inspect } = require('./lib/mp4');
 *     inspect('vid/urus.mp4')  ->  { ok, problems, warnings, width, height, duration, bytes, videoCodec, audioCodec,
 *                                     fastStart, hasLocation, hasDevice, rotation }
 *
 * The clip spec: an MP4 file, H.264 video, AAC audio or no audio, upright vertical 9:16, 720 to 1080 px wide,
 * 45 seconds at most, the index (moov) before the picture data (mdat) so it starts playing before it has finished
 * downloading, no place or camera data, 12 MB at most. Above 6 MB is a warning, not a problem.
 * width and height are as shown, after any rotation flag. Only box headers and the index are read; the picture
 * data is skipped, so a large file is quick.
 */
'use strict';
const fs = require('fs');

const MB = 1024 * 1024;
const LIMIT = { maxBytes: 12 * MB, warnBytes: 6 * MB, minWidth: 720, maxWidth: 1080, maxSeconds: 45, ratio: 9 / 16, tolerance: 0.01 };

// Boxes that only hold other boxes.
const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'udta', 'edts', 'dinf', 'mvex', 'ilst', 'tref', 'moof', 'traf']);
const LOCATION_ITEMS = new Set(['©xyz', 'loci']);
const DEVICE_ITEMS = new Set(['©mak', '©mod']);
// Plain-text markers of place data anywhere outside the picture data (QuickTime keys, XMP, 3GPP).
const LOCATION_MARKERS = ['©xyz', 'ISO6709', 'location', 'GPSLatitude', 'GPSLongitude', 'GPSCoordinates'];
const DEVICE_MARKERS = ['com.apple.quicktime.make', 'com.apple.quicktime.model', 'com.apple.quicktime.camera', 'com.android.manufacturer', 'com.android.model', 'tiff:Make', 'tiff:Model'];

const VIDEO_CODECS = { avc1: 'H.264', avc3: 'H.264', hvc1: 'HEVC', hev1: 'HEVC', av01: 'AV1', vp09: 'VP9', mp4v: 'MPEG-4 Part 2', 'apch': 'ProRes', 'apcn': 'ProRes', 'apcs': 'ProRes', 'apco': 'ProRes', 'ap4h': 'ProRes', jpeg: 'Motion JPEG' };
const AUDIO_CODECS = { mp4a: 'AAC', 'ac-3': 'AC-3', 'ec-3': 'E-AC-3', alac: 'ALAC', lpcm: 'PCM', sowt: 'PCM', twos: 'PCM', 'in24': 'PCM', 'fl32': 'PCM', Opus: 'Opus', fLaC: 'FLAC', '.mp3': 'MP3' };

function fourcc(buf, at) { return buf.toString('latin1', at, at + 4); }

// Lists the boxes at one level of buf[start, end). Each box: { type, start (header), body, end }.
function boxes(buf, start, end) {
  const out = [];
  let at = start;
  while (at + 8 <= end) {
    let size = buf.readUInt32BE(at);
    const type = fourcc(buf, at + 4);
    let body = at + 8;
    if (size === 1) {
      if (at + 16 > end) break;
      size = Number(buf.readBigUInt64BE(at + 8));
      body = at + 16;
    } else if (size === 0) size = end - at;
    if (size < body - at || at + size > end) { out.push({ type, start: at, body, end, broken: true }); break; }
    out.push({ type, start: at, body, end: at + size });
    at += size;
  }
  return out;
}

// Lists the top-level boxes of the file without reading the picture data.
function topLevel(fd, bytes) {
  const out = [];
  const head = Buffer.alloc(16);
  let at = 0;
  while (at + 8 <= bytes) {
    fs.readSync(fd, head, 0, 16, at);
    let size = head.readUInt32BE(0);
    const type = fourcc(head, 4);
    let hdr = 8;
    if (size === 1) { size = Number(head.readBigUInt64BE(8)); hdr = 16; }
    else if (size === 0) size = bytes - at;
    if (size < hdr || !/^[\x20-\x7e\xa9]{4}$/.test(type)) { out.push({ type: '????', start: at, end: bytes, broken: true }); break; }
    out.push({ type, start: at, hdr, end: Math.min(at + size, bytes), truncated: at + size > bytes });
    at += size;
  }
  return out;
}

// The children of a 'meta' box. ISO 'meta' has 4 bytes of version and flags first; QuickTime 'meta' does not.
function metaChildren(buf, box) {
  const full = box.body + 12 <= box.end && buf.readUInt32BE(box.body) === 0 && fourcc(buf, box.body + 8) === 'hdlr';
  return boxes(buf, full ? box.body + 4 : box.body, box.end);
}

function walk(buf, list, visit, depth) {
  list.forEach(b => {
    visit(b, depth);
    if (b.broken) return;
    if (CONTAINERS.has(b.type)) walk(buf, boxes(buf, b.body, b.end), visit, depth + 1);
    else if (b.type === 'meta') walk(buf, metaChildren(buf, b), visit, depth + 1);
  });
}

// Reads the key names of a QuickTime 'keys' box (e.g. com.apple.quicktime.location.ISO6709).
function keyNames(buf, box) {
  const names = [];
  if (box.body + 8 > box.end) return names;
  const count = buf.readUInt32BE(box.body + 4);
  let at = box.body + 8;
  for (let i = 0; i < count && at + 8 <= box.end; i++) {
    const size = buf.readUInt32BE(at);
    if (size < 8 || at + size > box.end) break;
    names.push(buf.toString('latin1', at + 8, at + size));
    at += size;
  }
  return names;
}

function parseTrack(buf, trak) {
  const t = { handler: '', format: '', width: 0, height: 0, matrix: null, codedWidth: 0, codedHeight: 0, objectType: null };
  walk(buf, boxes(buf, trak.body, trak.end), b => {
    const p = b.body;
    if (b.type === 'tkhd' && p + 4 <= b.end) {
      const v1 = buf[p] === 1;
      const m = p + (v1 ? 52 : 40);              // the 3x3 matrix follows times, layer, volume
      if (m + 44 <= b.end) {
        t.matrix = [0, 1, 3, 4].map(i => buf.readInt32BE(m + i * 4) / 65536);
        t.width = buf.readUInt32BE(m + 36) / 65536;
        t.height = buf.readUInt32BE(m + 40) / 65536;
      }
    } else if (b.type === 'hdlr' && p + 12 <= b.end && fourcc(buf, p + 4) !== 'dhlr') {
      t.handler = fourcc(buf, p + 8);            // QuickTime also has a data-handler hdlr inside minf; skip that one
    } else if (b.type === 'stsd' && p + 16 <= b.end) {
      const entry = p + 8;                       // first sample description
      t.format = fourcc(buf, entry + 4);
      if (t.handler === 'vide' && entry + 36 <= b.end) {
        t.codedWidth = buf.readUInt16BE(entry + 32);
        t.codedHeight = buf.readUInt16BE(entry + 34);
      }
      if (t.format === 'mp4a') {                 // the esds box says which kind of MPEG-4 audio this is
        const esds = buf.indexOf('esds', entry, 'latin1');
        if (esds > 0 && esds < b.end) {
          for (let i = esds + 8; i < Math.min(b.end - 1, esds + 64); i++) {
            if (buf[i] === 0x04) { t.objectType = buf[i + (buf[i + 1] & 0x80 ? 5 : 2)]; break; }
          }
        }
      }
    }
  }, 0);
  return t;
}

function inspect(file) {
  const r = { ok: false, problems: [], warnings: [], width: 0, height: 0, duration: 0, bytes: 0, videoCodec: null, audioCodec: null,
              fastStart: false, hasLocation: false, hasDevice: false, rotation: 0, file };
  let fd;
  try {
    r.bytes = fs.statSync(file).size;
    fd = fs.openSync(file, 'r');
  } catch (e) {
    r.problems.push('cannot read the file (' + e.code + ')');
    return r;
  }
  try {
    const top = topLevel(fd, r.bytes);
    const ftyp = top.find(b => b.type === 'ftyp');
    const moovBox = top.find(b => b.type === 'moov');
    const firstMdat = top.findIndex(b => b.type === 'mdat');
    const moovIdx = top.findIndex(b => b.type === 'moov');
    if (!ftyp) {
      r.problems.push('not an MP4 file (no ftyp box at the start)');
      return r;
    }
    const ft = Buffer.alloc(Math.min(64, ftyp.end - ftyp.start));
    fs.readSync(fd, ft, 0, ft.length, ftyp.start);
    const brand = fourcc(ft, ftyp.hdr);
    if (brand === 'qt  ') r.problems.push('it is a QuickTime .mov, not an MP4');
    if (top.some(b => b.broken || b.truncated)) r.problems.push('the file is cut short or damaged');
    if (top.some(b => b.type === 'moof')) r.problems.push('it is a fragmented MP4 (streaming segments), not a plain MP4');
    if (!moovBox) {
      r.problems.push('no index (moov box): the file is unfinished or damaged');
      return r;
    }
    r.fastStart = firstMdat < 0 || moovIdx < firstMdat;
    if (!r.fastStart) r.problems.push('not fast start: the index (moov) sits after the picture data (mdat), so it cannot start playing until fully downloaded');

    // Everything outside the picture data: the index plus any other small boxes (udta, meta, uuid/XMP at the top).
    const small = top.filter(b => b.type !== 'mdat' && b.type !== 'free' && b.type !== 'skip' && b.type !== 'wide');
    const readBox = b => { const x = Buffer.alloc(b.end - b.start); fs.readSync(fd, x, 0, x.length, b.start); return x; };
    const moov = readBox(moovBox);
    const others = small.filter(b => b !== moovBox && b.end - b.start < 16 * MB).map(readBox);

    const tracks = [];
    let timescale = 0, dur = 0;
    const keys = [];
    walk(moov, boxes(moov, moovBox.hdr, moov.length), (b) => {
      if (b.type === 'mvhd' && b.body + 4 <= b.end) {
        const v1 = moov[b.body] === 1;
        timescale = moov.readUInt32BE(b.body + (v1 ? 20 : 12));
        dur = v1 ? Number(moov.readBigUInt64BE(b.body + 24)) : moov.readUInt32BE(b.body + 16);
      } else if (b.type === 'trak') tracks.push(parseTrack(moov, b));
      else if (LOCATION_ITEMS.has(b.type)) r.hasLocation = true;
      else if (DEVICE_ITEMS.has(b.type)) r.hasDevice = true;
      else if (b.type === 'keys') keyNames(moov, b).forEach(k => keys.push(k));
    }, 0);
    others.forEach(buf => walk(buf, boxes(buf, 0, buf.length), b => {
      if (LOCATION_ITEMS.has(b.type)) r.hasLocation = true;
      if (DEVICE_ITEMS.has(b.type)) r.hasDevice = true;
      if (b.type === 'keys') keyNames(buf, b).forEach(k => keys.push(k));
    }, 0));
    keys.forEach(k => {
      if (/location|gps/i.test(k)) r.hasLocation = true;
      if (/\.(make|model)$|camera|manufacturer/i.test(k)) r.hasDevice = true;
    });
    // Belt and braces: look for the plain-text markers anywhere outside the picture data.
    [moov].concat(others).forEach(buf => {
      const text = buf.toString('latin1');
      if (LOCATION_MARKERS.some(m => text.indexOf(m) >= 0)) r.hasLocation = true;
      if (DEVICE_MARKERS.some(m => text.indexOf(m) >= 0)) r.hasDevice = true;
    });

    if (timescale) r.duration = Math.round(dur / timescale * 1000) / 1000;
    const video = tracks.find(t => t.handler === 'vide');
    const audio = tracks.find(t => t.handler === 'soun');
    if (!video) r.problems.push('no video track');
    else {
      r.videoCodec = VIDEO_CODECS[video.format] || video.format;
      let w = video.width || video.codedWidth, h = video.height || video.codedHeight;
      const m = video.matrix || [1, 0, 0, 1];
      if (Math.abs(m[0]) < 0.01 && Math.abs(m[3]) < 0.01) {          // turned a quarter: shown the other way round
        r.rotation = m[1] > 0 ? 90 : 270;
        const s = w; w = h; h = s;
      } else if (m[0] < 0 && m[3] < 0) r.rotation = 180;
      r.width = Math.round(w); r.height = Math.round(h);
      if (r.videoCodec !== 'H.264') r.problems.push('the video is ' + r.videoCodec + ', not H.264 (older phones and some browsers cannot play it)');
      if (r.rotation) r.problems.push('the picture is stored turned ' + r.rotation + ' degrees with a rotation flag; run the source through tools/video.js so it is stored upright');
      if (!r.width || !r.height) r.problems.push('the video size could not be read');
      else {
        if (r.width > r.height) r.problems.push('not vertical: ' + r.width + 'x' + r.height + ' is wider than it is tall');
        else if (Math.abs(r.width / r.height - LIMIT.ratio) > LIMIT.tolerance) r.problems.push('not 9:16: ' + r.width + 'x' + r.height);
        if (r.width < LIMIT.minWidth || r.width > LIMIT.maxWidth) r.problems.push(r.width + ' px wide; it must be ' + LIMIT.minWidth + ' to ' + LIMIT.maxWidth);
      }
    }
    if (audio) {
      r.audioCodec = AUDIO_CODECS[audio.format] || audio.format;
      if (audio.format === 'mp4a' && audio.objectType !== null && audio.objectType !== 0x40 && audio.objectType !== 0x66 && audio.objectType !== 0x67) {
        r.audioCodec = audio.objectType === 0x6b || audio.objectType === 0x69 ? 'MP3' : 'MPEG-4 audio type 0x' + audio.objectType.toString(16);
      }
      if (r.audioCodec !== 'AAC') r.problems.push('the audio is ' + r.audioCodec + ', not AAC');
    }
    if (!r.duration) r.problems.push('the length could not be read');
    else if (r.duration > LIMIT.maxSeconds) r.problems.push(r.duration.toFixed(1) + ' seconds long; ' + LIMIT.maxSeconds + ' is the most');
    if (r.hasLocation) r.problems.push('it carries location data (where it was filmed); that must never be published');
    if (r.hasDevice) r.problems.push('it carries camera or phone make and model data');
    if (r.bytes > LIMIT.maxBytes) r.problems.push((r.bytes / MB).toFixed(1) + ' MB; 12 MB is the most');
    else if (r.bytes > LIMIT.warnBytes) r.warnings.push((r.bytes / MB).toFixed(1) + ' MB is large for a phone on cellular; under 6 MB is better');
  } catch (e) {
    r.problems.push('could not read the file\'s boxes (' + e.message + ')');
  } finally {
    fs.closeSync(fd);
  }
  r.ok = r.problems.length === 0;
  return r;
}

module.exports = { inspect, LIMIT };

if (require.main === module) {
  const files = process.argv.slice(2);
  if (!files.length) { console.error('usage: node tools/lib/mp4.js <file.mp4> [...]'); process.exit(1); }
  let bad = 0;
  files.forEach(f => {
    const r = inspect(f);
    if (!r.ok) bad++;
    console.log((r.ok ? '✓ ' : '✗ ') + f + '  ' + r.width + 'x' + r.height + '  ' + r.duration + ' s  ' + (r.bytes / MB).toFixed(2) + ' MB  ' +
      (r.videoCodec || 'no video') + ' / ' + (r.audioCodec || 'no audio') + '  fastStart ' + r.fastStart + '  location ' + r.hasLocation);
    r.problems.forEach(p => console.log('    - ' + p));
    r.warnings.forEach(p => console.log('    ! ' + p));
  });
  process.exit(bad ? 1 : 0);
}
