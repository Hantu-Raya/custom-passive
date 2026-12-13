import { expect, test } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PRESET_TEMPLATE_IDS, REQUIRED_GAMEBANANA_TEMPLATE, getPresetTemplate } from '../src/lib/presetTemplates.js';
import { OWN_FILES_HINT, OWN_MISMATCH_REASON } from '../src/lib/gameStatus.js';
import { BUILD_INFO_PATH } from '../src/lib/downloadInfo.js';
import { extractArchiveMember } from '../src/lib/archiveExtractor.js';
import { readVpk } from '../src/lib/vpkReader.js';
import { findEnvironment } from '../scripts/lib/environment.mjs';
import { parseVpkDirectoryEntries } from '../src/lib/gamePak.js';
import { gameStatus, mockGameStatus } from './helpers/gameStatus.js';
import { RENAMED_KEY, asFile, ownGamePak } from './helpers/ownGamePak.js';

const NPC_UNITS = 'scripts/npc_units.vdata_c';
const UNIT_CARDS = ['trooper-effects', 'guardian-effects', 'walker-effects', 'shrine-effects', 'patron-effects', 'jungle-effects', 'mid-boss-effects'];
// The game changed npc_units only: the seven unit cards are stale until the site updates, or until the player
// brings their own file.
const NPC_UNITS_STALE = gameStatus({
  state: 'stale',
  staleCards: UNIT_CARDS,
  changes: [{ path: NPC_UNITS, change: 'modified', was: { crc: '0000000001', size: 1 }, now: { crc: '0000000002', size: 1 }, cards: UNIT_CARDS }]
});

async function openRemoval(page, status = NPC_UNITS_STALE) {
  await mockGameStatus(page, { status });
  await page.addInitScript((sha256) => {
    localStorage.setItem('custom-passive:template-verification:v1', JSON.stringify({ sha256, expiresAt: Date.now() + 3600000 }));
  }, REQUIRED_GAMEBANANA_TEMPLATE.sha256);
  await page.goto('removal/');
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
}

async function pickOwnFiles(page, pak, archiveName = 'pak01_000.vpk') {
  await page.getByTestId('own-game-dir').setInputFiles(asFile('pak01_dir.vpk', pak.directory));
  await expect(page.getByTestId('own-game-step')).toContainText(`Now pick ${archiveName} from the same folder.`);
  await page.getByTestId('own-game-archive').setInputFiles(asFile(archiveName, pak.archive));
}

test('own game files lift the npc_units block and the download is built from them', async ({ page }) => {
  await openRemoval(page);
  await expect(page.getByTestId('removal-off-trooper-effects')).toHaveText(OWN_FILES_HINT);
  await pickOwnFiles(page, ownGamePak());
  await expect(page.getByTestId('own-game-state')).toHaveText("Unit removals are built from your game's unit data (pak01_000.vpk).");
  await expect(page.getByTestId('own-game-mismatch')).toHaveCount(0);
  for (const id of UNIT_CARDS) await expect(page.getByTestId(`removal-off-${id}`)).toHaveCount(0);

  await page.getByTestId('removal-edit-trooper-effects').click();
  await expect(page.getByTestId('removal-edit-trooper-effects')).toHaveAttribute('aria-pressed', 'true');
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('removal-build').click();
  const download = await downloadPromise;
  const preset = getPresetTemplate(PRESET_TEMPLATE_IDS.PASSIVE_ONLY);
  expect(download.suggestedFilename()).toBe(preset.archiveOutputFileName);
  const vpk = await extractArchiveMember(readFileSync(await download.path()), 'own.7z', preset.outputFileName);
  const files = new Map(readVpk(vpk).map((file) => [file.path, file.bytes]));
  expect(files.has(NPC_UNITS)).toBe(true);
  expect(new TextDecoder().decode(files.get(BUILD_INFO_PATH))).toContain(`Built from your own game files: ${NPC_UNITS}`);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('custom-passive:last-download:v1')));
  expect(saved.ownFiles).toEqual([NPC_UNITS]);

  await page.getByTestId('own-game-clear').click();
  await expect(page.getByTestId('removal-off-trooper-effects')).toHaveText(OWN_FILES_HINT);
});

test('a file whose units changed in an unknown way turns only those cards off', async ({ page }) => {
  await openRemoval(page, gameStatus());
  await pickOwnFiles(page, ownGamePak(RENAMED_KEY()));
  await expect(page.getByTestId('own-game-mismatch')).toContainText('Your game changed Trooper effects, Guardian effects, Jungle creature effects, Mid-Boss effects');
  for (const id of ['trooper-effects', 'guardian-effects', 'jungle-effects', 'mid-boss-effects']) {
    await expect(page.getByTestId(`removal-off-${id}`)).toHaveText(OWN_MISMATCH_REASON);
  }
  for (const id of ['walker-effects', 'shrine-effects', 'patron-effects']) await expect(page.getByTestId(`removal-off-${id}`)).toHaveCount(0);
});

test('the wrong second file, or one from another install, is refused with the right name', async ({ page }) => {
  await openRemoval(page);
  const pak = ownGamePak();
  await page.getByTestId('own-game-dir').setInputFiles(asFile('pak01_dir.vpk', pak.directory));
  await page.getByTestId('own-game-archive').setInputFiles(asFile('pak01_001.vpk', pak.archive));
  await expect(page.getByTestId('own-game-error')).toHaveText('That is pak01_001.vpk. Pick pak01_000.vpk from the same folder as pak01_dir.vpk.');
  const broken = new Uint8Array(pak.archive);
  broken[100] ^= 0xff;
  await page.getByTestId('own-game-archive').setInputFiles(asFile('pak01_000.vpk', broken));
  await expect(page.getByTestId('own-game-error')).toContainText('pak01_000.vpk does not match pak01_dir.vpk');
  await expect(page.getByTestId('removal-off-trooper-effects')).toHaveText(OWN_FILES_HINT);
});

// The real install, when this machine has one: only the slice of the 88 MB archive is read.
const env = findEnvironment();
test('the real install: npc_units from the player\'s pak01, reading only its slice', async ({ page }) => {
  test.skip(!existsSync(env.pak01), 'No Deadlock install on this machine');
  const entry = parseVpkDirectoryEntries(readFileSync(env.pak01)).get(NPC_UNITS);
  const archiveName = `pak01_${String(entry.archive).padStart(3, '0')}.vpk`;
  const archivePath = path.join(path.dirname(env.pak01), archiveName);
  await page.addInitScript(() => {
    window.__largestRead = 0;
    const original = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = function () { window.__largestRead = Math.max(window.__largestRead, this.size); return original.call(this); };
  });
  await openRemoval(page);
  await page.getByTestId('own-game-dir').setInputFiles(env.pak01);
  await expect(page.getByTestId('own-game-step')).toContainText(`Now pick ${archiveName} from the same folder.`);
  await page.getByTestId('own-game-archive').setInputFiles(archivePath);
  await expect(page.getByTestId('own-game-state')).toContainText(archiveName, { timeout: 30000 });
  expect(await page.evaluate(() => window.__largestRead)).toBeLessThan(20 * 1024 * 1024);
});
