// node scripts/bench/shots.mjs <base url> <out dir>: full-page screenshots of both pages with fonts loaded and
// the card hover state, for before/after pixel comparison (compare-shots.py).
import { mkdirSync } from 'node:fs';
import { launch, newPage } from './harness.mjs';

const [base, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await launch();
for (const [name, url] of [['shop', base], ['removal', `${base}removal/`]]) {
  const { page, context } = await newPage(browser);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url);
  await page.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true, animations: 'disabled' });
  if (name === 'shop') {
    const card = page.locator('[data-testid^="item-"], .item-card, button.card').first();
    if (await card.count()) {
      await card.hover();
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${out}/${name}-hover.png`, animations: 'disabled' });
    }
  }
  await context.close();
}
await browser.close();
