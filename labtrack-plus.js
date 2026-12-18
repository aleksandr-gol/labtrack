/*
 * ЛабТрек — новые возможности без интерфейса:
 * срочность и обратный отсчёт, темп до сессии, карта активности,
 * быстрое добавление строкой («лр4 дискра до пт»), экспорт в календарь (.ics),
 * «поделиться с группой» ссылкой.
 * Подключается после labtrack-core.js: window.LabTrackPlus / require().
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./labtrack-core.js'));
  } else {
    root.LabTrackPlus = factory(root.LabTrackCore);
  }
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  var DAY = 86400000;
  var ORDER = C.STATUS_IDS; // todo → done → submitted → defended

  function isOpen(lab) { return lab.status === 'todo' || lab.status === 'done'; }

  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }

  /* ---------- Статусы по шагам ---------- */
  function nextStatus(status) {
    var i = ORDER.indexOf(status);
    return i === -1 || i === ORDER.length - 1 ? null : ORDER[i + 1];
  }

  /* ---------- Срочность ----------
   * over  — просрочена;      fire — срок сегодня;
   * hot   — 1–3 дня;         soon — 4–7 дней;
   * calm  — дальше или без срока;  closed — сдана или защищена.
   */
  function urgency(lab, now) {
    if (!isOpen(lab)) return 'closed';
    var d = C.parseDate(lab.deadline);
    if (!d) return 'calm';
    var n = C.daysBetween(now, d);
    if (n < 0) return 'over';
    if (n === 0) return 'fire';
    if (n <= 3) return 'hot';
    if (n <= 7) return 'soon';
    return 'calm';
  }

  // Срок сдачи — конец дня дедлайна (23:59:59 по местному времени).
  function countdown(lab, now) {
    var d = C.parseDate(lab.deadline);
    if (!d) return null;
    var end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
    var ms = end - now;
    var over = ms < 0;
    var left = Math.abs(ms);
    return {
      over: over,
      ms: ms,
      days: Math.floor(left / DAY),
      hours: Math.floor(left % DAY / 3600000),
      minutes: Math.floor(left % 3600000 / 60000),
      seconds: Math.floor(left % 60000 / 1000)
    };
  }

  // Самая срочная несданная лаба: сначала просроченные (самая давняя первой), затем ближайшие.
  function nextDeadline(state, now) {
    var open = state.labs.filter(function (l) { return isOpen(l) && C.parseDate(l.deadline); });
    if (!open.length) return null;
    return C.sortByDeadline(open, 'asc')[0];
  }

  /* ---------- Сессия и темп ---------- */
  // По умолчанию: осенний семестр → зимняя сессия с 9 января, весенний → летняя с 15 июня.
  function defaultSessionDate(now) {
    var y = now.getFullYear(), m = now.getMonth(), day = now.getDate();
    if (m === 0 && day < 9) return C.formatDate(new Date(y, 0, 9));
    if (m >= 0 && m <= 5) return C.formatDate(new Date(y, 5, 15));
    return C.formatDate(new Date(y + 1, 0, 9));
  }

  function sessionDate(state, now) {
    var s = state.settings && state.settings.sessionDate;
    return s && C.parseDate(s) ? s : defaultSessionDate(now);
  }

  // Сколько лаб в неделю нужно защищать, чтобы успеть к сессии, и какой темп сейчас.
  function tempo(state, now, sessionStr) {
    var session = C.parseDate(sessionStr || sessionDate(state, now));
    var daysLeft = Math.max(0, C.daysBetween(now, session));
    var remaining = state.labs.filter(function (l) { return l.status !== 'defended'; }).length;
    var weeksLeft = Math.max(1, Math.ceil(daysLeft / 7));
    var need = remaining ? Math.round(remaining / weeksLeft * 10) / 10 : 0;
    // Темп: защиты за последние 28 дней, в неделю.
    var from = addDays(C.startOfDay(now), -27);
    var recent = 0;
    state.labs.forEach(function (l) {
      (l.history || []).forEach(function (h) {
        var d = C.parseDate(h.date);
        if (h.status === 'defended' && d && d >= from && d <= now) recent++;
      });
    });
    var pace = Math.round(recent / 4 * 10) / 10;
    var verdict = !remaining ? 'done' : daysLeft === 0 ? 'late' : pace >= need ? 'ok' : pace >= need / 2 ? 'tight' : 'late';
    return { session: C.formatDate(session), daysLeft: daysLeft, weeksLeft: weeksLeft, remaining: remaining, need: need, pace: pace, verdict: verdict };
  }

  /* ---------- Карта активности ----------
   * Недели (с понедельника) × 7 дней; count — сколько раз в этот день лаба продвинулась по статусу.
   */
  function activity(state, now, weeks) {
    weeks = weeks || 18;
    var counts = {};
    state.labs.forEach(function (l) {
      (l.history || []).forEach(function (h) {
        if (h.status === 'todo') return;
        counts[h.date] = (counts[h.date] || 0) + 1;
      });
    });
    var monday = C.weekBounds(now).monday;
    var start = addDays(monday, -7 * (weeks - 1));
    var todayStr = C.formatDate(now);
    var cols = [], total = 0, max = 0;
    for (var w = 0; w < weeks; w++) {
      var col = [];
      for (var i = 0; i < 7; i++) {
        var d = addDays(start, w * 7 + i);
        var ds = C.formatDate(d);
        var future = ds > todayStr;
        var c = future ? 0 : counts[ds] || 0;
        total += c;
        if (c > max) max = c;
        col.push({ date: ds, count: c, future: future });
      }
      cols.push(col);
    }
    cols.forEach(function (col) {
      col.forEach(function (cell) { cell.level = cell.count === 0 ? 0 : Math.min(4, cell.count); });
    });
    return { weeks: cols, total: total, max: max };
  }

  /* ---------- Быстрое добавление строкой ----------
   * «лр4 дискра до пт», «Работа 3 графы дм 25.12 вар 7», «отчёт по питону завтра».
   */
  var WEEKDAYS = [
    [/^(пн|пнд|понедельник|понедельника)$/, 1], [/^(вт|втр|вторник|вторника)$/, 2], [/^(ср|среда|среду|среды)$/, 3],
    [/^(чт|чтв|четверг|четверга)$/, 4], [/^(пт|птн|пятница|пятницу|пятницы)$/, 5], [/^(сб|суббота|субботу|субботы)$/, 6],
    [/^(вс|воскресенье|воскресенья)$/, 0]
  ];
  var MONTHS = ['январ', 'феврал', 'март', 'апрел', 'ма', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
  var STOP = ['до', 'к', 'ко', 'на', 'по', 'в', 'во', 'срок', 'сдать', 'сдача', 'дедлайн', 'лаба', 'лабу', 'лабы'];

  function monthIndex(word) {
    if (/^мая$|^май$/.test(word)) return 4;
    for (var i = 0; i < MONTHS.length; i++) {
      if (i === 4) continue;
      if (word.indexOf(MONTHS[i]) === 0) return i;
    }
    return -1;
  }

  // Дата не раньше сегодняшнего дня: «12.01» в декабре — это январь следующего года.
  function futureDate(now, month, day, year) {
    var t = C.startOfDay(now);
    var y = year || t.getFullYear();
    var d = new Date(y, month, day);
    if (d.getMonth() !== month || d.getDate() !== day) return null;
    if (!year && d < t) d = new Date(y + 1, month, day);
    return d;
  }

  // Студенческие сокращения: «питон» → Python, «матан» → анализ и т. п.
  var ALIASES = [['питон', 'python'], ['пайтон', 'python'], ['прога', 'программирование'], ['инфа', 'информатика'], ['информ', 'информатика'],
    ['матан', 'анализ'], ['линал', 'алгебра'], ['линейк', 'алгебра'], ['ангем', 'геометрия'], ['физр', 'физическая'], ['англ', 'английский'], ['сишк', 'c']];

  function subjectScore(token, subject) {
    var name = subject.name.toLowerCase().replace(/ё/g, 'е');
    var words = name.split(/[^a-zа-я0-9+#]+/i).filter(Boolean);
    var initials = words.filter(function (w) { return w.length > 2; }).map(function (w) { return w[0]; }).join('');
    if (token.length >= 2 && token === initials) return 100;
    for (var a = 0; a < ALIASES.length; a++) {
      if (token.indexOf(ALIASES[a][0]) === 0 && words.indexOf(ALIASES[a][1]) !== -1) return 90;
    }
    var best = 0;
    words.forEach(function (w) {
      if (w.length < 3) return;
      var k = 0;
      while (k < token.length && k < w.length && token[k] === w[k]) k++;
      if (k >= 3 && k / token.length >= 0.6) best = Math.max(best, k * 10 + (k === token.length ? 5 : 0));
    });
    return best;
  }

  function parseQuickAdd(text, state, now) {
    var raw = String(text || '').trim();
    var result = { title: '', subjectId: '', deadline: '', variant: '', parts: [] };
    if (!raw) return result;
    var tokens = raw.split(/\s+/);
    var used = tokens.map(function () { return false; });
    var low = tokens.map(function (t) { return t.toLowerCase().replace(/ё/g, 'е').replace(/[.,!?;:]+$/, ''); });
    var t0 = C.startOfDay(now);
    var i, m;

    function mark(from, to) { for (var k = from; k <= to; k++) used[k] = true; }
    function setDate(d, from, to) {
      if (!d || result.deadline) return;
      result.deadline = C.formatDate(d);
      mark(from, to);
      // Предлог перед датой («до пт», «к 25.12») тоже съедаем.
      if (from > 0 && /^(до|к|ко|на|в|во)$/.test(low[from - 1])) used[from - 1] = true;
    }

    for (i = 0; i < low.length; i++) {
      var w = low[i];
      if (used[i]) continue;
      if (w === 'сегодня') setDate(t0, i, i);
      else if (w === 'завтра') setDate(addDays(t0, 1), i, i);
      else if (w === 'послезавтра') setDate(addDays(t0, 2), i, i);
      else if (w === 'через' && low[i + 1]) {
        var nx = low[i + 1];
        if (/^недел/.test(nx)) setDate(addDays(t0, 7), i, i + 1);
        else if (/^\d+$/.test(nx) && low[i + 2] && /^(дн|день|дня|дней)/.test(low[i + 2])) setDate(addDays(t0, Number(nx)), i, i + 2);
        else if (/^\d+$/.test(nx) && low[i + 2] && /^недел/.test(low[i + 2])) setDate(addDays(t0, 7 * Number(nx)), i, i + 2);
      } else if ((m = /^(\d{1,2})[./](\d{1,2})(?:[./](\d{2}|\d{4}))?$/.exec(w))) {
        var yy = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : 0;
        var dd = futureDate(now, Number(m[2]) - 1, Number(m[1]), yy);
        if (dd) setDate(dd, i, i);
        else { result.warning = 'Нет такой даты: ' + tokens[i]; mark(i, i); }
      } else if (/^\d{1,2}$/.test(w) && low[i + 1] && monthIndex(low[i + 1]) !== -1) {
        setDate(futureDate(now, monthIndex(low[i + 1]), Number(w)), i, i + 1);
      } else {
        for (var k = 0; k < WEEKDAYS.length; k++) {
          if (WEEKDAYS[k][0].test(w)) {
            // Ближайший такой день строго после сегодняшнего: «до пт» в пятницу — следующая пятница.
            var shift = (WEEKDAYS[k][1] - t0.getDay() + 7) % 7 || 7;
            setDate(addDays(t0, shift), i, i);
            break;
          }
        }
      }
    }

    // Вариант: «вар 7», «вариант 12», «в7».
    for (i = 0; i < low.length; i++) {
      if (used[i]) continue;
      if (/^(вар|вариант)$/.test(low[i]) && low[i + 1] && /^[\w-]{1,20}$/.test(tokens[i + 1]) && !used[i + 1]) {
        result.variant = tokens[i + 1]; mark(i, i + 1); break;
      }
      if ((m = /^(?:вар|в)(\d{1,3})$/.exec(low[i]))) { result.variant = m[1]; mark(i, i); break; }
    }

    // Предмет: лучшее совпадение среди ещё не занятых слов.
    var best = { score: 0, idx: -1, id: '' };
    for (i = 0; i < low.length; i++) {
      if (used[i] || STOP.indexOf(low[i]) !== -1 || /^\d/.test(low[i]) || /^(лр|лаб|работа|pr|lr)\d*$/.test(low[i])) continue;
      state.subjects.forEach(function (s) {
        var sc = subjectScore(low[i], s);
        if (sc > best.score) best = { score: sc, idx: i, id: s.id };
      });
    }
    if (best.idx !== -1) {
      result.subjectId = best.id;
      used[best.idx] = true;
      if (best.idx > 0 && /^(по|для)$/.test(low[best.idx - 1])) used[best.idx - 1] = true;
    }

    // Название — то, что осталось. «лр4» → «ЛР 4».
    var rest = tokens.filter(function (t, k) { return !used[k]; }).join(' ').trim();
    rest = rest.replace(/^(лр|lr)\s*(\d+)/i, 'ЛР $2').replace(/^(пр|практика)\s*(\d+)/i, 'ПР $2').replace(/^(работа)\s*(\d+)/i, 'Работа $2');
    rest = rest.replace(/^(ЛР|ПР|Работа) (\d+)\s+(?![.])/, '$1 $2. ');
    if (!rest && result.subjectId) {
      var n = state.labs.filter(function (l) { return l.subjectId === result.subjectId; }).length + 1;
      rest = 'ЛР ' + n;
    }
    rest = rest.replace(/\. (\S)/, function (all, ch) { return '. ' + ch.toUpperCase(); });
    result.title = rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : '';

    if (result.subjectId) result.parts.push({ kind: 'subject', value: result.subjectId });
    if (result.deadline) result.parts.push({ kind: 'deadline', value: result.deadline });
    if (result.variant) result.parts.push({ kind: 'variant', value: result.variant });
    return result;
  }

  /* ---------- Экспорт в календарь (iCalendar, RFC 5545) ---------- */
  function icsEscape(s) {
    return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }

  // Строки длиннее 75 байт переносятся: CRLF + пробел. Режем по символам, считая байты UTF-8.
  function icsFold(line) {
    var out = [], cur = '', bytes = 0;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      var code = line.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF && i + 1 < line.length) { ch += line[++i]; }
      var b = unescape(encodeURIComponent(ch)).length;
      if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  }

  function icsDate(d) {
    return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  }

  function icsStamp(now) {
    function p(n) { return String(n).padStart(2, '0'); }
    return now.getUTCFullYear() + p(now.getUTCMonth() + 1) + p(now.getUTCDate()) + 'T' + p(now.getUTCHours()) + p(now.getUTCMinutes()) + p(now.getUTCSeconds()) + 'Z';
  }

  // Несданные лабы со сроком → события на весь день с напоминанием накануне в 9:00.
  function toICS(state, now, opts) {
    opts = opts || {};
    var subj = {};
    state.subjects.forEach(function (s) { subj[s.id] = s.name; });
    var labs = state.labs.filter(function (l) { return C.parseDate(l.deadline) && (opts.all || isOpen(l)); });
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LabTrack//MAI coursework//RU', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:ЛабТрек — сроки лаб'];
    labs.forEach(function (l) {
      var d = C.parseDate(l.deadline);
      var desc = [subj[l.subjectId] || '', l.variant ? 'Вариант ' + l.variant : '', l.teacher ? 'Преподаватель: ' + l.teacher : '', l.note || '']
        .filter(Boolean).join('\n');
      lines.push('BEGIN:VEVENT',
        'UID:' + l.id + '@labtrack',
        'DTSTAMP:' + icsStamp(now),
        'DTSTART;VALUE=DATE:' + icsDate(d),
        'DTEND;VALUE=DATE:' + icsDate(addDays(d, 1)),
        'SUMMARY:' + icsEscape('Сдать: ' + l.title),
        'DESCRIPTION:' + icsEscape(desc),
        'CATEGORIES:' + icsEscape(subj[l.subjectId] || 'Лабы'),
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEscape('Завтра срок: ' + l.title), 'TRIGGER:-PT15H', 'END:VALARM',
        'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return { text: lines.map(icsFold).join('\r\n') + '\r\n', count: labs.length };
  }

  /* ---------- Поделиться с группой ----------
   * У всей группы одинаковые лабы и сроки. Список предметов кодируется в ссылку
   * (#share=…): сервер не нужен, а часть после # браузер никуда не отправляет.
   * Личное (статусы, варианты, заметки, вопросы, ссылки) в ссылку не попадает.
   */
  function b64urlEncode(str) {
    var utf8 = unescape(encodeURIComponent(str));
    var b64 = typeof btoa === 'function' ? btoa(utf8) : Buffer.from(utf8, 'binary').toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function b64urlDecode(s) {
    var b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
    return decodeURIComponent(escape(bin));
  }

  function bytesToB64url(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    var b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function b64urlToBytes(s) {
    var b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function pipeBytes(bytes, stream) {
    var piped = new Blob([bytes]).stream().pipeThrough(stream);
    return new Response(piped).arrayBuffer().then(function (buf) { return new Uint8Array(buf); });
  }

  // Сжатая ссылка: «z» + deflate (встроенный в браузер CompressionStream). Обычная начинается с «eyJ».
  function encodeShareAsync(state, subjectIds) {
    var plain = encodeShare(state, subjectIds);
    if (typeof CompressionStream !== 'function') return Promise.resolve(plain);
    var json = b64urlDecode(plain);
    return pipeBytes(new TextEncoder().encode(json), new CompressionStream('deflate-raw')).then(function (z) {
      var packed = 'z' + bytesToB64url(z);
      return packed.length < plain.length ? packed : plain;
    }, function () { return plain; });
  }

  function decodeShareAsync(code) {
    code = String(code || '');
    if (code.charAt(0) !== 'z') {
      try { return Promise.resolve(decodeShare(code)); } catch (e) { return Promise.reject(e); }
    }
    if (typeof DecompressionStream !== 'function') return Promise.reject(new Error('Браузер не умеет распаковывать ссылку — обнови его'));
    var bytes;
    try { bytes = b64urlToBytes(code.slice(1)); } catch (e) { return Promise.reject(new Error('Ссылка повреждена')); }
    return pipeBytes(bytes, new DecompressionStream('deflate-raw')).then(function (raw) {
      return decodeShare(b64urlEncode(new TextDecoder().decode(raw)));
    }, function () { throw new Error('Ссылка повреждена'); });
  }

  function encodeShare(state, subjectIds) {
    var payload = { v: 1, s: [] };
    state.subjects.forEach(function (s) {
      if (subjectIds.indexOf(s.id) === -1) return;
      var labs = C.sortByDeadline(state.labs.filter(function (l) { return l.subjectId === s.id; }), 'asc');
      payload.s.push({
        n: s.name,
        c: s.color,
        l: labs.map(function (l) {
          var row = [l.title, l.deadline || ''];
          var t = l.teacher || '';
          var cl = (l.checklist || []).map(function (it) { return it.text; });
          if (t || cl.length) row.push(t);
          if (cl.length) row.push(cl);
          return row;
        })
      });
    });
    if (!payload.s.length) throw new Error('Выбери хотя бы один предмет');
    return b64urlEncode(JSON.stringify(payload));
  }

  function decodeShare(code) {
    var data;
    try {
      data = JSON.parse(b64urlDecode(code));
    } catch (e) {
      throw new Error('Ссылка повреждена');
    }
    if (!data || data.v !== 1 || !Array.isArray(data.s)) throw new Error('Ссылка повреждена');
    var subjects = data.s.slice(0, 20).filter(function (s) { return s && typeof s.n === 'string' && s.n.trim(); }).map(function (s) {
      return {
        name: s.n.trim().slice(0, 60),
        color: C.PALETTE.indexOf(s.c) !== -1 ? s.c : C.PALETTE[0],
        labs: (Array.isArray(s.l) ? s.l : []).slice(0, 60).filter(function (r) { return Array.isArray(r) && typeof r[0] === 'string' && r[0].trim(); }).map(function (r) {
          return {
            title: r[0].trim().slice(0, 120),
            deadline: typeof r[1] === 'string' && C.parseDate(r[1]) ? r[1] : '',
            teacher: typeof r[2] === 'string' ? r[2].trim().slice(0, 80) : '',
            checklist: Array.isArray(r[3]) ? r[3].filter(function (x) { return typeof x === 'string'; }).slice(0, 50) : []
          };
        })
      };
    });
    if (!subjects.length) throw new Error('В ссылке нет предметов');
    return { subjects: subjects };
  }

  // Добавляет присланное к своим данным. Предмет с тем же названием объединяется,
  // лаба с тем же названием в предмете не дублируется (у неё обновится срок, если своего нет).
  function mergeShared(state, shared, now) {
    var next = state, addedLabs = 0, addedSubjects = 0, skipped = 0;
    shared.subjects.forEach(function (ss) {
      var mine = next.subjects.filter(function (s) { return s.name.toLowerCase() === ss.name.toLowerCase(); })[0];
      if (!mine) {
        next = C.addSubject(next, ss.name);
        mine = next.subjects[next.subjects.length - 1];
        if (C.PALETTE.indexOf(ss.color) !== -1) next = C.setSubjectColor(next, mine.id, ss.color);
        addedSubjects++;
      }
      ss.labs.forEach(function (sl) {
        var dup = next.labs.filter(function (l) { return l.subjectId === mine.id && l.title.toLowerCase() === sl.title.toLowerCase(); })[0];
        if (dup) {
          if (!dup.deadline && sl.deadline) next = C.updateLab(next, dup.id, { deadline: sl.deadline }, now);
          skipped++;
          return;
        }
        next = C.addLab(next, {
          subjectId: mine.id, title: sl.title, deadline: sl.deadline, teacher: sl.teacher, status: 'todo',
          checklist: sl.checklist.map(function (t) { return { text: t, done: false }; }), today: now
        });
        addedLabs++;
      });
    });
    return { state: next, addedLabs: addedLabs, addedSubjects: addedSubjects, skipped: skipped };
  }

  return {
    nextStatus: nextStatus,
    urgency: urgency,
    countdown: countdown,
    nextDeadline: nextDeadline,
    defaultSessionDate: defaultSessionDate,
    sessionDate: sessionDate,
    tempo: tempo,
    activity: activity,
    parseQuickAdd: parseQuickAdd,
    toICS: toICS,
    icsFold: icsFold,
    encodeShare: encodeShare,
    decodeShare: decodeShare,
    encodeShareAsync: encodeShareAsync,
    decodeShareAsync: decodeShareAsync,
    mergeShared: mergeShared
  };
});
