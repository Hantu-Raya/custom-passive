import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NPC_REMOVAL } from '../src/data/npcRemoval.generated.js';
import { stalePakInputs } from '../scripts/lib/gameManifest.mjs';
import { parsePak01DirText, parseVpkDirectory } from '../scripts/lib/vpkDirectory.mjs';

const MANIFEST = JSON.parse(readFileSync(new URL('../src/data/gameManifest.generated.json', import.meta.url), 'utf8'));

test('the manifest names every game file the Removal download ships, patches or overrides', () => {
  const removal = MANIFEST.sections.removal;
  assert.ok(Number.isSafeInteger(removal.clientVersion) && removal.clientVersion > 0);
  const byPath = new Map(removal.inputs.filter((input) => input.kind === 'pak').map((input) => [input.path, input]));
  const expect = (filePath, role) => assert.equal(byPath.get(filePath)?.role, role, filePath);
  expect(NPC_REMOVAL.vpkPath, 'patched-from');
  expect(NPC_REMOVAL.emptyParticle, 'ships-whole');
  for (const unit of Object.values(NPC_REMOVAL.particleOverrides)) for (const overridePath of Object.values(unit).flat()) expect(overridePath, 'overridden');
  for (const unit of Object.values(NPC_REMOVAL.clipOverrides)) for (const clip of Object.values(unit).flat()) expect(clip.path, 'patched-from');
  for (const unit of Object.values(NPC_REMOVAL.fileOverrides)) {
    for (const file of Object.values(unit).flat()) expect(file.path, file.path.endsWith('.vdata_c') ? 'overridden' : 'patched-from');
  }
  // Only files of a dormant season (and images the game dropped) may be pinned as absent.
  const absentOk = new Set([...Object.entries(NPC_REMOVAL.seasonal || {}).filter(([, season]) => season.state === 'dormant').flatMap(([, season]) => season.missing),
    ...[...byPath.values()].filter((input) => input.role === 'asset').map((input) => input.path)]);
  for (const input of byPath.values()) {
    if (input.crc === null && absentOk.has(input.path)) continue;
    assert.match(input.crc, /^[0-9a-f]{10}$/, input.path);
  }
});

test('the Shop sections record the stock abilities file and the shop layout they were built from', () => {
  const pakPaths = (section) => MANIFEST.sections[section].inputs.filter((input) => input.kind === 'pak').map((input) => input.path);
  assert.ok(pakPaths('presets').includes('scripts/abilities.vdata_c'));
  assert.ok(pakPaths('data').includes('panorama/layout/citadel_hud_hero_shop.vxml_c'));
  assert.ok(MANIFEST.sections.data.inputs.some((input) => input.kind === 'external' && input.path.endsWith('abilities/scripts/abilities.vdata')));
});

// A two-file VPK v2 directory: one entry with preload bytes, one in archive 3.
function tinyVpk() {
  const parts = [];
  const header = new Uint8Array(28);
  const view = new DataView(header.buffer);
  view.setUint32(0, 0x55aa1234, true);
  view.setUint32(4, 2, true);
  parts.push(header);
  const text = (value) => new TextEncoder().encode(`${value}\0`);
  const entry = (crc, preload, archive, offset, length) => {
    const bytes = new Uint8Array(18 + preload);
    const entryView = new DataView(bytes.buffer);
    entryView.setUint32(0, crc, true);
    entryView.setUint16(4, preload, true);
    entryView.setUint16(6, archive, true);
    entryView.setUint32(8, offset, true);
    entryView.setUint32(12, length, true);
    entryView.setUint16(16, 0xffff, true);
    return bytes;
  };
  parts.push(text('vdata_c'), text('scripts'), text('npc_units'), entry(0x44eda81f, 0, 327, 100, 44921), text(''), text(''));
  parts.push(text('txt'), text(' '), text('readme'), entry(0x1, 4, 0x7fff, 0, 0), text(''), text(''), text(''));
  return new Uint8Array(parts.reduce((all, part) => [...all, ...part], []));
}

test('pak01_dir.vpk entries read the same as GameTracking pak01_dir.txt lines', () => {
  const directory = parseVpkDirectory(tinyVpk());
  assert.deepEqual(directory.get('scripts/npc_units.vdata_c'), { crc: '0044eda81f', size: 44921, archive: 327 });
  assert.deepEqual(directory.get('readme.txt'), { crc: '0000000001', size: 4, archive: null });
  const tracked = parsePak01DirText('scripts/npc_units.vdata_c CRC:0044eda81f size:44921\nreadme.txt CRC:0000000001 size:4\n');
  for (const [filePath, entry] of tracked) assert.deepEqual({ ...directory.get(filePath), archive: null }, entry, filePath);
});

test('stalePakInputs names each recorded file whose CRC or size moved, or that is gone', () => {
  const manifest = { sections: { removal: { inputs: [
    { kind: 'pak', path: 'scripts/npc_units.vdata_c', crc: '0044eda81f', size: 44921, role: 'patched-from', units: ['troopers'] },
    { kind: 'pak', path: 'particles/a.vpcf_c', crc: '0000000001', size: 10, role: 'overridden' },
    { kind: 'pak', path: 'particles/gone.vpcf_c', crc: '0000000002', size: 10, role: 'overridden' },
    { kind: 'loose', path: 'panorama/fonts/x.ttf', sha256: 'aa', role: 'asset' }
  ] } } };
  const live = parsePak01DirText('scripts/npc_units.vdata_c CRC:0021022c70 size:44921\nparticles/a.vpcf_c CRC:0000000001 size:10\n');
  assert.deepEqual(stalePakInputs(manifest, live).map((stale) => [stale.path, stale.now?.crc ?? null]), [
    ['scripts/npc_units.vdata_c', '0021022c70'],
    ['particles/gone.vpcf_c', null]
  ]);
});
