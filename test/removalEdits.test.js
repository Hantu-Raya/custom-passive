import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { zstdDecompressSync } from 'node:zlib';
import { DEADLOCK_ITEMS } from '../src/data/deadlockItems.generated.js';
import { NPC_REMOVAL } from '../src/data/npcRemoval.generated.js';
import { assertCompletePassiveFlagOffsets, readPassiveFlagTemplate } from '../src/lib/source2PassiveFlags.js';
import { buildCompressedCustomPassivePackage, buildCustomPassivePackage, OUTPUT_VDATA_PATH } from '../src/lib/packageBuilder.js';
import { parseSource2Blocks, uncompressSource2Resource } from '../src/lib/source2BinaryKv3.js';
import { KV3_EMPTY_STRING_ID, KV3_TYPE, walkBinaryKv3Strings } from '../src/lib/source2Kv3Walker.js';
import { decompressLz4Block } from '../src/lib/lz4Block.js';
import { lz4LiteralBlock, readClipScales, zeroScaleClip } from '../src/lib/zeroScaleClip.js';
import { compressSource2Resource, uncompressSource2ResourceZstd } from '../src/lib/source2ResourceCompression.js';
import { abilitiesEditsFor, blankAbilitiesFields, bulletTrailText, keptHeroesWithBlankTrailIn, loadRemovalUnits, buildRemovalFiles, buildTracerRemovalVdata, describeFilePaths, mergeIntoCustomPassiveVpk, patchAbilitiesInFiles, patchAbilitiesVdata, releasedHeroes, REMOVAL_EDITS, REMOVAL_ID_ALIASES } from '../src/lib/removalEdits.js';
import { loadRemovalSelection, pickRemovalsForYes, REMOVAL_SELECTION_KEY } from '../src/lib/removalSelection.js';
import { patchKv3Doubles } from '../src/lib/patchKv3Doubles.js';
import { readVpk } from '../src/lib/vpkReader.js';
import { writeVpk } from '../src/lib/vpkWriter.js';

// The slot data loads on demand in the browser; the tests read edit.slots and call edit.patch directly.
await loadRemovalUnits();

const TEMPLATE_URL = new URL(`../public/${NPC_REMOVAL.templatePath}`, import.meta.url);
const ABILITIES_URL = new URL('fixtures/templates/custom_passive/scripts/abilities.vdata_c.template', import.meta.url);
const TROOPERS = ['trooper_base', 'trooper_zipline_container', 'trooper_normal', 'trooper_medic', 'trooper_melee'];
const ALL_IDS = REMOVAL_EDITS.map((edit) => edit.id);
const SNOW_IN_SEASON = ALL_IDS.includes('snow');
const FILE_PATHS = Object.values(NPC_REMOVAL.fileOverrides).flatMap((unit) => Object.values(unit).flat()).map((file) => file.path);

// Independent reading of the template: which trooper string nodes each effect means.
const EFFECT_KEYS = {
  tracers: (p) => p.length === 4 && p[1] === 'm_mapWeaponInfos' && p[3] === 'm_szBulletTravelTracerParticle',
  muzzleFlash: (p) => p.length === 4 && p[1] === 'm_mapWeaponInfos' && p[3] === 'm_szMuzzleFlashEffectName',
  meleeSwing: (p) => p.length === 2 && p[1] === 'm_MeleeSwingParticle'
};

function effectNodes(bytes, effect) {
  const nodes = [];
  walkBinaryKv3Strings(bytes, (node) => {
    if (/^trooper_/.test(node.path[0]) && EFFECT_KEYS[effect](node.path)) nodes.push(node);
  });
  return nodes;
}

function allStrings(bytes) {
  const nodes = [];
  walkBinaryKv3Strings(bytes, (node) => nodes.push(`${node.path.join('/')}=${node.value}`));
  return nodes;
}

async function template() {
  return new Uint8Array(await readFile(TEMPLATE_URL));
}

test('removal template matches its metadata for every trooper effect', async () => {
  const bytes = await template();
  assert.equal(createHash('sha256').update(bytes).digest('hex'), NPC_REMOVAL.templateSha256);
  for (const effect of Object.keys(EFFECT_KEYS)) {
    const found = effectNodes(bytes, effect)
      .filter((node) => node.value !== '')
      .map((node) => ({ record: node.path[0], weapon: node.path.length === 4 ? node.path[2] : null, field: node.path.slice(1).join('/'), offset: node.slotOffset, stringId: node.stringId, value: node.value }));
    assert.deepEqual(found, NPC_REMOVAL.units.troopers[effect].map((slot) => ({ ...slot })), effect);
  }
  for (const effect of ['tracers', 'muzzleFlash']) {
    assert.deepEqual([...new Set(NPC_REMOVAL.units.troopers[effect].map((slot) => slot.record))], TROOPERS, effect);
    assert.deepEqual(new Set(NPC_REMOVAL.units.troopers[effect].map((slot) => slot.weapon)), new Set(['primary', 'boss']), effect);
  }
  // Only the melee trooper swings; the others already have an empty swing.
  assert.deepEqual(NPC_REMOVAL.units.troopers.meleeSwing.map((slot) => slot.record), ['trooper_melee']);
  assert.ok(effectNodes(bytes, 'meleeSwing').filter((node) => node.path[0] !== 'trooper_melee').every((node) => node.value === ''));
});

test('each removal blanks only its own values', async () => {
  const bytes = await template();
  const before = allStrings(bytes);
  for (const edit of REMOVAL_EDITS) {
    const patched = edit.patch(new Uint8Array(bytes));
    const after = allStrings(patched);
    const differing = before.filter((entry, index) => entry !== after[index]);
    assert.equal(differing.length, edit.slots.length, edit.id);
    const allowed = new Set(edit.slots.flatMap((slot) => [0, 1, 2, 3].map((delta) => slot.offset + delta)));
    for (let index = 0; index < bytes.byteLength; index += 1) {
      if (bytes[index] !== patched[index]) assert.ok(allowed.has(index), `${edit.id} changed byte ${index}`);
    }
  }
});

test('the trooper removal blanks all three effects, 21 values and nothing else', async () => {
  const bytes = await template();
  const [file] = await buildRemovalFiles(['trooper-effects'], async () => bytes);
  for (const effect of Object.keys(EFFECT_KEYS)) {
    const nodes = effectNodes(file.bytes, effect);
    assert.ok(nodes.every((node) => node.value === '' && (node.stringId === KV3_EMPTY_STRING_ID)), effect);
  }
  const after = allStrings(file.bytes);
  const differing = allStrings(bytes).filter((entry, index) => entry !== after[index]);
  assert.equal(differing.length, 21);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), NPC_REMOVAL.templateSha256, 'the loaded template must not be patched in place');
});

