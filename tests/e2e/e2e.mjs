// Сквозной тест ЛабТрека в настоящем браузере.
// Запуск: npm install && npm run test:e2e
// Нужен установленный Google Chrome (или путь в CHROME_PATH). Сервер поднимается сам.
// «Сегодня» зафиксировано через ?today=2026-12-02T15:00 (среда), как в модульных тестах.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;
const URL0 = `${ORIGIN}/index.html?today=2026-12-02T15:00`;

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
const results = [];
let failed = 0;
async function step(name, fn) {
  try { await fn(); results.push(`  ✓ ${name}`); }
  catch (e) { failed++; results.push(`  ✗ ${name}\n      ${String(e.message).split("\n").slice(0, 12).join('\n      ')}`); }
}

// Блокируем внешний шрифт: тест не должен зависеть от сети.
async function newPage(viewport = { width: 1440, height: 1000 }, extra = {}) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true, ...extra });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('dialog', (d) => { page.errors.push('native dialog: ' + d.message()); d.dismiss(); });
  return { ctx, page };
}
// Ошибки страницы, кроме заблокированного нами внешнего шрифта.
const realErrors = (page) => page.errors.filter((e) => !/ERR_FAILED|fonts\.g/.test(e));
const count = (page, sel) => page.locator(sel).count();
const text = (page, sel) => page.locator(sel).first().innerText();

const { ctx, page } = await newPage();
await page.goto(URL0);

await step('регистрация, выход, вход с неверным и верным паролем', async () => {
  await page.click('#to-register');
  await page.fill('#reg-form [name=name]', 'Головченко Александр Павлович');
  await page.fill('#reg-form [name=group]', 'М8О-105БВ-26');
  await page.fill('#reg-form [name=email]', 'sasha@mai.education');
  await page.fill('#reg-form [name=password]', 'secret123');
  await page.click('#reg-form [type=submit]');
  await page.waitForSelector('#app:not([hidden])');
  assert.match(await text(page, '.cd-hello'), /Привет, Александр/);
  await page.goto(URL0 + '#profile');
  await page.click('#logout');
  await page.fill('#login-form [name=email]', 'sasha@mai.education');
  await page.fill('#login-form [name=password]', 'wrong');
  await page.click('#login-form [type=submit]');
  await page.waitForFunction(() => document.querySelector('#login-err').textContent.length > 0);
  assert.equal(await text(page, '#login-err'), 'Неверный email или пароль');
  await page.fill('#login-form [name=password]', 'secret123');
  await page.click('#login-form [type=submit]');
  await page.waitForSelector('#app:not([hidden])');
});

await step('пример: горят 3 лабы, обратный отсчёт до просроченной ЛР 2 идёт', async () => {
  await page.click('[data-view=home] [data-demo]');
  assert.equal(await text(page, '#st-burning'), '3');
  assert.equal(await text(page, '#st-overdue'), '1');
  assert.equal(await count(page, '#hot-list .ticket'), 3);
  assert.equal(await text(page, '.cd-title'), 'ЛР 2. Диаграммы Тьюринга');
  const s1 = await text(page, '#clock .u:nth-child(4) b');
  await page.waitForTimeout(1200);
  assert.notEqual(await text(page, '#clock .u:nth-child(4) b'), s1, 'секунды не тикают');
});

await step('статус кнопкой «дальше» и отмена через «Вернуть»', async () => {
  const id = await page.locator('#hot-list .ticket').nth(1).locator('[data-next]').getAttribute('data-next');
  await page.click(`#hot-list [data-next="${id}"]`); // «Работа 2» не начата → сделана (всё ещё горит)
  await page.waitForSelector(`#hot-list [data-stp="${id}"][data-st=done]`);
  await page.click(`#hot-list [data-next="${id}"]`); // → сдана: больше не горит
  await page.waitForFunction(() => document.querySelector('#st-burning').textContent === '2');
  await page.click('#toast button');
  await page.waitForFunction(() => document.querySelector('#st-burning').textContent === '3');
});

await step('быстрое добавление «лр4 дискра до пт» → Дискретная математика, до 4 декабря', async () => {
  await page.fill('#quick-input', 'лр4 дискра до пт');
  assert.match(await text(page, '#quick-preview'), /Дискретная математика/);
  await page.press('#quick-input', 'Enter');
  const lab = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('labtrack.v2.user.' + localStorage.getItem('labtrack.v2.session')));
    const l = s.labs.find((x) => x.title === 'ЛР 4');
    return { deadline: l.deadline, subject: s.subjects.find((x) => x.id === l.subjectId).name };
  });
  assert.deepEqual(lab, { deadline: '2026-12-04', subject: 'Дискретная математика' });
  assert.equal(await text(page, '#st-burning'), '4');
});

