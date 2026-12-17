import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { zstdDecompressSync } from 'node:zlib';
import { NPC_REMOVAL } from '../src/data/npcRemoval.generated.js';
import { abilitiesEditsFor, patchAbilitiesVdata, releasedHeroes, REMOVAL_EDITS } from '../src/lib/removalEdits.js';
import { extractArchiveMember } from '../src/lib/archiveExtractor.js';
import { writeSevenZipArchive } from '../src/lib/archiveWriter.js';
import { buildCompressedCustomPassivePackage, OUTPUT_VDATA_PATH } from '../src/lib/packageBuilder.js';
import { PRESET_TEMPLATE_IDS, REQUIRED_GAMEBANANA_TEMPLATE, getPresetTemplate } from '../src/lib/presetTemplates.js';
import { DEADLOCK_ITEMS } from '../src/data/deadlockItems.generated.js';
import { readPassiveFlagSelectedItemIds } from '../src/lib/source2PassiveFlags.js';
import { uncompressSource2Resource } from '../src/lib/source2BinaryKv3.js';
import { walkBinaryKv3Strings } from '../src/lib/source2Kv3Walker.js';
import { readVpk } from '../src/lib/vpkReader.js';
import { writeVpk } from '../src/lib/vpkWriter.js';
import { WEB_VERSION } from '../src/lib/webVersion.js';
import { STALE_REASON, UNCHECKED_NOTICE, UNVERIFIED_REASON } from '../src/lib/gameStatus.js';
import { LAST_DOWNLOAD_KEY, SITE_GAME_BUILD, withGameBuild } from '../src/lib/downloadInfo.js';
import { gameStatus, mockGameStatus } from './helpers/gameStatus.js';
import { withoutBuildInfo } from './helpers/downloadInfo.js';

const ABILITIES_TEMPLATE = new URL('../test/fixtures/templates/custom_passive/scripts/abilities.vdata_c.template', import.meta.url);
const MEMBER = 'pak04_dir.vpk';
// Out of season (docs/game-update.md, Seasonal cards) the snow card is not on the page.
const SNOW_IN_SEASON = REMOVAL_EDITS.some((edit) => edit.id === 'snow');
// Batch-dated names come from the generated metadata, never literals (SYNC-9): the Shop's passive-only download, and
// Removal's removals-only download.
const SHOP_ARCHIVE = getPresetTemplate(PRESET_TEMPLATE_IDS.PASSIVE_ONLY).archiveOutputFileName;
const REMOVALS_ONLY_ARCHIVE = withGameBuild(`removal_trooper_effects_${WEB_VERSION.batch}.7z`);

test.beforeEach(async ({ page }) => {
  await mockGameStatus(page);
});

async function seedVerification(target) {
  // Verification is cached for 12 hours after the template upload; start from that state.
  await target.addInitScript((sha256) => {
    if (!localStorage.getItem('custom-passive:template-verification:v1')) {
      localStorage.setItem('custom-passive:template-verification:v1', JSON.stringify({ sha256, expiresAt: Date.now() + 3600000 }));
    }
  }, REQUIRED_GAMEBANANA_TEMPLATE.sha256);
}

async function openRemoval(page, { verified = true } = {}) {
  if (verified) await seedVerification(page);
  await page.goto('removal/');
  // client:load hydrates after load; file inputs set before that are lost.
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
}

async function userBuildArchive() {
  const built = await buildCompressedCustomPassivePackage({
    templateBytes: new Uint8Array(await readFile(ABILITIES_TEMPLATE)),
    selectedItemIds: ['upgrade_headshot_booster', 'upgrade_spirit_bubble']
  });
  const archive = await writeSevenZipArchive({ archiveFileName: SHOP_ARCHIVE, memberFileName: MEMBER, memberBytes: writeVpk(built.files) });
  return { archive, abilitiesBytes: built.vdataBytes };
}

test('removal adds a tracer-free npc_units.vdata_c to an existing Custom Passive build', async ({ page }) => {
  const { archive, abilitiesBytes } = await userBuildArchive();
  await openRemoval(page);
  const card = page.getByTestId('removal-edit-trooper-effects');
  await expect(card).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('removal-slots').locator('li')).toHaveCount(0);
  await expect(page.getByTestId('removal-build')).toBeDisabled();

  await page.getByTestId('removal-file').setInputFiles({ name: SHOP_ARCHIVE, mimeType: 'application/x-7z-compressed', buffer: Buffer.from(archive) });
  await expect(page.getByTestId('removal-status')).toHaveText(`Loaded ${MEMBER} (1 file).`);
  await expect(page.getByTestId('removal-build')).toBeDisabled();
  await expect(page.locator('.rmWhy')).toHaveText('Pick at least one removal.');

  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('removal-slots').locator('li')).toHaveCount(3);
  await expect(page.getByTestId('removal-slots')).toContainText('Trooper shots leave no bullet trail');
  await expect(page.getByTestId('removal-slots')).not.toContainText('vdata');

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('removal-build').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(SHOP_ARCHIVE);
  await expect(page.getByTestId('removal-status')).toContainText(`adds ${NPC_REMOVAL.vpkPath}`);

  const archiveBytes = await readFile(await download.path());
  const vpk = await extractArchiveMember(archiveBytes, 'download.7z', MEMBER);
  const files = withoutBuildInfo(readVpk(vpk));
  const readme = new TextDecoder().decode(await extractArchiveMember(archiveBytes, 'download.7z', 'README.txt'));
  expect(readme).toContain(`${MEMBER}: Custom Passive for Deadlock game version ${SITE_GAME_BUILD}.`);
  expect([...files.keys()].sort()).toEqual([OUTPUT_VDATA_PATH, NPC_REMOVAL.vpkPath].sort());
  expect(Buffer.from(files.get(OUTPUT_VDATA_PATH)).equals(Buffer.from(abilitiesBytes))).toBe(true);

  const npcUnits = uncompressSource2Resource(files.get(NPC_REMOVAL.vpkPath), { decompressZstd: zstdDecompressSync });
  const tracers = [];
  walkBinaryKv3Strings(npcUnits, (node) => {
    if (node.path[1] === 'm_mapWeaponInfos' && node.path[3] === 'm_szBulletTravelTracerParticle') tracers.push([node.path[0], node.value]);
  });
  const trooperTracers = tracers.filter(([record]) => record.startsWith('trooper_'));
  expect(trooperTracers).toHaveLength(NPC_REMOVAL.units.troopers.tracers.length);
  expect(trooperTracers.every(([, value]) => value === '')).toBe(true);
  expect(tracers.find(([record]) => record === 'weapon_base')?.[1]).toBe('particles/weapon_fx/default_tracer.vpcf');
});

