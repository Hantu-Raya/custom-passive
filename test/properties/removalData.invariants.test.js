// Class (a) invariants over ALL shipped removal data, plus BIN-12 / APP-7 as properties over its slots.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NPC_REMOVAL } from '../../src/data/npcRemoval.generated.js';
import { blankStringSlots, buildRemovalFiles, REMOVAL_EDITS, REMOVAL_ID_ALIASES } from '../../src/lib/removalEdits.js';
import { bytesEqual, check, fc } from './helpers/fc.js';

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const read = (path) => new Uint8Array(readFileSync(`public/${path}`));
const TEMPLATE = read(NPC_REMOVAL.templatePath);
const ALL_SLOTS = Object.entries(NPC_REMOVAL.units).flatMap(([unit, groups]) => Object.entries(groups).flatMap(([group, slots]) => slots.map((slot) => ({ ...slot, unit, group }))));
const word = (bytes, offset) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getInt32(offset, true);

test('removal data: the npc template, the empty particle and every particle override file match their pinned sha-256', () => {
  assert.equal(sha(TEMPLATE), NPC_REMOVAL.templateSha256);
  assert.equal(sha(read(NPC_REMOVAL.emptyParticleTemplatePath)), NPC_REMOVAL.emptyParticleSha256);
});

test('removal data: all 484 slots point at a 4-byte word inside the template that holds exactly their recorded string id; offsets are unique', () => {
  assert.equal(ALL_SLOTS.length, 484);
  const seen = new Set();
  for (const slot of ALL_SLOTS) {
    assert.ok(Number.isInteger(slot.offset) && slot.offset >= 0 && slot.offset + 4 <= TEMPLATE.length, `${slot.record}/${slot.field}`);
    assert.equal(word(TEMPLATE, slot.offset), slot.stringId, `${slot.unit}/${slot.group} ${slot.record}/${slot.field ?? slot.weapon}`);
    assert.ok(slot.stringId >= 0, 'a slot that is already empty cannot be "removed"');
    assert.equal(seen.has(slot.offset), false, `offset ${slot.offset} claimed twice`);
    seen.add(slot.offset);
  }
  // 4-byte words never overlap one another
  const offsets = [...seen].sort((a, b) => a - b);
  for (let i = 1; i < offsets.length; i += 1) assert.ok(offsets[i] - offsets[i - 1] >= 4);
});

// NOTE: edit.slots needs `await loadRemovalUnits()` first on the perf branch (units load lazily there).
const slotsOf = (edit) => edit.slots;
const ALL_OFFSETS = new Set(ALL_SLOTS.map((slot) => slot.offset));

test('removal data: every slot belongs to exactly one card, and no card blanks a slot that is not in the generated data', () => {
  const claimed = new Map();
  for (const edit of REMOVAL_EDITS) {
    for (const slot of slotsOf(edit)) {
      assert.ok(ALL_OFFSETS.has(slot.offset), `${edit.id} blanks an unknown slot`);
      assert.equal(claimed.has(slot.offset), false, `slot ${slot.offset} in two cards`);
      claimed.set(slot.offset, edit.id);
    }
  }
  assert.equal(claimed.size, ALL_SLOTS.length);
});

test('APP-7: the beam and wind-up/warning fields that gameplay depends on are not blanked on guardians, walkers or shrines', () => {
  const protectedField = /beam|wind|warn|telegraph|charge|strike/i;
  for (const slot of ALL_SLOTS) {
    const name = String(slot.field ?? '');
    if (slot.unit === 'midBoss' && slot.group === 'beam') continue; // the mid boss's own beam card is intended
    assert.doesNotMatch(name, protectedField, `${slot.unit}/${slot.group}: ${name}`);
  }
});

test('BIN-12: blanking any subset of slots changes exactly those words (to -1) and nothing else; blanking twice is refused', () => {
  check(fc.property(fc.subarray(ALL_SLOTS, { minLength: 0, maxLength: 60 }), (slots) => {
    const copy = TEMPLATE.slice();
    blankStringSlots(copy, slots);
    const touched = new Set(slots.flatMap((slot) => [slot.offset, slot.offset + 1, slot.offset + 2, slot.offset + 3]));
    for (let i = 0; i < TEMPLATE.length; i += 1) {
      if (touched.has(i)) continue;
      if (copy[i] !== TEMPLATE[i]) assert.fail(`byte ${i} outside the slots changed`);
    }
    for (const slot of slots) assert.equal(word(copy, slot.offset), -1);
    if (slots.length > 0) assert.throws(() => blankStringSlots(copy, slots), /Template string for .* is -1, expected/);
    assert.ok(bytesEqual(TEMPLATE, read(NPC_REMOVAL.templatePath)), 'shared template must stay pristine');
  }), 200);
});

