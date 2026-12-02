// Дополнительные цели: блок на главной и редактор в настройках.
import * as core from '../core.js';
import { $, h } from '../dom.js';
import { app, cloneState, commit, today } from './context.js';
import { toast } from './notify.js';
import { renderAll } from './router.js';

function forecastLine(g) {
  if (g.done) return 'Готово';
  const f = g.forecast;
  if (f.status === 'ok') return `Накопишь к ${core.formatDate(f.date)} при нынешнем темпе`;
  return core.forecastText(f);
}

/** Блок «Другие цели» на главной. */
export function renderGoals() {
  const goals = core.goalsProgress(app.state, today());
  $('goalsWrap').hidden = !goals.length;
  if (!goals.length) return;
  const mainLeft = Math.max(0, core.roundMoney(app.state.settings.goal - core.balance(app.state)));
  $('goalsNote').textContent = mainLeft
    ? `Сначала закрывается главная цель — не хватает ${core.formatRub(mainLeft)}. Потом по очереди эти. Всего целей на ${core.formatRub(core.totalGoal(app.state))}.`
    : `Главная цель набрана. Всего целей на ${core.formatRub(core.totalGoal(app.state))}.`;
  $('goalsList').replaceChildren(
    ...goals.map((g) => {
      const labelId = `goal-${g.id}`;
      return h(
        'li',
        { className: g.done ? 'goal-row done' : 'goal-row' },
        h('span', { className: 'goal-name', id: labelId, text: g.name }),
        h('span', {
          className: 'goal-sum',
          text: `${core.formatRub(g.saved)} из ${core.formatRub(g.amount)}`,
        }),
        h('progress', {
          max: '100',
          value: String(Math.round(g.pct)),
          'aria-labelledby': labelId,
        }),
        h('span', { className: 'hint goal-forecast', text: forecastLine(g) }),
      );
    }),
  );
}

function saveGoals(list) {
  const next = cloneState();
  if (list.length) next.settings.goals = list;
  else delete next.settings.goals;
  if (!commit(next)) return false;
  renderAll();
  return true;
}

function move(i, d) {
  const list = [...core.extraGoals(app.state)];
  const j = i + d;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  saveGoals(list);
}

/** Список дополнительных целей в настройках. */
export function renderGoalList() {
  const list = core.extraGoals(app.state);
  $('goalList').replaceChildren(
    ...(list.length
      ? list.map((g, i) =>
          h(
            'li',
            {},
            h('span', { text: `${g.name} — ${core.formatRub(g.amount)}` }),
            h(
              'span',
              { className: 'banner-actions' },
              h('button', {
                className: 'btn small ghost',
                type: 'button',
                text: '↑',
                disabled: i === 0,
                'aria-label': `Поднять цель ${g.name} выше`,
                onClick: () => move(i, -1),
              }),
              h('button', {
                className: 'btn small ghost',
                type: 'button',
                text: '↓',
                disabled: i === list.length - 1,
                'aria-label': `Опустить цель ${g.name} ниже`,
                onClick: () => move(i, 1),
              }),
              h('button', {
                className: 'btn small ghost',
                type: 'button',
                text: 'Удалить',
                'aria-label': `Удалить цель ${g.name}`,
                onClick: () => saveGoals(list.filter((_, j) => j !== i)) && toast(`Цель «${g.name}» удалена`),
              }),
            ),
          ),
        )
      : [h('li', { className: 'empty', text: 'Пока нет. Добавь, например, шлем или экипировку.' })]),
  );
}

export function submitGoal(ev) {
  ev.preventDefault();
  const err = $('goalError');
  err.hidden = true;
  const name = $('goalName').value.trim();
  const amount = core.parseAmount($('goalAmount').value);
  const list = core.extraGoals(app.state);
  let msg = '';
  if (!name) msg = 'Напиши название, например «Шлем».';
  else if (!(amount >= 1 && amount <= core.MAX_AMOUNT)) msg = 'Сумма — от 1 ₽, например 15 000.';
  else if (list.some((g) => g.name.toLowerCase() === name.toLowerCase())) msg = 'Такая цель уже есть.';
  else if (list.length >= core.MAX_EXTRA_GOALS)
    msg = `Можно не больше ${core.MAX_EXTRA_GOALS} дополнительных целей.`;
  if (msg) {
    err.textContent = msg;
    err.hidden = false;
    return;
  }
  const [added] = core.normalizeGoals([{ id: core.newEntryId(), name, amount }]);
  if (!saveGoals([...list, added])) return;
  $('goalForm').reset();
  toast(`Добавлена цель: ${added.name}`);
}
