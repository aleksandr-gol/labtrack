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
  assert.throws(() => C.addLab(s, { subjectId: id, title: '   ' }), e => e.fields.title === 'Введите название лабы');
  assert.throws(() => C.addLab(s, { subjectId: 'nope', title: 'ЛР' }), e => e.fields.subjectId === 'Выберите предмет');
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
