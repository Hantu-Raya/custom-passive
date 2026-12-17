import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { NPC_REMOVAL_UNITS } from '../src/data/npcRemovalUnits.generated.js';
import { CARDS, buildFromSteamInf } from '../scripts/game-drift.mjs';
import { driftIssue, driftStatus, manifestPins, withTriage } from '../scripts/lib/gameDrift.mjs';
import { TRIAGE_TEXTS, classifyDrift, predictRemoval, triageLines, unitFieldsOf } from '../scripts/lib/gameDriftClassify.mjs';
import { readGameManifest } from '../scripts/lib/gameManifest.mjs';
import { parseKv3Text, walkKv3Text } from '../scripts/lib/kv3Text.mjs';

const manifest = readGameManifest();
const pins = manifestPins(manifest);
const PINNED = JSON.parse(readFileSync('scripts/removalPins.json', 'utf8'));
const BEFORE = { pins: PINNED, unitFields: unitFieldsOf(NPC_REMOVAL_UNITS) };
const NPC_UNITS = 'scripts/npc_units.vdata_c';
const ABILITIES = 'scripts/abilities.vdata_c';
const HEROES = 'scripts/heroes.vdata_c';
const OVERRIDDEN = 'particles/abilities/baba/baba_anim_reload.vpcf_c';

// A change to a pinned path, with the uses the manifest records for it.
function change(file, kind = 'modified') {
  const pin = pins.get(file);
  assert.ok(pin, `${file} is not in the manifest`);
  return { path: file, change: kind, was: kind === 'added' ? null : { crc: pin.crc, size: pin.size }, now: kind === 'removed' ? null : { crc: 'ffff', size: 1 }, uses: pin.uses };
}

// The rules' output at a made-up build: the committed one with `edit` applied.
function after(edit = (value) => value) {
  const value = { pins: structuredClone(PINNED), unitFields: [...BEFORE.unitFields], bound: new Set(), particles: { [NPC_UNITS]: new Set(), [ABILITIES]: new Set() } };
  edit(value);
  return value;
}

const firstOf = (role, suffix) => [...pins].find(([file, pin]) => pin.uses.some((use) => use.role === role) && file.endsWith(suffix))[0];

test('the KV3 text reader handles the syntax GameTracking vdata uses', () => {
  const text = `<!-- kv3 encoding:text:version{e21c7f3c-8a33-41c5-9977-a76d3a32aa0d} format:generic:version{7412167c-06e9-4698-aff2-e63eb59037e7} -->
{
\t// a comment
\trecord_a =
\t{
\t\tm_flValue = -1.5e3
\t\tm_bFlag = true
\t\tm_Nothing = null
\t\tm_Range = [ -0.2, 0.2 ]
\t\tm_Particle = resource_name:"particles/x.vpcf"
\t\tm_Sub = subclass:
\t\t{
\t\t\t_class = "modifier_x"
\t\t}
\t\t"quoted key" = "a \\"b\\""
\t\tm_Long = """
line one
line two
"""
\t}
}`;
  const root = parseKv3Text(text);
  assert.equal(root.record_a.m_flValue, -1500);
  assert.equal(root.record_a.m_bFlag, true);
  assert.equal(root.record_a.m_Nothing, null);
  assert.deepEqual(root.record_a.m_Range, [-0.2, 0.2]);
  assert.equal(root.record_a['quoted key'], 'a "b"');
  assert.equal(root.record_a.m_Long, 'line one\nline two');
  const seen = [];
  walkKv3Text(root, (node) => seen.push([node.path.join('/'), node.type, node.flag]));
  assert.deepEqual(seen.find(([where]) => where === 'record_a/m_Particle'), ['record_a/m_Particle', 'string', 'resource_name']);
  assert.deepEqual(seen.find(([where]) => where === 'record_a/m_Sub/_class'), ['record_a/m_Sub/_class', 'string', null]);
  assert.deepEqual(seen.find(([where]) => where === 'record_a/m_Range/1'), ['record_a/m_Range/1', 'number', null]);
});

test('the KV3 text reader names the line of a syntax error', () => {
  assert.throws(() => parseKv3Text('{\n\ta = 1\n\tb 2\n}'), /line 3: expected = after b/);
  assert.throws(() => parseKv3Text('{ a = "open }'), /unterminated string/);
});