test('removal returns an uploaded .vpk as a .vpk with the same name', async ({ page }) => {
  const built = await buildCompressedCustomPassivePackage({
    templateBytes: new Uint8Array(await readFile(ABILITIES_TEMPLATE)),
    selectedItemIds: ['upgrade_headshot_booster']
  });
  await openRemoval(page);
  await page.getByTestId('removal-edit-trooper-effects').click();
  // The pick is remembered across visits.
  await openRemoval(page);
  await expect(page.getByTestId('removal-edit-trooper-effects')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('removal-file').setInputFiles({ name: MEMBER, mimeType: 'application/octet-stream', buffer: Buffer.from(writeVpk(built.files)) });
  await expect(page.getByTestId('removal-status')).toHaveText(`Loaded ${MEMBER} (1 file).`);

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('removal-build').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(MEMBER);
  const paths = withoutBuildInfo(readVpk(await readFile(await download.path())), { list: true }).map((file) => file.path).sort();
  expect(paths).toEqual([OUTPUT_VDATA_PATH, NPC_REMOVAL.vpkPath].sort());
});

async function startVerified(context) {
  await seedVerification(context);
}

test('a direct visit to Removal without a verified template shows the Template required gate', async ({ page }) => {
  await openRemoval(page, { verified: false });
  const gate = page.getByTestId('template-gate');
  await expect(gate).toBeVisible();
  await expect(gate).toContainText('Template required');
  await expect(gate).toContainText(REQUIRED_GAMEBANANA_TEMPLATE.fileName);
  await expect(page.getByTestId('template-gate-link')).toHaveAttribute('href', REQUIRED_GAMEBANANA_TEMPLATE.downloadPageUrl);
  // Removal's automatic build takes the preset saved on the Shop, so the Shop's preset rows would do nothing here.
  await expect(page.getByTestId('template-gate-preset')).toHaveCount(0);
  await expect(gate).not.toContainText('Preset selected');

  // A wrong archive is rejected and the gate stays.
  const wrong = await writeSevenZipArchive({ archiveFileName: 'wrong.7z', memberFileName: 'pak02_dir.vpk', memberBytes: writeVpk([{ path: 'scripts/heroes.vdata_c', bytes: new Uint8Array([1]) }]) });
  await page.getByTestId('template-gate-file').setInputFiles({ name: 'wrong.7z', mimeType: 'application/x-7z-compressed', buffer: Buffer.from(wrong) });
  await expect(page.getByTestId('template-gate-status')).toContainText(`SHA-256 of wrong.7z does not match ${REQUIRED_GAMEBANANA_TEMPLATE.fileName}.`);
  await expect(gate).toBeVisible();
});

async function downloadVpk(page, archiveName, member) {
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('removal-build').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(archiveName);
  const vpk = await extractArchiveMember(await readFile(await download.path()), 'auto.7z', member);
  return withoutBuildInfo(readVpk(vpk));
}

// Every string of a compiled (zstd) vdata file, as "path=value" in file order.
function vdataStrings(bytes) {
  const out = [];
  walkBinaryKv3Strings(uncompressSource2Resource(bytes, { decompressZstd: zstdDecompressSync }), (node) => out.push(`${node.path.join('/')}=${node.value}`));
  return out;
}

const EMPTY_PARTICLE = readFile(new URL(`../public/${NPC_REMOVAL.emptyParticleTemplatePath}`, import.meta.url));
// The particle overrides of the cards on the page (a dormant seasonal card's are not built).
const OVERRIDE_PATHS = [...new Set(REMOVAL_EDITS.flatMap((edit) => edit.overrides))];
const CLIPS = Object.values(NPC_REMOVAL.clipOverrides).flatMap((unit) => Object.values(unit).flat());
const GUNS = Object.values(NPC_REMOVAL.abilities).flatMap((unit) => Object.values(unit).flat());
const FILES = Object.values(NPC_REMOVAL.fileOverrides).flatMap((unit) => Object.values(unit).flat());

function selectedPassiveIds(abilitiesBytes) {
  const uncompressed = uncompressSource2Resource(abilitiesBytes, { decompressZstd: zstdDecompressSync });
  return [...readPassiveFlagSelectedItemIds(uncompressed, DEADLOCK_ITEMS.map((item) => item.id))].sort();
}

function trooperEffectsEmpty(npcUnitsBytes) {
  const npcUnits = uncompressSource2Resource(npcUnitsBytes, { decompressZstd: zstdDecompressSync });
  const left = [];
  walkBinaryKv3Strings(npcUnits, (node) => {
    const key = node.path.at(-1);
    if (node.path[0].startsWith('trooper_') && ['m_szBulletTravelTracerParticle', 'm_szMuzzleFlashEffectName', 'm_MeleeSwingParticle'].includes(key) && node.value !== '') left.push(node.path.join('/'));
  });
  return left.length === 0;
}

test('with no Shop build, Removal builds from the Shop picks', async ({ page }) => {
  const picks = ['upgrade_headshot_booster', 'upgrade_spirit_bubble'];
  await page.addInitScript((ids) => localStorage.setItem('custom-passive:selected-items:v2', JSON.stringify(ids)), picks);
  await openRemoval(page);
  const source = page.getByTestId('removal-source');
  await expect(source).toHaveAttribute('data-origin', 'auto');
  await expect(source).toContainText('Built from your Shop picks');
  await expect(source).toContainText('Passive Only · 2 items');
  await expect(page.getByTestId('removal-auto-warning')).toHaveCount(0);

  await page.getByTestId('removal-edit-trooper-effects').click();
  const passiveOnly = getPresetTemplate(PRESET_TEMPLATE_IDS.PASSIVE_ONLY);
  const files = await downloadVpk(page, passiveOnly.archiveOutputFileName, passiveOnly.outputFileName);
  expect([...files.keys()].sort()).toEqual([OUTPUT_VDATA_PATH, NPC_REMOVAL.vpkPath].sort());
  expect(selectedPassiveIds(files.get(OUTPUT_VDATA_PATH))).toEqual([...picks].sort());
  expect(trooperEffectsEmpty(files.get(NPC_REMOVAL.vpkPath))).toBe(true);
});

test('the preset picked on the Shop carries to the automatic build, behavior included', async ({ page, browser, baseURL }) => {
  await seedVerification(page);
  await page.goto('./');
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  // The Shop restores its saved preset in a mount effect; a pick made before that runs gets overwritten.
  // Its first save of the picks comes after that effect.
  await expect.poll(() => page.evaluate(() => localStorage.getItem('custom-passive:selected-items:v2'))).not.toBeNull();
  await page.getByTestId('preset-template-select').selectOption(PRESET_TEMPLATE_IDS.PASSIVE_AND_ACTIVE);
  const yesBehavior = getPresetTemplate(PRESET_TEMPLATE_IDS.PASSIVE_AND_ACTIVE);
  // The Shop saves its picks in an effect after the render; let it land before reloading.
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('custom-passive:selected-items:v2')).length)).toBe(yesBehavior.presetItemIds.length);
  // The Shop reopens on it too.
  await page.reload();
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  await expect(page.getByTestId('preset-template-select')).toHaveValue(yesBehavior.id);

  await page.goto('removal/');
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  const source = page.getByTestId('removal-source');
  await expect(source).toHaveAttribute('data-origin', 'auto');
  await expect(source).toContainText(yesBehavior.archiveOutputFileName);
  await expect(source).toContainText(`${yesBehavior.label} · ${yesBehavior.presetItemIds.length} items`);

  await page.getByTestId('removal-edit-trooper-effects').click();
  const files = await downloadVpk(page, yesBehavior.archiveOutputFileName, yesBehavior.outputFileName);
  // What the Shop itself downloads for the same storage, in another context: a Shop build here would become
  // Removal's starting build.
  const shopContext = await browser.newContext({ baseURL, acceptDownloads: true });
  const storage = await page.evaluate(() => ({ ...localStorage }));
  await shopContext.addInitScript((entries) => { for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value); }, storage);
  const shopPage = await shopContext.newPage();
  await shopPage.goto('./');
  await expect(shopPage.locator('astro-island[ssr]')).toHaveCount(0);
  await expect(shopPage.getByTestId('preset-template-select')).toHaveValue(yesBehavior.id);
  await shopPage.getByTestId('build-download').click();
  const shopDownload = shopPage.waitForEvent('download');
  await shopPage.getByTestId('build-prompt-no').click();
  const shopVpk = await extractArchiveMember(await readFile(await (await shopDownload).path()), 'shop.7z', yesBehavior.outputFileName);
  const shopAbilities = readVpk(shopVpk).find((file) => file.path === OUTPUT_VDATA_PATH).bytes;
  await shopContext.close();
  // Byte for byte the Shop's yes-behavior build, not Passive Only's.
  expect(Buffer.from(files.get(OUTPUT_VDATA_PATH)).equals(Buffer.from(shopAbilities))).toBe(true);
  expect(selectedPassiveIds(files.get(OUTPUT_VDATA_PATH))).toEqual([...yesBehavior.presetItemIds].sort());
  expect(trooperEffectsEmpty(files.get(NPC_REMOVAL.vpkPath))).toBe(true);
});

