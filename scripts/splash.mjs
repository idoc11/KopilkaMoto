// Экраны запуска для iPhone (apple-touch-startup-image): фон приложения и иконка по центру.
// Без них установленное приложение при открытии показывает пустой белый экран.
// Запуск: npm run splash — пишет images/splash/*.png и печатает теги <link> для index.html.
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

// Портретные размеры экранов в CSS-пикселях и плотность (от SE до 16 Pro Max).
export const SCREENS = [
  [440, 956, 3],
  [430, 932, 3],
  [428, 926, 3],
  [414, 896, 3],
  [414, 896, 2],
  [414, 736, 3],
  [402, 874, 3],
  [393, 852, 3],
  [390, 844, 3],
  [375, 812, 3],
  [375, 667, 2],
  [320, 568, 2],
];

const BG = '#f1eee8'; // как background_color в manifest.webmanifest
const icon = await readFile('icons/icon.svg', 'utf8');

await mkdir('images/splash', { recursive: true });
const browser = await chromium.launch();
const tags = [];
for (const [w, h, dpr] of SCREENS) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  await page.setContent(`<style>
    html,body{margin:0;height:100%;background:${BG}}
    body{display:grid;place-items:center;font:700 22px system-ui,sans-serif;color:#2b2722}
    svg{width:112px;height:112px;display:block;margin:0 auto 18px}
  </style><div>${icon}<div>KopilkaMoto</div></div>`);
  const file = `images/splash/iphone-${w * dpr}x${h * dpr}.png`;
  await page.screenshot({ path: file });
  await page.close();
  tags.push(
    `<link rel="apple-touch-startup-image" href="./${file}" media="screen and (device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)" />`,
  );
}
await browser.close();
console.log(tags.join('\n'));
