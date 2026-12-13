// The npc_units.vdata_c rules, shared by the Removal generator (scripts/generate-removal-template.mjs) and the page's
// own-game mode: which records belong to each unit, where each effect's particle strings sit, and how to find the
// string slots to blank in a compiled npc_units.vdata_c. How many slots each record has is pinned in
// scripts/removalPins.json (`units.<unit>.<effect>`), not here.
import { decompressLz4Block } from './lz4Block.js';
import { patchKv3Doubles } from './patchKv3Doubles.js';
import { uncompressSource2Resource } from './source2BinaryKv3.js';
import { KV3_TYPE, walkBinaryKv3Strings } from './source2Kv3Walker.js';

// Values that already draw nothing: there is nothing to remove.
export const ALREADY_BLANK = new Set(['', 'particles/generic/null.vpcf']);

// Lane troopers ("minions"). Jungle neutral_trooper_* records are not lane troopers.
const ALL_TROOPERS = Object.freeze(['trooper_base', 'trooper_zipline_container', 'trooper_normal', 'trooper_medic', 'trooper_melee']);
// Lane Guardians (alt_ is the same unit in the other map layout) and the Guardians at each base.
const LANE_GUARDIANS = Object.freeze(['npc_boss_tier1', 'alt_npc_boss_tier1']);
const BASE_GUARDIANS = Object.freeze(['npc_barrack_boss', 'npc_barrack_boss_amber', 'npc_barrack_boss_sapphire']);
const WALKERS = Object.freeze(['npc_boss_tier2', 'alt_npc_boss_tier2', 'npc_boss_tier2_weak', 'alt_npc_boss_tier2_weak']);

export const unitPinKey = (unit, effect) => `units.${unit}.${effect}`;

// Matchers take a node path: [record, ...keys].
export const weaponKey = (key) => (p) => p.length === 4 && p[1] === 'm_mapWeaponInfos' && p[3] === key;
export const ownKeys = (...keys) => (p) => p.length === 2 && keys.includes(p[1]);
const nestedKey = (...keys) => (p) => p.length === keys.length + 1 && keys.every((key, index) => p[index + 1] === key);
// Where a shot lands: the weapon's impact effect and the spark per surface. Flesh (blood on a hit hero) stays.
export const hitSpark = (p) => p[1] === 'm_mapWeaponInfos'
  && ((p.length === 4 && p[3] === 'm_strWeaponImpactEffect') || (p.length === 6 && p[3] === 'm_mapImpactEffects' && p[4] !== 'flesh' && p[5] === 'm_strParticle'));
const TRACERS = Object.freeze({ id: 'tracers', match: weaponKey('m_szBulletTravelTracerParticle') });
const MUZZLE_FLASH = Object.freeze({ id: 'muzzleFlash', match: weaponKey('m_szMuzzleFlashEffectName') });
const HIT_SPARK = Object.freeze({ id: 'hitSpark', match: hitSpark });
const BEAM = Object.freeze({ id: 'beam', match: ownKeys('m_BeamWeaponParticle') });

