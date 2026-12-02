import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../../js/core.js';

const T = '2026-11-15';
const e = (date, amount, kind = 'delivery') => ({ date, amount, kind, hours: 0, note: '', ts: 1 });
const st = (entries, settings = {}) => ({
  schemaVersion: 2,
  entries,
  settings: { goal: 10000, start: 0, startDate: '2026-10-01', deadline: '2027-03-01', ...settings },
});

test('normalizeGoals: чистит, обрезает, даёт уникальные id и ограничивает число', () => {
  assert.deepEqual(core.normalizeGoals(undefined), []);
  assert.deepEqual(core.normalizeGoals('x'), []);
  const out = core.normalizeGoals([
    { id: 'a1', name: '  Шлем ', amount: 15000.456 },
    { id: 'a1', name: 'Куртка', amount: 20000 }, // дубль id
    { name: '', amount: 5 },
    { name: 'Без суммы', amount: 0 },
    { name: 'Слишком много', amount: 2e9 },
    { name: 'x'.repeat(50), amount: 100, id: 'bad id!' },
    null,
    5,
  ]);
  assert.deepEqual(
    out.map((g) => [g.name, g.amount]),
    [
      ['Шлем', 15000.46],
      ['Куртка', 20000],
      ['x'.repeat(core.MAX_GOAL_NAME), 100],
    ],
  );
  assert.equal(new Set(out.map((g) => g.id)).size, 3);
  const many = core.normalizeGoals(Array.from({ length: 9 }, (_, i) => ({ name: 'Ц' + i, amount: 10 })));
  assert.equal(many.length, core.MAX_EXTRA_GOALS);
});

test('настройки: цели сохраняются только когда они есть, формат прежний', () => {
  const plain = core.normalizeSettings({ goal: 5000, startDate: '2026-01-01', deadline: '2026-06-01' }, T);
  assert.equal('goals' in plain.settings, false);
  const withGoals = core.normalizeSettings(
    {
      goal: 5000,
      startDate: '2026-01-01',
      deadline: '2026-06-01',
      goals: [{ id: 'h', name: 'Шлем', amount: 9000 }],
    },
    T,
  );
  assert.deepEqual(withGoals.settings.goals, [{ id: 'h', name: 'Шлем', amount: 9000 }]);
  // копия и миграция сохраняют цели
  const state = { schemaVersion: 2, entries: {}, settings: withGoals.settings };
  const back = core.parseBackup(JSON.stringify(core.buildBackup(state, new Date(T))), T);
  assert.deepEqual(back.state.settings.goals, withGoals.settings.goals);
  const migrated = core.migrateState(JSON.parse(core.serializeState(state)), T);
  assert.deepEqual(migrated.state.settings.goals, withGoals.settings.goals);
});

test('goalsProgress: накопления закрывают главную цель, затем дополнительные по очереди', () => {
  const settings = {
    goals: [
      { id: 'h', name: 'Шлем', amount: 5000 },
      { id: 'k', name: 'Куртка', amount: 8000 },
    ],
  };
  // баланс 12 000: главная (10 000) закрыта, шлем накоплен на 2 000 из 5 000
  const state = st({ a: e('2026-11-01', 12000) }, settings);
  const [helmet, jacket] = core.goalsProgress(state, T);
  assert.deepEqual([helmet.saved, helmet.left, helmet.done], [2000, 3000, false]);
  assert.equal(Math.round(helmet.pct), 40);
  assert.deepEqual([jacket.saved, jacket.left, jacket.target], [0, 8000, 23000]);
  assert.equal(core.totalGoal(state), 23000);
  // накоплено всё
  const full = core.goalsProgress(st({ a: e('2026-11-01', 30000) }, settings), T);
  assert.deepEqual(
    full.map((g) => [g.done, g.saved]),
    [
      [true, 5000],
      [true, 8000],
    ],
  );
  assert.equal(full[0].forecast.status, 'done');
  // главная цель ещё не набрана — дополнительные пусты
  const early = core.goalsProgress(st({ a: e('2026-11-01', 4000) }, settings), T);
  assert.deepEqual(
    early.map((g) => g.saved),
    [0, 0],
  );
  // без дополнительных целей
  assert.deepEqual(core.goalsProgress(st({}), T), []);
  assert.equal(core.totalGoal(st({})), 10000);
});

test('прогноз для дополнительной цели считается до накопленной суммы и без срока', () => {
  const settings = { goals: [{ id: 'h', name: 'Шлем', amount: 5000 }] };
  const entries = {};
  for (let d = 0; d < 10; d++) entries['e' + d] = e(core.addDays(T, -d), 1000); // темп 1000 в день, всего 10 000
  const [helmet] = core.goalsProgress(st(entries, settings), T);
  assert.equal(helmet.forecast.status, 'ok');
  assert.equal(helmet.forecast.lateDays, undefined);
  assert.ok(helmet.forecast.date > T);
  // главная цель при этом прогнозируется как раньше (со сроком)
  assert.equal(core.forecast(st(entries, settings), T).status, 'done');
  const noData = core.goalsProgress(st({}, settings), T)[0].forecast;
  assert.equal(noData.status, 'no-data');
  const ctx = core.buildAiContext(st(entries, settings), T);
  assert.deepEqual(
    ctx.otherGoals.map((g) => [g.name, g.amount, g.saved]),
    [['Шлем', 5000, 0]],
  );
});
