/*
 * ЛабТрек — генератор QR-кода без сторонних библиотек (ISO/IEC 18004).
 * Байтовый режим (UTF-8), версии 1–40, уровни коррекции L/M/Q/H,
 * код Рида — Соломона над полем GF(256) с порождающим многочленом x^8+x^4+x^3+x^2+1.
 * Нужен для «Поделиться с группой»: ссылку можно отсканировать с экрана.
 * window.LabTrackQR / require().
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LabTrackQR = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Индекс 0 не используется. Строки: L, M, Q, H.
  var ECC_PER_BLOCK = {
    L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    Q: [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    H: [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
  };
  var NUM_BLOCKS = {
    L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    Q: [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    H: [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
  };
  var FORMAT_ECL = { L: 1, M: 0, Q: 3, H: 2 };

  /* ---------- Поле GF(256) ---------- */
  var EXP = new Array(512), LOG = new Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x; LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11D;
    }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();
  function gfMul(a, b) { return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]; }

  // Порождающий многочлен (x − α^0)(x − α^1)…(x − α^(n−1)), старший коэффициент опущен.
  function rsDivisor(n) {
    var r = [];
    for (var i = 0; i < n - 1; i++) r.push(0);
    r.push(1);
    var root = 1;
    for (var k = 0; k < n; k++) {
      for (var j = 0; j < r.length; j++) {
        r[j] = gfMul(r[j], root);
        if (j + 1 < r.length) r[j] ^= r[j + 1];
      }
      root = gfMul(root, 2);
    }
    return r;
  }

  // Остаток от деления данных на порождающий многочлен — проверочные байты.
  function rsRemainder(data, divisor) {
    var r = divisor.map(function () { return 0; });
    data.forEach(function (b) {
      var factor = b ^ r.shift();
      r.push(0);
      for (var i = 0; i < divisor.length; i++) r[i] ^= gfMul(divisor[i], factor);
    });
    return r;
  }

  /* ---------- Размеры ---------- */
  function rawDataModules(ver) {
    var result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var na = Math.floor(ver / 7) + 2;
      result -= (25 * na - 10) * na - 55;
      if (ver >= 7) result -= 36;
    }
    return result;
  }
  function dataCodewords(ver, ecl) {
    return Math.floor(rawDataModules(ver) / 8) - ECC_PER_BLOCK[ecl][ver] * NUM_BLOCKS[ecl][ver];
  }
  // Сколько байт данных влезает в версию (байтовый режим).
  function byteCapacity(ver, ecl) {
    var countBits = ver <= 9 ? 8 : 16;
    return Math.floor((dataCodewords(ver, ecl) * 8 - 4 - countBits) / 8);
  }
  function alignmentPositions(ver) {
    if (ver === 1) return [];
    var size = ver * 4 + 17;
    var na = Math.floor(ver / 7) + 2;
    var step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (na * 2 - 2)) * 2;
    var res = [6];
    for (var pos = size - 7; res.length < na; pos -= step) res.splice(1, 0, pos);
    return res;
  }

  function utf8Bytes(str) {
    var s = unescape(encodeURIComponent(str));
    var out = [];
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }

  /* ---------- Кодирование ---------- */
  function encode(text, opts) {
    opts = opts || {};
    var ecl = FORMAT_ECL[opts.ecl] !== undefined ? opts.ecl : 'M';
    var bytes = utf8Bytes(String(text));
    var ver = 1;
    while (ver <= 40 && byteCapacity(ver, ecl) < bytes.length) ver++;
    if (ver > 40) throw new Error('Слишком длинный текст для QR-кода');

    // Поток битов: режим 0100, длина, данные, терминатор, выравнивание, заполнители 0xEC/0x11.
    var bits = [];
    function put(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    put(4, 4);
    put(bytes.length, ver <= 9 ? 8 : 16);
    bytes.forEach(function (b) { put(b, 8); });
    var capBits = dataCodewords(ver, ecl) * 8;
    put(0, Math.min(4, capBits - bits.length));
    put(0, (8 - bits.length % 8) % 8);
    for (var pad = 0xEC; bits.length < capBits; pad ^= 0xEC ^ 0x11) put(pad, 8);
    var data = [];
    for (var i = 0; i < bits.length; i += 8) {
      var v = 0;
      for (var k = 0; k < 8; k++) v = (v << 1) | bits[i + k];
      data.push(v);
    }

    // Блоки и проверочные байты, затем чередование.
    var numBlocks = NUM_BLOCKS[ecl][ver], eccLen = ECC_PER_BLOCK[ecl][ver];
    var raw = Math.floor(rawDataModules(ver) / 8);
    var numShort = numBlocks - raw % numBlocks;
    var shortLen = Math.floor(raw / numBlocks);
    var divisor = rsDivisor(eccLen);
    var blocks = [];
    for (var b = 0, off = 0; b < numBlocks; b++) {
      var dat = data.slice(off, off + shortLen - eccLen + (b < numShort ? 0 : 1));
      off += dat.length;
      var ecc = rsRemainder(dat, divisor);
      if (b < numShort) dat.push(0); // выравнивание длины, при чередовании пропускается
      blocks.push(dat.concat(ecc));
    }
    var codewords = [];
    for (var c = 0; c < blocks[0].length; c++) {
      for (var j = 0; j < blocks.length; j++) {
        if (c !== shortLen - eccLen || j >= numShort) codewords.push(blocks[j][c]);
      }
    }

    var size = ver * 4 + 17;
    var mod = [], fn = [];
    for (var y = 0; y < size; y++) { mod.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }
    function setFn(x, y2, dark) { mod[y2][x] = dark; fn[y2][x] = true; }

    // Служебные узоры: поисковые квадраты, синхронизация, выравнивание.
    for (var t = 0; t < size; t++) { setFn(6, t, t % 2 === 0); setFn(t, 6, t % 2 === 0); }
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var d = Math.max(Math.abs(dx), Math.abs(dy)), xx = cx + dx, yy = cy + dy;
        if (xx >= 0 && xx < size && yy >= 0 && yy < size) setFn(xx, yy, d !== 2 && d !== 4);
      }
    }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    var al = alignmentPositions(ver);
    al.forEach(function (ay, ia) {
      al.forEach(function (ax, ib) {
        if ((ia === 0 && ib === 0) || (ia === 0 && ib === al.length - 1) || (ia === al.length - 1 && ib === 0)) return;
        for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) setFn(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      });
    });
    function drawFormat(mask) {
      var d = FORMAT_ECL[ecl] << 3 | mask, rem = d;
      for (var q = 0; q < 10; q++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var fb = (d << 10 | rem) ^ 0x5412;
      function bit(n) { return ((fb >>> n) & 1) !== 0; }
      for (var a = 0; a <= 5; a++) setFn(8, a, bit(a));
      setFn(8, 7, bit(6)); setFn(8, 8, bit(7)); setFn(7, 8, bit(8));
      for (var a2 = 9; a2 < 15; a2++) setFn(14 - a2, 8, bit(a2));
      for (var a3 = 0; a3 < 8; a3++) setFn(size - 1 - a3, 8, bit(a3));
      for (var a4 = 8; a4 < 15; a4++) setFn(8, size - 15 + a4, bit(a4));
      setFn(8, size - 8, true);
    }
    drawFormat(0); // резервируем место
    if (ver >= 7) {
      var rem = ver;
      for (var q = 0; q < 12; q++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var vb = ver << 12 | rem;
      for (var n = 0; n < 18; n++) {
        var dark = ((vb >>> n) & 1) !== 0, a = size - 11 + n % 3, bb = Math.floor(n / 3);
        setFn(a, bb, dark); setFn(bb, a, dark);
      }
    }

    // Данные змейкой снизу вверх по парам столбцов.
    var idx = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var jj = 0; jj < 2; jj++) {
          var x = right - jj;
          var up = ((right + 1) & 2) === 0;
          var yy = up ? size - 1 - vert : vert;
          if (!fn[yy][x] && idx < codewords.length * 8) {
            mod[yy][x] = ((codewords[idx >>> 3] >>> (7 - (idx & 7))) & 1) !== 0;
            idx++;
          }
        }
      }
    }

    var MASKS = [
      function (x, y) { return (x + y) % 2 === 0; },
      function (x, y) { return y % 2 === 0; },
      function (x) { return x % 3 === 0; },
      function (x, y) { return (x + y) % 3 === 0; },
      function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; },
      function (x, y) { return x * y % 2 + x * y % 3 === 0; },
      function (x, y) { return (x * y % 2 + x * y % 3) % 2 === 0; },
      function (x, y) { return ((x + y) % 2 + x * y % 3) % 2 === 0; }
    ];
    function applyMask(m) {
      for (var y3 = 0; y3 < size; y3++) for (var x3 = 0; x3 < size; x3++) {
        if (!fn[y3][x3] && MASKS[m](x3, y3)) mod[y3][x3] = !mod[y3][x3];
      }
    }

    // Штрафы по стандарту: длинные ряды, квадраты 2×2, ложные поисковые узоры, баланс тёмного.
    function penalty() {
      var p = 0, dark = 0;
      var P1 = [true, false, true, true, true, false, true, false, false, false, false];
      var P2 = [false, false, false, false, true, false, true, true, true, false, true];
      function line(get) {
        var run = 1;
        for (var i2 = 1; i2 <= size; i2++) {
          if (i2 < size && get(i2) === get(i2 - 1)) run++;
          else { if (run >= 5) p += 3 + run - 5; run = 1; }
        }
        for (var s = 0; s + 11 <= size; s++) {
          var m1 = true, m2 = true;
          for (var k2 = 0; k2 < 11; k2++) {
            if (get(s + k2) !== P1[k2]) m1 = false;
            if (get(s + k2) !== P2[k2]) m2 = false;
          }
          if (m1) p += 40;
          if (m2) p += 40;
        }
      }
      for (var r = 0; r < size; r++) {
        line(function (i3) { return mod[r][i3]; });
        line(function (i3) { return mod[i3][r]; });
      }
      for (var y4 = 0; y4 < size - 1; y4++) for (var x4 = 0; x4 < size - 1; x4++) {
        var cc = mod[y4][x4];
        if (cc === mod[y4][x4 + 1] && cc === mod[y4 + 1][x4] && cc === mod[y4 + 1][x4 + 1]) p += 3;
      }
      for (var y5 = 0; y5 < size; y5++) for (var x5 = 0; x5 < size; x5++) if (mod[y5][x5]) dark++;
      var total = size * size;
      p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
      return p;
    }

    var mask = typeof opts.mask === 'number' ? opts.mask : -1;
    if (mask === -1) {
      var best = Infinity;
      for (var mm = 0; mm < 8; mm++) {
        applyMask(mm); drawFormat(mm);
        var pen = penalty();
        if (pen < best) { best = pen; mask = mm; }
        applyMask(mm); // XOR второй раз снимает маску
      }
    }
    applyMask(mask);
    drawFormat(mask);
    return { version: ver, ecl: ecl, mask: mask, size: size, modules: mod };
  }

  // SVG с «тихой зоной» в 4 модуля; тёмные модули одним path.
  function toSVG(qr, opts) {
    opts = opts || {};
    var border = opts.border === undefined ? 4 : opts.border;
    var dim = qr.size + border * 2;
    var d = [];
    for (var y = 0; y < qr.size; y++) for (var x = 0; x < qr.size; x++) {
      if (qr.modules[y][x]) d.push('M' + (x + border) + ',' + (y + border) + 'h1v1h-1z');
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + dim + ' ' + dim + '" shape-rendering="crispEdges"' +
      (opts.label ? ' role="img" aria-label="' + String(opts.label).replace(/[&<>"]/g, '') + '"' : '') + '>' +
      '<rect width="100%" height="100%" fill="' + (opts.light || '#FFFFFF') + '"/>' +
      '<path d="' + d.join('') + '" fill="' + (opts.dark || '#19162B') + '"/></svg>';
  }

  return { encode: encode, toSVG: toSVG, byteCapacity: byteCapacity, rsRemainder: rsRemainder, rsDivisor: rsDivisor, gfMul: gfMul };
});