// One group per unit (one Removal card each). Each effect says where its particle strings sit. Which records have
// them, and how many each, is pinned in scripts/removalPins.json under `units.<unit>.<effect>` (record -> count, 0
// for a record where the effect is already blank in stock). A game update that adds or drops a record, or changes
// a count, stops for review instead of shipping a partial edit. Compiled records carry every key themselves, so
// blanking never falls back to a parent.
// `records` lists a unit's records; `recordPattern` takes every matching record (jungle camps come and go, so a
// camp shaped like the pinned ones is an "explained" pins change an agent may accept).
export const UNITS = Object.freeze([
  {
    id: 'troopers',
    records: ALL_TROOPERS,
    effects: [
      TRACERS,
      MUZZLE_FLASH,
      // Only the melee trooper swings; the ranged troopers' swing is blank in stock.
      { id: 'meleeSwing', match: ownKeys('m_MeleeSwingParticle') }
    ]
  },
  {
    id: 'guardians',
    records: [...LANE_GUARDIANS, ...BASE_GUARDIANS],
    effects: [
      TRACERS,
      MUZZLE_FLASH,
      HIT_SPARK,
      // The Guardian beam (m_BeamWeaponParticle) stays: the user wants to keep seeing who a Guardian is aiming at.
      // Base Guardians' melee hit. Their wind-up (m_MeleeActivateParticle) stays: it warns of the strike, like the
      // lane Guardians' wind-ups (see PARTICLE_OVERRIDES).
      { id: 'meleeSwing', match: ownKeys('m_MeleeSwingParticle') }
    ]
  },
  {
    id: 'walkers',
    records: WALKERS,
    effects: [
      { id: 'meleeSwing', match: ownKeys('m_MeleeActivateParticle', 'm_MeleeSwingParticle') },
      { id: 'stagger', match: nestedKey('m_StaggerWatcherModifier', 'm_StaggeredModifier', 'm_strParticleEffect') }
    ]
  },
  {
    id: 'shrines',
    records: ['destroyable_building'],
    effects: [{ id: 'destruction', match: ownKeys('m_AmberDeathParticle', 'm_SapphDeathParticle') }]
  },
  {
    id: 'patrons',
    records: ['npc_boss_tier3', 'alt_npc_boss_tier3'],
    effects: [{
      id: 'death',
      // Both teams' Patron: start of dying, effigy blast, transform beams, core blast, final explosion.
      match: ownKeys(
        'm_AmberBeginDyingParticle', 'm_AmberEffigyExplosionParticle', 'm_AmberTransformUpExplosionParticle', 'm_AmberDeathLargeExplosionParticle',
        'm_SapphBeginDyingParticle', 'm_SapphEffigyExplosionParticle', 'm_SapphTransformUpExplosionParticle', 'm_SapphDeathLargeExplosionParticle',
        'm_PatronTransformDownEyeParticle'
      )
    }, {
      // The glow around the Patron in its second phase, both teams.
      id: 'phaseTwoGlow',
      match: ownKeys('m_AmberPhase2AmbientParticle', 'm_SapphPhase2AmbientParticle')
    }, {
      // The flame (Amber) and obelisk (Sapphire) effects on the effigies.
      id: 'effigies',
      match: (p) => p.length === 3 && p[1] === 'm_EffigyModifier' && ['m_AmberEffigyEffect', 'm_SapphEffigyEffect'].includes(p[2])
    }]
  },
  {
    id: 'jungle',
    recordPattern: /^neutral_/,
    effects: [
      TRACERS,
      MUZZLE_FLASH,
      HIT_SPARK,
      // Sinner's Sacrifice already dies without a burst (pinned at 0).
      { id: 'death', match: ownKeys('m_DeathParticle') }
    ]
  },
  {
    id: 'midBoss',
    records: ['npc_super_neutral'],
    effects: [
      TRACERS,
      MUZZLE_FLASH,
      HIT_SPARK,
      BEAM,
      { id: 'death', match: ownKeys('m_DyingSmallExplosion', 'm_DyingFinalExplosion') }
    ]
  }
]);


// Every record name in a compiled npc_units.vdata_c, for units given by recordPattern.
function recordNames(template) {
  const names = new Set();
  walkBinaryKv3Strings(template, (node) => names.add(node.path[0]));
  return [...names];
}

