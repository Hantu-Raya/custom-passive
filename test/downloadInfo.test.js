import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { GAME_BUILDS, GAME_TARGETS } from '../src/data/gameTargets.generated.js';
import { ABILITIES_TARGET, BUILD_INFO_PATH, SITE_GAME_BUILD, buildInfoFile, buildInfoText, downloadFreshness, downloadRecord, downloadTargets, freshnessText, parseBuildInfoTargets, readmeText, withGameBuild } from '../src/lib/downloadInfo.js';
import { REMOVAL_EDITS } from '../src/lib/removalEdits.js';
import { readGameManifest, renderGameTargetsModule } from '../scripts/lib/gameManifest.mjs';

const card = (id) => REMOVAL_EDITS.find((edit) => edit.id === id);
const SNOW_IN_SEASON = Boolean(card('snow'));

test('gameTargets.generated.js is the manifest, rendered', () => {
  assert.equal(readFileSync(new URL('../src/data/gameTargets.generated.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n'), renderGameTargetsModule(readGameManifest()));
  assert.equal(SITE_GAME_BUILD, Math.max(...Object.values(GAME_BUILDS)));
});

test('the game version goes into the archive name', () => {
  assert.equal(withGameBuild('filter_for_passive_items_01_02.7z', 6913), 'filter_for_passive_items_01_02_game6913.7z');
  assert.equal(withGameBuild('x', 6913), 'x_game6913');
  assert.equal(withGameBuild('x.7z', null), 'x.7z');
});

test('a download depends on the files of what it carries', () => {
  assert.deepEqual(Object.keys(downloadTargets({ filter: true })), [ABILITIES_TARGET]);
  const trooper = downloadTargets({ cards: [card('trooper-effects')] });
  assert.ok(trooper['scripts/npc_units.vdata_c']);
  assert.ok(trooper['particles/generic/null.vpcf_c'], 'the shared empty particle');
  assert.equal(trooper[ABILITIES_TARGET], undefined);
  assert.equal(trooper['materials/dev/citadel_snow.vmat_c'], undefined);
  if (SNOW_IN_SEASON) {
    const snow = downloadTargets({ cards: [card('snow')] });
    assert.equal(snow['scripts/npc_units.vdata_c'], undefined);
    assert.ok(snow['materials/dev/citadel_snow.vmat_c']);
  }
  // The hero card edits the abilities file, so it depends on it even without a filter.
  assert.equal(downloadTargets({ cards: [card('hero-effects')] })[ABILITIES_TARGET], GAME_TARGETS[ABILITIES_TARGET].crc);
  assert.deepEqual(downloadTargets({}), {});
});

test('the build file names the game version and the game files, and can be read back', { skip: !SNOW_IN_SEASON && 'snow is out of season' }, () => {
  const record = downloadRecord({ filter: 'Passive Only', items: 42, cards: [card('snow')], targets: downloadTargets({ filter: true, cards: [card('snow')] }), fileName: 'f.7z', site: 'abc1234', batch: '01_02', madeAt: '2026-12-14T10:20:30.000Z' });
  const text = buildInfoText(record);
  assert.match(text, /^Custom Passive download, made 2026-12-14 10:20 UTC at https:\/\/hantu-raya\.github\.io\/custom-passive\/\r\n/);
  assert.match(text, new RegExp(`Game version: ${SITE_GAME_BUILD}\\r\\n`));
  assert.match(text, /Site build: abc1234 \(batch 01\/02\)\r\nPassive filter: Passive Only, 42 items\r\nRemovals: Snow\r\n/);
  assert.deepEqual(parseBuildInfoTargets(buildInfoFile(record).bytes), record.targets);
  assert.equal(buildInfoFile(record).path, BUILD_INFO_PATH);
  assert.match(readmeText(record, 'pak04_dir.vpk'), /^pak04_dir\.vpk: Custom Passive for Deadlock game version \d+\.\r\n/);
});

test('freshness: current, rebuild when the site has newer copies, wait when only the game moved', () => {
  const targets = { a: { crc: '01' }, b: { crc: '02' } };
  const record = { gameBuild: 6900, targets: { a: '01', b: '02' } };
  assert.equal(downloadFreshness(null), null);
  assert.deepEqual(downloadFreshness(record, { targets }), { state: 'current', gameBuild: 6900, files: [] });
  assert.equal(freshnessText(downloadFreshness(record, { targets })), null);
  const rebuild = downloadFreshness(record, { targets: { ...targets, b: { crc: '03' } }, changedPaths: ['a'] });
  assert.deepEqual(rebuild, { state: 'rebuild', gameBuild: 6900, files: ['b'] });
  assert.equal(freshnessText(rebuild), 'Your last download was made for game version 6900. The game has changed files it carries since. Rebuild it.');
  assert.deepEqual(downloadFreshness(record, { targets: { a: targets.a } }).files, ['b'], 'a file the site no longer ships');
  const wait = downloadFreshness(record, { targets, changedPaths: ['a', 'zzz'] });
  assert.deepEqual(wait, { state: 'wait', gameBuild: 6900, files: ['a'] });
  assert.match(freshnessText(wait), /This site will have the update soon; rebuild it then\.$/);
});

test('a file built from the player\'s own game is current while it matches the live CRC', () => {
  const targets = { 'scripts/npc_units.vdata_c': { crc: '0000000001' } };
  const record = { gameBuild: 6913, targets: { 'scripts/npc_units.vdata_c': '0000000009' }, ownFiles: ['scripts/npc_units.vdata_c'] };
  // No fresh status: unknown, so current; the site's own CRC is not the player's.
  assert.equal(downloadFreshness(record, { targets, liveCrcs: null }).state, 'current');
  assert.equal(downloadFreshness(record, { targets, liveCrcs: { 'scripts/npc_units.vdata_c': '0000000009' } }).state, 'current');
  const old = downloadFreshness(record, { targets, liveCrcs: { 'scripts/npc_units.vdata_c': '000000000a' } });
  assert.deepEqual(old, { state: 'rebuild', gameBuild: 6913, files: ['scripts/npc_units.vdata_c'], ownFiles: true });
  assert.match(freshnessText(old), /Rebuild it with your game files\.$/);
  // A fresh status that does not list the file: the game still has the site's copy.
  assert.equal(downloadFreshness(record, { targets, liveCrcs: {} }).state, 'rebuild');
  assert.equal(downloadFreshness({ ...record, targets: { 'scripts/npc_units.vdata_c': '0000000001' } }, { targets, liveCrcs: {} }).state, 'current');
});