await step('палитра Ctrl+K: поиск лабы и открытие карточки', async () => {
  await page.keyboard.press('Control+k');
  await page.waitForSelector('#palette[open]');
  await page.keyboard.type('графы');
  assert.match(await text(page, '#pal-list [data-pal="0"]'), /Работа 3\. Графы/);
  await page.keyboard.press('Enter');
  await page.waitForSelector('#lab-dialog[open]');
  assert.equal(await page.inputValue('#lab-form [name=title]'), 'Работа 3. Графы');
});

await step('карточка: вопрос к защите, ссылка (javascript: не пропускается), XSS в названии', async () => {
  await page.fill('#q-input', 'Что такое эйлеров путь?');
  await page.press('#q-input', 'Enter');
  assert.match(await text(page, '#q-count'), /знаю 0 из 1/);
  await page.fill('#ln-url', 'javascript:alert(1)');
  await page.click('#ln-add');
  assert.match(await text(page, '#ln-err'), /http/);
  await page.fill('#ln-url', 'github.com/aleksandr-gol/labtrack');
  await page.fill('#ln-title', 'Репозиторий');
  await page.click('#ln-add');
  assert.equal(await page.locator('#ln-list a').getAttribute('href'), 'https://github.com/aleksandr-gol/labtrack');
  await page.fill('#lab-form [name=title]', '<img src=x onerror=alert(1)>');
  await page.click('#lab-save');
  await page.waitForSelector('#lab-dialog:not([open])');
  await page.goto(URL0 + '#labs');
  await page.click('[data-mode=list]');
  assert.equal(await page.locator('.lab-t', { hasText: '<img src=x onerror=alert(1)>' }).count(), 1);
  assert.equal(await page.locator('#labs img').count(), 0);
});

await step('доска: перетаскивание мышью в «Защищена» и конфетти', async () => {
  await page.click('[data-mode=board]');
  await page.waitForSelector('#board .col');
  const card = page.locator('.kcard', { hasText: 'ЛР 3. Программа на C' });
  const target = page.locator('.col[data-col=defended]');
  const a = await card.boundingBox();
  const b = await target.boundingBox();
  await page.mouse.move(a.x + 40, a.y + 30);
  await page.mouse.down();
  await page.mouse.move(a.x + 60, a.y + 40, { steps: 3 });
  await page.mouse.move(b.x + b.width / 2, b.y + 80, { steps: 12 });
  assert.equal(await count(page, '.col.drop[data-col=defended]'), 1);
  await page.mouse.up();
  await page.waitForSelector('.col[data-col=defended] .kcard:has-text("ЛР 3. Программа на C")');
  assert.equal(await count(page, '#confetti'), 1);
});

