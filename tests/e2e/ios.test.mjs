import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { devices } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { setup, open, configured, entry, shift } from './helpers.mjs';

let env;
before(async () => (env = await setup()));
after(() => env.close());

/** Профиль iPhone без выбора движка: тесты идут в Chromium с UA и экраном iPhone. */
const withoutEngine = (d) =>
  Object.fromEntries(Object.entries(d).filter(([k]) => k !== 'defaultBrowserType'));
const iphone = withoutEngine(devices['iPhone 13']);
const data = () => configured({ a: entry(shift(-1), 3000) }, { goal: 100000 });
const asStandalone = (ctx) =>
  ctx.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));

test('iPhone в Safari: подсказка об установке, «Понятно» скрывает её навсегда', async () => {
  const ctx = await env.context(iphone);
  const page = await open(ctx, env.base, { storage: data() });
  assert.equal(await page.isVisible('#iosBanner'), true);
  assert.match(await page.textContent('#iosBanner'), /«Поделиться».*«На экран Домой»/s);
  await page.click('#iosBannerClose');
  assert.equal(await page.isVisible('#iosBanner'), false);
  await page.reload();
  assert.equal(await page.isVisible('#iosBanner'), false);
  await page.click('[data-nav=settings]');
  assert.match(await page.textContent('#installHint'), /Safari → «Поделиться» → «На экран Домой»/);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('установленное на iPhone приложение подсказку не показывает', async () => {
  const ctx = await env.context(iphone);
  await asStandalone(ctx);
  const page = await open(ctx, env.base, { storage: data() });
  assert.equal(await page.isVisible('#iosBanner'), false);
  await page.click('[data-nav=settings]');
  assert.equal(await page.textContent('#installHint'), 'Приложение установлено.');
  await ctx.close();
});

test('iPad (выдаёт себя за Mac с сенсорным экраном) — подсказка есть; компьютер и Android — нет', async () => {
  const ipad = await env.context();
  await ipad.addInitScript(() => {
    Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });
    Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 });
  });
  let page = await open(ipad, env.base, { storage: data() });
  assert.equal(await page.isVisible('#iosBanner'), true);
  await ipad.close();

  for (const opts of [{}, withoutEngine(devices['Pixel 7'])]) {
    const ctx = await env.context(opts);
    page = await open(ctx, env.base, { storage: data() });
    assert.equal(await page.isVisible('#iosBanner'), false);
    await ctx.close();
  }
});

test('экраны запуска: есть для разных iPhone, iPhone 13 получает свой размер', async () => {
  const ctx = await env.context(iphone);
  const page = await open(ctx, env.base, { storage: data() });
  const links = await page.$$eval('link[rel="apple-touch-startup-image"]', (els) =>
    els.map((l) => ({ href: l.getAttribute('href'), match: matchMedia(l.media).matches })),
  );
  assert.ok(links.length >= 10);
  assert.deepEqual(
    links.filter((l) => l.match).map((l) => l.href),
    ['./images/splash/iphone-1170x2532.png'],
  );
  const res = await page.request.get(new URL('images/splash/iphone-1170x2532.png', env.base).href);
  assert.equal(res.status(), 200);
  await ctx.close();
});

for (const theme of ['light', 'dark']) {
  test(`axe: подсказка об установке на iPhone, тема ${theme}`, async () => {
    const ctx = await env.context({ ...iphone, colorScheme: theme });
    const page = await open(ctx, env.base, { storage: data() });
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    assert.deepEqual(
      res.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`),
      [],
    );
    await ctx.close();
  });
}
