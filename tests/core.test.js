// Запуск: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../labtrack-core.js');

// Среда, 2 декабря 2026 года. Неделя: пн 30.11 – вс 06.12.
const TODAY = new Date(2026, 11, 2, 15, 0);

function withSubject() {
  return C.addSubject(C.emptyState(), 'Фундаментальная информатика');
}

test('неделя считается с понедельника по воскресенье', () => {
  const w = C.weekBounds(TODAY);
  assert.equal(C.formatDate(w.monday), '2026-11-30');
  assert.equal(C.formatDate(w.sunday), '2026-12-06');
  // В воскресенье неделя не перескакивает на следующую.
  const sunday = C.weekBounds(new Date(2026, 11, 6, 23, 59));
  assert.equal(C.formatDate(sunday.monday), '2026-11-30');
});

test('горят несданные лабы со сроком до воскресенья, включая просроченные', () => {
  let s = withSubject();
  const id = s.subjects[0].id;
  const rows = [
    ['просрочена', '2026-11-20', 'todo'],     // горит
    ['сегодня', '2026-12-02', 'done'],        // горит
    ['воскресенье', '2026-12-06', 'todo'],    // горит
    ['след. неделя', '2026-12-07', 'todo'],   // не горит
    ['уже сдана', '2026-12-03', 'submitted'], // не горит
    ['защищена', '2026-12-01', 'defended'],   // не горит
    ['без срока', '', 'todo']                 // не горит
  ];
  for (const [title, deadline, status] of rows) s = C.addLab(s, { subjectId: id, title, deadline, status });
  const hot = C.burningLabs(s, TODAY).map(l => l.title);
  assert.deepEqual(hot, ['просрочена', 'сегодня', 'воскресенье']);
  const st = C.stats(s, TODAY);
  assert.equal(st.burning, 3);
  assert.equal(st.overdue, 1);
  assert.equal(st.total, 7);
  assert.equal(st.defendedPercent, 14);
});

test('подпись срока', () => {
  const lab = d => ({ deadline: d });
  assert.equal(C.deadlineLabel(lab('2026-11-30'), TODAY), 'просрочена на 2 дн.');
  assert.equal(C.deadlineLabel(lab('2026-12-02'), TODAY), 'сегодня');
  assert.equal(C.deadlineLabel(lab('2026-12-03'), TODAY), 'завтра');
  assert.equal(C.deadlineLabel(lab('2026-12-09'), TODAY), 'через 7 дн.');
  assert.equal(C.deadlineLabel(lab(''), TODAY), 'без срока');
});

test('пустой и неверный ввод отклоняется, состояние не меняется', () => {
  const s = withSubject();
  const id = s.subjects[0].id;
  assert.throws(() => C.addLab(s, { subjectId: id, title: '   ' }), e => e.fields.title === 'Введи название лабы');
  assert.throws(() => C.addLab(s, { subjectId: 'nope', title: 'ЛР' }), e => e.fields.subjectId === 'Выбери предмет');
  assert.throws(() => C.addLab(s, { subjectId: id, title: 'ЛР', deadline: '2026-02-30' }), e => e.fields.deadline === 'Неверная дата');
  assert.throws(() => C.addSubject(s, 'фундаментальная информатика'), /уже есть/);
  assert.equal(s.labs.length, 0);
});

test('статус меняется, удаление предмета удаляет его лабы', () => {
  let s = withSubject();
  s = C.addSubject(s, 'Дискретная математика');
  const [fi, dm] = s.subjects.map(x => x.id);
  s = C.addLab(s, { subjectId: fi, title: 'ЛР 1' });
  s = C.addLab(s, { subjectId: dm, title: 'Работа 1' });
  s = C.setStatus(s, s.labs[0].id, 'defended');
  assert.equal(s.labs[0].status, 'defended');
  assert.deepEqual(C.subjectProgress(s, fi), { total: 1, defended: 1, percent: 100 });
  s = C.removeSubject(s, fi);
  assert.deepEqual(s.labs.map(l => l.title), ['Работа 1']);
});

test('сохранение и загрузка через хранилище', () => {
  const mem = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); } };
  let s = withSubject();
  s = C.addLab(s, { subjectId: s.subjects[0].id, title: 'ЛР 1', deadline: '2026-12-04', status: 'done' });
  C.save(mem, s);
  const back = C.load(mem);
  assert.deepEqual(back, s);
  // Испорченные данные не роняют приложение.
  mem.data[C.STORAGE_KEY] = '{oops';
  assert.deepEqual(C.load(mem), C.emptyState());
});

test('импорт: чужой JSON отклоняется, лишние поля и сироты отбрасываются', () => {
  assert.throws(() => C.importJson('не json'), /не является JSON/);
  assert.throws(() => C.importJson('{"a":1}'), /не похож/);
  const raw = {
    subjects: [{ id: 's1', name: 'ФИ' }],
    labs: [
      { id: 'l1', subjectId: 's1', title: 'ЛР 1', status: 'weird', deadline: 'завтра' },
      { id: 'l2', subjectId: 'gone', title: 'Сирота' }
    ]
  };
  const s = C.importJson(JSON.stringify(raw));
  assert.equal(s.labs.length, 1);
  assert.equal(s.labs[0].status, 'todo');
  assert.equal(s.labs[0].deadline, '');
});

