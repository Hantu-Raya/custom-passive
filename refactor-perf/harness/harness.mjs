// Browser harness for the perf work: drives a built site (astro preview) the way a user does.
// Used by golden.mjs (byte equality of extracted VPKs) and bench.mjs (weight, requests, Build & Download times).
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { chromium } from '@playwright/test';
import { REQUIRED_GAMEBANANA_TEMPLATE_SOURCE } from '../../src/data/gamebananaSources.generated.js';
import { extractArchiveVpks } from '../../src/lib/archiveExtractor.js';

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const COMPRESSIBLE = /\.(js|css|html|json|svg|wasm|ttf|otf|template|woff2?)(\?|$)/;
const NOT_RECOMPRESSED = /\.woff2(\?|$)/;

export async function launch() {
  return chromium.launch();
}

export async function newPage(browser, { seedVerification = true } = {}) {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1600, height: 900 } });
  const page = await context.newPage();
  await page.route('https://api.deadlock-api.com/**', (route) => route.abort());
  await page.route('https://**/*', (route) => (route.request().url().includes('deadlock-api') ? route.abort() : route.continue()));
  if (seedVerification) {
    await page.addInitScript((sha) => {
      if (!localStorage.getItem('custom-passive:template-verification:v1')) {
        localStorage.setItem('custom-passive:template-verification:v1', JSON.stringify({ sha256: sha, expiresAt: Date.now() + 3600000 * 24 }));
      }
    }, REQUIRED_GAMEBANANA_TEMPLATE_SOURCE.sha256);
  }
  // Every same-origin response: url, raw body size, gzip estimate.
  const log = [];
  page.on('response', async (response) => {
    const url = response.url();
    if (!url.startsWith('http://127.0.0.1')) return;
    const entry = { url, status: response.status(), raw: 0, gz: 0, at: Date.now() };
    log.push(entry);
    try {
      const body = await response.body();
      entry.raw = body.length;
      entry.gz = COMPRESSIBLE.test(url) && !NOT_RECOMPRESSED.test(url) ? Math.min(body.length, gzipSync(body, { level: 6 }).length) : body.length;
    } catch { entry.failed = true; }
  });
  return { context, page, log };
}

export function summarize(log) {
  const ok = log.filter((entry) => entry.status >= 200 && entry.status < 400);
  return { requests: ok.length, raw: ok.reduce((sum, entry) => sum + entry.raw, 0), gz: ok.reduce((sum, entry) => sum + entry.gz, 0) };
}

export async function downloadVpk(page, trigger) {
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), trigger()]);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const archive = new Uint8Array(Buffer.concat(chunks));
  return { fileName: download.suggestedFilename(), archive };
}

export async function vpkHashes(archive, name) {
  const vpks = await extractArchiveVpks(archive, name);
  return vpks.map((vpk) => ({ name: vpk.name, size: vpk.bytes.length, sha256: sha256(vpk.bytes) }));
}

async function pressAllRemovalCards(page) {
  const cards = page.locator('[data-testid^="removal-edit-"]');
  const count = await cards.count();
  for (let index = 0; index < count; index += 1) {
    const card = cards.nth(index);
    if ((await card.getAttribute('aria-pressed')) !== 'true') await card.click();
  }
}