test('with no Shop picks, Removal warns and can leave the passive filter out', async ({ page }) => {
  await openRemoval(page);
  const passiveOnly = getPresetTemplate(PRESET_TEMPLATE_IDS.PASSIVE_ONLY);
  const warning = page.getByTestId('removal-auto-warning');
  await expect(warning).toContainText(`You haven't picked items in the Shop. This build includes the Passive Only filter (${passiveOnly.presetItemIds.length} items).`);
  await expect(page.getByTestId('removal-auto-filter')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('removal-edit-trooper-effects').click();

  const withFilter = await downloadVpk(page, passiveOnly.archiveOutputFileName, passiveOnly.outputFileName);
  expect(selectedPassiveIds(withFilter.get(OUTPUT_VDATA_PATH))).toEqual([...passiveOnly.presetItemIds].sort());

  await page.getByTestId('removal-auto-removals-only').click();
  await expect(page.getByTestId('removal-auto-removals-only')).toHaveAttribute('aria-checked', 'true');
  await expect(warning).toContainText('This download has no passive filter.');
  await expect(page.getByTestId('removal-source')).toContainText(REMOVALS_ONLY_ARCHIVE);
  const removalsOnly = await downloadVpk(page, REMOVALS_ONLY_ARCHIVE, 'pak06_dir.vpk');
  expect([...removalsOnly.keys()]).toEqual([NPC_REMOVAL.vpkPath]);
  expect(trooperEffectsEmpty(removalsOnly.get(NPC_REMOVAL.vpkPath))).toBe(true);

  // The Walker's head fire and death clips come along; its gun lives in abilities.vdata_c, which a removals-only download can't carry.
  await page.getByTestId('removal-edit-walker-effects').click();
  const withWalker = await downloadVpk(page, REMOVALS_ONLY_ARCHIVE, 'pak06_dir.vpk');
  const walkerOverrides = Object.values(NPC_REMOVAL.particleOverrides.walkers).flat();
  const walkerClips = NPC_REMOVAL.clipOverrides.walkers.body.map((clip) => clip.path);
  expect([...withWalker.keys()].sort()).toEqual([NPC_REMOVAL.vpkPath, ...walkerOverrides, ...walkerClips].sort());
  await expect(page.getByTestId('removal-status')).toContainText("The Walker's gun effects need the passive filter, so this download leaves them out.");
  await expect(page.getByTestId('removal-status')).toContainText('scripts/npc_units.vdata_c, 2 effect files and 2 animation files only');

  // The hero card alone: Removals only carries its reload effects, and its gun, melee and zipline edits need the filter.
  await page.getByTestId('removal-edit-trooper-effects').click();
  await page.getByTestId('removal-edit-walker-effects').click();
  await page.getByTestId('removal-edit-hero-effects').click();
  const withHero = await downloadVpk(page, REMOVALS_ONLY_ARCHIVE, 'pak06_dir.vpk');
  const heroOverrides = Object.values(NPC_REMOVAL.particleOverrides.heroes).flat();
  expect([...withHero.keys()].sort()).toEqual([...heroOverrides].sort());
  const empty = await EMPTY_PARTICLE;
  for (const overridePath of heroOverrides) expect(Buffer.from(withHero.get(overridePath)).equals(empty), overridePath).toBe(true);
  await expect(page.getByTestId('removal-status')).toContainText('Hero gun, melee and zipline effects need the passive filter, so this download leaves them out.');
  await expect(page.getByTestId('removal-status')).toContainText(`${heroOverrides.length} effect files only`);

  // Snow is all files of its own, so Removals only carries all of it: the material, the carvers and the shop snow machine.
  if (!SNOW_IN_SEASON) return;
  await page.getByTestId('removal-edit-hero-effects').click();
  await page.getByTestId('removal-edit-snow').click();
  const withSnow = await downloadVpk(page, REMOVALS_ONLY_ARCHIVE, 'pak06_dir.vpk');
  const snowFiles = Object.values(NPC_REMOVAL.fileOverrides.snow).flat();
  const snowOverrides = Object.values(NPC_REMOVAL.particleOverrides.snow).flat();
  expect([...withSnow.keys()].sort()).toEqual([...snowFiles.map((file) => file.path), ...snowOverrides].sort());
  for (const file of snowFiles) {
    expect(createHash('sha256').update(withSnow.get(file.path)).digest('hex'), file.path).toBe(file.templateSha256);
  }
  await expect(page.getByTestId('removal-status')).not.toContainText('need the passive filter');
});

test('a template verified on the Shop also opens Removal', async ({ page }) => {
  await seedVerification(page);
  await page.goto('./');
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  await expect(page.getByTestId('template-gate')).toHaveCount(0);
  await page.getByTestId('page-switch-removal').click();
  await expect(page).toHaveURL(/\/removal\/$/);
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  await expect(page.getByTestId('template-gate')).toHaveCount(0);
  await expect(page.getByTestId('removal-edit-trooper-effects')).toBeVisible();
});

test('the Hero list opens without picking the card, and an unticked hero stays unticked after a reload', async ({ page }) => {
  await seedVerification(page);
  await page.goto('./removal/');
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  const card = page.getByTestId('removal-edit-hero-effects');
  const toggle = page.getByTestId('removal-hero-list-toggle');
  await expect(card).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle).toHaveText(/choose heroes/i);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toHaveText(/hide heroes/i);
  await expect(card).toHaveAttribute('aria-pressed', 'false');
  const list = page.getByTestId('removal-hero-list');
  await expect(list).toBeVisible();
  const row = page.getByTestId('removal-hero-hero_yamato');
  const box = row.locator('input[type=checkbox]');
  await expect(box).toBeChecked();
  await expect(row).toContainText('Yamato');
  // Its portrait is a real picture (lazy-loaded, so scroll to it first), 48 px tall.
  const portrait = row.locator('img');
  await portrait.scrollIntoViewIfNeeded();
  await expect.poll(() => portrait.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
  expect((await portrait.boundingBox()).height).toBe(48);
  await row.click();
  await expect(box).not.toBeChecked();
  await expect(row).toContainText('Kept');
  await expect(card).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => localStorage.getItem('custom-passive:removal-kept-heroes:v1'))).toBe('["hero_yamato"]');
  expect(await page.evaluate(() => localStorage.getItem('custom-passive:removal-edits:v1'))).toBeNull();
  await page.reload();
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  await expect(page.getByTestId('removal-edit-hero-effects')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('removal-hero-list-toggle').click();
  await expect(page.getByTestId('removal-hero-hero_yamato').locator('input[type=checkbox]')).not.toBeChecked();
  await expect(page.getByTestId('removal-hero-hero_atlas').locator('input[type=checkbox]')).toBeChecked();
  // picking and unpicking the card leaves the Kept hero alone
  await page.getByTestId('removal-edit-hero-effects').click();
  await page.getByTestId('removal-edit-hero-effects').click();
  await expect(page.getByTestId('removal-hero-hero_yamato').locator('input[type=checkbox]')).not.toBeChecked();
});