test('пример данных собирается и в нём есть горящие лабы', () => {
  const s = C.demoState(TODAY);
  assert.equal(s.subjects.length, 3);
  assert.equal(s.labs.length, 8);
  assert.deepEqual(C.burningLabs(s, TODAY).map(l => l.title), [
    'ЛР 2. Диаграммы Тьюринга', 'Работа 2. Группы и кольца', 'ЛР 3. Программа на C'
  ]);
});

test('пример: варианты, преподаватели и чек-листы', () => {
  const s = C.demoState(TODAY);
  const lr2 = s.labs.find(l => l.title === 'ЛР 2. Диаграммы Тьюринга');
  assert.equal(lr2.variant, '7');
  assert.ok(lr2.teacher);
  assert.deepEqual(C.checklistProgress(lr2), { done: 3, total: 5, percent: 60 });
  assert.ok(s.labs.every(l => l.subjectId && s.subjects.some(x => x.id === l.subjectId)));
});

test('чек-лист: добавить, отметить, удалить пункт; исходное состояние не меняется', () => {
  let s = withSubject();
  s = C.addLab(s, { subjectId: s.subjects[0].id, title: 'ЛР 1' });
  const id = s.labs[0].id;
  assert.throws(() => C.addChecklistItem(s, id, '   '), /Введи текст/);
  const s1 = C.addChecklistItem(s, id, 'Написать код');
  const s2 = C.addChecklistItem(s1, id, 'Отчёт');
  assert.equal(s.labs[0].checklist.length, 0);
  const [a, b] = s2.labs[0].checklist;
  const s3 = C.toggleChecklistItem(s2, id, a.id);
  assert.equal(s2.labs[0].checklist[0].done, false);
  assert.deepEqual(C.checklistProgress(s3.labs[0]), { done: 1, total: 2, percent: 50 });
  const s4 = C.removeChecklistItem(s3, id, b.id);
  assert.deepEqual(s4.labs[0].checklist.map(x => x.text), ['Написать код']);
  assert.deepEqual(C.checklistProgress({ checklist: [] }), { done: 0, total: 0, percent: 0 });
});

test('вариант и преподаватель проверяются и сохраняются', () => {
  let s = withSubject();
  const sid = s.subjects[0].id;
  assert.throws(() => C.addLab(s, { subjectId: sid, title: 'ЛР', variant: 'x'.repeat(21) }), e => !!e.fields.variant);
  s = C.addLab(s, { subjectId: sid, title: 'ЛР', variant: ' 12 ', teacher: ' Иванов И. И. ' });
  assert.equal(s.labs[0].variant, '12');
  s = C.updateLab(s, s.labs[0].id, { teacher: 'Петров П. П.' });
  assert.equal(s.labs[0].teacher, 'Петров П. П.');
  assert.equal(C.filterLabs(s, { query: 'петров' }).length, 1);
});

test('сортировка по сроку: без срока в конце', () => {
  const labs = [
    { title: 'Б', deadline: '' }, { title: 'В', deadline: '2026-12-10' }, { title: 'А', deadline: '2026-12-01' }
  ];
  assert.deepEqual(C.sortByDeadline(labs, 'asc').map(l => l.title), ['А', 'В', 'Б']);
  assert.deepEqual(C.sortByDeadline(labs, 'desc').map(l => l.title), ['В', 'А', 'Б']);
  assert.equal(labs[0].title, 'Б'); // исходный массив не тронут
});

test('календарь: сетка месяца с понедельника и лабы по датам', () => {
  const g = C.monthGrid(2026, 11); // декабрь 2026, 1-е — вторник
  assert.equal(g[0][0].date, '2026-11-30');
  assert.equal(g[0][0].inMonth, false);
  assert.equal(g[0][1].date, '2026-12-01');
  assert.ok(g.every(w => w.length === 7));
  assert.equal(g[g.length - 1][6].date, '2027-01-03');
  const feb = C.monthGrid(2027, 1); // февраль 2027 начинается в понедельник
  assert.equal(feb[0][0].date, '2027-02-01');
  assert.equal(feb.length, 4);
  const s = C.demoState(TODAY);
  const byDate = C.labsByDate(s);
  assert.deepEqual(byDate['2026-12-03'].map(l => l.title), ['Работа 2. Группы и кольца']);
  assert.deepEqual(C.labsOnDate(s, '2026-11-30').map(l => l.title), ['ЛР 2. Диаграммы Тьюринга']);
  assert.equal(C.labsOnDate(s, '2026-12-05').length, 0);
});

test('нормализация v1-данных добавляет пустые поля v2', () => {
  const v1 = { version: 1, subjects: [{ id: 's1', name: 'ФИ', color: '#2563eb' }], labs: [{ id: 'l1', subjectId: 's1', title: 'ЛР 1', deadline: '2026-12-04', status: 'done', note: 'x' }] };
  const s = C.normalize(v1);
  assert.equal(s.version, 2);
  assert.deepEqual(s.labs[0].checklist, []);
  assert.equal(s.labs[0].variant, '');
  assert.equal(s.subjects[0].color, '#2563eb');
});