test('a vdata whose rules give the committed records is regen', () => {
  const triage = classifyDrift({ changes: [change(NPC_UNITS), change(ABILITIES)], before: BEFORE, after: after() });
  assert.equal(triage.class, 'regen');
  assert.deepEqual(triage.changes.map((item) => item.class), ['regen', 'regen']);
  assert.deepEqual(triage.pins, {});
});

test('a pin difference is review and says whether it is explained', () => {
  const triage = classifyDrift({
    changes: [change(ABILITIES)],
    before: BEFORE,
    after: after((value) => {
      value.pins['heroes.gun'].citadel_weapon_new_set = 9;
      value.bound.add('citadel_weapon_new_set');
    })
  });
  assert.equal(triage.class, 'review');
  assert.match(triage.changes[0].why, /heroes\.gun/);
  assert.equal(triage.pins['heroes.gun'].explained, true);
  assert.deepEqual(triageLines(triage, { files: false }), ['pins heroes.gun (explained: true): + citadel_weapon_new_set: 9']);
});

test('a heroes.vdata change is judged by the heroes pins diff, like abilities', () => {
  assert.deepEqual(change(HEROES).uses.map((use) => [use.section, use.role]), [['removal', 'read']]);
  const same = classifyDrift({ changes: [change(HEROES)], before: BEFORE, after: after() });
  assert.equal(same.class, 'regen');
  const released = classifyDrift({
    changes: [change(HEROES)],
    before: BEFORE,
    after: after((value) => {
      value.pins['heroes.released'].hero_new = 1;
    })
  });
  assert.equal(released.class, 'review');
  assert.match(released.changes[0].why, /heroes\.released/);
  assert.equal(released.pins['heroes.released'].explained, true);
  const owner = classifyDrift({
    changes: [change(HEROES)],
    before: BEFORE,
    after: after((value) => {
      const gun = Object.keys(value.pins['heroes.owners'])[0];
      value.pins['heroes.owners'][gun] = 'hero_someone_else';
    })
  });
  assert.equal(owner.pins['heroes.owners'].explained, false);
});

test('a unit slot that moved with the same counts is review', () => {
  const triage = classifyDrift({
    changes: [change(NPC_UNITS)],
    before: BEFORE,
    after: after((value) => {
      value.unitFields[0] = value.unitFields[0].replace(/ .*/, ' m_moved/field');
    })
  });
  assert.equal(triage.class, 'review');
  assert.match(triage.changes[0].why, /unit fields moved/);
});

test('text the rules refuse is review, never regen', () => {
  const triage = classifyDrift({ changes: [change(NPC_UNITS)], before: BEFORE, after: { error: 'heroes.zipline found nothing in x' } });
  assert.equal(triage.class, 'review');
  assert.match(triage.changes[0].why, /could not run the rules .*found nothing/);
  const noBaseline = classifyDrift({ changes: [change(NPC_UNITS)], before: { error: 'old build' }, after: after() });
  assert.equal(noBaseline.class, 'review');
});

test('files without rules of their own get the class of what they are', () => {
  const cases = [
    [change(firstOf('patched-from', '.vnmclip_c')), 'review', /clip/],
    [change(firstOf('patched-from', '.vmat_c')), 'review', /material/],
    [change('particles/generic/null.vpcf_c'), 'review', /empty particle/],
    [change('scripts/snow_carvers.vdata_c'), 'review', /replaces this file whole/],
    [change(firstOf('patched-from', '.vnmclip_c'), 'removed'), 'review', /gone/],
    [change(OVERRIDDEN), 'regen', /empty particle in its place/],
    [change(OVERRIDDEN, 'added'), 'regen', /empty particle in its place/],
    [change(OVERRIDDEN, 'removed'), 'review', /does nothing now/],
    [change(firstOf('asset', '.vtex_c')), 'regen', /image or font|Shop input/],
    [change(firstOf('read', '.vxml_c')), 'regen', /Shop input/],
    [change(firstOf('read', '.vxml_c'), 'added'), 'regen', /Shop input/],
    [change(firstOf('read', '.vxml_c'), 'removed'), 'review', /Shop input is gone/]
  ];
  for (const [item, name, why] of cases) {
    const [result] = classifyDrift({ changes: [item], before: BEFORE, after: after() }).changes;
    assert.equal(result.class, name, `${item.change} ${item.path}`);
    assert.match(result.why, why, `${item.change} ${item.path}`);
  }
});

