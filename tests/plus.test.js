// Запуск: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../labtrack-core.js');
const P = require('../labtrack-plus.js');

// Среда, 2 декабря 2026 года, 15:00.
const TODAY = new Date(2026, 11, 2, 15, 0);

function twoSubjects() {
  let s = C.addSubject(C.emptyState(), 'Фундаментальная информатика');
  s = C.addSubject(s, 'Дискретная математика');
  s = C.addSubject(s, 'Программирование на Python');
  return s;
}

test('срочность: просрочена, сегодня, 1–3 дня, неделя, дальше, сдана', () => {
  const lab = (deadline, status = 'todo') => ({ deadline, status });
  assert.equal(P.urgency(lab('2026-12-01'), TODAY), 'over');
  assert.equal(P.urgency(lab('2026-12-02'), TODAY), 'fire');
  assert.equal(P.urgency(lab('2026-12-05'), TODAY), 'hot');
  assert.equal(P.urgency(lab('2026-12-09'), TODAY), 'soon');
  assert.equal(P.urgency(lab('2026-12-10'), TODAY), 'calm');
  assert.equal(P.urgency(lab(''), TODAY), 'calm');
  assert.equal(P.urgency(lab('2026-11-01', 'submitted'), TODAY), 'closed');
});

test('обратный отсчёт до конца дня дедлайна', () => {
  const c = P.countdown({ deadline: '2026-12-03' }, TODAY);
  assert.deepEqual([c.over, c.days, c.hours, c.minutes], [false, 1, 8, 59]);
  const o = P.countdown({ deadline: '2026-12-01' }, TODAY);
  assert.equal(o.over, true);
  assert.equal(o.hours, 15);
  assert.equal(P.countdown({ deadline: '' }, TODAY), null);
});

test('следующий статус и самая срочная лаба', () => {
  assert.equal(P.nextStatus('todo'), 'done');
  assert.equal(P.nextStatus('submitted'), 'defended');
  assert.equal(P.nextStatus('defended'), null);
  const s = C.demoState(TODAY);
  assert.equal(P.nextDeadline(s, TODAY).title, 'ЛР 2. Диаграммы Тьюринга'); // просрочена на 2 дня
  assert.equal(P.nextDeadline(C.emptyState(), TODAY), null);
});

test('смена статуса пишется в историю, сохранение её не теряет', () => {
  let s = twoSubjects();
  s = C.addLab(s, { subjectId: s.subjects[0].id, title: 'ЛР 1', deadline: '2026-12-04', today: TODAY });
  const id = s.labs[0].id;
  s = C.setStatus(s, id, 'done', new Date(2026, 11, 3));
  s = C.updateLab(s, id, { note: 'без смены статуса' }, new Date(2026, 11, 4));
  assert.deepEqual(s.labs[0].history, [{ status: 'todo', date: '2026-12-02' }, { status: 'done', date: '2026-12-03' }]);
  const back = C.importJson(C.exportJson(s));
  assert.deepEqual(back.labs[0].history, s.labs[0].history);
});

test('ссылки: только http(s), javascript: отбрасывается', () => {
  let s = twoSubjects();
  assert.throws(() => C.addLab(s, { subjectId: s.subjects[0].id, title: 'X', links: [{ url: 'javascript:alert(1)' }] }), (e) => Boolean(e.fields && e.fields.links));
  s = C.addLab(s, { subjectId: s.subjects[0].id, title: 'X', links: [{ url: 'https://github.com/me/lab' }] });
  assert.equal(s.labs[0].links[0].title, 'github.com/me/lab');
  const evil = C.normalize({ subjects: s.subjects, labs: [Object.assign({}, s.labs[0], { links: [{ url: 'javascript:alert(1)' }, { url: 'http://ok.ru' }] })] });
  assert.deepEqual(evil.labs[0].links.map(k => k.url), ['http://ok.ru']);
});

test('вопросы к защите устроены как чек-лист', () => {
  let s = twoSubjects();
  s = C.addLab(s, { subjectId: s.subjects[0].id, title: 'ЛР 1' });
  const id = s.labs[0].id;
  s = C.addChecklistItem(s, id, 'Что такое МТ?', 'questions');
  s = C.toggleChecklistItem(s, id, s.labs[0].questions[0].id, 'questions');
  assert.equal(s.labs[0].questions[0].done, true);
  assert.equal(s.labs[0].checklist.length, 0);
});

test('дата сессии и темп', () => {
  assert.equal(P.defaultSessionDate(TODAY), '2027-01-09');
  assert.equal(P.defaultSessionDate(new Date(2027, 2, 1)), '2027-06-15');
  assert.equal(P.defaultSessionDate(new Date(2027, 0, 5)), '2027-01-09');
  const s = C.demoState(TODAY);
  const t = P.tempo(s, TODAY);
  assert.equal(t.session, '2027-01-09');
  assert.equal(t.daysLeft, 38);
  assert.equal(t.remaining, 6);
  assert.equal(t.weeksLeft, 6);
  assert.equal(t.need, 1);
  assert.ok(['ok', 'tight', 'late'].includes(t.verdict));
  assert.equal(P.tempo(C.emptyState(), TODAY).verdict, 'done');
  assert.throws(() => C.setSessionDate(s, '2027-02-30'));
  assert.equal(P.sessionDate(C.setSessionDate(s, '2027-01-12'), TODAY), '2027-01-12');
});