// The string slots of every unit effect in `template` (an uncompressed npc_units.vdata_c), and the pins they imply:
// { slots: { unit: { effect: [slot] } }, pins: { 'units.<unit>.<effect>': { record: count } } }. A record whose
// values are all blank in stock is pinned at 0. Throws on a value that is not a particle string.
export function collectUnitSlots(template) {
  const names = recordNames(template);
  const units = UNITS.map((unit) => ({ ...unit, records: unit.records || names.filter((name) => unit.recordPattern.test(name)) }));
  const unitByRecord = new Map(units.flatMap((unit) => unit.records.map((record) => [record, unit])));
  const slots = Object.fromEntries(units.map((unit) => [unit.id, Object.fromEntries(unit.effects.map((effect) => [effect.id, []]))]));
  const counts = Object.fromEntries(units.flatMap((unit) => unit.effects.map((effect) => [unitPinKey(unit.id, effect.id), {}])));
  walkBinaryKv3Strings(template, (node) => {
    const unit = unitByRecord.get(node.path[0]);
    if (!unit) return;
    for (const effect of unit.effects) {
      if (!effect.match(node.path)) continue;
      const where = `${unit.id}.${effect.id} ${node.path.join('/')}`;
      if (node.type !== KV3_TYPE.STRING) throw new Error(`${where} is type ${node.type}, expected string`);
      const count = counts[unitPinKey(unit.id, effect.id)];
      count[node.path[0]] = count[node.path[0]] || 0;
      // Already blank in stock (e.g. m_MeleeSwingParticle on the ranged troopers): nothing to remove.
      if (ALREADY_BLANK.has(node.value)) continue;
      if (!node.value.endsWith('.vpcf')) throw new Error(`${where} is ${JSON.stringify(node.value)}, expected a particle`);
      count[node.path[0]] += 1;
      slots[unit.id][effect.id].push({
        record: node.path[0],
        weapon: node.path[1] === 'm_mapWeaponInfos' ? node.path[2] : null,
        field: node.path.slice(1).join('/'),
        offset: node.slotOffset,
        stringId: node.stringId,
        value: node.value
      });
    }
  });
  for (const unit of units) {
    if (unit.records.length === 0) throw new Error(`Stock npc_units.vdata_c has no ${unit.id} records`);
  }
  const sortedRecords = (map) => Object.fromEntries(Object.entries(map).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return { slots, pins: Object.fromEntries(Object.entries(counts).map(([key, map]) => [key, sortedRecords(map)])) };
}

// Units whose effects in `pins` (from collectUnitSlots) all match `pinned` (scripts/removalPins.json):
// { unit: true | [mismatched keys] }. A unit with any mismatch must not be built from that file.
export function unitsMatchingPins(pins, pinned) {
  const result = {};
  for (const unit of UNITS) {
    const bad = unit.effects.map((effect) => unitPinKey(unit.id, effect.id)).filter((key) => {
      const now = pins[key] || {};
      const was = pinned[key] || {};
      const records = new Set([...Object.keys(now), ...Object.keys(was)]);
      return [...records].some((record) => now[record] !== was[record]);
    });
    result[unit.id] = bad.length === 0 ? true : bad;
  }
  return result;
}

// Snow (FILE_OVERRIDES in the generator). snow_carvers is replaced by a committed empty file of the same schema;
// the two materials are stock with float parameters changed, nothing else.
export const SNOW_CARVERS = 'scripts/snow_carvers.vdata_c';
export const SNOW_CARVER_SCHEMA = 'CitadelSnowCarverDef_t';
export const SNOW_VMAT = 'materials/dev/citadel_snow.vmat_c';
export const SNOWFALL_VMAT = 'materials/dev/citadel_snowfall.vmat_c';
export const MATERIAL_EDITS = Object.freeze({
  [SNOW_VMAT]: Object.freeze({ g_flMaxHeight: -1.0e9, g_flMaxSnowDepth: 0.0 }),
  [SNOWFALL_VMAT]: Object.freeze({ g_flFarClip: 1.0, g_flFlakeRadius: 0.0 })
});

// Materials carry a resource version (the uint16 after the header version 12) that the strict block parser refuses;
// for reading only, a copy with it cleared parses the same way.
function plain(resource) {
  const copy = Uint8Array.from(resource);
  const view = new DataView(copy.buffer);
  if (view.getUint16(4, true) === 12) view.setUint16(6, 0, true);
  return uncompressSource2Resource(copy, { decompressLz4: decompressLz4Block });
}

// The stored value of each float material parameter (m_floatParams[i] = { m_name, m_flValue }) -> { name: value }.
export function materialFloats(resource) {
  const bytes = plain(resource);
  const names = new Map();
  const slots = new Map();
  walkBinaryKv3Strings(bytes, (node) => {
    if (node.path.at(-1) === 'm_name' && node.path[0] === 'm_floatParams') names.set(node.path.slice(0, -1).join('/'), node.value);
  }, {
    onScalar: (node) => {
      if (node.path.at(-1) === 'm_flValue' && node.path[0] === 'm_floatParams' && node.type === KV3_TYPE.DOUBLE) slots.set(node.path.slice(0, -1).join('/'), node.slotOffset);
    }
  });
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = {};
  for (const [key, name] of names) if (slots.has(key)) out[name] = view.getFloat64(slots.get(key), true);
  return out;
}

// A stock snow material with MATERIAL_EDITS applied, found by name in the player's own file.
export function patchSnowMaterial(filePath, stock) {
  const edits = MATERIAL_EDITS[filePath];
  if (!edits) throw new Error(`${filePath} is not a patched material`);
  const floats = materialFloats(stock);
  return patchKv3Doubles(stock, Object.entries(edits).map(([name, to]) => {
    if (!(name in floats)) throw new Error(`${filePath} has no ${name}`);
    return { name, from: floats[name], to };
  }));
}

// The stock snow_carvers.vdata_c still has the schema the committed empty file was compiled from.
export function isSnowCarverFile(stock) {
  let found = false;
  walkBinaryKv3Strings(plain(stock), (node) => {
    if (node.path.length === 1 && node.path[0] === 'generic_data_type' && node.value === SNOW_CARVER_SCHEMA) found = true;
  });
  return found;
}