// Independent reading of the template for the building and jungle cards: which strings each card must blank.
const NULL_PARTICLE = 'particles/generic/null.vpcf';
const weaponKey = (key) => (p) => p.length === 4 && p[1] === 'm_mapWeaponInfos' && p[3] === key;
const ownKey = (...keys) => (p) => p.length === 2 && keys.includes(p[1]);
const surfaceSpark = (p) => p.length === 6 && p[1] === 'm_mapWeaponInfos' && p[3] === 'm_mapImpactEffects' && p[5] === 'm_strParticle';
const SHOTS = [weaponKey('m_szBulletTravelTracerParticle'), weaponKey('m_szMuzzleFlashEffectName'), weaponKey('m_strWeaponImpactEffect'), (p) => surfaceSpark(p) && p[4] !== 'flesh'];
const UNIT_CARDS = {
  'guardian-effects': {
    unit: 'guardians',
    records: (r) => ['npc_boss_tier1', 'alt_npc_boss_tier1', 'npc_barrack_boss', 'npc_barrack_boss_amber', 'npc_barrack_boss_sapphire'].includes(r),
    // The beam toward a Guardian's target stays; the check below fails if it changes.
    // The base Guardian's melee wind-up (m_MeleeActivateParticle) stays, like the lane Guardians' wind-ups.
    keys: [...SHOTS, ownKey('m_MeleeSwingParticle')],
    count: 38
  },
  'walker-effects': {
    unit: 'walkers',
    records: (r) => /^(alt_)?npc_boss_tier2(_weak)?$/.test(r),
    keys: [ownKey('m_MeleeActivateParticle', 'm_MeleeSwingParticle'), (p) => p.join('/').endsWith('/m_StaggerWatcherModifier/m_StaggeredModifier/m_strParticleEffect')],
    count: 12
  },
  'shrine-effects': { unit: 'shrines', records: (r) => r === 'destroyable_building', keys: [ownKey('m_AmberDeathParticle', 'm_SapphDeathParticle')], count: 2 },
  'patron-effects': {
    unit: 'patrons',
    records: (r) => /^(alt_)?npc_boss_tier3$/.test(r),
    keys: [
      (p) => p.length === 2 && /^m_(Amber|Sapph)(BeginDying|EffigyExplosion|TransformUpExplosion|DeathLargeExplosion|Phase2Ambient)Particle$|^m_PatronTransformDownEyeParticle$/.test(p[1]),
      (p) => p.length === 3 && p[1] === 'm_EffigyModifier' && /^m_(Amber|Sapph)EffigyEffect$/.test(p[2])
    ],
    count: 26
  },
  'jungle-effects': { unit: 'jungle', records: (r) => r.startsWith('neutral_'), keys: [...SHOTS, ownKey('m_DeathParticle')], count: 375 },
  'mid-boss-effects': { unit: 'midBoss', records: (r) => r === 'npc_super_neutral', keys: [...SHOTS, ownKey('m_BeamWeaponParticle', 'm_DyingSmallExplosion', 'm_DyingFinalExplosion')], count: 10 }
};

function stringNodes(bytes) {
  const nodes = [];
  walkBinaryKv3Strings(bytes, (node) => nodes.push(node));
  return nodes;
}

test('every recorded slot points at the string the template holds there', async () => {
  const byOffset = new Map(stringNodes(await template()).map((node) => [node.slotOffset, node]));
  for (const [unit, effects] of Object.entries(NPC_REMOVAL.units)) {
    for (const [effect, slots] of Object.entries(effects)) {
      assert.ok(slots.length > 0, `${unit}.${effect}`);
      for (const slot of slots) {
        const node = byOffset.get(slot.offset);
        assert.ok(node, `${unit}.${effect} @${slot.offset}`);
        assert.equal(node.path[0], slot.record);
        assert.equal(node.path.slice(1).join('/'), slot.field);
        assert.equal(node.stringId, slot.stringId);
        assert.equal(node.value, slot.value);
        assert.match(slot.value, /\.vpcf$/);
      }
    }
  }
});

test('each unit card blanks every effect it names on every record of that unit, and only those', async () => {
  const bytes = await template();
  const owner = new Map();
  for (const edit of REMOVAL_EDITS) {
    for (const slot of edit.slots) {
      assert.ok(!owner.has(slot.offset), `${edit.id} and ${owner.get(slot.offset)} both blank @${slot.offset}`);
      owner.set(slot.offset, edit.id);
    }
  }
  for (const [id, card] of Object.entries(UNIT_CARDS)) {
    const edit = REMOVAL_EDITS.find((candidate) => candidate.id === id);
    assert.ok(edit, id);
    assert.equal(edit.slots.length, card.count, id);
    assert.deepEqual(edit.slots, Object.values(NPC_REMOVAL.units[card.unit]).flat(), id);
    const before = stringNodes(bytes);
    const after = stringNodes(edit.patch(new Uint8Array(bytes)));
    for (const [index, node] of before.entries()) {
      const named = card.records(node.path[0]) && card.keys.some((match) => match(node.path));
      if (named && node.value !== NULL_PARTICLE) assert.equal(after[index].value, '', `${id} left ${node.path.join('/')}`);
      else assert.equal(after[index].value, node.value, `${id} changed ${node.path.join('/')}`);
    }
  }
});

test('the jungle card covers every jungle camp and keeps blood on hit heroes', async () => {
  const bytes = await template();
  const camps = new Set(stringNodes(bytes).map((node) => node.path[0]).filter((record) => record.startsWith('neutral_')));
  assert.ok(camps.size >= 40, `${camps.size} jungle records`);
  const jungle = NPC_REMOVAL.units.jungle;
  assert.deepEqual(new Set(jungle.tracers.map((slot) => slot.record)), camps);
  assert.deepEqual(new Set(jungle.death.map((slot) => slot.record)), new Set([...camps].filter((record) => record !== 'neutral_sinners_sacrifice')));
  for (const unit of ['guardians', 'jungle', 'midBoss']) {
    assert.ok(NPC_REMOVAL.units[unit].hitSpark.every((slot) => !slot.field.includes('/flesh/')), unit);
  }
  const [file] = await buildRemovalFiles(['jungle-effects', 'guardian-effects', 'mid-boss-effects'], async () => bytes);
  const blood = stringNodes(file.bytes).filter((node) => surfaceSpark(node.path) && node.path[4] === 'flesh' && /^(neutral_|npc_super_neutral|npc_boss_tier1|npc_barrack_boss)/.test(node.path[0]));
  assert.ok(blood.length > 40);
  assert.ok(blood.every((node) => node.value === 'particles/blood_impact/blood_impact_red_01.vpcf'));
});

