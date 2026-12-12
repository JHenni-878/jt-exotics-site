/* JT Exotics — QR code maker.
 *
 * What it is for: on a desktop computer the "Text Jude" dialog shows a QR code. A phone camera that scans it
 * opens Messages with the business number and the pre-typed text (JT.smsQr() builds that "SMSTO:" payload).
 *
 *   JT.qr.matrix(text, opts) -> { size, modules, version, ec, mask }     modules[row][column], true = dark
 *   JT.qr.svg(text, opts)    -> SVG markup: one <path> on a light <rect>, 4-module quiet zone, viewBox only
 *   opts: { ec: 'L'|'M'|'Q'|'H' (default 'M'), dark: '#000', light: '#fff', label: 'QR code', minVersion: 1,
 *           mask: 0-7 forces one mask instead of picking the best (the tests use it) }
 *
 * A complete QR Code Model 2 encoder after ISO/IEC 18004: byte mode with UTF-8 text, versions 1-40 (the
 * smallest that fits), Reed-Solomon error correction, all eight masks scored by the four penalty rules.
 * No dependencies. Loads after jt.js in the browser and also in Node. It throws an Error when the text
 * cannot fit. The proof that real readers decode it: node tools/test-qr.js
 */
(function (factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;   // Node: tools/test-qr.js
  else (window.JT = window.JT || {}).qr = api;                                 // browser: joins the JT that jt.js made
})(function () {
  'use strict';

  /* ------------------------------------------------------------------ tables */
  /* Error-correction codewords per block, and how many blocks, for versions 1-40 (index 0 is unused).
   * ISO/IEC 18004:2015 table 9. Everything else about a version is worked out from these two. */
  var EC_PER_BLOCK = {
    L: [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    M: [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    Q: [0, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    H: [0, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
  };
  var BLOCKS = {
    L: [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    M: [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    Q: [0, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    H: [0, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
  };
  /* The two bits that name the level inside the format information. */
  var EC_FORMAT_BITS = { L: 1, M: 0, Q: 3, H: 2 };

  /* The eight data masks. True means "flip this module". x is the column, y is the row. */
  var MASKS = [
    function (x, y) { return (x + y) % 2 === 0; },
    function (x, y) { return y % 2 === 0; },
    function (x, y) { return x % 3 === 0; },
    function (x, y) { return (x + y) % 3 === 0; },
    function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; },
    function (x, y) { return x * y % 2 + x * y % 3 === 0; },
    function (x, y) { return (x * y % 2 + x * y % 3) % 2 === 0; },
    function (x, y) { return ((x + y) % 2 + x * y % 3) % 2 === 0; }
  ];

  /* -------------------------------------------------------- version geometry */
  /* Centres of the alignment patterns along one axis (the same list serves rows and columns). */
  function alignmentCentres(version) {
    if (version === 1) return [];
    var count = Math.floor(version / 7) + 2, size = version * 4 + 17;
    var step = version === 32 ? 26 : Math.ceil((size - 13) / (count * 2 - 2)) * 2;
    var centres = [6];
    for (var pos = size - 7; centres.length < count; pos -= step) centres.splice(1, 0, pos);
    return centres;
  }

  /* Modules left for data and error correction once every function pattern is taken out:
   * the whole square, minus finders + separators, timing, format, alignment and version information. */
  function rawModules(version) {
    var n = (16 * version + 128) * version + 64;
    if (version >= 2) {
      var a = Math.floor(version / 7) + 2;
      n -= (25 * a - 10) * a - 55;
      if (version >= 7) n -= 36;
    }
    return n;
  }
  function totalCodewords(version) { return Math.floor(rawModules(version) / 8); }
  function dataCodewords(version, ec) { return totalCodewords(version) - EC_PER_BLOCK[ec][version] * BLOCKS[ec][version]; }
  /* Bytes of text that fit. The header costs a 4-bit mode plus an 8-bit length (16-bit from version 10). */
  function capacity(version, ec) { return dataCodewords(version, ec) - (version < 10 ? 2 : 3); }

  /* ------------------------------------------------- Reed-Solomon over GF(256) */
  /* Powers and logarithms of 2 in the field with polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11D). */
  var EXP = [], LOG = [];
  for (var power = 0, value = 1; power < 255; power++) {
    EXP[power] = value; LOG[value] = power;
    value <<= 1;
    if (value & 0x100) value ^= 0x11D;
  }
  function multiply(a, b) { return a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0; }

  /* Generator polynomial (x - 2^0)(x - 2^1)...(x - 2^(degree-1)), highest power first. */
  function generator(degree) {
    var g = [1];
    for (var i = 0; i < degree; i++) {
      g.push(0);
      for (var j = g.length - 1; j > 0; j--) g[j] ^= multiply(g[j - 1], EXP[i]);
    }
    return g;
  }
  /* The error-correction codewords of one block: the remainder of data * x^degree divided by the generator. */
  function remainder(data, gen) {
    var rem = new Array(gen.length - 1).fill(0);
    data.forEach(function (byte) {
      var factor = byte ^ rem.shift();
      rem.push(0);
      for (var j = 0; j < rem.length; j++) rem[j] ^= multiply(gen[j + 1], factor);
    });
    return rem;
  }

  /* ------------------------------------------------------- text to codewords */
  /* UTF-8 bytes of a string. A lone surrogate becomes U+FFFD, the way TextEncoder does it. */
  function utf8(text) {
    var out = [];
    for (var i = 0; i < text.length; i++) {
      var c = text.codePointAt(i);
      if (c > 0xFFFF) i++;
      else if (c >= 0xD800 && c <= 0xDFFF) c = 0xFFFD;
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xC0 | c >> 6, 0x80 | c & 63);
      else if (c < 0x10000) out.push(0xE0 | c >> 12, 0x80 | c >> 6 & 63, 0x80 | c & 63);
      else out.push(0xF0 | c >> 18, 0x80 | c >> 12 & 63, 0x80 | c >> 6 & 63, 0x80 | c & 63);
    }
    return out;
  }

  /* Every codeword of the symbol in the order it is laid down: data, then error correction, interleaved. */
  function codewords(bytes, version, ec) {
    var bits = [], i;
    function put(value, length) { for (var k = length - 1; k >= 0; k--) bits.push(value >>> k & 1); }
    var room = dataCodewords(version, ec) * 8;
    put(4, 4);                                               // mode: byte
    put(bytes.length, version < 10 ? 8 : 16);                // how many bytes follow
    bytes.forEach(function (b) { put(b, 8); });
    put(0, 4);                                               // terminator; the 12 or 20 header bits + 4 = whole codewords
    for (var filler = 0xEC; bits.length < room; filler ^= 0xEC ^ 0x11) put(filler, 8);   // pad with 0xEC, 0x11, 0xEC...
    var data = [];
    for (i = 0; i < room; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));

    /* Split into blocks: the last (total % blocks) blocks carry one more data codeword than the rest. */
    var blocks = BLOCKS[ec][version], ecLength = EC_PER_BLOCK[ec][version], total = totalCodewords(version);
    var shortLength = Math.floor(total / blocks) - ecLength, longBlocks = total % blocks;
    var gen = generator(ecLength), dataBlocks = [], ecBlocks = [], at = 0;
    for (var b = 0; b < blocks; b++) {
      var length = shortLength + (b >= blocks - longBlocks ? 1 : 0);
      dataBlocks.push(data.slice(at, at + length));
      ecBlocks.push(remainder(dataBlocks[b], gen));
      at += length;
    }
    /* Interleave: the first codeword of every block, then the second of every block, and so on. */
    var out = [];
    for (i = 0; i <= shortLength; i++) dataBlocks.forEach(function (block) { if (i < block.length) out.push(block[i]); });
    for (i = 0; i < ecLength; i++) ecBlocks.forEach(function (block) { out.push(block[i]); });
    return out;
  }

  /* ----------------------------------------------------------------- penalty */
  /* Penalty score of a finished symbol, the four rules of ISO/IEC 18004 section 7.8.3. Lower reads better.
   * The whole symbol is scored, function patterns included, and nothing outside it. */
  function penalty(modules) {
    var size = modules.length, score = 0, darkCount = 0;
    for (var pass = 0; pass < 2; pass++) {                   // pass 0 walks the rows, pass 1 the columns
      for (var a = 0; a < size; a++) {
        var run = 0, last = null, seen = 0;
        for (var b = 0; b < size; b++) {
          var dark = pass ? modules[b][a] : modules[a][b];
          if (dark === last) run++; else { run = 1; last = dark; }
          /* Rule 1: five in a row of one colour costs 3, and every module past five costs 1 more. */
          if (run === 5) score += 3; else if (run > 5) score += 1;
          /* Rule 3: 1011101 (how a finder pattern reads) costs 40 when four light modules follow it
           * (0x5D0) and 40 when four light modules come before it (0x05D). */
          seen = (seen << 1 | (dark ? 1 : 0)) & 0x7FF;       // the last 11 modules of this line
          if (b >= 10 && (seen === 0x5D0 || seen === 0x05D)) score += 40;
          if (dark && !pass) darkCount++;
        }
      }
    }
    /* Rule 2: every 2x2 block of one colour costs 3. */
    for (var y = 0; y < size - 1; y++) {
      for (var x = 0; x < size - 1; x++) {
        var c = modules[y][x];
        if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) score += 3;
      }
    }
    /* Rule 4: 10 for every full 5% the share of dark modules sits away from 50%. */
    return score + Math.floor(Math.abs(darkCount * 20 - size * size * 10) / (size * size)) * 10;
  }

  /* ------------------------------------------------------------------ symbol */
  /* An option, or its default when it was left out. */
  function given(value, fallback) { return value === undefined || value === null ? fallback : value; }

  function matrix(text, opts) {
    opts = opts || {};
    var ec = String(given(opts.ec, 'M')).toUpperCase();
    if (!/^[LMQH]$/.test(ec)) throw new Error('QR code: ec must be L, M, Q or H, not "' + opts.ec + '"');
    var version = Number(given(opts.minVersion, 1));
    if (version !== Math.floor(version) || version < 1 || version > 40) throw new Error('QR code: minVersion must be a whole number from 1 to 40');
    var pickMask = given(opts.mask, null) === null, mask = pickMask ? 0 : Number(opts.mask);
    if (mask !== Math.floor(mask) || mask < 0 || mask > 7) throw new Error('QR code: mask must be a whole number from 0 to 7');

    var bytes = utf8(String(given(text, '')));
    while (bytes.length > capacity(version, ec)) {           // the smallest version that fits
      if (++version > 40) throw new Error('QR code: the text is too long (' + bytes.length + ' bytes; level ' + ec + ' holds ' + capacity(40, ec) + ' at most)');
    }
    var size = version * 4 + 17, modules = [], fixed = [], i, x, y;
    for (y = 0; y < size; y++) { modules.push(new Array(size).fill(false)); fixed.push(new Array(size).fill(false)); }

    /* A function module: part of a fixed pattern. It never carries data and is never masked. */
    function set(px, py, dark) { modules[py][px] = dark; fixed[py][px] = true; }
    /* Square rings round a centre; the rings at the listed distances are light, the others dark. */
    function rings(cx, cy, radius, lightRings) {
      for (var dy = -radius; dy <= radius; dy++) {
        for (var dx = -radius; dx <= radius; dx++) {
          var px = cx + dx, py = cy + dy, ring = Math.max(Math.abs(dx), Math.abs(dy));
          if (px >= 0 && px < size && py >= 0 && py < size) set(px, py, lightRings.indexOf(ring) === -1);
        }
      }
    }
    /* Format information: level + mask, protected by a BCH(15,5) code and XORed with 0x5412. Written twice. */
    function drawFormat(maskId) {
      var data = EC_FORMAT_BITS[ec] << 3 | maskId, rem = data, k;
      for (k = 0; k < 10; k++) rem = rem << 1 ^ (rem >>> 9) * 0x537;
      var word = (data << 10 | rem) ^ 0x5412;
      function bit(n) { return (word >>> n & 1) === 1; }
      for (k = 0; k <= 5; k++) set(8, k, bit(k));            // first copy, round the top-left finder
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (k = 9; k < 15; k++) set(14 - k, 8, bit(k));
      for (k = 0; k < 8; k++) set(size - 1 - k, 8, bit(k));  // second copy, split between the other two
      for (k = 8; k < 15; k++) set(8, size - 15 + k, bit(k));
      set(8, size - 8, true);                                // the dark module
    }

    for (i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }   // timing patterns
    rings(3, 3, 4, [2, 4]); rings(size - 4, 3, 4, [2, 4]); rings(3, size - 4, 4, [2, 4]);   // finders + separators
    var centres = alignmentCentres(version), lastIndex = centres.length - 1;
    centres.forEach(function (cy, row) {
      centres.forEach(function (cx, col) {
        var onFinder = (row === 0 && col === 0) || (row === 0 && col === lastIndex) || (row === lastIndex && col === 0);
        if (!onFinder) rings(cx, cy, 2, [1]);
      });
    });
    drawFormat(0);                                           // reserves the format modules; redrawn below
    if (version >= 7) {                                      // version information: BCH(18,6), written twice
      var check = version;
      for (i = 0; i < 12; i++) check = check << 1 ^ (check >>> 11) * 0x1F25;
      for (i = 0; i < 18; i++) {
        var near = Math.floor(i / 3), far = size - 11 + i % 3, on = ((version << 12 | check) >>> i & 1) === 1;
        set(far, near, on); set(near, far, on);              // top right, then bottom left
      }
    }

    /* Data and error-correction bits zigzag through two-column strips, starting at the bottom right. */
    var all = codewords(bytes, version, ec), bit = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;                            // column 6 is the vertical timing pattern
      for (var step = 0; step < size; step++) {
        y = (right + 1) & 2 ? step : size - 1 - step;        // strips alternate: up, down, up...
        for (x = right; x > right - 2; x--) {
          if (fixed[y][x]) continue;
          if (bit < all.length * 8) modules[y][x] = (all[bit >> 3] >> (7 - (bit & 7)) & 1) === 1;
          bit++;                                             // the few spare modules at the end stay light
        }
      }
    }

    function applyMask(maskId) {                             // applying it a second time takes it off again
      for (var my = 0; my < size; my++) {
        for (var mx = 0; mx < size; mx++) if (!fixed[my][mx] && MASKS[maskId](mx, my)) modules[my][mx] = !modules[my][mx];
      }
    }
    if (pickMask) {                                          // try all eight, keep the lowest penalty
      for (var m = 0, best = Infinity; m < 8; m++) {
        applyMask(m); drawFormat(m);
        var score = penalty(modules);
        if (score < best) { best = score; mask = m; }
        applyMask(m);
      }
    }
    applyMask(mask); drawFormat(mask);
    return { size: size, modules: modules, version: version, ec: ec, mask: mask };
  }

  /* --------------------------------------------------------------------- SVG */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }

  function svg(text, opts) {
    opts = opts || {};
    var qr = matrix(text, opts), box = qr.size + 8, path = '';   // 4 light modules on every side
    qr.modules.forEach(function (row, y) {
      for (var x = 0; x < qr.size; x++) {
        if (!row[x]) continue;
        var start = x;
        while (row[x + 1]) x++;                              // one rectangle per run of dark modules
        path += 'M' + (start + 4) + ' ' + (y + 4) + 'h' + (x - start + 1) + 'v1H' + (start + 4) + 'z';
      }
    });
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + box + ' ' + box + '" shape-rendering="crispEdges" role="img" aria-label="' + esc(opts.label || 'QR code') + '">' +
      '<rect width="' + box + '" height="' + box + '" fill="' + esc(opts.light || '#fff') + '"/>' +
      '<path fill="' + esc(opts.dark || '#000') + '" d="' + path + '"/></svg>';   // xmlns lets it stand alone as a file or an <img>, too
  }

  /* _ holds internals for tools/test-qr.js only. */
  return { matrix: matrix, svg: svg, _: { penalty: penalty, capacity: capacity } };
});
