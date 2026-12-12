import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { zstdDecompressSync } from 'node:zlib';
import { TROOPER_TRACER_REMOVAL } from '../src/data/trooperTracerRemoval.generated.js';
import { extractArchiveMember } from '../src/lib/archiveExtractor.js';
import { writeSevenZipArchive } from '../src/lib/archiveWriter.js';
import { buildCompressedCustomPassivePackage, OUTPUT_VDATA_PATH } from '../src/lib/packageBuilder.js';
import { uncompressSource2Resource } from '../src/lib/source2BinaryKv3.js';
import { walkBinaryKv3Strings } from '../src/lib/source2Kv3Walker.js';
import { readVpk } from '../src/lib/vpkReader.js';
import { writeVpk } from '../src/lib/vpkWriter.js';

const ABILITIES_TEMPLATE = new URL('../test/fixtures/templates/custom_passive/scripts/abilities.vdata_c.template', import.meta.url);
const MEMBER = 'pak04_dir.vpk';

async function openRemoval(page) {
  await page.goto('removal/');
  // client:load hydrates after load; file inputs set before that are lost.
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
}

async function userBuildArchive() {
  const built = await buildCompressedCustomPassivePackage({
    templateBytes: new Uint8Array(await readFile(ABILITIES_TEMPLATE)),
    selectedItemIds: ['upgrade_headshot_booster', 'upgrade_spirit_bubble']
  });
  const archive = await writeSevenZipArchive({ archiveFileName: 'filter_for_passive_items_12_11.7z', memberFileName: MEMBER, memberBytes: writeVpk(built.files) });
  return { archive, abilitiesBytes: built.vdataBytes };
}

test('removal adds a tracer-free npc_units.vdata_c to an existing Custom Passive build', async ({ page }) => {
  const { archive, abilitiesBytes } = await userBuildArchive();
  await openRemoval(page);
  const card = page.getByTestId('removal-edit-trooper-tracers');
  await expect(card).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('removal-slots').locator('li')).toHaveCount(0);
  await expect(page.getByTestId('removal-build')).toBeDisabled();

  await page.getByTestId('removal-file').setInputFiles({ name: 'filter_for_passive_items_12_11.7z', mimeType: 'application/x-7z-compressed', buffer: Buffer.from(archive) });
  await expect(page.getByTestId('removal-status')).toHaveText(`Loaded ${MEMBER} (1 file).`);
  await expect(page.getByTestId('removal-build')).toBeDisabled();
  await expect(page.locator('.rmWhy')).toHaveText('Pick at least one removal.');

  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('removal-slots').locator('li')).toHaveCount(TROOPER_TRACER_REMOVAL.slots.length);

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('removal-build').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('filter_for_passive_items_12_11.7z');
  await expect(page.getByTestId('removal-status')).toContainText(`adds ${TROOPER_TRACER_REMOVAL.vpkPath}`);

  const vpk = await extractArchiveMember(await readFile(await download.path()), 'download.7z', MEMBER);
  const files = new Map(readVpk(vpk).map((file) => [file.path, file.bytes]));
  expect([...files.keys()].sort()).toEqual([OUTPUT_VDATA_PATH, TROOPER_TRACER_REMOVAL.vpkPath].sort());
  expect(Buffer.from(files.get(OUTPUT_VDATA_PATH)).equals(Buffer.from(abilitiesBytes))).toBe(true);

  const npcUnits = uncompressSource2Resource(files.get(TROOPER_TRACER_REMOVAL.vpkPath), { decompressZstd: zstdDecompressSync });
  const tracers = [];
  walkBinaryKv3Strings(npcUnits, (node) => {
    if (node.path[1] === 'm_mapWeaponInfos' && node.path[3] === 'm_szBulletTravelTracerParticle') tracers.push([node.path[0], node.value]);
  });
  const trooperTracers = tracers.filter(([record]) => record.startsWith('trooper_'));
  expect(trooperTracers).toHaveLength(TROOPER_TRACER_REMOVAL.slots.length);
  expect(trooperTracers.every(([, value]) => value === '')).toBe(true);
  expect(tracers.find(([record]) => record === 'weapon_base')?.[1]).toBe('particles/weapon_fx/default_tracer.vpcf');
});

test('removal returns an uploaded .vpk as a .vpk with the same name', async ({ page }) => {
  const built = await buildCompressedCustomPassivePackage({
    templateBytes: new Uint8Array(await readFile(ABILITIES_TEMPLATE)),
    selectedItemIds: ['upgrade_headshot_booster']
  });
  await openRemoval(page);
  await page.getByTestId('removal-edit-trooper-tracers').click();
  // The pick is remembered across visits.
  await openRemoval(page);
  await expect(page.getByTestId('removal-edit-trooper-tracers')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('removal-file').setInputFiles({ name: MEMBER, mimeType: 'application/octet-stream', buffer: Buffer.from(writeVpk(built.files)) });
  await expect(page.getByTestId('removal-status')).toHaveText(`Loaded ${MEMBER} (1 file).`);

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('removal-build').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(MEMBER);
  const paths = readVpk(await readFile(await download.path())).map((file) => file.path).sort();
  expect(paths).toEqual([OUTPUT_VDATA_PATH, TROOPER_TRACER_REMOVAL.vpkPath].sort());
});

test('removal rejects an archive without a Custom Passive VPK', async ({ page }) => {
  const archive = await writeSevenZipArchive({ archiveFileName: 'other.7z', memberFileName: 'pak09_dir.vpk', memberBytes: writeVpk([{ path: 'scripts/heroes.vdata_c', bytes: new Uint8Array([1]) }]) });
  await openRemoval(page);
  await page.getByTestId('removal-file').setInputFiles({ name: 'other.7z', mimeType: 'application/x-7z-compressed', buffer: Buffer.from(archive) });
  await expect(page.getByTestId('removal-status')).toHaveText('other.7z has no VPK with scripts/abilities.vdata_c');
  await expect(page.getByTestId('removal-build')).toBeDisabled();
});
