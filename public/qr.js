/* Shai's Life - a small, self-contained QR code maker (byte mode, error correction level M, versions 1-10,
   up to about 200 characters). It follows the QR Code standard (ISO/IEC 18004), so any phone camera can scan
   the result. No outside services: the code is drawn right here from your real link.
   QR.matrix(text) -> array of rows (true = dark). QR.svg(text, opts) -> SVG markup. */
(function (root) {
  'use strict';
  var ECC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
  var NUM_BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
  var ECL_BITS = 0; // level M

  function rawModules(ver) {
    var r = (16 * ver + 128) * ver + 64;
    if (ver >= 2) { var n = Math.floor(ver / 7) + 2; r -= (25 * n - 10) * n - 55; if (ver >= 7) r -= 36; }
    return r;
  }
  function dataCodewords(ver) { return Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[ver] * NUM_BLOCKS[ver]; }
  function alignPos(ver, size) {
    if (ver === 1) return [];
    var n = Math.floor(ver / 7) + 2, step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2, out = [6];
    for (var pos = size - 7; out.length < n; pos -= step) out.splice(1, 0, pos);
    return out;
  }
  function gfMul(x, y) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 0xFF; }
  function rsDivisor(deg) {
    var r = []; for (var i = 0; i < deg; i++) r.push(0); r[deg - 1] = 1;
    var root = 1;
    for (i = 0; i < deg; i++) { for (var j = 0; j < r.length; j++) { r[j] = gfMul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; } root = gfMul(root, 0x02); }
    return r;
  }
  function rsRemainder(data, div) {
    var r = div.map(function () { return 0; });
    data.forEach(function (b) { var f = b ^ r.shift(); r.push(0); for (var i = 0; i < r.length; i++) r[i] ^= gfMul(div[i], f); });
    return r;
  }
  function utf8(s) { var out = [], e = unescape(encodeURIComponent(s)); for (var i = 0; i < e.length; i++) out.push(e.charCodeAt(i)); return out; }

  function encode(text) {
    var bytes = utf8(String(text)), ver;
    for (ver = 1; ver <= 10; ver++) { var cc = ver < 10 ? 8 : 16; if (4 + cc + bytes.length * 8 <= dataCodewords(ver) * 8) break; }
    if (ver > 10) throw new Error('Text is too long for a QR code here');
    var bits = [], push = function (v, n) { for (var i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
    push(4, 4); push(bytes.length, ver < 10 ? 8 : 16); bytes.forEach(function (b) { push(b, 8); });
    var cap = dataCodewords(ver) * 8;
    push(0, Math.min(4, cap - bits.length)); push(0, (8 - bits.length % 8) % 8);
    for (var pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) push(pad, 8);
    var data = []; for (var i = 0; i < bits.length; i += 8) { var v = 0; for (var j = 0; j < 8; j++) v = (v << 1) | bits[i + j]; data.push(v); }
    // split into blocks, add error correction, interleave
    var nb = NUM_BLOCKS[ver], el = ECC_PER_BLOCK[ver], raw = Math.floor(rawModules(ver) / 8), nShort = nb - raw % nb, shortLen = Math.floor(raw / nb), div = rsDivisor(el), blocks = [], k = 0;
    for (i = 0; i < nb; i++) { var d = data.slice(k, k + shortLen - el + (i < nShort ? 0 : 1)); k += d.length; var e = rsRemainder(d, div); if (i < nShort) d.push(0); blocks.push(d.concat(e)); }
    var all = [];
    for (i = 0; i < blocks[0].length; i++) for (j = 0; j < blocks.length; j++) if (i !== shortLen - el || j >= nShort) all.push(blocks[j][i]);
    return { ver: ver, codewords: all };
  }

  function build(text) {
    var enc = encode(text), ver = enc.ver, size = ver * 4 + 17, M = [], F = [], x, y, i;
    for (y = 0; y < size; y++) { M.push([]); F.push([]); for (x = 0; x < size; x++) { M[y].push(false); F[y].push(false); } }
    var set = function (x, y, dark) { M[y][x] = dark; F[y][x] = true; };
    for (i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    [[3, 3], [size - 4, 3], [3, size - 4]].forEach(function (c) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var d = Math.max(Math.abs(dx), Math.abs(dy)), xx = c[0] + dx, yy = c[1] + dy;
        if (xx >= 0 && xx < size && yy >= 0 && yy < size) set(xx, yy, d !== 2 && d !== 4);
      }
    });
    var ap = alignPos(ver, size), n = ap.length;
    for (i = 0; i < n; i++) for (var j = 0; j < n; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
      for (var dy2 = -2; dy2 <= 2; dy2++) for (var dx2 = -2; dx2 <= 2; dx2++) set(ap[i] + dx2, ap[j] + dy2, Math.max(Math.abs(dx2), Math.abs(dy2)) !== 1);
    }
    var drawFormat = function (mask) {
      var data = ECL_BITS << 3 | mask, rem = data;
      for (var q = 0; q < 10; q++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var bits = (data << 10 | rem) ^ 0x5412, b = function (q) { return ((bits >>> q) & 1) !== 0; };
      for (q = 0; q <= 5; q++) set(8, q, b(q));
      set(8, 7, b(6)); set(8, 8, b(7)); set(7, 8, b(8));
      for (q = 9; q < 15; q++) set(14 - q, 8, b(q));
      for (q = 0; q < 8; q++) set(size - 1 - q, 8, b(q));
      for (q = 8; q < 15; q++) set(8, size - 15 + q, b(q));
      set(8, size - 8, true);
    };
    drawFormat(0);
    if (ver >= 7) {
      var rem = ver; for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var vb = ver << 12 | rem;
      for (i = 0; i < 18; i++) { var bit = ((vb >>> i) & 1) !== 0, a = size - 11 + i % 3, c = Math.floor(i / 3); set(a, c, bit); set(c, a, bit); }
    }
    // data, zigzag from the bottom-right
    var cw = enc.codewords, bi = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) for (var jj = 0; jj < 2; jj++) {
        x = right - jj; var up = ((right + 1) & 2) === 0; y = up ? size - 1 - vert : vert;
        if (!F[y][x] && bi < cw.length * 8) { M[y][x] = ((cw[bi >>> 3] >>> (7 - (bi & 7))) & 1) !== 0; bi++; }
      }
    }
    var masks = [
      function (x, y) { return (x + y) % 2 === 0; }, function (x, y) { return y % 2 === 0; }, function (x) { return x % 3 === 0; }, function (x, y) { return (x + y) % 3 === 0; },
      function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; }, function (x, y) { return x * y % 2 + x * y % 3 === 0; },
      function (x, y) { return (x * y % 2 + x * y % 3) % 2 === 0; }, function (x, y) { return ((x + y) % 2 + x * y % 3) % 2 === 0; }];
    var applyMask = function (m) { for (var yy = 0; yy < size; yy++) for (var xx = 0; xx < size; xx++) if (!F[yy][xx] && masks[m](xx, yy)) M[yy][xx] = !M[yy][xx]; };
    var best = 0, bestScore = Infinity;
    for (var m = 0; m < 8; m++) { applyMask(m); drawFormat(m); var s = penalty(M, size); if (s < bestScore) { bestScore = s; best = m; } applyMask(m); }
    applyMask(best); drawFormat(best);
    return M;
  }
  function penalty(M, size) {
    var score = 0, x, y, dark = 0;
    var lines = function (get) {
      for (var a = 0; a < size; a++) {
        var run = 1, row = [];
        for (var b = 0; b < size; b++) { row.push(get(a, b)); if (b > 0) { if (get(a, b) === get(a, b - 1)) { run++; if (run === 5) score += 3; else if (run > 5) score++; } else run = 1; } }
        var str = row.map(function (v) { return v ? '1' : '0'; }).join('');
        var p = str.indexOf('1011101'), pats = ['00001011101', '10111010000'];
        pats.forEach(function (pt) { for (var i = str.indexOf(pt); i >= 0; i = str.indexOf(pt, i + 1)) score += 40; });
        void p;
      }
    };
    lines(function (a, b) { return M[a][b]; });
    lines(function (a, b) { return M[b][a]; });
    for (y = 0; y < size - 1; y++) for (x = 0; x < size - 1; x++) { var c = M[y][x]; if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) score += 3; }
    for (y = 0; y < size; y++) for (x = 0; x < size; x++) if (M[y][x]) dark++;
    score += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
    return score;
  }

  // SVG with a 4-module quiet zone. opts: { size (px), dark, light }
  function svg(text, opts) {
    opts = opts || {};
    var M = build(text), n = M.length, q = 4, total = n + q * 2, d = '';
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (M[y][x]) d += 'M' + (x + q) + ' ' + (y + q) + 'h1v1h-1z';
    var px = opts.size || 240;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '" width="' + px + '" height="' + px + '" shape-rendering="crispEdges" role="img" aria-label="QR code">' +
      '<rect width="' + total + '" height="' + total + '" fill="' + (opts.light || '#ffffff') + '"/><path d="' + d + '" fill="' + (opts.dark || '#2b2b33') + '"/></svg>';
  }
  // Draw onto a canvas 2D context at (x, y) with the given width; includes the quiet zone.
  function draw(ctx, text, x0, y0, w, dark, light) {
    var M = build(text), n = M.length, q = 4, total = n + q * 2, s = w / total;
    ctx.fillStyle = light || '#fff'; ctx.fillRect(x0, y0, w, w);
    ctx.fillStyle = dark || '#2b2b33';
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (M[y][x]) ctx.fillRect(Math.floor(x0 + (x + q) * s), Math.floor(y0 + (y + q) * s), Math.ceil(s), Math.ceil(s));
  }
  root.QR = { matrix: build, svg: svg, draw: draw };
})(typeof globalThis !== 'undefined' ? globalThis : this);
