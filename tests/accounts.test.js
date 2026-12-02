// Запуск: node --test tests/   (нужен Node 20+: globalThis.crypto.subtle)
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../labtrack-core.js');
const A = require('../labtrack-accounts.js');

const TODAY = new Date(2026, 11, 2, 15, 0);

function memStorage() {
  const data = {};
  return {
    data,
    getItem: k => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: k => { delete data[k]; }
  };
}

const USER = { name: 'Головченко Александр', group: 'м8о-105бв-26', email: ' Student@Mai.Education ', password: 'secret1' };

test('PBKDF2: одинаковый пароль и соль дают один хеш, другая соль — другой', async () => {
  const salt = '00112233445566778899aabbccddeeff';
  const h1 = await A.hashPassword('secret1', salt, 1000);
  const h2 = await A.hashPassword('secret1', salt, 1000);
  const h3 = await A.hashPassword('secret1', 'ffeeddccbbaa99887766554433221100', 1000);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.match(h1, /^[0-9a-f]{64}$/);
});

test('регистрация: пароль не хранится, только соль и хеш; email уникален', async () => {
  const st = memStorage();
  const acc = await A.register(st, USER);
  assert.equal(acc.email, 'student@mai.education');
  assert.equal(acc.group, 'М8О-105БВ-26');
  const raw = st.data[A.ACCOUNTS_KEY];
  assert.ok(!raw.includes('secret1'));
  const stored = JSON.parse(raw)[0];
  assert.match(stored.salt, /^[0-9a-f]{32}$/);
  assert.match(stored.hash, /^[0-9a-f]{64}$/);
  assert.deepEqual(A.loadUserState(st, acc.id), C.emptyState());
  await assert.rejects(A.register(st, Object.assign({}, USER, { email: 'STUDENT@mai.education' })), e => /уже есть/.test(e.fields.email));
  // У второго аккаунта с тем же паролем — своя соль и другой хеш.
  const acc2 = await A.register(st, Object.assign({}, USER, { email: 'two@mai.education' }));
  const [a1, a2] = JSON.parse(st.data[A.ACCOUNTS_KEY]);
  assert.notEqual(a1.salt, a2.salt);
  assert.notEqual(a1.hash, a2.hash);
  assert.notEqual(A.userKey(acc.id), A.userKey(acc2.id));
});

test('регистрация: проверка полей', () => {
  const e = A.validateRegistration({ name: ' ', group: '', email: 'nope', password: '123' }, []);
  assert.deepEqual(Object.keys(e).sort(), ['email', 'group', 'name', 'password']);
  assert.equal(e.password, 'Пароль — не короче 6 символов');
});

test('вход: верный пароль пускает, неверный и чужой email — одинаковая ошибка', async () => {
  const st = memStorage();
  const acc = await A.register(st, USER);
  const ok = await A.login(st, 'student@mai.education', 'secret1');
  assert.equal(ok.id, acc.id);
  await assert.rejects(A.login(st, 'student@mai.education', 'wrong!'), /Неверный email или пароль/);
  await assert.rejects(A.login(st, 'nobody@mai.education', 'secret1'), /Неверный email или пароль/);
});

test('данные разных аккаунтов не смешиваются; сессия и выход', async () => {
  const st = memStorage();
  const a = await A.register(st, USER);
  const b = await A.register(st, Object.assign({}, USER, { email: 'b@mai.education' }));
  A.saveUserState(st, a.id, C.demoState(TODAY));
  assert.equal(A.loadUserState(st, a.id).labs.length, 8);
  assert.equal(A.loadUserState(st, b.id).labs.length, 0);
  assert.equal(A.getSession(st), null);
  A.setSession(st, a.id);
  assert.equal(A.getSession(st), a.id);
  A.clearSession(st);
  assert.equal(A.getSession(st), null);
  A.setSession(st, 'u-deleted');
  assert.equal(A.getSession(st), null); // сессия на несуществующий аккаунт не действует
  A.setSession(st, A.GUEST_ID);
  assert.equal(A.getSession(st), 'guest');
});

test('смена пароля, правка профиля и удаление аккаунта', async () => {
  const st = memStorage();
  const a = await A.register(st, USER);
  await assert.rejects(A.changePassword(st, a.id, 'wrong!', 'newpass'), e => !!e.fields.oldPassword);
  await assert.rejects(A.changePassword(st, a.id, 'secret1', '123'), e => !!e.fields.newPassword);
  await A.changePassword(st, a.id, 'secret1', 'newpass');
  await assert.rejects(A.login(st, USER.email, 'secret1'));
  assert.equal((await A.login(st, USER.email, 'newpass')).id, a.id);

  assert.throws(() => A.updateProfile(st, a.id, { name: '', group: 'М8О-205БВ-25' }), e => !!e.fields.name);
  const p = A.updateProfile(st, a.id, { name: 'Бушмелев Никита', group: 'м8о-205бв-25' });
  assert.equal(p.group, 'М8О-205БВ-25');
  assert.equal(A.getAccount(st, a.id).name, 'Бушмелев Никита');

  A.saveUserState(st, a.id, C.demoState(TODAY));
  A.setSession(st, a.id);
  A.deleteAccount(st, a.id);
  assert.equal(A.loadAccounts(st).length, 0);
  assert.equal(st.data[A.userKey(a.id)], undefined);
  assert.equal(A.getSession(st), null);
});

test('регистрация из гостя переносит его данные', async () => {
  const st = memStorage();
  const acc = await A.register(st, USER, C.demoState(TODAY));
  assert.equal(A.loadUserState(st, acc.id).labs.length, 8);
});

test('миграция v1 → v2: старые данные попадают в гостевой профиль один раз', () => {
  const st = memStorage();
  assert.equal(A.migrateV1(st), false);
  const v1 = C.demoState(TODAY);
  st.setItem(A.V1_KEY, JSON.stringify(Object.assign({}, v1, { version: 1 })));
  assert.equal(A.migrateV1(st), true);
  const guest = A.loadUserState(st, A.GUEST_ID);
  assert.equal(guest.labs.length, 8);
  assert.equal(guest.version, 2);
  assert.ok(st.getItem(A.V1_KEY), 'старый ключ остаётся как резервная копия');
  // Повторный запуск не затирает уже изменённые данные гостя.
  A.saveUserState(st, A.GUEST_ID, C.emptyState());
  assert.equal(A.migrateV1(st), false);
  assert.equal(A.loadUserState(st, A.GUEST_ID).labs.length, 0);
  // Испорченный v1 не роняет запуск.
  const st2 = memStorage();
  st2.setItem(A.V1_KEY, '{oops');
  assert.equal(A.migrateV1(st2), false);
});

test('инициалы, курс и семестр из группы', () => {
  assert.equal(A.initials('Головченко Александр Павлович'), 'ГА');
  assert.equal(A.initials(''), 'Г');
  assert.equal(A.courseFromGroup('М8О-105БВ-26'), 1);
  assert.equal(A.courseFromGroup('М8О-308Б-24'), 3);
  assert.equal(A.courseFromGroup('ИВТ'), null);
  assert.equal(A.semester(1, TODAY), 1);
  assert.equal(A.semester(1, new Date(2027, 0, 20)), 1);
  assert.equal(A.semester(1, new Date(2027, 2, 1)), 2);
  assert.equal(A.semester(null, TODAY), null);
});