test('all nine cards together patch one npc_units.vdata_c that still round-trips', async () => {
  const bytes = await template();
  const [file, ...rest] = await buildRemovalFiles(ALL_IDS, async () => bytes);
  // The rest are the particle, clip and whole-file overrides, compiled already.
  assert.ok(rest.every((other) => other.compiled && (other.path.startsWith('particles/') || other.path.endsWith('.vnmclip_c') || FILE_PATHS.includes(other.path))));
  assert.equal(file.path, NPC_REMOVAL.vpkPath);
  assert.equal(file.compiled, false);
  // Eight while the snow is out of season.
  assert.equal(ALL_IDS.length, SNOW_IN_SEASON ? 9 : 8);
  const patched = stringNodes(file.bytes);
  // Lane and base Guardians keep their beam even with every card picked.
  const stock = stringNodes(bytes);
  const guardianBeams = stock.flatMap((node, index) => (/^(alt_)?npc_(boss_tier1|barrack_boss)/.test(node.path[0]) && node.path[1] === 'm_BeamWeaponParticle' ? [[node, patched[index]]] : []));
  assert.equal(guardianBeams.length, 5);
  for (const [before, after] of guardianBeams) {
    assert.match(before.value, /beam\.vpcf$/, before.path[0]);
    assert.equal(after.value, before.value, before.path[0]);
  }
  const differing = stock.filter((node, index) => node.value !== patched[index].value);
  assert.equal(differing.length, REMOVAL_EDITS.reduce((sum, edit) => sum + edit.slots.length, 0));
  const restored = uncompressSource2Resource(await compressSource2Resource(file.bytes), { decompressZstd: zstdDecompressSync });
  assert.deepEqual(stringNodes(restored).map((node) => node.value), stringNodes(file.bytes).map((node) => node.value));
});

test('patching a template that does not match the recorded string ids fails', async () => {
  const once = buildTracerRemovalVdata({ templateBytes: await template() });
  assert.throws(() => buildTracerRemovalVdata({ templateBytes: once }), /expected 86|expected 93/);
});

test('compressed patch round-trips through zstd with every effect still empty', async () => {
  const bytes = await template();
  const [file] = await buildRemovalFiles(ALL_IDS, async () => bytes);
  const compressed = await compressSource2Resource(file.bytes);
  assert.ok(compressed.byteLength < bytes.byteLength);
  const restored = uncompressSource2Resource(compressed, { decompressZstd: zstdDecompressSync });
  for (const effect of Object.keys(EFFECT_KEYS)) assert.ok(effectNodes(restored, effect).every((node) => node.value === ''), effect);
});

test('merge keeps the user abilities.vdata_c byte-for-byte and adds npc_units.vdata_c', async () => {
  const abilities = buildCustomPassivePackage({
    templateBytes: new Uint8Array(await readFile(ABILITIES_URL)),
    selectedItemIds: ['upgrade_headshot_booster']
  });
  const userPak = writeVpk(abilities.files);
  const npcUnits = buildTracerRemovalVdata({ templateBytes: await template() });
  const merged = mergeIntoCustomPassiveVpk({ vpkBytes: userPak, files: [{ path: NPC_REMOVAL.vpkPath, bytes: npcUnits }] });
  assert.deepEqual(merged.replaced, []);
  const byPath = new Map(readVpk(writeVpk(merged.files)).map((file) => [file.path, file.bytes]));
  assert.deepEqual([...byPath.keys()].sort(), [OUTPUT_VDATA_PATH, NPC_REMOVAL.vpkPath].sort());
  assert.deepEqual(byPath.get(OUTPUT_VDATA_PATH), abilities.vdataBytes);
  assert.deepEqual(byPath.get(NPC_REMOVAL.vpkPath), npcUnits);

  const again = mergeIntoCustomPassiveVpk({ vpkBytes: writeVpk(merged.files), files: [{ path: NPC_REMOVAL.vpkPath, bytes: npcUnits }] });
  assert.deepEqual(again.replaced, [NPC_REMOVAL.vpkPath]);
  assert.equal(again.files.length, 2);
});

test('merge rejects a VPK that is not a Custom Passive build', () => {
  const pak = writeVpk([{ path: 'scripts/heroes.vdata_c', bytes: new Uint8Array([1, 2, 3]) }]);
  assert.throws(() => mergeIntoCustomPassiveVpk({ vpkBytes: pak, files: [] }), /no scripts\/abilities\.vdata_c/);
});

test('buildRemovalFiles loads each target once and rejects an empty or unknown selection', async () => {
  const bytes = await template();
  const loads = [];
  const files = await buildRemovalFiles(ALL_IDS, async (target) => { loads.push(target.vpkPath); return bytes; });
  assert.deepEqual(loads, [NPC_REMOVAL.vpkPath, NPC_REMOVAL.emptyParticle, ...CLIPS.map((clip) => clip.path), ...FILE_PATHS]);
  // npc_units, 42 particle overrides, 5 clips and 3 whole files. Out of season the snow card's override and files are not built.
  assert.equal(files.length, SNOW_IN_SEASON ? 1 + 12 + 30 + 5 + 3 : 1 + 12 + 29 + 5);
  await assert.rejects(buildRemovalFiles([], async () => new Uint8Array()), /Pick at least one removal/);
  await assert.rejects(buildRemovalFiles(['nope'], async () => new Uint8Array()), /Unknown removal: nope/);
});

test('every removal names a shipped base-game icon and one plain sentence per effect', async () => {
  for (const edit of REMOVAL_EDITS) {
    const icon = await readFile(new URL(`../public/${edit.icon}`, import.meta.url));
    assert.ok(icon.byteLength > 0, edit.id);
    assert.ok(edit.changes.length > 0, edit.id);
  }
  // Each card shows its own unit, no stand-ins.
  assert.equal(new Set(REMOVAL_EDITS.map((edit) => edit.icon)).size, REMOVAL_EDITS.length);
  const trooper = REMOVAL_EDITS.find((edit) => edit.id === 'trooper-effects');
  assert.deepEqual(trooper.changes.map((change) => change.label), ['Bullet trail', 'Muzzle flash', 'Melee swing']);
  assert.equal(trooper.slots.length, 21);
});

