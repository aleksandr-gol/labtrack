/*
 * ЛабТрек — аккаунты на этом устройстве. Без DOM: работает в браузере и в Node 20+.
 * Хранилище (localStorage или его заменитель) передаётся параметром.
 *
 * Ключи:
 *   labtrack.v2.accounts   — список аккаунтов (без паролей, только соль и хеш PBKDF2);
 *   labtrack.v2.session    — id вошедшего пользователя ('guest' для гостя);
 *   labtrack.v2.user.<id>  — предметы и лабы пользователя.
 * Это не облачная учётная запись: всё живёт в одном браузере.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./labtrack-core.js'));
  } else {
    root.LabTrackAccounts = factory(root.LabTrackCore);
  }
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  var ACCOUNTS_KEY = 'labtrack.v2.accounts';
  var SESSION_KEY = 'labtrack.v2.session';
  var USER_PREFIX = 'labtrack.v2.user.';
  var V1_KEY = 'labtrack.v1';
  var GUEST_ID = 'guest';
  var ITERATIONS = 150000;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function userKey(id) { return USER_PREFIX + id; }

  function cryptoApi() {
    var c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
    if (!c || !c.subtle) throw new Error('Браузер не поддерживает WebCrypto: вход недоступен, используй гостевой режим');
    return c;
  }

  function toHex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function fromHex(hex) {
    var out = new Uint8Array(hex.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
    return out;
  }

  function randomHex(bytes) {
    return toHex(cryptoApi().getRandomValues(new Uint8Array(bytes)));
  }

  // PBKDF2-SHA-256, 256 бит. Сам пароль нигде не хранится.
  function hashPassword(password, saltHex, iterations) {
    var subtle = cryptoApi().subtle;
    var enc = new TextEncoder();
    return subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
      .then(function (key) {
        return subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations: iterations || ITERATIONS }, key, 256);
      })
      .then(toHex);
  }

  // Сравнение без раннего выхода, чтобы время не зависело от совпавшего префикса.
  function sameHex(a, b) {
    if (a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  /* ---------- Список аккаунтов ---------- */
  function loadAccounts(storage) {
    var text = storage.getItem(ACCOUNTS_KEY);
    if (!text) return [];
    try {
      var list = JSON.parse(text);
      return Array.isArray(list) ? list.filter(function (a) {
        return a && typeof a.id === 'string' && typeof a.email === 'string' && typeof a.hash === 'string' && typeof a.salt === 'string';
      }) : [];
    } catch (e) {
      return [];
    }
  }

  function saveAccounts(storage, list) {
    storage.setItem(ACCOUNTS_KEY, JSON.stringify(list));
  }

  function publicAccount(a) {
    return { id: a.id, name: a.name, group: a.group, email: a.email, createdAt: a.createdAt };
  }

  function findByEmail(list, email) {
    var e = String(email || '').trim().toLowerCase();
    return list.filter(function (a) { return a.email === e; })[0] || null;
  }

  /* ---------- Проверка ввода ---------- */
  function validateProfile(input) {
    var errors = {};
    var name = String(input.name || '').trim();
    if (!name) errors.name = 'Введи ФИО';
    else if (name.length > 80) errors.name = 'Не длиннее 80 символов';
    var group = String(input.group || '').trim();
    if (!group) errors.group = 'Введи группу, например М8О-105БВ-26';
    else if (group.length > 20) errors.group = 'Не длиннее 20 символов';
    return errors;
  }

  function validatePassword(p) {
    if (typeof p !== 'string' || p.length < 6) return 'Пароль — не короче 6 символов';
    if (p.length > 128) return 'Не длиннее 128 символов';
    return null;
  }

  function validateRegistration(input, accounts) {
    var errors = validateProfile(input);
    var email = String(input.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) errors.email = 'Введи email, например ivanov@mai.education';
    else if (findByEmail(accounts || [], email)) errors.email = 'Аккаунт с таким email уже есть на этом устройстве';
    var pe = validatePassword(input.password);
    if (pe) errors.password = pe;
    return errors;
  }

  function fieldError(errors) {
    var e = new Error('Ошибка ввода');
    e.fields = errors;
    return e;
  }

  /* ---------- Регистрация, вход, изменения ---------- */

  // Создаёт аккаунт и пустые данные; если передан initialState — кладёт их (перенос из гостя).
  function register(storage, input, initialState) {
    var list = loadAccounts(storage);
    var errors = validateRegistration(input, list);
    if (Object.keys(errors).length) return Promise.reject(fieldError(errors));
    var salt = randomHex(16);
    return hashPassword(input.password, salt, ITERATIONS).then(function (hash) {
      var account = {
        id: 'u' + randomHex(6),
        name: String(input.name).trim(),
        group: String(input.group).trim().toUpperCase(),
        email: String(input.email).trim().toLowerCase(),
        salt: salt, hash: hash, iterations: ITERATIONS,
        createdAt: Date.now()
      };
      var data = initialState ? C.normalize(initialState) : C.emptyState();
      C.save(storage, data, userKey(account.id));
      saveAccounts(storage, list.concat([account]));
      return publicAccount(account);
    });
  }

  function login(storage, email, password) {
    var account = findByEmail(loadAccounts(storage), email);
    // Хеш считаем и для несуществующего email, чтобы ответ не выдавал, есть ли такой аккаунт.
    var salt = account ? account.salt : '00000000000000000000000000000000';
    return hashPassword(String(password || ''), salt, account ? account.iterations || ITERATIONS : ITERATIONS).then(function (hash) {
      if (!account || !sameHex(hash, account.hash)) throw new Error('Неверный email или пароль');
      return publicAccount(account);
    });
  }

  function getAccount(storage, id) {
    var a = loadAccounts(storage).filter(function (x) { return x.id === id; })[0];
    return a ? publicAccount(a) : null;
  }

  function updateProfile(storage, id, input) {
    var errors = validateProfile(input);
    if (Object.keys(errors).length) throw fieldError(errors);
    var found = null;
    var list = loadAccounts(storage).map(function (a) {
      if (a.id !== id) return a;
      found = Object.assign({}, a, { name: String(input.name).trim(), group: String(input.group).trim().toUpperCase() });
      return found;
    });
    if (!found) throw new Error('Аккаунт не найден');
    saveAccounts(storage, list);
    return publicAccount(found);
  }

  function changePassword(storage, id, oldPassword, newPassword) {
    var list = loadAccounts(storage);
    var a = list.filter(function (x) { return x.id === id; })[0];
    if (!a) return Promise.reject(new Error('Аккаунт не найден'));
    var pe = validatePassword(newPassword);
    if (pe) return Promise.reject(fieldError({ newPassword: pe }));
    return hashPassword(String(oldPassword || ''), a.salt, a.iterations || ITERATIONS).then(function (h) {
      if (!sameHex(h, a.hash)) throw fieldError({ oldPassword: 'Текущий пароль неверный' });
      var salt = randomHex(16);
      return hashPassword(newPassword, salt, ITERATIONS).then(function (hash) {
        saveAccounts(storage, list.map(function (x) {
          return x.id === id ? Object.assign({}, x, { salt: salt, hash: hash, iterations: ITERATIONS }) : x;
        }));
        return true;
      });
    });
  }

  // Удаляет аккаунт вместе с его данными и сессией.
  function deleteAccount(storage, id) {
    saveAccounts(storage, loadAccounts(storage).filter(function (a) { return a.id !== id; }));
    if (storage.removeItem) storage.removeItem(userKey(id));
    else storage.setItem(userKey(id), '');
    if (getSession(storage) === id) clearSession(storage);
  }

  /* ---------- Сессия ---------- */
  function getSession(storage) {
    var id = storage.getItem(SESSION_KEY);
    if (!id) return null;
    if (id === GUEST_ID) return GUEST_ID;
    return getAccount(storage, id) ? id : null;
  }
  function setSession(storage, id) { storage.setItem(SESSION_KEY, id); }
  function clearSession(storage) {
    if (storage.removeItem) storage.removeItem(SESSION_KEY);
    else storage.setItem(SESSION_KEY, '');
  }

  /* ---------- Данные пользователя ---------- */
  function loadUserState(storage, id) { return C.load(storage, userKey(id)); }
  function saveUserState(storage, id, state) { C.save(storage, state, userKey(id)); }

  // Первый запуск новой версии: данные из labtrack.v1 переезжают в гостевой профиль.
  // Старый ключ не удаляется — это резервная копия на случай отката.
  function migrateV1(storage) {
    var old = storage.getItem(V1_KEY);
    if (!old || storage.getItem(userKey(GUEST_ID))) return false;
    var state;
    try { state = C.normalize(JSON.parse(old)); } catch (e) { return false; }
    C.save(storage, state, userKey(GUEST_ID));
    return true;
  }

  /* ---------- Профиль ---------- */
  function initials(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'Г';
    return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
  }

  // М8О-105БВ-26: первая цифра номера после дефиса — курс.
  function courseFromGroup(group) {
    var m = /^[^-]+-(\d)\d{2}/.exec(String(group || '').trim());
    var n = m ? Number(m[1]) : 0;
    return n >= 1 && n <= 6 ? n : null;
  }

  // Осенний семестр — сентябрь…январь (нечётный), весенний — февраль…август.
  function semester(course, today) {
    if (!course) return null;
    var m = today.getMonth();
    var autumn = m >= 8 || m === 0;
    return autumn ? course * 2 - 1 : course * 2;
  }

  return {
    ACCOUNTS_KEY: ACCOUNTS_KEY,
    SESSION_KEY: SESSION_KEY,
    USER_PREFIX: USER_PREFIX,
    V1_KEY: V1_KEY,
    GUEST_ID: GUEST_ID,
    ITERATIONS: ITERATIONS,
    userKey: userKey,
    hashPassword: hashPassword,
    loadAccounts: loadAccounts,
    validateRegistration: validateRegistration,
    validateProfile: validateProfile,
    validatePassword: validatePassword,
    register: register,
    login: login,
    getAccount: getAccount,
    updateProfile: updateProfile,
    changePassword: changePassword,
    deleteAccount: deleteAccount,
    getSession: getSession,
    setSession: setSession,
    clearSession: clearSession,
    loadUserState: loadUserState,
    saveUserState: saveUserState,
    migrateV1: migrateV1,
    initials: initials,
    courseFromGroup: courseFromGroup,
    semester: semester
  };
});
