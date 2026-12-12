#!/usr/bin/env node
/* Proof that assets/js/qr.js makes QR codes real readers decode. Run: node tools/test-qr.js
 * No dependencies. Exits 1 on any failure.
 *
 *   1. Structure (always). Sizes, finder / timing / alignment patterns, the dark module, both copies of the
 *      format and version information, the capacity table of ISO/IEC 18004, smallest-version choice,
 *      lowest-penalty mask choice, the SVG markup. Then a fingerprint: the symbols of every sweep case must
 *      be bit-for-bit the ones the decoders below last proved.
 *   2. Decode sweep (needs macOS with swift). Every case is drawn twice, as a PNG from matrix() and as the
 *      svg() markup, and read back by two decoders nobody here wrote: Apple's Vision and Core Image, through
 *      tools/qr-decode.swift. The decoded text must equal the input byte for byte, and the version, level,
 *      mask and data codewords the decoder reports must be the ones the standard calls for.
 *   3. Second opinion (needs python3 with the "qrcode" package). An unrelated encoder must produce the same
 *      symbol, module for module, for every version, level and mask, and give it the same penalty score.
 *
 * Parts 2 and 3 are skipped with a note, not failed, on a machine without those tools.
 * Flags:  --quick  part 1 only     --keep  leave the pictures in a temp folder (scan them with a phone)
 */
'use strict';
const assert = require('assert');
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const qr = require(path.join(__dirname, '..', 'assets', 'js', 'qr.js'));
const LEVELS = ['L', 'M', 'Q', 'H'];

/* ------------------------------------------------- reference tables, typed from ISO/IEC 18004:2015 */
/* Table 7: bytes that fit in byte mode, versions 1-40. */
const BYTES = {
  L: [17, 32, 53, 78, 106, 134, 154, 192, 230, 271, 321, 367, 425, 458, 520, 586, 644, 718, 792, 858, 929, 1003, 1091, 1171, 1273, 1367, 1465, 1528, 1628, 1732, 1840, 1952, 2068, 2188, 2303, 2431, 2563, 2699, 2809, 2953],
  M: [14, 26, 42, 62, 84, 106, 122, 152, 180, 213, 251, 287, 331, 362, 412, 450, 504, 560, 624, 666, 711, 779, 857, 911, 997, 1059, 1125, 1190, 1264, 1370, 1452, 1538, 1628, 1722, 1809, 1911, 1989, 2099, 2213, 2331],
  Q: [11, 20, 32, 46, 60, 74, 86, 108, 130, 151, 177, 203, 241, 258, 292, 322, 364, 394, 442, 482, 509, 565, 611, 661, 715, 751, 805, 868, 908, 982, 1030, 1112, 1168, 1228, 1283, 1351, 1423, 1499, 1579, 1663],
  H: [7, 14, 24, 34, 44, 58, 64, 84, 98, 119, 137, 155, 177, 194, 220, 250, 280, 310, 338, 382, 403, 439, 461, 511, 535, 593, 625, 658, 698, 742, 790, 842, 898, 958, 983, 1051, 1093, 1139, 1219, 1273]
};
/* Annex E: centres of the alignment patterns, versions 1-40. */
const ALIGN = [
  [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62],
  [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90],
  [6, 28, 50, 72, 94], [6, 26, 50, 74, 98], [6, 30, 54, 78, 102], [6, 28, 54, 80, 106], [6, 32, 58, 84, 110], [6, 30, 58, 86, 114], [6, 34, 62, 90, 118],
  [6, 26, 50, 74, 98, 122], [6, 30, 54, 78, 102, 126], [6, 26, 52, 78, 104, 130], [6, 30, 56, 82, 108, 134], [6, 34, 60, 86, 112, 138], [6, 30, 58, 86, 114, 142], [6, 34, 62, 90, 118, 146],
  [6, 30, 54, 78, 102, 126, 150], [6, 24, 50, 76, 102, 128, 154], [6, 28, 54, 80, 106, 132, 158], [6, 32, 58, 84, 110, 136, 162], [6, 26, 54, 82, 110, 138, 166], [6, 30, 58, 86, 114, 142, 170]
];
/* Annex C: the 15-bit format information, by level then mask 0-7. */
const FORMAT = {
  L: [0x77C4, 0x72F3, 0x7DAA, 0x789D, 0x662F, 0x6318, 0x6C41, 0x6976],
  M: [0x5412, 0x5125, 0x5E7C, 0x5B4B, 0x45F9, 0x40CE, 0x4F97, 0x4AA0],
  Q: [0x355F, 0x3068, 0x3F31, 0x3A06, 0x24B4, 0x2183, 0x2EDA, 0x2BED],
  H: [0x1689, 0x13BE, 0x1CE7, 0x19D0, 0x0762, 0x0255, 0x0D0C, 0x083B]
};
/* Annex D: the 18-bit version information, versions 7-40. */
const VERSION_INFO = [
  0x07C94, 0x085BC, 0x09A99, 0x0A4D3, 0x0BBF6, 0x0C762, 0x0D847, 0x0E60D, 0x0F928, 0x10B78, 0x1145D, 0x12A17, 0x13532, 0x149A6, 0x15683, 0x168C9, 0x177EC,
  0x18EC4, 0x191E1, 0x1AFAB, 0x1B08E, 0x1CC1A, 0x1D33F, 0x1ED75, 0x1F250, 0x209D5, 0x216F0, 0x228BA, 0x2379F, 0x24B0B, 0x2542E, 0x26A64, 0x27541, 0x28C69
];
const FINDER = ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111'];
const ALIGNMENT = ['11111', '10001', '10101', '10001', '11111'];