for (const viewport of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }, { width: 390, height: 844 }]) {
  test(`the SHOP · REMOVAL switch sits on the same pixels on both pages at ${viewport.width}x${viewport.height}`, async ({ page, context }) => {
    await startVerified(context);
    await page.setViewportSize(viewport);
    const rects = async () => Promise.all(['shop', 'removal'].map(async (id) => {
      const box = await page.getByTestId(`page-switch-${id}`).boundingBox();
      return [box.x, box.y, box.width, box.height].map((value) => Math.round(value));
    }));
    await page.goto('./');
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    const shop = await rects();
    await page.getByTestId('page-switch-removal').click();
    await expect(page).toHaveURL(/\/removal\/$/);
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    expect(await rects()).toEqual(shop);
    await expect(page.getByTestId('page-switch-removal')).toHaveAttribute('aria-current', 'page');
  });
}

test('Build & Download asks about removals; No downloads as before', async ({ page, context }) => {
  await startVerified(context);
  await page.goto('./');
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  const prompt = page.getByTestId('build-removal-prompt');

  await page.getByTestId('build-download').click();
  await expect(prompt).toContainText('Add removals to this build?');
  await expect(prompt).toContainText(SNOW_IN_SEASON
    ? 'Effects of troopers, Guardians, Walkers, Shrines, the Patron, jungle creatures, the Mid-Boss, heroes and the winter snow.'
    : 'Effects of troopers, Guardians, Walkers, Shrines, the Patron, jungle creatures, the Mid-Boss and heroes.');
  await expect(page.getByTestId('build-prompt-no')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(prompt).toHaveCount(0);
  await page.getByTestId('build-download').click();
  await expect(prompt).toBeVisible();
  await page.getByTestId('build-download').click();
  await expect(prompt).toHaveCount(0);

  await page.getByTestId('build-download').click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('build-prompt-no').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(SHOP_ARCHIVE);
  await expect(prompt).toHaveCount(0);
  await expect(page).not.toHaveURL(/\/removal\/$/);
  await expect(page.getByTestId('build-removal-link')).toBeVisible();
});

test('Hero list: ALL and NONE set every row and persist, the counts follow the ticks, What changes names the Kept heroes', async ({ page }) => {
  await openRemoval(page);
  const total = releasedHeroes().length;
  const toggle = page.getByTestId('removal-hero-list-toggle');
  const count = page.getByTestId('removal-hero-count');
  const head = page.getByTestId('removal-hero-head');
  const boxes = page.getByTestId('removal-hero-list').locator('input[type=checkbox]');
  await expect(count).toHaveText(`Bullet trail: ${total} of ${total} heroes`);
  await toggle.click();
  await expect(head).toHaveText(`BULLET TRAIL · ${total} OF ${total} HEROES`);
  // The header and its pills share one line.
  const [headBox, allBox, noneBox] = await Promise.all(['removal-hero-head', 'removal-hero-all', 'removal-hero-none'].map((id) => page.getByTestId(id).boundingBox()));
  expect(Math.abs(headBox.y - allBox.y)).toBeLessThan(headBox.height);
  expect(Math.abs(allBox.y - noneBox.y)).toBeLessThan(4);

  await page.getByTestId('removal-hero-none').click();
  expect(await boxes.evaluateAll((all) => all.every((box) => !box.checked))).toBe(true);
  await expect(head).toHaveText(`BULLET TRAIL · 0 OF ${total} HEROES`);
  await expect(count).toHaveText(`Bullet trail: 0 of ${total} heroes`);
  await page.reload();
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  await toggle.click();
  expect(await boxes.evaluateAll((all) => all.every((box) => !box.checked))).toBe(true);

  await page.getByTestId('removal-hero-all').click();
  expect(await boxes.evaluateAll((all) => all.every((box) => box.checked))).toBe(true);
  await page.reload();
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
  await toggle.click();
  expect(await boxes.evaluateAll((all) => all.every((box) => box.checked))).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('custom-passive:removal-kept-heroes:v1'))).toBe('[]');

  await page.getByTestId('removal-hero-hero_yamato').click();
  await page.getByTestId('removal-hero-hero_atlas').click();
  await expect(head).toHaveText(`BULLET TRAIL · ${total - 2} OF ${total} HEROES`);
  await expect(count).toHaveText(`Bullet trail: ${total - 2} of ${total} heroes`);
  await page.getByTestId('removal-edit-hero-effects').click();
  await page.locator('.rmDetails summary').click();
  await expect(page.getByTestId('removal-slots')).toContainText('your own shots included, except Abrams and Yamato.');
  await page.getByTestId('removal-hero-list-toggle').scrollIntoViewIfNeeded();
});

