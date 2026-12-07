// Browser smoke test against a running dev server: node wasm/test/e2e/smoke.mjs [url] [outdir]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:5173/';
const out = process.argv[3] ?? '.';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 950 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && logs.push(`${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
await page.addInitScript(() => localStorage.clear());

const t0 = Date.now();
await page.goto(url);
await page.waitForFunction(() => !document.querySelector('.nv-overlay') && document.querySelectorAll('.nv-row span').length > 50, null, { timeout: 60000 });
await page.waitForTimeout(800);
console.log('ready in', Date.now() - t0, 'ms; isolated =', await page.evaluate(() => crossOriginIsolated));
await page.screenshot({ path: `${out}/01-boot.png` });

// click the word "function" on the line `function M.names(opts)`
const pos = await page.evaluate(() => {
  for (const row of document.querySelectorAll('.nv-row')) {
    const txt = [...row.children].map((s) => s.textContent).join('');
    const i = txt.indexOf('function M.names');
    if (i >= 0) {
      const r = row.getBoundingClientRect();
      const cw = parseFloat(getComputedStyle(document.querySelector('.nv-grid')).getPropertyValue('--cell-w'));
      return { x: r.left + (i + 2) * cw, y: r.top + r.height / 2 };
    }
  }
});
await page.mouse.click(pos.x, pos.y);
await page.waitForTimeout(600);
console.log('inspector:', (await page.textContent('.inspector'))?.replace(/\s+/g, ' ').slice(0, 200));
await page.screenshot({ path: `${out}/02-inspect.png` });

// select @keyword.function and set its fg to the palette's NvimLightRed
await page.getByRole('button', { name: /@keyword\.function/ }).first().click();
await page.waitForTimeout(200);
await page.locator('.color-field').first().locator('.color-field-trigger').click();
await page.locator('.palette-cell[title^="NvimLightRed"]').click();
await page.keyboard.press('Escape');
await page.waitForTimeout(800);
const colorOfFunction = await page.evaluate(() => {
  for (const row of document.querySelectorAll('.nv-row'))
    for (const s of row.children) if (s.textContent.trim() === 'function') return getComputedStyle(s).color;
});
console.log('color of `function` after edit:', colorOfFunction, '(NvimLightRed = rgb(255, 192, 185))');
await page.screenshot({ path: `${out}/03-edited.png` });

for (const scene of ['float', 'pmenu']) {
  await page.getByRole('button', { name: scene, exact: true }).click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/04-scene-${scene}.png` });
  await page.getByRole('button', { name: scene, exact: true }).click();
  await page.waitForTimeout(400);
}
console.log(logs.length ? logs.join('\n') : 'no console errors');
await browser.close();
