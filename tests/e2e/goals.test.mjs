import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { AxeBuilder } from '@axe-core/playwright';
import { setup, open, configured, entry, shift, stored } from './helpers.mjs';

let env;
before(async () => (env = await setup()));
after(() => env.close());

const base = (settings = {}) =>
  configured(
    { a: entry(shift(-3), 12000, 'delivery', { ts: 2 }) },
    { goal: 10000, startDate: shift(-30), deadline: shift(60), ...settings },
  );

const withGoals = () =>
  base({
    goals: [
      { id: 'h', name: 'Шлем', amount: 5000 },
      { id: 'k', name: 'Куртка', amount: 8000 },
    ],
  });

const flat = async (page, sel) => (await page.textContent(sel)).replaceAll(' ', ' ');

test('другие цели на главной: очередь, прогресс и подписи', async () => {
  const ctx = await env.context();
  const page = await open(ctx, env.base, { storage: withGoals() });
  assert.equal(await page.isVisible('#goalsWrap'), true);
  assert.equal(await page.locator('#goalsList li').count(), 2);
  const first = await flat(page, '#goalsList li:nth-child(1)');
  assert.match(first, /Шлем/);
  assert.match(first, /2 000 ₽ из 5 000 ₽/);
  assert.equal(await page.getAttribute('#goalsList li:nth-child(1) progress', 'value'), '40');
  assert.match(await flat(page, '#goalsList li:nth-child(2)'), /0 ₽ из 8 000 ₽/);
  assert.match(await flat(page, '#goalsNote'), /Главная цель набрана\. Всего целей на 23 000 ₽\./);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('без дополнительных целей блок скрыт, а данные прежнего формата', async () => {
  const ctx = await env.context();
  const page = await open(ctx, env.base, { storage: base() });
  assert.equal(await page.isVisible('#goalsWrap'), false);
  assert.equal('goals' in (await stored(page)).settings, false);
  await ctx.close();
});

test('настройки: добавить, поменять порядок, удалить; цели переживают перезагрузку и цель/сроки', async () => {
  const ctx = await env.context();
  const page = await open(ctx, env.base, { storage: base() });
  await page.click('[data-nav=settings]');
  assert.match(await page.textContent('#goalList'), /Пока нет/);

  // ошибки
  await page.click('#goalForm button[type=submit]');
  assert.match(await page.textContent('#goalError'), /Напиши название/);
  await page.fill('#goalName', 'Шлем');
  await page.fill('#goalAmount', '0');
  await page.click('#goalForm button[type=submit]');
  assert.match(await page.textContent('#goalError'), /Сумма — от 1/);

  // добавление
  await page.fill('#goalAmount', '5 000');
  await page.click('#goalForm button[type=submit]');
  await page.fill('#goalName', 'Куртка');
  await page.fill('#goalAmount', '8000');
  await page.click('#goalForm button[type=submit]');
  assert.equal(await page.locator('#goalList li').count(), 2);
  await page.fill('#goalName', 'шлем');
  await page.fill('#goalAmount', '100');
  await page.click('#goalForm button[type=submit]');
  assert.match(await page.textContent('#goalError'), /Такая цель уже есть/);

  // порядок
  assert.equal(await page.isDisabled('#goalList li:nth-child(1) button[aria-label^="Поднять"]'), true);
  await page.click('#goalList li:nth-child(1) button[aria-label^="Опустить"]');
  assert.match(await page.textContent('#goalList li:nth-child(1)'), /Куртка/);
  assert.deepEqual(
    (await stored(page)).settings.goals.map((g) => g.name),
    ['Куртка', 'Шлем'],
  );

  // сохранение цели и сроков не стирает дополнительные цели
  await page.fill('#goalInput', '11 000');
  await page.click('#settingsForm button[type=submit]');
  assert.equal((await stored(page)).settings.goals.length, 2);
  assert.equal((await stored(page)).settings.goal, 11000);

  // перезагрузка
  await page.reload();
  await page.click('[data-nav=home]');
  assert.equal(await page.locator('#goalsList li').count(), 2);
  assert.match(await flat(page, '#goalsList li:nth-child(1)'), /Куртка/);

  // удаление
  await page.click('[data-nav=settings]');
  await page.click('#goalList li:nth-child(1) button[aria-label^="Удалить"]');
  assert.equal(await page.locator('#goalList li').count(), 1);
  await page.click('#goalList li:nth-child(1) button[aria-label^="Удалить"]');
  assert.match(await page.textContent('#goalList'), /Пока нет/);
  assert.equal('goals' in (await stored(page)).settings, false);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('резервная копия переносит цели', async () => {
  const ctx = await env.context();
  const page = await open(ctx, env.base, { storage: withGoals() });
  await page.click('[data-nav=settings]');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export')]);
  const text = await (await import('node:fs/promises')).readFile(await download.path(), 'utf8');
  assert.deepEqual(
    JSON.parse(text).settings.goals.map((g) => g.name),
    ['Шлем', 'Куртка'],
  );
  await ctx.close();
});

for (const theme of ['light', 'dark']) {
  test(`axe: другие цели на главной и в настройках, тема ${theme}`, async () => {
    const ctx = await env.context({ colorScheme: theme });
    const page = await open(ctx, env.base, { storage: withGoals() });
    for (const nav of ['home', 'settings']) {
      await page.click(`[data-nav=${nav}]`);
      const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      assert.deepEqual(
        res.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`),
        [],
        nav,
      );
    }
    await ctx.close();
  });
}