test('player-facing removal text uses no file, key or record names', () => {
  // "Mid-Boss" is the unit's in-game name; a bare "boss" is the weapon key.
  const devWords = /m_[A-Za-z]|vdata|vpcf|npc_units|trooper_[a-z]|neutral_|tier[123]|\.vpk|\bprimary\b|(?<!Mid-)\bboss\b|particle|slot/i;
  const texts = REMOVAL_EDITS.flatMap((edit) => [edit.title, edit.question, edit.summary, edit.scope, edit.note, edit.units, ...edit.changes.flatMap((change) => [change.label, change.text])]);
  for (const text of texts) assert.doesNotMatch(text, devWords, text);
});

test('picks saved by earlier versions of the page map to the trooper removal', () => {
  const store = new Map();
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: (key) => (store.has(key) ? store.get(key) : null), setItem: (key, value) => store.set(key, String(value)) };
  try {
    const known = new Set(ALL_IDS);
    for (const legacy of [['trooper-tracers'], ['trooper-muzzle-flash', 'trooper-melee-swing'], ['trooper-tracers', 'gone-removal']]) {
      store.set(REMOVAL_SELECTION_KEY, JSON.stringify(legacy));
      assert.deepEqual(loadRemovalSelection(known, REMOVAL_ID_ALIASES), ['trooper-effects'], legacy.join(','));
      assert.deepEqual(pickRemovalsForYes(ALL_IDS, known, REMOVAL_ID_ALIASES), ['trooper-effects'], legacy.join(','));
    }
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});

test('Yes keeps the saved picks, and picks every removal only when nothing was saved', () => {
  const store = new Map();
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: (key) => (store.has(key) ? store.get(key) : null), setItem: (key, value) => store.set(key, String(value)) };
  try {
    const known = new Set(ALL_IDS);
    assert.deepEqual(pickRemovalsForYes(ALL_IDS, known), ALL_IDS);
    assert.deepEqual(JSON.parse(store.get(REMOVAL_SELECTION_KEY)), [...ALL_IDS].sort());
    store.set(REMOVAL_SELECTION_KEY, JSON.stringify(['trooper-effects']));
    assert.deepEqual(pickRemovalsForYes(ALL_IDS, known), ['trooper-effects']);
    store.set(REMOVAL_SELECTION_KEY, '[]');
    assert.deepEqual(pickRemovalsForYes(ALL_IDS, known), []);
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});

// The particle overrides: effects set on the Guardian and Walker models and animation clips.
const EMPTY_PARTICLE_URL = new URL(`../public/${NPC_REMOVAL.emptyParticleTemplatePath}`, import.meta.url);
const OVERRIDES = {
  'guardian-effects': [
    'particles/trooper/tier1_boss_head_ambient.vpcf_c',
    'particles/trooper/tier1_boss_head_ambient_friendly.vpcf_c',
    'particles/trooper/tier1_boss_head_ambient_start.vpcf_c',
    'particles/npc/tier1boss/tier1boss_melee.vpcf_c',
    'particles/npc/tier1boss/tier1boss_melee_stomp_hit.vpcf_c',
    'particles/npc/tier1boss/tier1boss_melee_staff.vpcf_c',
    'particles/npc/tier1boss/tier1boss_melee_staff_backswing.vpcf_c'
  ],
  'walker-effects': ['particles/npc/tier2boss/tier2_boss_head_ambient.vpcf_c', 'particles/npc/tier2boss/tier2_boss_head_enemy_ambient.vpcf_c'],
  'shrine-effects': ['particles/npc/shrine/shrine_sapphire_ambient_smoke.vpcf_c'],
  'patron-effects': ['particles/npc/patron_amber/patron_amber_core_wood_debris.vpcf_c'],
  snow: ['particles/environment/winter/winter_shop_open_ambient_snow_machine.vpcf_c']
};

// Loads any removal target from public/, as the page does: npc_units, the empty particle, a patched clip.
async function loadByTarget(target) {
  return new Uint8Array(await readFile(new URL(`../public/${target.templatePath}`, import.meta.url)));
}

test('Guardian, Walker, Shrine and Patron cards replace their model effects with the stock empty particle, and only those', async () => {
  const empty = new Uint8Array(await readFile(EMPTY_PARTICLE_URL));
  assert.equal(createHash('sha256').update(empty).digest('hex'), NPC_REMOVAL.emptyParticleSha256);
  assert.ok(empty.byteLength < 2048, `${empty.byteLength} bytes`);
  for (const edit of REMOVAL_EDITS.filter((entry) => entry.id !== 'hero-effects')) {
    assert.deepEqual([...edit.overrides].sort(), [...(OVERRIDES[edit.id] || [])].sort(), edit.id);
  }
  // Wind-ups warn of a strike, so they stay.
  const all = REMOVAL_EDITS.flatMap((edit) => edit.overrides);
  for (const windUp of ['tier1boss_melee_start', 'tier1boss_melee_staff_start', 'tier1boss_melee_stomp.vpcf_c']) {
    assert.ok(!all.some((overridePath) => overridePath.includes(windUp)), windUp);
  }
  const files = await buildRemovalFiles(['guardian-effects', 'walker-effects'], loadByTarget);
  assert.equal(files[0].path, NPC_REMOVAL.vpkPath);
  const overrides = files.filter((file) => file.path.startsWith('particles/'));
  assert.deepEqual(overrides.map((file) => file.path).sort(), [...OVERRIDES['guardian-effects'], ...OVERRIDES['walker-effects']].sort());
  for (const file of overrides) {
    assert.equal(file.compiled, true);
    assert.deepEqual(file.bytes, empty, file.path);
  }
  const troopers = await buildRemovalFiles(['trooper-effects', 'jungle-effects'], loadByTarget);
  assert.deepEqual(troopers.map((file) => file.path), [NPC_REMOVAL.vpkPath]);
});