test('with REMOVALS ONLY the Hero list is disabled and the note says Bullet trails need the passive filter', async ({ page }) => {
  await openRemoval(page);
  const toggle = page.getByTestId('removal-hero-list-toggle');
  await toggle.click();
  await expect(page.getByTestId('removal-hero-note')).toHaveCount(0);
  await expect(page.getByTestId('removal-hero-all')).toBeEnabled();
  await page.getByTestId('removal-auto-removals-only').click();
  // The pill only shows and hides the list, so it stays enabled; the rows and ALL/NONE are off.
  await expect(toggle).toBeEnabled();
  await expect(page.getByTestId('removal-hero-all')).toBeDisabled();
  await expect(page.getByTestId('removal-hero-none')).toBeDisabled();
  await expect(page.getByTestId('removal-hero-hero_yamato').locator('input[type=checkbox]')).toBeDisabled();
  await expect(page.getByTestId('removal-hero-note')).toContainText('Bullet trails need a build with the passive filter');
  await page.getByTestId('removal-auto-filter').click();
  await expect(toggle).toBeEnabled();
  await expect(page.getByTestId('removal-hero-note')).toHaveCount(0);
});

test('Yes carries the Shop build to Removal with every removal picked on a first visit', async ({ page, context }) => {
  await startVerified(context);
  await page.goto('./');
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);

  // The plain download of the same selection is the reference for the carried build.
  await page.getByTestId('build-download').click();
  const shopDownloadPromise = page.waitForEvent('download');
  await page.getByTestId('build-prompt-no').click();
  const shopDownload = await shopDownloadPromise;
  const shopName = shopDownload.suggestedFilename();
  const shopMember = 'pak04_dir.vpk';
  const shopAbilities = readVpk(await extractArchiveMember(await readFile(await shopDownload.path()), 'shop.7z', shopMember)).find((file) => file.path === OUTPUT_VDATA_PATH).bytes;

  let shopDownloadsAfterYes = 0;
  page.on('download', () => { shopDownloadsAfterYes += 1; });
  await page.getByTestId('build-download').click();
  await page.getByTestId('build-prompt-yes').click();
  await expect(page).toHaveURL(/\/removal\/$/);
  expect(shopDownloadsAfterYes).toBe(0);
  page.removeAllListeners('download');

  const source = page.getByTestId('removal-source');
  await expect(source).toHaveAttribute('data-origin', 'shop');
  await expect(source).toContainText('Your last Shop build');
  await expect(source).toContainText(shopName);
  // First visit: nothing saved yet, so Yes picks every removal it offered.
  for (const id of ['trooper-effects', 'guardian-effects', 'walker-effects', 'shrine-effects', 'patron-effects', 'jungle-effects', 'mid-boss-effects', 'hero-effects', 'snow'].filter((id) => SNOW_IN_SEASON || id !== 'snow')) {
    await expect(page.getByTestId(`removal-edit-${id}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId(`removal-edit-${id}`)).toContainText('Picked');
  }

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('removal-build').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(shopName);

  const files = withoutBuildInfo(readVpk(await extractArchiveMember(await readFile(await download.path()), 'removal.7z', shopMember)));
  expect([...files.keys()].sort()).toEqual([OUTPUT_VDATA_PATH, NPC_REMOVAL.vpkPath, ...OVERRIDE_PATHS, ...CLIPS.map((clip) => clip.path), ...FILES.map((file) => file.path)].sort());
  // The model effects are the stock empty particle; the death clips are the zero-scale copies.
  const empty = await EMPTY_PARTICLE;
  for (const overridePath of OVERRIDE_PATHS) expect(Buffer.from(files.get(overridePath)).equals(empty), overridePath).toBe(true);
  for (const clip of CLIPS) {
    const shipped = await readFile(new URL(`../public/${clip.templatePath}`, import.meta.url));
    expect(Buffer.from(files.get(clip.path)).equals(shipped), clip.path).toBe(true);
  }
  // The Shop's abilities.vdata_c, with only the Walker and Patron guns blanked.
  const before = vdataStrings(shopAbilities);
  const after = vdataStrings(files.get(OUTPUT_VDATA_PATH));
  expect(after).toHaveLength(before.length);
  const changed = before.flatMap((entry, index) => (entry === after[index] ? [] : [[entry, after[index]]]));
  expect(changed.map(([, now]) => now).sort()).toEqual(GUNS.flatMap((gun) => gun.fields.map((field) => `${gun.record}/${field}=`)).sort());
  expect(selectedPassiveIds(files.get(OUTPUT_VDATA_PATH))).toEqual(selectedPassiveIds(shopAbilities));
  const npcUnits = uncompressSource2Resource(files.get(NPC_REMOVAL.vpkPath), { decompressZstd: zstdDecompressSync });
  const effects = { m_szBulletTravelTracerParticle: [], m_szMuzzleFlashEffectName: [], m_MeleeSwingParticle: [] };
  walkBinaryKv3Strings(npcUnits, (node) => {
    const key = node.path.at(-1);
    if (node.path[0].startsWith('trooper_') && key in effects && node.value !== '') effects[key].push(node.path.join('/'));
  });
  expect(effects).toEqual({ m_szBulletTravelTracerParticle: [], m_szMuzzleFlashEffectName: [], m_MeleeSwingParticle: [] });
  // Every Guardian, Walker, Shrine, Patron, jungle and Mid-Boss effect on its card is blank too.
  const valueAt = new Map();
  walkBinaryKv3Strings(npcUnits, (node) => valueAt.set(node.slotOffset, node.value));
  const slots = Object.values(NPC_REMOVAL.units).flatMap((unit) => Object.values(unit).flat());
  expect(slots.length).toBeGreaterThan(400);
  expect(slots.filter((slot) => valueAt.get(slot.offset) !== '').map((slot) => `${slot.record}/${slot.field}`)).toEqual([]);
  // Lane and base Guardians keep their beam.
  const guardianBeams = [];
  walkBinaryKv3Strings(npcUnits, (node) => {
    if (/^(alt_)?npc_(boss_tier1|barrack_boss)/.test(node.path[0]) && node.path[1] === 'm_BeamWeaponParticle') guardianBeams.push(node.value);
  });
  expect(guardianBeams).toHaveLength(5);
  expect(guardianBeams.every((value) => value.endsWith('beam.vpcf'))).toBe(true);
});

test('Removal shows the same Ko-fi strip and Donate link as the Shop', async ({ page }) => {
  await openRemoval(page);
  await expect(page.getByTestId('donation-link')).toHaveAttribute('href', 'https://ko-fi.com/hantuaraya');
  await expect(page.getByTestId('donation-link')).toBeVisible();
  await expect(page.getByTestId('supporter-leaderboard-link')).toHaveAttribute('href', 'https://ko-fi.com/hantuaraya/leaderboard');
  await expect(page.locator('.catalog-supporter-label')).toHaveText('Top supporters');
  const removalLabel = await page.getByTestId('supporter-leaderboard-link').getAttribute('aria-label');
  await page.goto('./');
  await expect(page.getByTestId('supporter-leaderboard-link')).toHaveAttribute('aria-label', removalLabel);
});

test('removal rejects an archive without a Custom Passive VPK', async ({ page }) => {
  const archive = await writeSevenZipArchive({ archiveFileName: 'other.7z', memberFileName: 'pak09_dir.vpk', memberBytes: writeVpk([{ path: 'scripts/heroes.vdata_c', bytes: new Uint8Array([1]) }]) });
  await openRemoval(page);
  await page.getByTestId('removal-file').setInputFiles({ name: 'other.7z', mimeType: 'application/x-7z-compressed', buffer: Buffer.from(archive) });
  await expect(page.getByTestId('removal-status')).toHaveText('other.7z has no VPK with scripts/abilities.vdata_c');
  await expect(page.getByTestId('removal-build')).toBeDisabled();
});

const UNIT_CARDS = ['trooper-effects', 'guardian-effects', 'walker-effects', 'shrine-effects', 'patron-effects', 'jungle-effects', 'mid-boss-effects'];

test('a stale npc_units in the game status switches the seven unit cards off and leaves the others pickable', async ({ page }) => {
  await page.unrouteAll();
  await mockGameStatus(page, { status: gameStatus({ state: 'stale', staleCards: UNIT_CARDS, disabledCards: [{ id: 'snow', reason: 'Snow crashes the Hideout on this patch.', issue: 1 }] }) });
  await openRemoval(page);
  for (const id of UNIT_CARDS) {
    await expect(page.getByTestId(`removal-off-${id}`)).toHaveText(STALE_REASON);
    await expect(page.getByTestId(`removal-edit-${id}`)).toHaveAttribute('aria-disabled', 'true');
  }
  await page.getByTestId('removal-edit-trooper-effects').click({ force: true });
  await expect(page.getByTestId('removal-edit-trooper-effects')).toHaveAttribute('aria-pressed', 'false');
  if (SNOW_IN_SEASON) await expect(page.getByTestId('removal-off-snow')).toHaveText('Snow crashes the Hideout on this patch.');
  await expect(page.getByTestId('removal-off-hero-effects')).toHaveCount(0);
  await page.getByTestId('removal-edit-hero-effects').click();
  await expect(page.getByTestId('removal-edit-hero-effects')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('game-status-notice')).toHaveCount(0);
});

test('with no status and a newer game on GameTracking, every card is off as unverified', async ({ page }) => {
  await page.unrouteAll();
  await mockGameStatus(page, { status: null, steamInfBuild: 99999 });
  await openRemoval(page);
  await expect(page.locator('.rmEditOff')).toHaveCount(REMOVAL_EDITS.length);
  await expect(page.getByTestId('removal-off-hero-effects')).toHaveText(UNVERIFIED_REASON);
});

test('with neither the status nor GameTracking reachable, Removal says so and still builds', async ({ page }) => {
  await page.unrouteAll();
  await mockGameStatus(page, { status: null, steamInfBuild: null });
  const { archive } = await userBuildArchive();
  await openRemoval(page);
  await expect(page.getByTestId('game-status-notice')).toHaveText(UNCHECKED_NOTICE);
  await expect(page.locator('.rmEditOff')).toHaveCount(0);
  await page.getByTestId('removal-file').setInputFiles({ name: SHOP_ARCHIVE, mimeType: 'application/x-7z-compressed', buffer: Buffer.from(archive) });
  await page.getByTestId('removal-edit-trooper-effects').click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('removal-build').click();
  expect((await downloadPromise).suggestedFilename()).toBe(SHOP_ARCHIVE);
});

const OLD_UNITS_DOWNLOAD = { gameBuild: 6800, targets: { 'scripts/npc_units.vdata_c': '00deadbeef' } };

test('an old Removal download shows on the Template gate and on Removal, and Rebuild makes it again', async ({ page }) => {
  await page.addInitScript(([key, record]) => localStorage.setItem(key, JSON.stringify(record)), [LAST_DOWNLOAD_KEY, OLD_UNITS_DOWNLOAD]);
  await openRemoval(page, { verified: false });
  await expect(page.getByTestId('template-gate-freshness')).toHaveText('Your last download was made for game version 6800. The game has changed files it carries since. Rebuild it.');

  await seedVerification(page);
  await openRemoval(page);
  const line = page.getByTestId('download-freshness');
  await expect(line).toContainText('made for game version 6800');
  await page.getByTestId('removal-edit-trooper-effects').click();
  const downloadPromise = page.waitForEvent('download');
  await line.getByTestId('download-rebuild').click();
  const download = await downloadPromise;
  const passiveOnly = getPresetTemplate(PRESET_TEMPLATE_IDS.PASSIVE_ONLY);
  expect(download.suggestedFilename()).toBe(passiveOnly.archiveOutputFileName);
  expect(passiveOnly.archiveOutputFileName).toContain(`_game${SITE_GAME_BUILD}.7z`);
  await expect(line).toHaveCount(0);
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), LAST_DOWNLOAD_KEY);
  expect(saved.cards).toEqual([{ id: 'trooper-effects', title: 'Trooper effects' }]);
  expect(Object.keys(saved.targets)).toEqual(expect.arrayContaining(['scripts/abilities.vdata_c', 'scripts/npc_units.vdata_c', 'particles/generic/null.vpcf_c']));
});


// The trail fields of one hero's guns in a compiled abilities.vdata_c: [{ key, value }].
function trailFields(abilitiesBytes, heroId) {
  const guns = NPC_REMOVAL.heroList.find((hero) => hero.id === heroId).guns;
  const fields = [];
  walkBinaryKv3Strings(uncompressSource2Resource(new Uint8Array(abilitiesBytes), { decompressZstd: zstdDecompressSync }), (node) => {
    if (guns.includes(node.path[0]) && /^m_sz(Self|Charged)?BulletTravelTracerParticle$/.test(node.path.at(-1))) fields.push({ key: node.path.join('/'), value: node.value });
  });
  return fields;
}

async function untickHero(page, heroId) {
  await page.getByTestId('removal-edit-hero-effects').click();
  await page.getByTestId('removal-hero-list-toggle').click();
  await page.getByTestId(`removal-hero-${heroId}`).click();
  await expect(page.getByTestId(`removal-hero-${heroId}`)).toContainText('Kept');
}

test('automatic build with the passive filter: an unticked hero keeps its Bullet trail, another hero loses it', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('custom-passive:selected-items:v2', JSON.stringify(['upgrade_headshot_booster'])));
  await openRemoval(page);
  await expect(page.getByTestId('removal-source')).toHaveAttribute('data-origin', 'auto');
  await untickHero(page, 'hero_yamato');
  const passiveOnly = getPresetTemplate(PRESET_TEMPLATE_IDS.PASSIVE_ONLY);
  const files = await downloadVpk(page, passiveOnly.archiveOutputFileName, passiveOnly.outputFileName);
  const kept = trailFields(files.get(OUTPUT_VDATA_PATH), 'hero_yamato');
  expect(kept.length).toBeGreaterThan(0);
  for (const field of kept) expect(field.value, field.key).not.toBe('');
  const other = trailFields(files.get(OUTPUT_VDATA_PATH), 'hero_atlas');
  expect(other.length).toBeGreaterThan(0);
  for (const field of other) expect(field.value, field.key).toBe('');
});

test('uploaded build: an unticked hero keeps its Bullet trail, another hero loses it', async ({ page }) => {
  const built = await buildCompressedCustomPassivePackage({
    templateBytes: new Uint8Array(await readFile(ABILITIES_TEMPLATE)),
    selectedItemIds: ['upgrade_headshot_booster']
  });
  await openRemoval(page);
  await page.getByTestId('removal-file').setInputFiles({ name: MEMBER, mimeType: 'application/octet-stream', buffer: Buffer.from(writeVpk(built.files)) });
  await expect(page.getByTestId('removal-status')).toHaveText(`Loaded ${MEMBER} (1 file).`);
  await untickHero(page, 'hero_yamato');
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('removal-build').click();
  const files = withoutBuildInfo(readVpk(await readFile(await (await downloadPromise).path())));
  const kept = trailFields(files.get(OUTPUT_VDATA_PATH), 'hero_yamato');
  expect(kept.length).toBeGreaterThan(0);
  for (const field of kept) expect(field.value, field.key).not.toBe('');
  const other = trailFields(files.get(OUTPUT_VDATA_PATH), 'hero_atlas');
  expect(other.length).toBeGreaterThan(0);
  for (const field of other) expect(field.value, field.key).toBe('');
});

test('a re-uploaded patched build is not blocked; the Hero list and What changes say Kept heroes need a fresh Shop build', async ({ page }) => {
  const built = await buildCompressedCustomPassivePackage({
    templateBytes: new Uint8Array(await readFile(ABILITIES_TEMPLATE)),
    selectedItemIds: ['upgrade_headshot_booster']
  });
  const patched = await patchAbilitiesVdata(built.files.find((file) => file.path === OUTPUT_VDATA_PATH).bytes, abilitiesEditsFor(['hero-effects']));
  const patchedFiles = built.files.map((file) => (file.path === OUTPUT_VDATA_PATH ? { ...file, bytes: patched } : file));
  await openRemoval(page);
  const note = 'This build already has Bullet trails removed, so Kept heroes need a fresh Shop build.';
  // A fresh build shows no note.
  await page.getByTestId('removal-file').setInputFiles({ name: MEMBER, mimeType: 'application/octet-stream', buffer: Buffer.from(writeVpk(built.files)) });
  await expect(page.getByTestId('removal-status')).toHaveText(`Loaded ${MEMBER} (1 file).`);
  await untickHero(page, 'hero_yamato');
  await expect(page.getByTestId('removal-hero-trail-note')).toHaveCount(0);
  await page.getByTestId('removal-file').setInputFiles({ name: MEMBER, mimeType: 'application/octet-stream', buffer: Buffer.from(writeVpk(patchedFiles)) });
  await expect(page.getByTestId('removal-hero-trail-note')).toHaveText(note);
  await page.locator('summary', { hasText: 'What changes' }).click();
  await expect(page.getByTestId('removal-trail-gone-note')).toHaveText(note);
  await expect(page.getByTestId('removal-build')).toBeEnabled();
});