// Each scenario: open a fresh page, build once or `times` times, return timing and the downloaded archives.
export const SCENARIOS = {
  // Shop, default passive-only picks, "No" at the removal prompt.
  async shopDefault(browser, base, times = 1) {
    const { page, log, context } = await newPage(browser);
    await page.goto(base);
    await page.getByTestId('build-download').waitFor();
    await page.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
    // A user moves the pointer before clicking: let the first input's fetches (hover art) finish before timing the build.
    await page.mouse.move(5, 5);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    const builds = [];
    for (let run = 0; run < times; run += 1) {
      await page.getByTestId('build-download').click();
      const before = log.length;
      const started = Date.now();
      const { fileName, archive } = await downloadVpk(page, () => page.getByTestId('build-prompt-no').click());
      builds.push({ ms: Date.now() - started, bytes: archive.length, fileName, archive, net: summarize(log.slice(before)) , requests: log.slice(before).map((entry) => entry.url.split('/custom-passive/')[1] || entry.url), entries: log.slice(before).map((entry) => [entry.url.split('/custom-passive/')[1] || entry.url, entry.raw, entry.gz]) });
    }
    await context.close();
    return builds;
  },
  // Shop default picks, "Yes" at the prompt: the Shop hands off to Removal with every removal picked.
  async shopPlusAllRemovals(browser, base) {
    const { page, context } = await newPage(browser);
    await page.goto(base);
    await page.getByTestId('build-download').waitFor();
    await page.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
    await page.getByTestId('build-download').click();
    await page.getByTestId('build-prompt-yes').click();
    await page.waitForURL('**/removal/');
    await page.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
    await page.getByTestId('removal-build').waitFor();
    await pressAllRemovalCards(page);
    const started = Date.now();
    const { fileName, archive } = await downloadVpk(page, () => page.getByTestId('removal-build').click());
    await context.close();
    return [{ ms: Date.now() - started, bytes: archive.length, fileName, archive }];
  },
  // Visit the Shop (it saves its picks), then Removal builds the Shop's filter itself plus every removal.
  async removalAutoWithShopPicks(browser, base, times = 1) {
    const { page, log, context } = await newPage(browser);
    await page.goto(base);
    await page.getByTestId('build-download').waitFor();
    await page.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
    await page.goto(`${base}removal/`);
    await page.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
    await page.getByTestId('removal-build').waitFor();
    await pressAllRemovalCards(page);
    await page.waitForLoadState('networkidle');
    const builds = [];
    for (let run = 0; run < times; run += 1) {
      await page.waitForFunction(() => !document.querySelector('[data-testid="removal-build"]').disabled);
      const before = log.length;
      const started = Date.now();
      const { fileName, archive } = await downloadVpk(page, () => page.getByTestId('removal-build').click());
      builds.push({ ms: Date.now() - started, bytes: archive.length, fileName, archive, net: summarize(log.slice(before)) });
    }
    await context.close();
    return builds;
  },
  // Fresh browser, no Shop picks: "Removals only" with every card.
  async removalOnlyAllCards(browser, base, times = 1) {
    const { page, log, context } = await newPage(browser);
    await page.goto(`${base}removal/`);
    await page.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
    await page.getByTestId('removal-auto-removals-only').click();
    await pressAllRemovalCards(page);
    await page.waitForLoadState('networkidle');
    const builds = [];
    for (let run = 0; run < times; run += 1) {
      await page.waitForFunction(() => !document.querySelector('[data-testid="removal-build"]').disabled);
      const before = log.length;
      const started = Date.now();
      const { fileName, archive } = await downloadVpk(page, () => page.getByTestId('removal-build').click());
      builds.push({ ms: Date.now() - started, bytes: archive.length, fileName, archive, net: summarize(log.slice(before)) });
    }
    await context.close();
    return builds;
  }
};

export async function pageWeight(browser, url, settleMs = 4000) {
  const { page, log, context } = await newPage(browser);
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(settleMs);
  const summary = summarize(log);
  // The same page after the first pointer input: what a visitor has downloaded by the time they click anything.
  await page.mouse.move(5, 5);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);
  const afterInput = summarize(log);
  const byKind = {};
  for (const entry of log.filter((e) => e.status < 400)) {
    const kind = (entry.url.match(/\.(\w+)(\?|$)/) || [, 'html'])[1];
    byKind[kind] = byKind[kind] || { n: 0, raw: 0, gz: 0 };
    byKind[kind].n += 1; byKind[kind].raw += entry.raw; byKind[kind].gz += entry.gz;
  }
  const urls = log.filter((e) => e.status < 400).map((e) => e.url.split('/custom-passive/')[1] ?? e.url);
  await context.close();
  return { ...summary, afterInput, byKind, urls };
}
