import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CARDS, buildFromSteamInf } from '../scripts/game-drift.mjs';
import { compareDirectory, driftIssue, driftStatus, manifestPins, replayDrift } from '../scripts/lib/gameDrift.mjs';
import { readGameManifest } from '../scripts/lib/gameManifest.mjs';
import { parsePak01DirText } from '../scripts/lib/vpkDirectory.mjs';

const manifest = readGameManifest();
const UNIT_CARDS = ['guardian-effects', 'jungle-effects', 'mid-boss-effects', 'patron-effects', 'shrine-effects', 'trooper-effects', 'walker-effects'];

// The install as the manifest recorded it, with `edits` applied (path -> { crc, size } or null to remove).
function directoryWith(edits = {}) {
  // A file pinned as absent (a dormant seasonal file) is not in the listing.
  const directory = new Map([...manifestPins(manifest)].filter(([, pin]) => pin.crc !== null).map(([path, pin]) => [path, { crc: pin.crc, size: pin.size }]));
  for (const [path, entry] of Object.entries(edits)) {
    if (entry) directory.set(path, entry);
    else directory.delete(path);
  }
  return directory;
}

const status = (edits) => driftStatus({ manifest, directory: directoryWith(edits), cards: CARDS, gt: { commit: 'abcdef0123', time: '2026-12-20T10:00:00Z', build: 6950 }, checkedAt: 'now' });

test('every card names the unit its game files are recorded under', () => {
  assert.equal(CARDS.length, 9);
  for (const card of CARDS) assert.ok(card.unit, card.id);
});

test('the manifest checked against itself is current', () => {
  const result = status();
  assert.equal(result.state, 'current');
  assert.deepEqual(result.staleCards, []);
  assert.deepEqual(result.shop, { state: 'current', upstream: false });
  assert.deepEqual(result.builtFor, Object.fromEntries(Object.entries(manifest.sections).map(([name, section]) => [name, section.clientVersion])));
});

test('a changed npc_units blocks the seven unit cards, and the issue says so', () => {
  const result = status({ 'scripts/npc_units.vdata_c': { crc: '00deadbeef', size: 1 } });
  assert.equal(result.state, 'stale');
  assert.deepEqual(result.staleCards, UNIT_CARDS);
  assert.equal(result.shop.state, 'current');
  assert.equal(result.changes[0].change, 'modified');
  const issue = driftIssue(result, CARDS);
  assert.match(issue, /^# Game update: Deadlock build 6950 \(site was built for \d+\)/);
  assert.match(issue, /\| `scripts\/npc_units\.vdata_c` \| CRC `[0-9a-f]{10}`, \d+ bytes \| CRC `00deadbeef`, 1 bytes \| Trooper effects, .*Walker effects/);
  assert.match(issue, /Blocked for visitors now: Guardian effects, .*Walker effects\./);
  assert.match(issue, /`game-update\/6950`/);
});

// The hero card blanks fields in the Shop's own abilities template, so it goes stale with the Shop, which gets a
// notice rather than a block.
test('a changed abilities file marks the Shop stale upstream and blocks no card', () => {
  const result = status({ 'scripts/abilities.vdata_c': { crc: '00deadbeef', size: 1 } });
  assert.deepEqual(result.staleCards, []);
  assert.deepEqual(result.shop, { state: 'stale', upstream: true });
  assert.match(driftIssue(result, CARDS), /new GameBanana batch/);
});

test('the shared null particle blocks every card; a page image blocks none', () => {
  assert.deepEqual(status({ 'particles/generic/null.vpcf_c': null }).staleCards, CARDS.map((card) => card.id).sort());
  assert.equal(status({ 'particles/generic/null.vpcf_c': null }).changes[0].change, 'removed');
  const image = status({ 'panorama/images/npcs/trooper_psd.vtex_c': { crc: '00deadbeef', size: 1 } });
  assert.equal(image.state, 'stale');
  assert.deepEqual(image.staleCards, []);
  assert.equal(image.shop.state, 'current');
  assert.match(driftIssue(image, CARDS), /No Removal card is blocked/);
});

test('steam.inf gives the build', () => {
  assert.equal(buildFromSteamInf('ClientVersion=6913\nServerVersion=6913\n'), 6913);
  assert.equal(buildFromSteamInf('nothing'), null);
});

test('a file absent when pinned and absent now is no change', () => {
  const pins = new Map([['a', { crc: null, size: null, uses: [] }], ['b', { crc: '01', size: 1, uses: [] }]]);
  assert.deepEqual(compareDirectory(pins, new Map([['b', { crc: '01', size: 1 }]])), []);
  assert.equal(compareDirectory(pins, new Map([['a', { crc: '02', size: 2 }], ['b', { crc: '01', size: 1 }]]))[0].change, 'added');
});

// Real GameTracking listings for 6753..6779, cut to the Removal and presets inputs. 6757 and 6779 changed
// npc_units' CRC but not its size; both must still be reported.
test('the replay on recorded builds reports exactly the builds that changed a file the site uses', () => {
  const steps = [6753, 6757, 6769, 6779].map((build) => ({
    build,
    commit: String(build),
    time: 't',
    directory: parsePak01DirText(readFileSync(new URL(`./fixtures/gt/pak01_dir.${build}.txt`, import.meta.url), 'utf8'))
  }));
  const scoped = { sections: { presets: manifest.sections.presets, removal: manifest.sections.removal } };
  const events = replayDrift(scoped, steps).map((event) => [event.build, event.changes.map((change) => `${change.change[0]} ${change.path}`)]);
  assert.deepEqual(events, [
    [6757, ['a particles/abilities/baba/baba_anim_reload.vpcf_c', 'm scripts/abilities.vdata_c', 'm scripts/npc_units.vdata_c']],
    [6769, ['m scripts/abilities.vdata_c', 'm scripts/npc_units.vdata_c']],
    [6779, ['a particles/weapon_fx/airheart/airheart_reload.vpcf_c', 'a particles/weapon_fx/airheart/airheart_reload_port.vpcf_c', 'm scripts/abilities.vdata_c', 'm scripts/npc_units.vdata_c']]
  ]);
});