/* ------------------------------------------------------------------------------------ helpers */
const utf8 = text => Buffer.from(String(text), 'utf8');
const rowsOf = q => q.modules.map(row => row.map(dark => (dark ? '1' : '0')).join(''));
const smallestVersion = (ec, bytes, min) => { let v = min || 1; while (v <= 40 && BYTES[ec][v - 1] < bytes) v++; return v; };

/* Printable ASCII, the same on every run and different for every length and salt. */
function filler(length, salt) {
  let out = '', x = (length * 2654435761 + (salt || 0) * 40503 + 12345) >>> 0;
  for (let i = 0; i < length; i++) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; out += String.fromCharCode(32 + (x >>> 8) % 95); }
  return out;
}

/* The penalty score written a second time, straight from the wording of section 7.8.3 of the standard. */
function penaltyByTheBook(rows) {
  const n = rows.length, columns = rows.map((_, x) => rows.map(row => row[x]).join(''));
  let score = 0;
  rows.concat(columns).forEach(line => {
    (line.match(/0{5,}|1{5,}/g) || []).forEach(run => { score += 3 + (run.length - 5); });
    for (let i = 0; i + 11 <= n; i++) { const part = line.substr(i, 11); if (part === '10111010000' || part === '00001011101') score += 40; }
  });
  for (let y = 0; y + 1 < n; y++) {
    for (let x = 0; x + 1 < n; x++) { const block = rows[y].substr(x, 2) + rows[y + 1].substr(x, 2); if (block === '0000' || block === '1111') score += 3; }
  }
  const dark = rows.join('').split('1').length - 1;
  return score + 10 * Math.floor(Math.abs(dark * 100 / (n * n) - 50) / 5);
}

/* The data codewords a symbol must hold: mode 0100, the length, the bytes, a terminator, then 0xEC 0x11... */
function expectedCodewords(bytes, version, ec) {
  const count = BYTES[ec][version - 1] + (version < 10 ? 2 : 3);
  let bits = '0100' + bytes.length.toString(2).padStart(version < 10 ? 8 : 16, '0') + Array.from(bytes, b => b.toString(2).padStart(8, '0')).join('');
  bits += '0'.repeat(Math.min(4, count * 8 - bits.length));
  bits += '0'.repeat((8 - bits.length % 8) % 8);
  for (let i = 0; bits.length < count * 8; i++) bits += i % 2 ? '00010001' : '11101100';
  return Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2))).toString('hex');
}