await step('календарь: экспорт .ics с напоминанием', async () => {
  await page.goto(URL0 + '#calendar');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.view[data-view=calendar] [data-ics]')]);
  const ics = fs.readFileSync(await dl.path(), 'utf8');
  assert.ok(ics.startsWith('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('SUMMARY:Сдать: ЛР 4'));
  assert.ok(ics.includes('TRIGGER:-PT15H'));
});

let shareLink = '';
await step('поделиться с группой: ссылка и QR-код', async () => {
  await page.goto(URL0 + '#profile');
  await page.click('.view[data-view=profile] [data-share-open]');
  await page.waitForSelector('#share-dialog[open]');
  await page.click('#share-subjects [aria-pressed=true]:has-text("Фундаментальная")');
  const before = await page.inputValue('#share-link');
  await page.click('#share-subjects [aria-pressed=true]:has-text("Python")');
  // Ссылка сжимается асинхронно — ждём, пока она обновится и перестанет меняться.
  await page.waitForFunction((b) => document.querySelector('#share-link').value !== b, before);
  await page.waitForTimeout(200);
  shareLink = await page.inputValue('#share-link');
  assert.match(shareLink, /#share=z/); // сжатая
  assert.match(shareLink, /#share=[A-Za-z0-9_-]+$/);
  assert.equal(await count(page, '#share-qr svg path'), 1);
  await page.click('#share-dialog [data-close]');
});

await step('одногруппник открывает ссылку: гость → добавить → лабы на доске', async () => {
  const other = await newPage();
  const link = shareLink.replace(/^https?:\/\/[^#]+/, URL0);
  await other.page.goto(link);
  await other.page.click('#as-guest');
  await other.page.waitForSelector('#share-in-dialog[open]');
  assert.match(await text(other.page, '#share-in-body'), /Дискретная математика/);
  await other.page.click('#share-in-ok');
  await other.page.waitForSelector('#board .kcard');
  assert.equal(await count(other.page, '.col[data-col=todo] .kcard'), 4); // 3 лабы + «ЛР 4»
  assert.deepEqual(realErrors(other.page), []);
  await other.ctx.close();
});

await step('удаление предмета через свой диалог и «Вернуть»', async () => {
  await page.goto(URL0 + '#labs');
  await page.click('[data-mode=list]');
  const before = await count(page, '#labs .lab');
  await page.click('[data-del-subj]:near(:text("Дискретная математика"))');
  await page.waitForSelector('#ask-dialog[open]');
  await page.click('#ask-ok');
  assert.ok(await count(page, '#labs .lab') < before);
  await page.click('#toast button');
  await page.waitForFunction((n) => document.querySelectorAll('#labs .lab').length === n, before);
});

await step('тёмная тема сохраняется после перезагрузки', async () => {
  await page.click('#theme-toggle');
  const t = await page.evaluate(() => document.documentElement.dataset.theme);
  await page.reload();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), t);
  await page.click('#theme-toggle');
});

await step('напоминания: накануне и в день срока, по одному разу в день', async () => {
  await ctx.grantPermissions(['notifications'], { origin: ORIGIN });
  await page.evaluate(() => {
    window.__shown = [];
    const N = function (title) { window.__shown.push(title); };
    N.permission = 'granted';
    N.requestPermission = () => Promise.resolve('granted');
    window.Notification = N;
    if (window.ServiceWorkerRegistration) ServiceWorkerRegistration.prototype.showNotification = function (title) { window.__shown.push(title); return Promise.resolve(); };
  });
  await page.goto(URL0 + '#profile');
  await page.evaluate(() => { window.__shown = []; });
  await page.check('#remind-toggle', { force: true });
  await page.waitForFunction(() => window.__shown && window.__shown.length > 0);
  const shown = await page.evaluate(() => window.__shown);
  assert.ok(shown.some((t) => t.startsWith('Просрочена: ЛР 2')), shown.join(' | '));
  assert.ok(shown.some((t) => t.startsWith('Завтра срок: Работа 2')), shown.join(' | '));
});

await step('данные и вход на месте после перезагрузки', async () => {
  await page.reload();
  await page.waitForSelector('#app:not([hidden])');
  assert.ok(Number(await page.evaluate(() => JSON.parse(localStorage.getItem('labtrack.v2.user.' + localStorage.getItem('labtrack.v2.session'))).labs.length)) >= 9);
});

await step('без ошибок в консоли и без системных confirm/prompt', async () => {
  assert.deepEqual(realErrors(page), []);
});

await step('телефон 390 px: нет горизонтальной прокрутки, «+» открывает быстрое добавление', async () => {
  const m = await newPage({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await m.page.goto(URL0);
  await m.page.click('#as-guest');
  await m.page.click('[data-view=home] [data-demo]');
  for (const v of ['home', 'labs', 'board', 'calendar', 'profile']) {
    await m.page.goto(URL0 + '#' + v);
    await m.page.waitForTimeout(150);
    const over = await m.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.equal(over, 0, `#${v}: лишние ${over}px по горизонтали`);
  }
  await m.page.click('.fab');
  await m.page.waitForSelector('#palette[open]');
  await m.ctx.close();
});

await step('телефон: перетаскивание пальцем (долгое нажатие) с автопрокруткой доски', async () => {
  const m = await newPage({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await m.page.goto(URL0);
  await m.page.click('#as-guest');
  await m.page.click('[data-view=home] [data-demo]');
  await m.page.goto(URL0 + '#board');
  await m.page.evaluate(() => document.querySelector('#toast').classList.remove('show'));
  const card = m.page.locator('.kcard', { hasText: 'Работа 3. Графы' });
  await card.scrollIntoViewIfNeeded();
  const bb = await card.boundingBox();
  const x = bb.x + 60, y = bb.y + 30;
  const cdp = await m.ctx.newCDPSession(m.page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  await touch('touchStart', [{ x, y }]);
  await m.page.waitForTimeout(450); // долгое нажатие
  for (let i = 0; i < 26; i++) { await touch('touchMove', [{ x: Math.min(x + i * 12, 376), y: y + 20 }]); await m.page.waitForTimeout(16); }
  await m.page.waitForTimeout(500); // палец неподвижен у края — доска едет сама
  await touch('touchMove', [{ x: 200, y: y + 40 }]);
  await m.page.waitForTimeout(80);
  const over = await m.page.evaluate(() => document.querySelector('.col.drop')?.dataset.col);
  assert.ok(over && over !== 'todo', 'колонка под пальцем: ' + over);
  await touch('touchEnd', []);
  await m.page.waitForSelector(`.col[data-col=${over}] .kcard:has-text("Работа 3. Графы")`);
  assert.deepEqual(realErrors(m.page), []);
  await m.ctx.close();
});

await step('офлайн: после первого визита сайт открывается без сети', async () => {
  const o = await newPage();
  await o.page.goto(URL0);
  await o.page.evaluate(() => navigator.serviceWorker.ready);
  await o.page.reload(); // теперь страницей управляет service worker
  await o.page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await o.ctx.setOffline(true);
  await o.page.reload();
  await o.page.waitForSelector('#auth:not([hidden]), #app:not([hidden])');
  await o.ctx.close();
});

await browser.close();
server.close();
console.log('ЛабТрек, сквозной тест в браузере:\n' + results.join('\n'));
console.log(failed ? `\nНе прошло: ${failed}` : `\nВсе ${results.length} сценариев прошли`);
process.exit(failed ? 1 : 0);