test('the hero card replaces only hero gun reload effects, and brings no npc_units.vdata_c', async () => {
  const hero = REMOVAL_EDITS.find((edit) => edit.id === 'hero-effects');
  assert.equal(hero.overrides.length, 30);
  assert.equal(new Set(hero.overrides).size, 30);
  for (const overridePath of hero.overrides) {
    assert.match(overridePath, /^particles\/(abilities|weapon_fx)\/[a-z]+\/[a-z0-9_]*reload[a-z0-9_]*\.vpcf_c$/, overridePath);
  }
  // Reload items keep their effects; Doorman's plain reload effect also plays on parry, so it stays.
  for (const kept of ['items/instant_reload', 'upgrades/active_reload', 'fire_rate_buff_reload_pulse', 'doorman/doorman_anim_reload.vpcf_c']) {
    assert.ok(!hero.overrides.some((overridePath) => overridePath.includes(kept)), kept);
  }
  // 18 heroes, by particle folder.
  assert.equal(new Set(hero.overrides.map((overridePath) => overridePath.split('/')[2])).size, 18);
  const empty = new Uint8Array(await readFile(EMPTY_PARTICLE_URL));
  const files = await buildRemovalFiles(['hero-effects'], loadByTarget);
  assert.deepEqual(files.map((file) => file.path).sort(), [...hero.overrides].sort());
  for (const file of files) {
    assert.equal(file.compiled, true);
    assert.deepEqual(file.bytes, empty, file.path);
  }
});

const PRESET_ABILITIES = ['passive-only', 'passive-and-active', 'passive-and-active-no-behavior']
  .map((preset) => new URL(`../public/templates/gamebanana/${preset}/scripts/abilities.vdata_c.template`, import.meta.url));
const WALKER_GUN = 'citadel_weapon_bosstier2_set';

// Built the way the Shop builds it: with the template's own passive-flag offsets.
async function shopAbilities(templateUrl) {
  const templateBytes = new Uint8Array(await readFile(templateUrl));
  const validIds = new Set(DEADLOCK_ITEMS.map((item) => item.id));
  const { offsets } = readPassiveFlagTemplate(templateBytes, validIds);
  assertCompletePassiveFlagOffsets(offsets, validIds);
  const built = await buildCompressedCustomPassivePackage({ templateBytes, selectedItemIds: ['upgrade_headshot_booster'], offsets });
  return built.files.find((file) => file.path === OUTPUT_VDATA_PATH).bytes;
}

for (const [cardId, gunRecord] of [['walker-effects', WALKER_GUN], ['patron-effects', 'citadel_weapon_bosstier3_set']]) test(`the ${cardId} card blanks its gun in a Shop build of every preset, nothing else`, async () => {
  assert.deepEqual(abilitiesEditsFor(ALL_IDS.filter((id) => !['walker-effects', 'patron-effects', 'hero-effects'].includes(id))), []);
  const edits = abilitiesEditsFor([cardId]);
  assert.deepEqual(edits.map((edit) => edit.record), [gunRecord]);
  assert.equal(edits[0].fields.length, 9);
  assert.ok(edits[0].fields.every((field) => !field.includes('/flesh/')));
  for (const templateUrl of PRESET_ABILITIES) {
    const compiled = await shopAbilities(templateUrl);
    const before = await uncompressSource2ResourceZstd(compiled);
    const patched = await patchAbilitiesVdata(compiled, edits);
    const after = await uncompressSource2ResourceZstd(patched);
    assert.equal(after.byteLength, before.byteLength);
    const beforeNodes = stringNodes(before);
    const afterNodes = stringNodes(after);
    const changed = beforeNodes.filter((node, index) => node.value !== afterNodes[index].value);
    assert.deepEqual(changed.map((node) => node.path.slice(1).join('/')).sort(), [...edits[0].fields].sort(), templateUrl.pathname);
    assert.ok(changed.every((node) => node.path[0] === gunRecord));
    assert.ok(afterNodes.filter((node) => node.path[0] === gunRecord && node.path.includes('flesh') && node.path.at(-1) === 'm_strParticle').every((node) => node.value === 'particles/blood_impact/blood_impact_red_01.vpcf'));
    // Every other byte, the Shop's item flags included, is untouched; only the KV3 header's compressed size
    // (DATA + 52, kept after uncompressing) follows the new compression.
    const dataOffset = parseSource2Blocks(before).find((block) => block.type === 'DATA').offset;
    const allowed = new Set([...changed.map((node) => node.slotOffset), dataOffset + 52].flatMap((offset) => [0, 1, 2, 3].map((delta) => offset + delta)));
    for (let index = 0; index < before.byteLength; index += 1) {
      if (before[index] !== after[index]) assert.ok(allowed.has(index), `byte ${index}`);
    }
    // A build that went through Removal before patches again without changes.
    const again = await uncompressSource2ResourceZstd(await patchAbilitiesVdata(patched, edits));
    assert.deepEqual(again, after);
  }
});