test('карта активности: 18 недель с понедельника, будущее пустое', () => {
  const s = C.demoState(TODAY);
  const a = P.activity(s, TODAY);
  assert.equal(a.weeks.length, 18);
  assert.equal(a.weeks[17][0].date, '2026-11-30');
  assert.equal(a.weeks[17][6].future, true);
  assert.ok(a.total > 0);
});

test('быстрое добавление: предмет, срок, вариант и название из одной строки', () => {
  const s = twoSubjects();
  const [fi, dm, py] = s.subjects.map(x => x.id);
  let r = P.parseQuickAdd('лр4 дискра до пт', s, TODAY);
  assert.deepEqual([r.title, r.subjectId, r.deadline], ['ЛР 4', dm, '2026-12-04']);
  r = P.parseQuickAdd('Работа 3 графы дм 25.12 вар 7', s, TODAY);
  assert.deepEqual([r.title, r.subjectId, r.deadline, r.variant], ['Работа 3. Графы', dm, '2026-12-25', '7']);
  r = P.parseQuickAdd('отчёт по питону завтра', s, TODAY); // студенческое «питон» → Python
  assert.deepEqual([r.title, r.subjectId, r.deadline], ['Отчёт', py, '2026-12-03']);
  r = P.parseQuickAdd('отчёт python через 3 дня', s, TODAY);
  assert.deepEqual([r.title, r.subjectId, r.deadline], ['Отчёт', py, '2026-12-05']);
  r = P.parseQuickAdd('лр2 фунд 12 января', s, TODAY);
  assert.deepEqual([r.title, r.subjectId, r.deadline], ['ЛР 2', fi, '2027-01-12']);
  // «до ср» в среду — следующая среда, а не сегодня.
  assert.equal(P.parseQuickAdd('лр1 фи до ср', s, TODAY).deadline, '2026-12-09');
  // «12.01» в декабре — январь следующего года; несуществующая дата не ставится.
  assert.equal(P.parseQuickAdd('лр1 12.01', s, TODAY).deadline, '2027-01-12');
  r = P.parseQuickAdd('лр1 31.02', s, TODAY);
  assert.deepEqual([r.title, r.deadline, r.warning], ['ЛР 1', '', 'Нет такой даты: 31.02']);
  assert.equal(P.parseQuickAdd('', s, TODAY).title, '');
});

test('экспорт .ics: только несданные лабы со сроком, экранирование и перенос строк', () => {
  const s = C.demoState(TODAY);
  const { text, count } = P.toICS(s, TODAY);
  const open = s.labs.filter(l => (l.status === 'todo' || l.status === 'done') && l.deadline).length;
  assert.equal(count, open);
  assert.equal((text.match(/BEGIN:VEVENT/g) || []).length, open);
  assert.ok(text.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(text.endsWith('END:VCALENDAR\r\n'));
  assert.ok(text.includes('TRIGGER:-PT15H'));
  assert.ok(/DTSTART;VALUE=DATE:20261203/.test(text));
  // Каждая строка не длиннее 75 байт.
  for (const line of text.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.equal(P.icsFold('SUMMARY:' + 'а,б;в'.repeat(1)), 'SUMMARY:а,б;в');
  const base = C.addSubject(C.emptyState(), 'А');
  const one = C.addLab(base, { subjectId: base.subjects[0].id, title: 'Отчёт; глава 1, 2', deadline: '2026-12-10' });
  assert.ok(P.toICS(one, TODAY).text.includes('SUMMARY:Сдать: Отчёт\\; глава 1\\, 2'));
});

test('поделиться с группой: ссылка без личных данных, слияние без дублей', () => {
  const mine = C.demoState(TODAY);
  const dm = mine.subjects[1];
  const code = P.encodeShare(mine, [dm.id]);
  assert.match(code, /^[A-Za-z0-9_-]+$/);
  const shared = P.decodeShare(code);
  assert.equal(shared.subjects.length, 1);
  assert.equal(shared.subjects[0].name, 'Дискретная математика');
  assert.equal(shared.subjects[0].labs.length, 3);
  const json = JSON.stringify(shared);
  assert.ok(!json.includes('Вариант из методички')); // заметки не уходят
  assert.ok(!json.includes('"status"'));

  // Одногруппник с пустым профилем получает предмет и 3 лабы в статусе «не начата».
  const friend = P.mergeShared(C.emptyState(), shared, TODAY);
  assert.deepEqual([friend.addedSubjects, friend.addedLabs], [1, 3]);
  assert.ok(friend.state.labs.every(l => l.status === 'todo'));
  // Повторный импорт ничего не дублирует.
  const again = P.mergeShared(friend.state, shared, TODAY);
  assert.deepEqual([again.addedSubjects, again.addedLabs, again.skipped], [0, 0, 3]);

  assert.throws(() => P.decodeShare('мусор'), /повреждена/);
  assert.throws(() => P.encodeShare(mine, []), /хотя бы один/);
});

test('сжатая ссылка «поделиться» короче обычной и раскрывается обратно', async () => {
  const s = C.demoState(TODAY);
  const ids = s.subjects.map((x) => x.id);
  const plain = P.encodeShare(s, ids);
  const packed = await P.encodeShareAsync(s, ids);
  assert.equal(packed[0], 'z');
  assert.ok(packed.length < plain.length * 0.6, `${packed.length} vs ${plain.length}`);
  assert.deepEqual(await P.decodeShareAsync(packed), P.decodeShare(plain));
  assert.deepEqual(await P.decodeShareAsync(plain), P.decodeShare(plain)); // старые несжатые ссылки работают
  await assert.rejects(P.decodeShareAsync('zмусор'), /повреждена/);
});