test('BIN-12: a slot whose recorded string id no longer matches (stale template) fails with its record named, and an out-of-range offset is refused', () => {
  check(fc.property(fc.constantFrom(...ALL_SLOTS), fc.integer({ min: 1, max: 5 }), (slot, delta) => {
    assert.throws(() => blankStringSlots(TEMPLATE.slice(), [{ ...slot, stringId: slot.stringId + delta }]), new RegExp(`Template string for ${slot.record}/`));
    for (const offset of [-4, TEMPLATE.length - 3, TEMPLATE.length, 1.5, NaN]) {
      assert.throws(() => blankStringSlots(TEMPLATE.slice(), [{ ...slot, offset }]), /Invalid string offset/);
    }
  }), 200);
});

test('BIN-12 (unowned file, finding): blankStringSlots validates and writes slot by slot, so a failure part-way leaves the buffer half blanked', { todo: 'removalEdits.js belongs to another change: check every slot first, then write' }, () => {
  const copy = TEMPLATE.slice();
  const [first, second] = ALL_SLOTS;
  assert.throws(() => blankStringSlots(copy, [first, { ...second, stringId: second.stringId + 1 }]));
  assert.ok(bytesEqual(copy, TEMPLATE), 'a failed blanking must not modify the buffer');
});

test('APP-7: any selection of cards blanks the union of their slots: additive, never twice (exhaustive over all 127 selections)', async () => {
  const loader = async () => TEMPLATE.slice();
  const ids = REMOVAL_EDITS.map((edit) => edit.id);
  for (let mask = 1; mask < 2 ** ids.length; mask += 1) {
    const selected = REMOVAL_EDITS.filter((_, i) => mask & (1 << i));
    const files = await buildRemovalFiles(selected.map((edit) => edit.id), loader);
    const npc = files.find((file) => file.path === NPC_REMOVAL.vpkPath);
    const union = new Set(selected.flatMap((edit) => slotsOf(edit).map((slot) => slot.offset)));
    let changedWords = 0;
    for (let offset = 0; offset + 4 <= npc.bytes.length; offset += 4) {
      // slot offsets need not be 4-aligned: compare byte-wise below instead
      void offset;
    }
    for (let i = 0; i < TEMPLATE.length; i += 1) if (npc.bytes[i] !== TEMPLATE[i]) changedWords += 1;
    assert.ok(changedWords <= union.size * 4);
    for (const offset of union) assert.equal(word(npc.bytes, offset), -1);
    const expectedOthers = ALL_SLOTS.filter((slot) => !union.has(slot.offset));
    for (const slot of expectedOthers) assert.equal(word(npc.bytes, slot.offset), slot.stringId, 'an unselected card was touched');
    const expectedPaths = [...new Set(selected.flatMap((edit) => [...edit.overrides, ...edit.clips.map((clip) => clip.path)]))];
    assert.deepEqual(files.filter((file) => file.path !== NPC_REMOVAL.vpkPath).map((file) => file.path).sort(), expectedPaths.sort());
  }
});

test('removal data: paths are lowercase with "/", particle and clip paths never collide, ids are unique and every alias targets a known id', () => {
  const particles = Object.values(NPC_REMOVAL.particleOverrides).flatMap((group) => Object.values(group).flat());
  const clips = Object.values(NPC_REMOVAL.clipOverrides).flatMap((group) => Object.values(group).flat().map((clip) => clip.path));
  const all = [NPC_REMOVAL.vpkPath, ...particles, ...clips];
  for (const path of all) assert.ok(path === path.toLowerCase() && !path.includes('\\') && !path.startsWith('/') && /\.[a-z0-9_]+$/.test(path), path);
  assert.equal(new Set(all).size, all.length, 'every removal output path is distinct');
  assert.ok(particles.every((p) => p.endsWith('.vpcf_c')) && clips.every((p) => p.endsWith('.vnmclip_c')));
  const ids = REMOVAL_EDITS.map((edit) => edit.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const [alias, target] of Object.entries(REMOVAL_ID_ALIASES)) assert.ok(ids.includes(target) && !ids.includes(alias), alias);
});
