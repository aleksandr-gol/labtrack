// Запуск: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Q = require('../labtrack-qr.js');

test('Рид — Соломон: пример «HELLO WORLD», версия 1-M', () => {
  // Классический разобранный пример: 16 байт данных → 10 проверочных байт.
  const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
  assert.deepEqual(Q.rsRemainder(data, Q.rsDivisor(10)), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
});

test('ёмкость версий в байтовом режиме совпадает со стандартом', () => {
  assert.equal(Q.byteCapacity(1, 'L'), 17);
  assert.equal(Q.byteCapacity(1, 'H'), 7);
  assert.equal(Q.byteCapacity(10, 'M'), 213);
  assert.equal(Q.byteCapacity(40, 'L'), 2953);
  assert.equal(Q.byteCapacity(40, 'H'), 1273);
});

test('матрица совпадает с эталонной реализацией (Nayuki qrcodegen) бит в бит', () => {
  const q = Q.encode('https://aleksandr-gol.github.io/labtrack/', { ecl: 'M', mask: 2 });
  assert.equal(q.version, 3);
  const bits = q.modules.map(r => r.map(b => (b ? 1 : 0)).join('')).join('\n');
  assert.equal(crypto.createHash('sha256').update(bits).digest('hex'), '3d011cac3e77a8fabd6dd66183abddfab5b38e8abed2dbe522e807e2991b367e');
});

test('служебные узоры на месте, версия растёт с длиной, SVG собирается', () => {
  const q = Q.encode('ЛабТрек');
  assert.equal(q.size, q.version * 4 + 17);
  // Поисковый квадрат: тёмная рамка 7×7 со светлым кольцом.
  assert.equal(q.modules[0][0], true);
  assert.equal(q.modules[1][1], false);
  assert.equal(q.modules[3][3], true);
  // Тёмный модуль у левого нижнего квадрата.
  assert.equal(q.modules[q.size - 8][8], true);
  assert.ok(Q.encode('x'.repeat(600)).version > 15);
  assert.throws(() => Q.encode('x'.repeat(3000), { ecl: 'L' }), /длинный/);
  const svg = Q.toSVG(q, { label: 'QR' });
  assert.ok(svg.startsWith('<svg') && svg.includes('aria-label="QR"'));
});