test('a vdata naming an overridden particle is stop until that referrer is reviewed', () => {
  const named = after((value) => value.particles[ABILITIES].add(OVERRIDDEN));
  const triage = classifyDrift({ changes: [change(ABILITIES)], before: BEFORE, after: named, overridden: { [OVERRIDDEN]: ['models/x.vmdl_c'] } });
  assert.equal(triage.class, 'stop');
  assert.deepEqual(triage.stop, [{ path: OVERRIDDEN, vdata: ABILITIES }]);
  assert.equal(triage.changes[0].class, 'stop');
  const reviewed = classifyDrift({ changes: [change(ABILITIES)], before: BEFORE, after: named, overridden: { [OVERRIDDEN]: ['models/x.vmdl_c', ABILITIES] } });
  assert.equal(reviewed.class, 'regen');
});

test('candidates are a note, not a class', () => {
  const triage = classifyDrift({ changes: [change(NPC_UNITS)], before: BEFORE, after: after(), candidates: [{ path: 'particles/x_reload.vpcf_c', card: 'hero-effects' }] });
  assert.equal(triage.class, 'regen');
  assert.deepEqual(triageLines(triage), ['note: candidate particles/x_reload.vpcf_c (hero-effects)']);
});

test('the drift issue shows the triage per file and the stop steps', () => {
  const directory = new Map([...pins].filter(([, pin]) => pin.crc !== null).map(([file, pin]) => [file, { crc: pin.crc, size: pin.size }]));
  directory.set(ABILITIES, { crc: 'ffff', size: 1 });
  const status = driftStatus({ manifest, directory, cards: CARDS, gt: { commit: 'abcdef0123', time: '2026-12-20T10:00:00Z', build: 9999 } });
  const regen = withTriage(status, classifyDrift({ changes: [change(ABILITIES)], before: BEFORE, after: after() }));
  assert.equal(regen.changes[0].class, 'regen');
  const regenIssue = driftIssue(regen, CARDS);
  assert.match(regenIssue, /\| Triage \|/);
  assert.match(regenIssue, /## Triage: regen/);
  assert.match(regenIssue, /npm run update:game/);

  const named = after((value) => value.particles[ABILITIES].add(OVERRIDDEN));
  const stop = withTriage(status, classifyDrift({ changes: [change(ABILITIES)], before: BEFORE, after: named, overridden: { [OVERRIDDEN]: [] } }));
  const stopIssue = driftIssue(stop, CARDS);
  assert.match(stopIssue, /## Triage: stop/);
  assert.match(stopIssue, new RegExp(`- stop ${OVERRIDDEN} is named by ${ABILITIES}`));
  assert.match(stopIssue, /Do not run `update:game`/);
  assert.doesNotMatch(stopIssue, /npm run doctor/);
  assert.doesNotMatch(stopIssue, /game-update\//);
  assert.match(regenIssue, /game-update\/9999/);

  // Without a triage the issue is as before.
  assert.doesNotMatch(driftIssue(status, CARDS), /Triage/);
});

// The rules on GameTracking's text give exactly what the generator committed, at the build the manifest records.
// Needs a GameTracking clone (../gt-deadlock or GAMETRACKING_REPO) whose HEAD is that build.
test('the rules on GameTracking text match the committed data at the manifest build', (t) => {
  const clone = process.env.GAMETRACKING_REPO || path.resolve('..', 'gt-deadlock');
  if (!existsSync(path.join(clone, '.git'))) return t.skip('No GameTracking clone');
  const git = (args) => execFileSync('git', ['-C', clone, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const build = buildFromSteamInf(git(['show', 'HEAD:game/citadel/steam.inf']));
  if (build !== manifest.sections.removal.clientVersion) return t.skip(`GameTracking HEAD is build ${build}, the manifest ${manifest.sections.removal.clientVersion}`);
  const predicted = predictRemoval(Object.fromEntries(Object.entries(TRIAGE_TEXTS).map(([name, { gt }]) => [name, git(['show', `HEAD:${gt}`])])));
  assert.deepEqual(predicted.pins, PINNED);
  assert.deepEqual(predicted.unitFields, BEFORE.unitFields);
  const review = JSON.parse(readFileSync('scripts/particleReview.json', 'utf8'));
  const overridden = Object.fromEntries(Object.entries(review.overrides).map(([file, entry]) => [file, entry.referencedBy || []]));
  assert.deepEqual(classifyDrift({ changes: [change(NPC_UNITS)], before: BEFORE, after: predicted, overridden }).stop, []);
});