test('the hero card blanks hero gun, melee and zipline effects in a Shop build of every preset, nothing else', async () => {
  const edits = abilitiesEditsFor(['hero-effects']);
  const hero = REMOVAL_EDITS.find((edit) => edit.id === 'hero-effects');
  assert.equal(hero.target, null);
  const wanted = new Set(edits.flatMap((edit) => edit.fields.map((field) => `${edit.record}/${field}`)));
  assert.equal(wanted.size, 785 + 266 + 8);
  const keep = /(\/flesh\/|m_HoldBeginEffect|Parry|m_MeleeAttackParticle|m_MeleeActivateParticle|m_ZipLinePreviewParticle|KnockdownProtection)/;
  assert.ok([...wanted].every((key) => !keep.test(key) && !/^(upgrade_|citadel_weapon_bosstier|citadel_weapon_base_defense_turret)/.test(key)));
  for (const templateUrl of PRESET_ABILITIES) {
    const compiled = await shopAbilities(templateUrl);
    const before = await uncompressSource2ResourceZstd(compiled);
    const patched = await patchAbilitiesVdata(compiled, edits);
    const after = await uncompressSource2ResourceZstd(patched);
    assert.equal(after.byteLength, before.byteLength);
    const beforeNodes = stringNodes(before);
    const afterNodes = stringNodes(after);
    const changed = beforeNodes.filter((node, index) => node.value !== afterNodes[index].value);
    assert.deepEqual(changed.map((node) => node.path.join('/')).sort(), [...wanted].sort(), templateUrl.pathname);
    // Read independently of the generated list: every hero gun has no trail or muzzle flash left, every hero
    // melee no light or heavy swing, and the zipline no tether; the warnings and blood are untouched.
    let checked = 0;
    afterNodes.forEach((node, index) => {
      const key = node.path.join('/');
      const record = node.path[0];
      const gone = (/^citadel_weapon_(?!bosstier|base_defense_turret)/.test(record) && /\/m_mapWeaponInfos\/[^/]+\/(m_szBulletTravelTracerParticle|m_szMuzzleFlashEffectName)$/.test(key))
        || (/^(citadel_ability|ability)_melee_/.test(record) && /\/m_mapAttacks\/EAttackType_(Light|Heavy)\/m_Melee(Swing|Impact)Particle$/.test(key))
        || (record === 'citadel_ability_zip_line' && /\/m_ZipLineTether(Start|Attach)?Particle$/.test(key));
      if (gone) {
        assert.equal(node.value, '', key);
        checked += 1;
      }
      if (keep.test(key) && beforeNodes[index].value.endsWith('.vpcf')) assert.equal(node.value, beforeNodes[index].value, key);
    });
    assert.ok(checked > 400, `${checked} independently checked slots`);
    // Every other byte is untouched but the KV3 header's compressed size.
    const dataOffset = parseSource2Blocks(before).find((block) => block.type === 'DATA').offset;
    const allowed = new Set([...changed.map((node) => node.slotOffset), dataOffset + 52].flatMap((offset) => [0, 1, 2, 3].map((delta) => offset + delta)));
    for (let index = 0; index < before.byteLength; index += 1) {
      if (before[index] !== after[index]) assert.ok(allowed.has(index), `byte ${index}`);
    }
    // Together with the boss cards, every edit lands on one copy.
    const all = await uncompressSource2ResourceZstd(await patchAbilitiesVdata(compiled, abilitiesEditsFor(ALL_IDS)));
    assert.equal(stringNodes(all).filter((node, index) => node.value !== beforeNodes[index].value).length, wanted.size + 18);
    const again = await uncompressSource2ResourceZstd(await patchAbilitiesVdata(patched, edits));
    assert.deepEqual(again, after);
  }
});

test('Kept heroes keep their Bullet trail in a Shop build of every preset, every other hero and gun stays blanked', async () => {
  const everything = abilitiesEditsFor(['hero-effects']);
  assert.deepEqual(abilitiesEditsFor(['hero-effects'], []), everything);
  const owners = NPC_REMOVAL.heroGunOwners;
  const heroes = NPC_REMOVAL.heroList;
  const ids = new Set(heroes.map((entry) => entry.id));
  assert.deepEqual(releasedHeroes().slice(0, 5).map((entry) => entry.name), ['Abrams', 'Baba', 'Bebop', 'Billy', 'Calico']);
  const kept = ['hero_yamato', 'hero_werewolf', 'hero_atlas', 'hero_nurse', 'hero_deadpack'];
  for (const id of kept) assert.ok(ids.has(id), id);
  assert.ok(heroes.find((entry) => entry.id === 'hero_yamato').guns.length > 1);
  assert.ok(heroes.find((entry) => entry.id === 'hero_werewolf').guns.length > 1);
  const TRAIL_KEYS = ['m_szBulletTravelTracerParticle', 'm_szSelfBulletTravelTracerParticle', 'm_szChargedBulletTravelTracerParticle'];
  const trail = { test: (field) => TRAIL_KEYS.includes(field.split('/').at(-1)) };
  const keptGuns = new Set(heroes.filter((entry) => kept.includes(entry.id)).flatMap((entry) => entry.guns));
  const edits = abilitiesEditsFor(['hero-effects'], kept);
  const keys = (list) => new Set(list.flatMap((edit) => edit.fields.map((field) => `${edit.record}/${field}`)));
  const survivors = [...keys(everything)].filter((key) => !keys(edits).has(key));
  assert.equal(new Set(survivors.map((key) => key.split("/")[0])).size, keptGuns.size, JSON.stringify(survivors));
  // Literal keys for a gun with a Self trail (Nurse), a Charged trail (Deadpack) and a plain one (Yamato).
  const gunKeys = (record) => survivors.filter((key) => key.startsWith(`${record}/`)).sort();
  assert.deepEqual(gunKeys('citadel_weapon_nurse_set'), [
    'citadel_weapon_nurse_set/m_mapWeaponInfos/primary/m_szBulletTravelTracerParticle',
    'citadel_weapon_nurse_set/m_mapWeaponInfos/primary/m_szSelfBulletTravelTracerParticle'
  ]);
  assert.deepEqual(gunKeys('ability_deadpack_primary_weapon_charge'), [
    'ability_deadpack_primary_weapon_charge/m_mapWeaponInfos/primary/m_szBulletTravelTracerParticle',
    'ability_deadpack_primary_weapon_charge/m_mapWeaponInfos/primary/m_szChargedBulletTravelTracerParticle'
  ]);
  assert.deepEqual(gunKeys('citadel_weapon_yamato_set'), ['citadel_weapon_yamato_set/m_mapWeaponInfos/primary/m_szBulletTravelTracerParticle']);
  for (const key of survivors) {
    assert.ok(trail.test(key) && keptGuns.has(key.split('/')[0]), key);
  }
  // every trail field of a kept hero's gun is among them, every other field of those guns is still edited
  for (const edit of everything) {
    const has = edit.fields.filter((field) => trail.test(field)).length;
    const left = (edits.find((other) => other.record === edit.record)?.fields || []).filter((field) => trail.test(field)).length;
    assert.equal(left, keptGuns.has(edit.record) ? 0 : has, edit.record);
  }
  assert.ok(everything.some((edit) => owners[edit.record] === null && edit.fields.some((field) => trail.test(field))), 'a gun with no hero');
  assert.ok(edits.some((edit) => owners[edit.record] === null && edit.fields.some((field) => trail.test(field))), 'still blanked');
  for (const templateUrl of PRESET_ABILITIES) {
    const compiled = await shopAbilities(templateUrl);
    const before = stringNodes(await uncompressSource2ResourceZstd(compiled));
    const patched = await uncompressSource2ResourceZstd(await patchAbilitiesVdata(compiled, edits));
    const full = await uncompressSource2ResourceZstd(await patchAbilitiesVdata(compiled, everything));
    const after = stringNodes(patched);
    const afterFull = stringNodes(full);
    const changed = new Set(before.filter((node, index) => node.value !== after[index].value).map((node) => node.path.join('/')));
    const changedFull = new Set(before.filter((node, index) => node.value !== afterFull[index].value).map((node) => node.path.join('/')));
    assert.deepEqual([...changed].sort(), [...changedFull].filter((key) => !survivors.includes(key)).sort(), templateUrl.pathname);
    before.forEach((node, index) => {
      const key = node.path.join('/');
      if (survivors.includes(key)) assert.equal(after[index].value, node.value, key);
    });
    assert.ok(survivors.some((key) => before.find((node) => node.path.join('/') === key)?.value !== ''), 'a surviving trail is a real effect');
    assert.equal(patched.byteLength, full.byteLength);
  }
});

