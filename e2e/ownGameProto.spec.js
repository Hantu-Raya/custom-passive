import { expect, test } from '@playwright/test';
import { findEnvironment } from '../scripts/lib/environment.mjs';
import { parseVpkDirectoryEntries } from '../src/lib/gamePak.js';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const env = findEnvironment();
const dirPath = env.pak01;
const entry = parseVpkDirectoryEntries(readFileSync(dirPath)).get('scripts/npc_units.vdata_c');
const archivePath = path.join(path.dirname(dirPath), `pak01_${String(entry.archive).padStart(3, '0')}.vpk`);

test('own-game: npc_units from the player\'s pak01, slice only, rules in the page', async ({ page }) => {
  // Every byte read from a Blob or File, by size: the 84 MB archive must never be read whole.
  await page.addInitScript(() => {
    window.__reads = [];
    const log = (method) => {
      const original = Blob.prototype[method];
      Blob.prototype[method] = function (...args) { window.__reads.push({ method, size: this.size }); return original.apply(this, args); };
    };
    ['arrayBuffer', 'text', 'stream', 'bytes'].forEach((method) => Blob.prototype[method] && log(method));
    const readAs = FileReader.prototype.readAsArrayBuffer;
    FileReader.prototype.readAsArrayBuffer = function (blob) { window.__reads.push({ method: 'FileReader', size: blob.size }); return readAs.call(this, blob); };
  });
  await page.goto('own-game-proto/');
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  await page.getByTestId('proto-dir').setInputFiles(dirPath);
  await expect(page.getByTestId('proto-message')).toHaveText(`Now pick pak01_${String(entry.archive).padStart(3, '0')}.vpk from the same folder.`);
  await page.getByTestId('proto-archive').setInputFiles(archivePath);
  await expect(page.getByTestId('proto-message')).toHaveText('Done.', { timeout: 90000 });
  const result = JSON.parse(await page.getByTestId('proto-result').textContent());
  const reads = await page.evaluate(() => window.__reads);
  const archiveSize = statSync(archivePath).size;
  console.log(test.info().project.name, JSON.stringify({ ...result, unitsMatchingPins: Object.values(result.unitsMatchingPins).every((v) => v === true), largestRead: Math.max(...reads.map((r) => r.size)), archiveSize }));
  expect(result.crcOk).toBe(true);
  expect(result.sameAsTemplate).toBe(true);
  expect(result.slotCount).toBe(484);
  expect(result.slotsMatch).toBe(true);
  expect(Object.values(result.unitsMatchingPins).every((value) => value === true)).toBe(true);
  expect(result.blankedEqualsTemplateBuild).toBe(true);
  expect(reads.some((read) => read.size === archiveSize)).toBe(false);
  expect(Math.max(...reads.filter((read) => read.size > statSync(dirPath).size).map((read) => read.size), 0)).toBe(0);
});