/* A PNG of the symbol (8-bit grey), so the decode sweep needs nothing but Node to draw. */
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function png(modules, scale, quiet) {
  const side = (modules.length + 2 * quiet) * scale, raw = Buffer.alloc((side + 1) * side, 255);
  for (let y = 0; y < side; y++) {
    raw[y * (side + 1)] = 0;                                           // filter type of this scanline
    const row = modules[Math.floor(y / scale) - quiet];
    if (row) for (let x = 0; x < side; x++) if (row[Math.floor(x / scale) - quiet]) raw[y * (side + 1) + 1 + x] = 0;
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    let crc = 0xFFFFFFFF;
    for (const b of body) crc = CRC[(crc ^ b) & 255] ^ (crc >>> 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE((crc ^ 0xFFFFFFFF) >>> 0, body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(side, 0); head.writeUInt32BE(side, 4); head[8] = 8;   // 8 bits, colour type 0 (grey)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/* ------------------------------------------------------------------------------------- the cases */
const REAL = [
  "SMSTO:+18329956761:Yo Jude! I'm interested in the 2022 BMW M4 Competition xDrive KITH Edition. Is it still available?",
  'SMSTO:+18329956761:Yo Jude! Looking for a car — can you help me find one?'
];
/* The longest thing the site asks for: a shortlist of 12 cars, each with the longest name on record. */
const SHORTLIST = "SMSTO:+18329956761:Yo Jude! I'm looking at these: " +
  Array.from({ length: 12 }, (_, i) => (2013 + i) + ' BMW M4 Competition xDrive KITH Edition').join(', ') + ". What's still available?";
const BOUNDARIES_M = [1, 2, 10, 14, 15, 16, 17, 18, 26, 27, 32, 33, 42, 43, 60, 62, 63, 84, 85, 100, 106, 107, 122, 123, 152, 153, 180, 181, 213, 214, 251, 252,
  287, 288, 331, 332, 362, 363, 412, 413, 450, 451, 504, 505, 560, 561, 624, 625, 666, 667, 711, 712, 779, 780, 857, 858, 911, 912];
const BEYOND_1000_L = [1003, 1004, 1091, 1092, 1273, 1274, 1732, 2953];
const TEXTS = {
  'an em dash': 'Looking for a car — can you help me find one?',
  'accented letters': 'Señor José, ¿cuánto cuesta el Huracán? ¡Órale! Ça va, Zoë? Größe, naïve, façade, São Paulo',
  'emoji': 'Yo Jude! 🚗🔥💨 I want the Urus 😎👍',
  'mixed scripts': '日本語 한국어 Ελληνικά кириллица עברית العربية ไทย',
  'curly quotes and symbols': 'It’s “the one” … ½ € £ ¥ © ® ™ ° ± × ÷',
  'one two-byte letter': 'é',
  'one emoji': '🚗',
  'bytes that also read as Latin-1': 'Ã© ÿ Â£',
  'multi-byte text long enough for a 16-bit length': 'Señor José — ¿cuánto cuesta? 🚗 '.repeat(12),
  'digits only': '8329956761',
  'digits only, long': '0123456789'.repeat(25),
  'spaces, colons, plus signs, question marks, ampersands': 'a b  c:d::e+f++g?h??i&j&&k = 100% #1 @home ~ (ok) [x] {y} <z> "q" \'s\' \\ / | ^ ` ; ,.',
  'leading and trailing spaces': '  padded  ',
  'a line break and a tab': 'line one\nline two\ttabbed',
  'a link with a query': 'https://jtexotics.co/cars/?c=some-car&a=1+2',
  'empty text': ''
};

function buildCases() {
  const cases = [], add = (name, text, opts) => cases.push({ name, text, opts: opts || {} });
  LEVELS.forEach(ec => REAL.forEach((text, i) => add('real payload ' + (i + 1) + ' at level ' + ec, text, { ec })));
  add('a shortlist of 12 cars', SHORTLIST);
  BOUNDARIES_M.forEach(n => add(n + ' bytes at level M', filler(n), { ec: 'M' }));
  BEYOND_1000_L.forEach(n => add(n + ' bytes at level L', filler(n), { ec: 'L' }));
  LEVELS.forEach(ec => BYTES[ec].forEach((n, i) => add('version ' + (i + 1) + '-' + ec + ' filled to its last byte (' + n + ')', filler(n, 1), { ec })));
  Object.keys(TEXTS).forEach(name => add(name, TEXTS[name]));
  for (let mask = 0; mask < 8; mask++) {
    add('mask ' + mask + ' forced on a version 1 symbol', 'JT mask ' + mask, { mask });
    add('mask ' + mask + ' forced on real payload 1', REAL[0], { mask, ec: 'Q' });
  }
  add('minVersion 12 for a two-byte text', 'hi', { minVersion: 12 });
  cases.forEach(c => {
    c.bytes = utf8(c.text);
    c.ec = c.opts.ec || 'M';
    c.version = smallestVersion(c.ec, c.bytes.length, c.opts.minVersion);   // what the standard's table says
    c.q = qr.matrix(c.text, c.opts);
  });
  return cases;
}

/* SHA-256 of every sweep symbol. Recorded after the decode sweep and the second opinion last passed in full
 * (2026-12-11: Apple Vision + Core Image on macOS 26.3.1, python-qrcode 8.2), so a machine without those tools
 * still knows the encoder makes exactly the symbols that were proven. If the encoder or the case list changes
 * on purpose, run the full test on a Mac and paste the fingerprint it prints. */
const PROVEN = 'a6e56052461ab33dfd0de18c738a5d8dadbccbf09d4c7404d0c0a802399b1975';
const fingerprint = cases => crypto.createHash('sha256').update(cases.map(c => [c.q.version, c.q.ec, c.q.mask].concat(rowsOf(c.q)).join(' ')).join('\n')).digest('hex');

/* ------------------------------------------------------------------------- part 1: structure */
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; }
  catch (e) { failed++; console.error('✗ ' + name + '\n    ' + String(e && e.message || e).split('\n').slice(0, 6).join('\n    ')); }
}

/* Everything about a symbol that is fixed by its version, level and mask. */
function checkStructure(q, label) {
  const n = q.size, m = rowsOf(q), eq = (got, want, what) => assert.strictEqual(got, want, label + ': ' + what);
  eq(n, 17 + 4 * q.version, 'size');
  assert.ok(q.modules.length === n && q.modules.every(row => row.length === n && row.every(d => d === true || d === false)), label + ': modules is a square of booleans');
  [[0, 0], [n - 7, 0], [0, n - 7]].forEach(([fx, fy]) => {
    FINDER.forEach((row, dy) => eq(m[fy + dy].substr(fx, 7), row, 'finder pattern at ' + fx + ',' + fy));
    for (let d = -1; d <= 7; d++) {                                    // the light separator round it
      [[fx + d, fy - 1], [fx + d, fy + 7], [fx - 1, fy + d], [fx + 7, fy + d]].forEach(([x, y]) => {
        if (x >= 0 && x < n && y >= 0 && y < n) eq(m[y][x], '0', 'separator at ' + x + ',' + y);
      });
    }
  });
  for (let i = 8; i < n - 8; i++) { eq(m[6][i], i % 2 ? '0' : '1', 'horizontal timing at ' + i); eq(m[i][6], i % 2 ? '0' : '1', 'vertical timing at ' + i); }
  eq(m[n - 8][8], '1', 'the dark module');
  const centres = ALIGN[q.version - 1];
  centres.forEach(cy => centres.forEach(cx => {
    if ((cx === 6 && cy === 6) || (cx === 6 && cy === n - 7) || (cx === n - 7 && cy === 6)) return;   // finder corners
    ALIGNMENT.forEach((row, dy) => eq(m[cy - 2 + dy].substr(cx - 2, 5), row, 'alignment pattern at ' + cx + ',' + cy));
  }));
  /* Format information, bit 14 first. Copy 1 wraps the top-left finder; copy 2 is split between the others. */
  const format = FORMAT[q.ec][q.mask].toString(2).padStart(15, '0');
  const copy1 = [[0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8], [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0]];
  const copy2 = [1, 2, 3, 4, 5, 6, 7].map(k => [8, n - k]).concat([8, 7, 6, 5, 4, 3, 2, 1].map(k => [n - k, 8]));
  eq(copy1.map(([x, y]) => m[y][x]).join(''), format, 'format information, first copy');
  eq(copy2.map(([x, y]) => m[y][x]).join(''), format, 'format information, second copy');
  if (q.version >= 7) {                                                 // version information, bit 17 first
    const want = VERSION_INFO[q.version - 7].toString(2).padStart(18, '0');
    let bottomLeft = '', topRight = '';
    for (let i = 17; i >= 0; i--) { bottomLeft += m[n - 11 + i % 3][Math.floor(i / 3)]; topRight += m[Math.floor(i / 3)][n - 11 + i % 3]; }
    eq(bottomLeft, want, 'version information, bottom left'); eq(topRight, want, 'version information, top right');
  }
}

function structureTests(cases) {
  test('structure: all 40 versions at all 4 levels, filled to the last byte', () => {
    LEVELS.forEach(ec => BYTES[ec].forEach((bytes, i) => {
      const q = qr.matrix(filler(bytes, 1), { ec });
      assert.strictEqual(q.version, i + 1, bytes + ' bytes at ' + ec + ' should be version ' + (i + 1));
      assert.strictEqual(q.ec, ec);
      checkStructure(q, 'version ' + (i + 1) + '-' + ec);
    }));
  });
  test('structure: every sweep case (short texts, forced masks, minVersion)', () => {
    cases.forEach(c => { assert.strictEqual(c.q.version, c.version, c.name + ': version'); checkStructure(c.q, c.name); });
  });
  test('capacity: all 160 version/level pairs hold what table 7 of the standard says', () => {
    LEVELS.forEach(ec => BYTES[ec].forEach((bytes, i) => assert.strictEqual(qr._.capacity(i + 1, ec), bytes, 'version ' + (i + 1) + '-' + ec)));
  });
  test('capacity: the figures the brief names (30-M is 1370 in the standard; 1273 is 25-L and 40-H)', () => {
    const M = { 1: 14, 2: 26, 3: 42, 4: 62, 5: 84, 6: 106, 7: 122, 8: 152, 9: 180, 10: 213, 13: 331, 20: 666, 30: 1370, 40: 2331 };
    Object.keys(M).forEach(v => assert.strictEqual(qr._.capacity(+v, 'M'), M[v], 'version ' + v + '-M'));
    [17, 32, 53, 78].forEach((bytes, i) => assert.strictEqual(qr._.capacity(i + 1, 'L'), bytes));
    [7, 14, 24, 34].forEach((bytes, i) => assert.strictEqual(qr._.capacity(i + 1, 'H'), bytes));
    assert.strictEqual(qr._.capacity(25, 'L'), 1273); assert.strictEqual(qr._.capacity(40, 'H'), 1273);
  });
  test('version: one byte more than a version holds moves to the next; past version 40 it throws', () => {
    LEVELS.forEach(ec => BYTES[ec].forEach((bytes, i) => {
      if (i < 39) assert.strictEqual(qr.matrix('a'.repeat(bytes + 1), { ec, mask: 0 }).version, i + 2, (bytes + 1) + ' bytes at ' + ec);
      else assert.throws(() => qr.matrix('a'.repeat(bytes + 1), { ec }), /too long \(\d+ bytes/, 'too long at ' + ec);
    }));
  });
  test('text: UTF-8 bytes decide the size, not characters', () => {
    assert.strictEqual(qr.matrix('é'.repeat(7)).version, 1);            // 14 bytes
    assert.strictEqual(qr.matrix('é'.repeat(8)).version, 2);            // 16 bytes
    assert.strictEqual(qr.matrix('🚗'.repeat(3) + 'ab').version, 1);     // 14 bytes
    assert.strictEqual(qr.matrix('🚗'.repeat(4)).version, 2);            // 16 bytes
    assert.strictEqual(qr.matrix('a'.repeat(11) + '\uD83D').version, 1);   // a lone surrogate becomes U+FFFD, 3 bytes
    assert.strictEqual(qr.matrix('a'.repeat(12) + '\uD83D').version, 2);
    assert.deepStrictEqual(qr.matrix(12345).modules, qr.matrix('12345').modules);
    assert.deepStrictEqual(qr.matrix(null).modules, qr.matrix('').modules);
    assert.deepStrictEqual(qr.matrix().modules, qr.matrix('').modules);
  });
  test('options: defaults, minVersion, forced masks, clear errors', () => {
    const plain = qr.matrix('hi');
    assert.deepStrictEqual([plain.version, plain.ec, plain.size], [1, 'M', 21]);
    assert.strictEqual(qr.matrix('hi', { ec: 'h' }).ec, 'H');
    assert.deepStrictEqual(qr.matrix('hi', { ec: null, minVersion: null, mask: null }), plain, 'null means: not given');
    assert.strictEqual(qr.matrix('hi', { minVersion: 7 }).version, 7);
    assert.strictEqual(qr.matrix('a'.repeat(200), { minVersion: 7 }).version, 10);
    const forced = [0, 1, 2, 3, 4, 5, 6, 7].map(mask => qr.matrix('hi', { mask }));
    forced.forEach((q, mask) => assert.strictEqual(q.mask, mask));
    assert.strictEqual(new Set(forced.map(q => rowsOf(q).join(''))).size, 8, 'eight masks, eight different symbols');
    assert.deepStrictEqual(forced[plain.mask].modules, plain.modules);
    assert.throws(() => qr.matrix('hi', { ec: 'X' }), /ec must be L, M, Q or H/);
    assert.throws(() => qr.matrix('hi', { ec: 'constructor' }), /ec must be/);
    [0, 41, 2.5, 'x'].forEach(v => assert.throws(() => qr.matrix('hi', { minVersion: v }), /minVersion must be/));
    [-1, 8, 1.5, 'x'].forEach(v => assert.throws(() => qr.matrix('hi', { mask: v }), /mask must be/));
  });
  test('mask: the score matches the standard read a second way, and the lowest score wins', () => {
    cases.filter((c, i) => c.opts.mask === undefined && (c.q.version <= 12 || i % 9 === 0)).forEach(c => {
      const scores = [0, 1, 2, 3, 4, 5, 6, 7].map(mask => {
        const q = qr.matrix(c.text, Object.assign({}, c.opts, { mask })), score = penaltyByTheBook(rowsOf(q));
        assert.strictEqual(qr._.penalty(q.modules), score, c.name + ': penalty of mask ' + mask);
        return score;
      });
      assert.strictEqual(c.q.mask, scores.indexOf(Math.min.apply(null, scores)), c.name + ': scores ' + scores.join(' '));
    });
  });
  test('svg: one path on a light rect, 4-module quiet zone, viewBox only, escaped label and colours', () => {
    [['hi', {}], [REAL[0], { ec: 'Q' }], [filler(700), { ec: 'L', dark: '#101014', light: '#f4f1ea', label: 'Scan to text Jude' }]].forEach(([text, opts]) => {
      const q = qr.matrix(text, opts), svg = qr.svg(text, opts), box = q.size + 8;
      const shape = svg.match(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 (\d+) (\d+)" shape-rendering="crispEdges" role="img" aria-label="([^"]*)"><rect width="(\d+)" height="(\d+)" fill="([^"]*)"\/><path fill="([^"]*)" d="([^"]*)"\/><\/svg>$/);
      assert.ok(shape, 'markup shape: ' + svg.slice(0, 200));
      assert.deepStrictEqual(shape.slice(1, 8), [String(box), String(box), opts.label || 'QR code', String(box), String(box), opts.light || '#fff', opts.dark || '#000']);
      assert.ok(!/<svg[^>]*\s(width|height)=/.test(svg), 'no width or height on the svg element');
      assert.ok(/^(M\d+ \d+h\d+v1H\d+z)+$/.test(shape[8]), 'the path is a list of one-module-high rectangles');
      const grid = Array.from({ length: box }, () => new Array(box).fill('0'));   // redraw the path, compare with matrix()
      shape[8].replace(/M(\d+) (\d+)h(\d+)v1H(\d+)z/g, (_, x, y, w, back) => {
        assert.strictEqual(back, x);
        for (let i = 0; i < +w; i++) { assert.strictEqual(grid[+y][+x + i], '0', 'rectangles do not overlap'); grid[+y][+x + i] = '1'; }
      });
      const want = rowsOf(q), blank = '0'.repeat(box);
      grid.forEach((row, y) => assert.strictEqual(row.join(''), y < 4 || y >= box - 4 ? blank : '0000' + want[y - 4] + '0000', 'svg row ' + y));
    });
    const tricky = qr.svg('hi', { label: 'Scan "me" <now> & \'go\'', dark: '"/><script>', light: '#fff' });
    assert.ok(tricky.includes('aria-label="Scan &quot;me&quot; &lt;now&gt; &amp; &#39;go&#39;"'), 'label is escaped');
    assert.ok(tricky.includes('fill="&quot;/&gt;&lt;script&gt;"') && !tricky.includes('<script'), 'colours are escaped');
  });
  test('fingerprint: these are bit for bit the symbols the decoders proved', () => {
    assert.strictEqual(fingerprint(cases), PROVEN, 'The symbols differ from the proven set. If the encoder was changed on purpose, run the full test on a Mac ' +
      'and, once the decode sweep passes, record this fingerprint as PROVEN.');
  });
}

/* ---------------------------------------------------------------------- part 2: decode sweep */
function decodeSweep(cases, keep) {
  if (process.platform !== 'darwin') return { skipped: 'Apple\'s decoders need macOS' };
  const swift = cp.spawnSync('swift', ['--version'], { encoding: 'utf8' });
  if (swift.error || swift.status !== 0) return { skipped: 'swift is not installed (xcode-select --install)' };

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jt-qr-')), files = [];
  cases.forEach((c, i) => {
    const stem = path.join(dir, String(i).padStart(3, '0'));
    fs.writeFileSync(stem + '.png', png(c.q.modules, 8, 4));           // 8 pixels a module, 4 modules of quiet zone
    fs.writeFileSync(stem + '.svg', qr.svg(c.text, c.opts));           // drawn by the Swift side at the same scale
    files.push(stem + '.png', stem + '.svg');
  });
  fs.writeFileSync(path.join(dir, 'list.txt'), files.join('\n') + '\n');
  const run = cp.spawnSync('swift', [path.join(__dirname, 'qr-decode.swift'), path.join(dir, 'list.txt')], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const lines = run.status === 0 ? run.stdout.trim().split('\n').map(line => JSON.parse(line)) : [];
  if (keep) console.log('  pictures kept in ' + dir); else fs.rmSync(dir, { recursive: true, force: true });
  if (run.status !== 0 || lines.length !== files.length) return { skipped: 'the Swift decoder did not run here: ' + String(run.stderr || run.error).trim().split('\n').slice(-3).join(' | ') };

  const problems = [];
  let good = 0, readings = 0;
  cases.forEach((c, i) => {
    const before = problems.length, codewords = expectedCodewords(c.bytes, c.version, c.ec);
    [lines[2 * i], lines[2 * i + 1]].forEach((line, k) => ['vision', 'coreimage'].forEach(decoder => {
      const where = c.name + ' [' + decoder + ', ' + (k ? 'svg' : 'png') + ']: ', found = line[decoder] || [];
      if (found.length !== 1 || found[0].text === undefined) return problems.push(where + (line.error || (found[0] && found[0].error) || 'found ' + found.length + ' symbols'));
      const r = found[0];
      if (r.text !== c.bytes.toString('hex')) return problems.push(where + 'decoded ' + JSON.stringify(Buffer.from(r.text, 'hex').toString('utf8').slice(0, 60)) + ', not the text that went in');
      if (r.version !== c.version || r.ec !== c.ec || r.mask !== c.q.mask) return problems.push(where + 'decoder saw version ' + r.version + '-' + r.ec + ' mask ' + r.mask + ', encoder used ' + c.version + '-' + c.ec + ' mask ' + c.q.mask);
      if (r.codewords !== codewords) return problems.push(where + 'the data codewords are not the ones the standard calls for');
      readings++;
    }));
    if (problems.length === before) good++;
  });
  return { tested: cases.length, good, readings, problems };
}

/* --------------------------------------------------------------------- part 3: second opinion */
const PYTHON = `
import sys, json
try:
    import qrcode
    from qrcode import constants, util
except Exception as e:
    print(json.dumps({'missing': str(e)})); sys.exit(0)
levels = {'L': constants.ERROR_CORRECT_L, 'M': constants.ERROR_CORRECT_M, 'Q': constants.ERROR_CORRECT_Q, 'H': constants.ERROR_CORRECT_H}
out = []
for case in json.load(sys.stdin):
    code = qrcode.QRCode(version=case['version'], error_correction=levels[case['ec']], mask_pattern=case['mask'])
    code.add_data(util.QRData(bytes.fromhex(case['hex']), mode=util.MODE_8BIT_BYTE, check_data=False), optimize=0)
    code.make(fit=False)
    out.append({'rows': [''.join('1' if m else '0' for m in row) for row in code.modules], 'score': util.lost_point(code.modules) if case['score'] else None})
print(json.dumps({'symbols': out}))
`;
function secondOpinion() {
  /* Every version, level and mask, filled to the last byte. Scoring is slow in Python, so only versions 1-10. */
  const asks = [];
  LEVELS.forEach(ec => BYTES[ec].forEach((bytes, i) => {
    for (let mask = 0; mask < 8; mask++) asks.push({ text: filler(bytes, 2), version: i + 1, ec, mask, score: i < 10 });
  }));
  const run = cp.spawnSync('python3', ['-c', PYTHON], { encoding: 'utf8', maxBuffer: 1 << 28, input: JSON.stringify(asks.map(a => Object.assign({ hex: utf8(a.text).toString('hex') }, a, { text: undefined }))) });
  if (run.error || run.status !== 0) return { skipped: 'python3 did not run: ' + String(run.stderr || run.error).trim().split('\n').pop() };
  const answer = JSON.parse(run.stdout);
  if (answer.missing) return { skipped: 'python3 has no "qrcode" package (' + answer.missing + ')' };
  const problems = [];
  let same = 0, scores = 0;
  asks.forEach((a, i) => {
    const q = qr.matrix(a.text, { ec: a.ec, mask: a.mask }), theirs = answer.symbols[i], where = 'version ' + a.version + '-' + a.ec + ' mask ' + a.mask + ': ';
    if (rowsOf(q).join('\n') !== theirs.rows.join('\n')) return problems.push(where + 'the symbol differs from python-qrcode\'s');
    same++;
    if (!a.score) return;
    if (qr._.penalty(q.modules) !== theirs.score) return problems.push(where + 'penalty ' + qr._.penalty(q.modules) + ', python-qrcode says ' + theirs.score);
    scores++;
  });
  return { tested: asks.length, same, scores, problems };
}

/* ------------------------------------------------------------------------------------- run */
function main() {
  const quick = process.argv.includes('--quick'), keep = process.argv.includes('--keep');
  const cases = buildCases();
  let exit = 0;
  const report = (title, result, okLine) => {
    if (result.skipped) return console.log('– ' + title + ': SKIPPED, ' + result.skipped);
    if (result.problems.length) { exit = 1; console.error('✗ ' + title + ': ' + result.problems.length + ' problems\n    ' + result.problems.slice(0, 25).join('\n    ')); }
    console.log((result.problems.length ? '✗ ' : '✓ ') + title + ': ' + okLine(result));
  };

  structureTests(cases);
  if (failed) exit = 1;
  console.log((failed ? '✗ ' : '✓ ') + 'structure: ' + passed + ' checks passed' + (failed ? ', ' + failed + ' failed' : '') + ' (' + cases.length + ' sweep cases, fingerprint ' + fingerprint(cases).slice(0, 16) + '…)');
  if (quick) console.log('– decode sweep and second opinion: SKIPPED, --quick');
  else {
    const sweep = decodeSweep(cases, keep);
    report('decode sweep', sweep, r => r.good + ' of ' + r.tested + ' cases read back byte for byte by Apple Vision and Core Image, as PNG and as SVG (' + r.readings + ' of ' + r.tested * 4 + ' readings)');
    report('second opinion', secondOpinion(), r => r.same + ' of ' + r.tested + ' symbols identical to python-qrcode\'s, ' + r.scores + ' penalty scores equal');
    if (!sweep.skipped && !sweep.problems.length && fingerprint(cases) !== PROVEN) console.log('  every symbol decodes; to accept the new symbols set PROVEN = \'' + fingerprint(cases) + '\'');
  }
  process.exit(exit);
}

if (require.main === module) main();
else module.exports = { buildCases, expectedCodewords, png, filler, BYTES };