test('the snow card replaces the snow and snowfall materials and the snow carvers, and silences the shop snow machine', { skip: !SNOW_IN_SEASON && 'snow is out of season' }, async () => {
  const snow = REMOVAL_EDITS.find((edit) => edit.id === 'snow');
  assert.equal(snow.target, null);
  assert.deepEqual(snow.abilities, []);
  assert.deepEqual([...snow.overrides], ['particles/environment/winter/winter_shop_open_ambient_snow_machine.vpcf_c']);
  assert.deepEqual(snow.files.map((file) => file.path).sort(), ['materials/dev/citadel_snow.vmat_c', 'materials/dev/citadel_snowfall.vmat_c', 'scripts/snow_carvers.vdata_c']);
  const files = new Map((await buildRemovalFiles(['snow'], loadByTarget)).map((file) => [file.path, file]));
  assert.deepEqual([...files.keys()].sort(), [...snow.overrides, ...snow.files.map((file) => file.path)].sort());
  for (const file of files.values()) assert.equal(file.compiled, true);
  for (const file of snow.files) {
    assert.equal(createHash('sha256').update(files.get(file.path).bytes).digest('hex'), file.templateSha256, file.path);
  }
  // The material: DATA rewritten uncompressed, with g_flMaxHeight = -1e9 and g_flMaxSnowDepth = 0 (stock 4932.13 and 6).
  const doubles = (bytes, value) => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let count = 0;
    for (let index = 0; index + 8 <= bytes.byteLength; index += 1) if (view.getFloat64(index, true) === value) count += 1;
    return count;
  };
  const vmat = files.get('materials/dev/citadel_snow.vmat_c').bytes;
  assert.equal(doubles(vmat, -1e9), 1);
  assert.equal(doubles(vmat, 6), 0);
  assert.equal(new DataView(vmat.buffer, vmat.byteOffset).getUint32(0, true), vmat.byteLength);
  // The falling flakes: g_flFarClip 1024 -> 1 culls every column and flake, g_flFlakeRadius 1.5 -> 0 sizes them to nothing.
  const snowfall = files.get('materials/dev/citadel_snowfall.vmat_c').bytes;
  assert.equal(doubles(snowfall, 1024), 0);
  assert.equal(doubles(snowfall, 1.5), 0);
  assert.equal(doubles(snowfall, 256), 2, 'g_flNearClip and g_flFlakeSpacing keep their stock 256');
  assert.equal(new DataView(snowfall.buffer, snowfall.byteOffset).getUint32(0, true), snowfall.byteLength);
  // The carvers: an empty list of the stock schema, nothing else.
  const carvers = files.get('scripts/snow_carvers.vdata_c').bytes;
  assert.ok(carvers.byteLength < 2048, `${carvers.byteLength} bytes`);
  assert.ok(Buffer.from(carvers).includes('CitadelSnowCarverDef_t'));
  assert.ok(!Buffer.from(carvers).includes('m_Stencil'));
});

test('patchKv3Doubles rewrites one double by its value and refuses a value it finds twice or not at all', { skip: !SNOW_IN_SEASON && 'snow is out of season' }, async () => {
  const snow = REMOVAL_EDITS.find((edit) => edit.id === 'snow');
  const vmat = new Uint8Array(await loadByTarget(snow.files.find((file) => file.path.endsWith('.vmat_c'))));
  const moved = patchKv3Doubles(vmat, [{ name: 'g_flMaxHeight', from: -1e9, to: 1234.5 }]);
  assert.equal(moved.byteLength, vmat.byteLength);
  assert.deepEqual(patchKv3Doubles(moved, [{ name: 'g_flMaxHeight', from: 1234.5, to: -1e9 }]), vmat);
  assert.throws(() => patchKv3Doubles(vmat, [{ name: 'missing', from: 98765.4321, to: 0 }]), /found 0 times/);
  const twice = patchKv3Doubles(moved, [{ name: 'g_flMaxHeight', from: 1234.5, to: 0 }]);
  assert.throws(() => patchKv3Doubles(twice, [{ name: 'zero', from: 0, to: 1 }]), /found [2-9]\d* times|found \d{2,} times/);
});

test('abilities edits find the file in a build and fail on a build without the Walker gun', async () => {
  const compiled = await shopAbilities(PRESET_ABILITIES[0]);
  const edits = abilitiesEditsFor(['walker-effects']);
  const patched = await patchAbilitiesInFiles([{ path: 'Scripts/Abilities.vdata_c', bytes: compiled }], edits);
  assert.equal(patched.path, 'Scripts/Abilities.vdata_c');
  await assert.rejects(patchAbilitiesInFiles([{ path: NPC_REMOVAL.vpkPath, bytes: compiled }], edits), /no scripts\/abilities\.vdata_c/);
  const bytes = await uncompressSource2ResourceZstd(compiled);
  assert.throws(() => blankAbilitiesFields(bytes, [{ record: 'citadel_weapon_gone', fields: ['m_x'] }]), /has no citadel_weapon_gone\/m_x; rebuild it on the Shop/);
});

test('status lines count override files instead of listing them', () => {
  assert.equal(describeFilePaths([NPC_REMOVAL.vpkPath]), NPC_REMOVAL.vpkPath);
  assert.equal(describeFilePaths([NPC_REMOVAL.vpkPath, ...OVERRIDES['walker-effects']]), `${NPC_REMOVAL.vpkPath} and 2 effect files`);
  assert.equal(describeFilePaths(['scripts/abilities.vdata_c', NPC_REMOVAL.vpkPath, OVERRIDES['walker-effects'][0]]), `scripts/abilities.vdata_c, ${NPC_REMOVAL.vpkPath} and 1 effect file`);
});

// The zero-scale death clips: the body vanishes as the death starts and stays gone.
const CLIPS = Object.values(NPC_REMOVAL.clipOverrides).flatMap((unit) => Object.values(unit).flat());

