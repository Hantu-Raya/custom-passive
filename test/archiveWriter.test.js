import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { buildCompressedCustomPassivePackage } from '../src/lib/packageBuilder.js';
import { writeSevenZipArchive } from '../src/lib/archiveWriter.js';
import { extractArchiveMember } from '../src/lib/archiveExtractor.js';
import { readVpk } from '../src/lib/vpkReader.js';
import { writeVpk } from '../src/lib/vpkWriter.js';

const TEMPLATE_PATH = new URL('fixtures/templates/custom_passive/scripts/abilities.vdata_c.template', import.meta.url);

test('archive writer compresses the generated VPK for distribution', async () => {
  const templateBytes = new Uint8Array(await readFile(TEMPLATE_PATH));
  const built = await buildCompressedCustomPassivePackage({
    templateBytes,
    selectedItemIds: ['upgrade_headshot_booster']
  });
  const pak = writeVpk(built.files);
  const archive = await writeSevenZipArchive({
    archiveFileName: 'filter_for_passive_items_06_19.7z',
    memberFileName: 'pak04_dir.vpk',
    memberBytes: pak
  });
  assert.ok(archive.byteLength < 450_000, `expected compressed archive, got ${archive.byteLength} bytes`);

  const extracted = await extractArchiveMember(archive, 'download.7z', 'pak04_dir.vpk');
  const files = readVpk(extracted);
  assert.deepEqual(files.map((file) => file.path), ['scripts/abilities.vdata_c']);
});

test('one 7z-wasm instance serves every archive on the page', async () => {
  const { withSevenZip } = await import('../src/lib/sevenZipWasm.js');
  const { extractArchiveVpks } = await import('../src/lib/archiveExtractor.js');
  const first = await withSevenZip((sevenZip) => sevenZip);
  for (const size of [10, 5000, 300]) {
    const bytes = new Uint8Array(size).map((_, index) => (index * 31 + size) & 255);
    const archive = await writeSevenZipArchive({ archiveFileName: 'a.7z', memberFileName: 'pak04_dir.vpk', memberBytes: bytes });
    const [vpk] = await extractArchiveVpks(archive, 'a.7z');
    assert.equal(vpk.name, 'pak04_dir.vpk');
    assert.deepEqual(vpk.bytes, bytes);
  }
  assert.equal(await withSevenZip((sevenZip) => sevenZip), first, 'the instance is reused, not re-created');
  // Nothing is left in the instance's file system between uses.
  assert.deepEqual(first.FS.readdir('/').filter((name) => /\.(7z|vpk)$/.test(name) || name === 'in' || name === 'out'), []);
  // A bad archive fails once; the next use starts a fresh instance and works.
  await assert.rejects(extractArchiveVpks(new Uint8Array(64), 'bad.7z'));
  const archive = await writeSevenZipArchive({ archiveFileName: 'b.7z', memberFileName: 'pak04_dir.vpk', memberBytes: new Uint8Array(20) });
  assert.equal((await extractArchiveVpks(archive, 'b.7z')).length, 1);
});
