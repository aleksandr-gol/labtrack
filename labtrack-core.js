/*
 * ЛабТрек — логика без интерфейса.
 * Подключается в index.html через <script> и в тестах через require().
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LabTrackCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STORAGE_KEY = 'labtrack.v1';

  // Порядок статусов важен: лаба проходит их слева направо.
  var STATUSES = [
    { id: 'todo', label: 'Не начата' },
    { id: 'done', label: 'Сделана' },
    { id: 'submitted', label: 'Сдана' },
    { id: 'defended', label: 'Защищена' }
  ];
  var STATUS_IDS = STATUSES.map(function (s) { return s.id; });

  // «Горят» только лабы, которые ещё не отданы преподавателю.
  var BURNING_STATUSES = ['todo', 'done'];

  function emptyState() {
    return { version: 2, subjects: [], labs: [] };
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  /* ---------- Даты ----------
   * Дедлайн хранится строкой YYYY-MM-DD и всегда читается как местная дата.
   * toISOString() не используется: он переводит время в UTC и в Москве
   * сдвигает полночь на предыдущий день.
   */
  function parseDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    var p = s.split('-').map(Number);
    var d = new Date(p[0], p[1] - 1, p[2]);
    if (d.getFullYear() !== p[0] || d.getMonth() !== p[1] - 1 || d.getDate() !== p[2]) return null;
    return d;
  }

  function formatDate(d) {
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  // Разница в календарных днях; Math.round гасит час перехода на летнее время.
  function daysBetween(from, to) {
    return Math.round((startOfDay(to) - startOfDay(from)) / 86400000);
  }

  // Неделя с понедельника по воскресенье, как в расписании вуза.
  function weekBounds(today) {
    var d = startOfDay(today);
    var shift = (d.getDay() + 6) % 7; // пн = 0 … вс = 6
    var monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - shift);
    var sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    return { monday: monday, sunday: sunday };
  }

  /* ---------- Проверка ввода ---------- */
  function validateLab(input, state) {
    var errors = {};
    var title = (input.title || '').trim();
    if (!title) errors.title = 'Введи название лабы';
    else if (title.length > 120) errors.title = 'Не длиннее 120 символов';

    if (!input.subjectId || !state.subjects.some(function (s) { return s.id === input.subjectId; })) {
      errors.subjectId = 'Выбери предмет';
    }
    if (input.deadline && !parseDate(input.deadline)) errors.deadline = 'Неверная дата';
    if (input.status && STATUS_IDS.indexOf(input.status) === -1) errors.status = 'Неизвестный статус';
    if ((input.variant || '').trim().length > 20) errors.variant = 'Не длиннее 20 символов';
    if ((input.teacher || '').trim().length > 80) errors.teacher = 'Не длиннее 80 символов';
    return errors;
  }

  function validateSubjectName(name, state, exceptId) {
    var n = (name || '').trim();
    if (!n) return 'Введи название предмета';
    if (n.length > 60) return 'Не длиннее 60 символов';
    var dup = state.subjects.some(function (s) {
      return s.id !== exceptId && s.name.toLowerCase() === n.toLowerCase();
    });
    return dup ? 'Такой предмет уже есть' : null;
  }

  /* ---------- Изменение состояния (возвращают новый объект) ---------- */
  // Цвета предметов взяты из docs/design/tokens.css (peach-strong, ok, ink-3, danger, warn, muted, peach).
  var PALETTE = ['#EE9A5E', '#3BA776', '#413F4B', '#E2554F', '#E8A33D', '#8C8A96', '#F7B98B'];

  function addSubject(state, name) {
    var err = validateSubjectName(name, state);
    if (err) throw new Error(err);
    var subject = { id: uid(), name: name.trim(), color: PALETTE[state.subjects.length % PALETTE.length] };
    return Object.assign({}, state, { subjects: state.subjects.concat([subject]) });
  }

  function renameSubject(state, id, name) {
    var err = validateSubjectName(name, state, id);
    if (err) throw new Error(err);
    return Object.assign({}, state, {
      subjects: state.subjects.map(function (s) { return s.id === id ? Object.assign({}, s, { name: name.trim() }) : s; })
    });
  }

  // Предмет удаляется вместе со своими лабами.
  function setSubjectColor(state, id, color) {
    if (PALETTE.indexOf(color) === -1) throw new Error('Неизвестный цвет');
    return Object.assign({}, state, {
      subjects: state.subjects.map(function (s) { return s.id === id ? Object.assign({}, s, { color: color }) : s; })
    });
  }

  function removeSubject(state, id) {
    return Object.assign({}, state, {
      subjects: state.subjects.filter(function (s) { return s.id !== id; }),
      labs: state.labs.filter(function (l) { return l.subjectId !== id; })
    });
  }

  function addLab(state, input) {
    var errors = validateLab(input, state);
    if (Object.keys(errors).length) {
      var e = new Error('Ошибка ввода');
      e.fields = errors;
      throw e;
    }
    var lab = {
      id: uid(),
      subjectId: input.subjectId,
      title: input.title.trim(),
      deadline: input.deadline || '',
      status: input.status || 'todo',
      note: (input.note || '').trim(),
      variant: (input.variant || '').trim(),
      teacher: (input.teacher || '').trim(),
      checklist: normalizeChecklist(input.checklist),
      updatedAt: Date.now()
    };
    return Object.assign({}, state, { labs: state.labs.concat([lab]) });
  }

  function updateLab(state, id, patch) {
    var current = state.labs.filter(function (l) { return l.id === id; })[0];
    if (!current) throw new Error('Лаба не найдена');
    var next = Object.assign({}, current, patch);
    var errors = validateLab(next, state);
    if (Object.keys(errors).length) {
      var e = new Error('Ошибка ввода');
      e.fields = errors;
      throw e;
    }
    next.title = next.title.trim();
    next.note = (next.note || '').trim();
    next.variant = (next.variant || '').trim();
    next.teacher = (next.teacher || '').trim();
    next.checklist = normalizeChecklist(next.checklist);
    next.updatedAt = Date.now();
    return Object.assign({}, state, {
      labs: state.labs.map(function (l) { return l.id === id ? next : l; })
    });
  }

  function setStatus(state, id, status) {
    return updateLab(state, id, { status: status });
  }

  function removeLab(state, id) {
    return Object.assign({}, state, { labs: state.labs.filter(function (l) { return l.id !== id; }) });
  }

  /* ---------- Чек-лист заданий лабы ---------- */
  function normalizeChecklist(list) {
    if (!Array.isArray(list)) return [];
    return list
      .map(function (it) { return typeof it === 'string' ? { text: it } : it; })
      .filter(function (it) { return it && typeof it.text === 'string' && it.text.trim(); })
      .slice(0, 50)
      .map(function (it) {
        return { id: typeof it.id === 'string' && it.id ? it.id : uid(), text: it.text.trim().slice(0, 140), done: it.done === true };
      });
  }

  function changeChecklist(state, labId, fn) {
    var lab = state.labs.filter(function (l) { return l.id === labId; })[0];
    if (!lab) throw new Error('Лаба не найдена');
    var next = Object.assign({}, lab, { checklist: fn(lab.checklist || []), updatedAt: Date.now() });
    return Object.assign({}, state, { labs: state.labs.map(function (l) { return l.id === labId ? next : l; }) });
  }

  function addChecklistItem(state, labId, text) {
    var t = (text || '').trim();
    if (!t) throw new Error('Введи текст пункта');
    if (t.length > 140) throw new Error('Не длиннее 140 символов');
    return changeChecklist(state, labId, function (list) {
      if (list.length >= 50) throw new Error('Не больше 50 пунктов');
      return list.concat([{ id: uid(), text: t, done: false }]);
    });
  }

  function toggleChecklistItem(state, labId, itemId) {
    return changeChecklist(state, labId, function (list) {
      return list.map(function (it) { return it.id === itemId ? Object.assign({}, it, { done: !it.done }) : it; });
    });
  }

  function removeChecklistItem(state, labId, itemId) {
    return changeChecklist(state, labId, function (list) {
      return list.filter(function (it) { return it.id !== itemId; });
    });
  }

  function checklistProgress(lab) {
    var list = lab.checklist || [];
    var done = list.filter(function (it) { return it.done; }).length;
    return { done: done, total: list.length, percent: list.length ? Math.round(done * 100 / list.length) : 0 };
  }

  /* ---------- Выборки ---------- */

  // Лаба «горит», если она не сдана и её дедлайн до конца текущей недели
  // (включая просроченные).
  function isBurning(lab, today) {
    if (BURNING_STATUSES.indexOf(lab.status) === -1) return false;
    var d = parseDate(lab.deadline);
    if (!d) return false;
    return d <= weekBounds(today).sunday;
  }

  function burningLabs(state, today) {
    return state.labs
      .filter(function (l) { return isBurning(l, today); })
      .sort(function (a, b) { return a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : 0; });
  }

  // Текст срока: «просрочена на 2 дн.», «сегодня», «через 3 дн.».
  function deadlineLabel(lab, today) {
    var d = parseDate(lab.deadline);
    if (!d) return 'без срока';
    var n = daysBetween(today, d);
    if (n < 0) return 'просрочена на ' + (-n) + ' дн.';
    if (n === 0) return 'сегодня';
    if (n === 1) return 'завтра';
    return 'через ' + n + ' дн.';
  }

  function stats(state, today) {
    var byStatus = {};
    STATUS_IDS.forEach(function (s) { byStatus[s] = 0; });
    state.labs.forEach(function (l) { byStatus[l.status] = (byStatus[l.status] || 0) + 1; });
    var total = state.labs.length;
    return {
      total: total,
      byStatus: byStatus,
      burning: burningLabs(state, today).length,
      overdue: state.labs.filter(function (l) {
        var d = parseDate(l.deadline);
        return d && BURNING_STATUSES.indexOf(l.status) !== -1 && daysBetween(today, d) < 0;
      }).length,
      defendedPercent: total ? Math.round(byStatus.defended * 100 / total) : 0
    };
  }

  function subjectProgress(state, subjectId) {
    var labs = state.labs.filter(function (l) { return l.subjectId === subjectId; });
    var defended = labs.filter(function (l) { return l.status === 'defended'; }).length;
    return { total: labs.length, defended: defended, percent: labs.length ? Math.round(defended * 100 / labs.length) : 0 };
  }

  function filterLabs(state, f) {
    var q = (f.query || '').trim().toLowerCase();
    return state.labs.filter(function (l) {
      if (f.subjectId && l.subjectId !== f.subjectId) return false;
      if (f.status && l.status !== f.status) return false;
      var hay = [l.title, l.note, l.variant, l.teacher].join(' ').toLowerCase();
      if (q && hay.indexOf(q) === -1) return false;
      return true;
    });
  }

  // Сортировка по сроку; лабы без срока всегда в конце. dir: 'asc' | 'desc'.
  function sortByDeadline(labs, dir) {
    var sign = dir === 'desc' ? -1 : 1;
    return labs.slice().sort(function (a, b) {
      if (!a.deadline && !b.deadline) return a.title.localeCompare(b.title, 'ru');
      if (!a.deadline) return 1;
      if (!b.deadline) return -1;
      if (a.deadline === b.deadline) return a.title.localeCompare(b.title, 'ru');
      return (a.deadline < b.deadline ? -1 : 1) * sign;
    });
  }

  /* ---------- Календарь ---------- */

  // Сетка месяца: недели с понедельника, 7 дней в каждой, с хвостами соседних месяцев.
  function monthGrid(year, month) {
    var first = new Date(year, month, 1);
    var shift = (first.getDay() + 6) % 7;
    var start = new Date(year, month, 1 - shift);
    var weeks = [];
    var d = start;
    do {
      var week = [];
      for (var i = 0; i < 7; i++) {
        week.push({ date: formatDate(d), day: d.getDate(), inMonth: d.getMonth() === month });
        d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
      }
      weeks.push(week);
    } while (d.getMonth() === month);
    return weeks;
  }

  // { 'YYYY-MM-DD': [лабы] } — для отметок дедлайнов в календаре.
  function labsByDate(state) {
    var map = {};
    state.labs.forEach(function (l) {
      if (!parseDate(l.deadline)) return;
      (map[l.deadline] = map[l.deadline] || []).push(l);
    });
    return map;
  }

  function labsOnDate(state, dateStr) {
    return state.labs.filter(function (l) { return l.deadline === dateStr; });
  }

  /* ---------- Хранение и перенос ---------- */

  // Проверяет и чинит данные из localStorage или файла импорта.
  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.subjects) || !Array.isArray(raw.labs)) {
      throw new Error('Файл не похож на данные ЛабТрека');
    }
    var subjects = raw.subjects
      .filter(function (s) { return s && typeof s.id === 'string' && typeof s.name === 'string' && s.name.trim(); })
      .map(function (s, i) {
        var color = typeof s.color === 'string' && /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : PALETTE[i % PALETTE.length];
        return { id: s.id, name: s.name.trim().slice(0, 60), color: color };
      });
    var ids = subjects.map(function (s) { return s.id; });
    var labs = raw.labs
      .filter(function (l) { return l && typeof l.id === 'string' && ids.indexOf(l.subjectId) !== -1 && typeof l.title === 'string' && l.title.trim(); })
      .map(function (l) {
        return {
          id: l.id,
          subjectId: l.subjectId,
          title: l.title.trim().slice(0, 120),
          deadline: parseDate(l.deadline) ? l.deadline : '',
          status: STATUS_IDS.indexOf(l.status) !== -1 ? l.status : 'todo',
          note: typeof l.note === 'string' ? l.note.slice(0, 500) : '',
          variant: typeof l.variant === 'string' ? l.variant.trim().slice(0, 20) : '',
          teacher: typeof l.teacher === 'string' ? l.teacher.trim().slice(0, 80) : '',
          checklist: normalizeChecklist(l.checklist),
          updatedAt: Number(l.updatedAt) || Date.now()
        };
      });
    return { version: 2, subjects: subjects, labs: labs };
  }

  function load(storage, key) {
    var text = storage.getItem(key || STORAGE_KEY);
    if (!text) return emptyState();
    try {
      return normalize(JSON.parse(text));
    } catch (e) {
      return emptyState();
    }
  }

  function save(storage, state, key) {
    storage.setItem(key || STORAGE_KEY, JSON.stringify(state));
  }

  function exportJson(state) {
    return JSON.stringify(state, null, 2);
  }

  function importJson(text) {
    var parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      throw new Error('Файл не является JSON');
    }
    return normalize(parsed);
  }

  /* ---------- Пример данных ---------- */
  function demoState(today) {
    var t = startOfDay(today);
    function plus(n) { return formatDate(new Date(t.getFullYear(), t.getMonth(), t.getDate() + n)); }
    var s = emptyState();
    s = addSubject(s, 'Фундаментальная информатика');
    s = addSubject(s, 'Дискретная математика');
    s = addSubject(s, 'Программирование на Python');
    var fi = s.subjects[0].id, dm = s.subjects[1].id, py = s.subjects[2].id;
    var T1 = 'Соколова Е. В.', T2 = 'Морозов А. Н.', T3 = 'Лебедева И. С.';
    function cl(items, doneCount) {
      return items.map(function (t, i) { return { text: t, done: i < doneCount }; });
    }
    var rows = [
      [fi, 'ЛР 1. Машина Тьюринга', plus(-10), 'defended', '7', T1, '', cl(['Программа для МТ', 'Тесты на 5 словах', 'Отчёт'], 3)],
      [fi, 'ЛР 2. Диаграммы Тьюринга', plus(-2), 'done', '7', T1, 'Сдать на семинаре в 4-й ауд.',
        cl(['Диаграмма сложения', 'Диаграмма копирования', 'Проверка в эмуляторе', 'Отчёт с рисунками', 'Ответы на вопросы'], 3)],
      [fi, 'ЛР 3. Программа на C', plus(4), 'todo', '12', T1, '', cl(['Алгоритм на бумаге', 'Код и компиляция', 'Тесты', 'Отчёт'], 1)],
      [dm, 'Работа 1. Логические функции', plus(-5), 'submitted', '3', T2, '', cl(['СДНФ и СКНФ', 'Полином Жегалкина', 'Классы Поста'], 3)],
      [dm, 'Работа 2. Группы и кольца', plus(1), 'todo', '3', T2, 'Вариант из методички, задачи 4–9',
        cl(['Задачи 4–6', 'Задачи 7–9', 'Оформить решение'], 0)],
      [dm, 'Работа 3. Графы', plus(16), 'todo', '3', T2, '', []],
      [py, 'ЛР 1. Типы данных', plus(-14), 'defended', '21', T3, '', cl(['Скрипт', 'Ответы на вопросы'], 2)],
      [py, 'ЛР 2. Функции', plus(9), 'done', '21', T3, 'Защита по записи', cl(['Функции из задания', 'Юнит-тесты', 'Отчёт'], 3)]
    ];
    rows.forEach(function (r) {
      s = addLab(s, { subjectId: r[0], title: r[1], deadline: r[2], status: r[3], variant: r[4], teacher: r[5], note: r[6], checklist: r[7] });
    });
    return s;
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    STATUSES: STATUSES,
    PALETTE: PALETTE,
    emptyState: emptyState,
    parseDate: parseDate,
    formatDate: formatDate,
    daysBetween: daysBetween,
    weekBounds: weekBounds,
    validateLab: validateLab,
    validateSubjectName: validateSubjectName,
    addSubject: addSubject,
    renameSubject: renameSubject,
    removeSubject: removeSubject,
    setSubjectColor: setSubjectColor,
    addChecklistItem: addChecklistItem,
    toggleChecklistItem: toggleChecklistItem,
    removeChecklistItem: removeChecklistItem,
    checklistProgress: checklistProgress,
    sortByDeadline: sortByDeadline,
    monthGrid: monthGrid,
    labsByDate: labsByDate,
    labsOnDate: labsOnDate,
    addLab: addLab,
    updateLab: updateLab,
    setStatus: setStatus,
    removeLab: removeLab,
    isBurning: isBurning,
    burningLabs: burningLabs,
    deadlineLabel: deadlineLabel,
    stats: stats,
    subjectProgress: subjectProgress,
    filterLabs: filterLabs,
    normalize: normalize,
    load: load,
    save: save,
    exportJson: exportJson,
    importJson: importJson,
    demoState: demoState
  };
});