test('Guardian and Walker cards ship their death clips with every bone at scale 0', async () => {
  assert.deepEqual(CLIPS.map((clip) => clip.path.split('/').pop()), ['t1_death_01.vnmclip_c', 't1_death_02_fall_fwd.vnmclip_c', 't1_death_02_fall_back.vnmclip_c', 'death.vnmclip_c', 'death_end_loop.vnmclip_c']);
  const byCard = Object.fromEntries(REMOVAL_EDITS.map((edit) => [edit.id, edit.clips.map((clip) => clip.path)]));
  assert.deepEqual(byCard['guardian-effects'], NPC_REMOVAL.clipOverrides.guardians.body.map((clip) => clip.path));
  assert.deepEqual(byCard['walker-effects'], NPC_REMOVAL.clipOverrides.walkers.body.map((clip) => clip.path));
  for (const id of ALL_IDS.filter((other) => other !== 'guardian-effects' && other !== 'walker-effects')) assert.deepEqual(byCard[id], [], id);
  for (const clip of CLIPS) {
    const bytes = await loadByTarget(clip);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), clip.templateSha256, clip.path);
    const { scales } = readClipScales(bytes);
    assert.equal(scales.length, clip.bones, clip.path);
    assert.ok(scales.every((node) => node.type === KV3_TYPE.DOUBLE_ZERO), clip.path);
    assert.ok(clip.path.startsWith(clip.path.includes('tier_01') ? 'models/npc/boss_tier_01_brazier_guardian/clips/' : 'models/npc/boss_tier_02_sun_walker_v2/dmx/animation/'));
  }
  // A clip that is already zeroed is refused rather than patched twice.
  const zeroed = await loadByTarget(CLIPS[0]);
  assert.throws(() => zeroScaleClip(zeroed), /scale is not 1\.0/);
  const files = await buildRemovalFiles(['walker-effects'], loadByTarget);
  const clipFiles = files.filter((file) => file.path.endsWith('.vnmclip_c'));
  assert.deepEqual(clipFiles.map((file) => file.path), NPC_REMOVAL.clipOverrides.walkers.body.map((clip) => clip.path));
  assert.ok(clipFiles.every((file) => file.compiled));
});

test('literal-only LZ4 blocks decode back to their input at every length boundary', () => {
  for (const length of [0, 1, 14, 15, 16, 269, 270, 271, 17014]) {
    const input = Uint8Array.from({ length }, (_, index) => (index * 31 + 7) & 0xff);
    assert.deepEqual(new Uint8Array(decompressLz4Block(lz4LiteralBlock(input), length)), input, String(length));
  }
});

test('status lines count animation files too', () => {
  assert.equal(describeFilePaths([NPC_REMOVAL.vpkPath, OVERRIDES['walker-effects'][0], ...CLIPS.map((clip) => clip.path)]), `${NPC_REMOVAL.vpkPath}, 1 effect file and 5 animation files`);
});

test('the Bullet trail sentence names Kept heroes after "except", or the heroes that lose the trail once more than five are kept', () => {
  const ids = ['h_a', 'h_b', 'h_c', 'h_d', 'h_e', 'h_f', 'h_g', 'h_h'];
  const heroes = ids.map((id, index) => ({ id, name: `Hero ${'ABCDEFGH'[index]}` }));
  const base = 'Hero shots leave no bullet trail, for every hero and their alternate fire, your own shots included';
  assert.equal(bulletTrailText([], heroes), `${base}.`);
  assert.equal(bulletTrailText(['h_c', 'h_a'], heroes), `${base}, except Hero A and Hero C.`);
  assert.equal(bulletTrailText(['h_a', 'h_b', 'h_c', 'h_d', 'h_e'], heroes), `${base}, except Hero A, Hero B, Hero C, Hero D and Hero E.`);
  assert.equal(
    bulletTrailText(ids.slice(0, 6), heroes),
    'Hero shots leave no bullet trail for Hero G and Hero H, with their alternate fire, your own shots included.'
  );
  assert.equal(
    bulletTrailText(ids, heroes),
    'No hero loses its bullet trail: every hero is kept, their alternate fire and your own shots included.'
  );
  // The real roster: sorted display names, and no Kept hero is the sentence as it was.
  assert.equal(bulletTrailText([]), `${base}.`);
  assert.equal(bulletTrailText(['hero_baba', 'hero_atlas']), `${base}, except Abrams and Baba.`);
});

test('a Kept id that is not in the Hero list keeps nothing, even when it owns a gun', () => {
  const everything = abilitiesEditsFor(['hero-effects']);
  const owned = Object.entries(NPC_REMOVAL.heroGunOwners).filter(([, owner]) => owner === 'hero_gunslinger');
  assert.ok(owned.length > 0, 'hero_gunslinger owns a gun but is not in the Hero list');
  assert.ok(!NPC_REMOVAL.heroList.some((entry) => entry.id === 'hero_gunslinger'));
  assert.deepEqual(abilitiesEditsFor(['hero-effects'], ['hero_gunslinger']), everything);
  assert.deepEqual(abilitiesEditsFor(['hero-effects'], ['hero_gunslinger', 'hero_nope']), everything);
});

test('a build already patched with Hero effects shows which Kept heroes lost their Bullet trail, read from its bytes', async () => {
  const ids = NPC_REMOVAL.heroList.map((entry) => entry.id);
  for (const templateUrl of PRESET_ABILITIES) {
    const compiled = await shopAbilities(templateUrl);
    assert.deepEqual(await keptHeroesWithBlankTrailIn(compiled, ids), [], 'a fresh Shop build has every trail');
    const patched = await patchAbilitiesVdata(compiled, abilitiesEditsFor(['hero-effects'], ['hero_yamato']));
    const gone = await keptHeroesWithBlankTrailIn(patched, ids);
    assert.ok(!gone.includes('hero_yamato'), 'a hero patched as Kept still has its trail');
    for (const id of ['hero_atlas', 'hero_nurse', 'hero_deadpack']) assert.ok(gone.includes(id), id);
    // Re-uploaded: Yamato kept this time lost it in an earlier build that removed everything.
    const full = await patchAbilitiesVdata(compiled, abilitiesEditsFor(['hero-effects']));
    assert.deepEqual((await keptHeroesWithBlankTrailIn(full, ['hero_yamato', 'hero_atlas'])).sort(), ['hero_atlas', 'hero_yamato']);
    assert.deepEqual(await keptHeroesWithBlankTrailIn(full, []), []);
  }
});
