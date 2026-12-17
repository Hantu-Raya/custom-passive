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


// The string slots of every unit effect, and the pins they imply:
// { slots: { unit: { effect: [slot] } }, pins: { 'units.<unit>.<effect>': { record: count } } }. A record whose
// values are all blank in stock is pinned at 0. Throws on a value that is not a particle string.
// `walkStrings(visit)` calls visit({ path, type, value, slotOffset?, stringId? }) (type 'string' for strings) for every string in the file: the
// binary walker over a compiled npc_units.vdata_c (collectUnitSlots), or a KV3 text tree (the drift triage).
export function collectUnitSlotsFrom(walkStrings) {
  const names = new Set();
  walkStrings((node) => names.add(node.path[0]));
  const units = UNITS.map((unit) => ({ ...unit, records: unit.records || [...names].filter((name) => unit.recordPattern.test(name)) }));
  const unitByRecord = new Map(units.flatMap((unit) => unit.records.map((record) => [record, unit])));
  const slots = Object.fromEntries(units.map((unit) => [unit.id, Object.fromEntries(unit.effects.map((effect) => [effect.id, []]))]));
  const counts = Object.fromEntries(units.flatMap((unit) => unit.effects.map((effect) => [unitPinKey(unit.id, effect.id), {}])));
  walkStrings((node) => {
    const unit = unitByRecord.get(node.path[0]);
    if (!unit) return;
    for (const effect of unit.effects) {
      if (!effect.match(node.path)) continue;
      const where = `${unit.id}.${effect.id} ${node.path.join('/')}`;
      if (node.type !== 'string') throw new Error(`${where} is type ${node.type}, expected string`);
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

// collectUnitSlotsFrom over a compiled (uncompressed) npc_units.vdata_c.
export function collectUnitSlots(template) {
  return collectUnitSlotsFrom((visit) => walkBinaryKv3Strings(template, (node) => visit({ ...node, type: node.type === KV3_TYPE.STRING ? 'string' : node.type })));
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
// Cards that only do something while a season is on, by unit. `files` are the stock files the card is built from:
// when pak01 lacks any of them the generator marks the card dormant (hidden, saved picks kept but not built) instead
// of failing, and pins the files as absent so their return shows up as drift. `convar` is the switch GameTracking
// dumps in DumpSource2/convars.txt; `on` is its default while the season runs. Valve can also flip it from the server,
// which gives no signal: the card then does nothing, which is harmless.
// To retire a season for good, delete the card and map its id to null in REMOVAL_ID_ALIASES (docs/game-update.md).
export const SEASONAL = Object.freeze({
  snow: Object.freeze({ id: 'winter-2026', convar: 'citadel_seasonal_snow', on: 'true', files: Object.freeze([SNOW_CARVERS, SNOW_VMAT, SNOWFALL_VMAT]) })
});

// { unit: { id, state: 'active' | 'dormant', missing: [path] } } from `has(path)`, whether pak01 has a file.
export function seasonalStates(has, seasonal = SEASONAL) {
  return Object.fromEntries(Object.entries(seasonal).map(([unit, entry]) => {
    const missing = entry.files.filter((file) => !has(file));
    return [unit, { id: entry.id, state: missing.length ? 'dormant' : 'active', missing }];
  }));
}

// The default of `name` in GameTracking's DumpSource2/convars.txt (`name value (flags)`), or null when the line is gone.
export function convarDefault(text, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped}[ \t]+(\\S+)[ \t]+\\(`, 'm').exec(text)?.[1] ?? null;
}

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

// A gun's bullet trail (also the own-view and charged-shot trails some heroes have), muzzle flash and where a shot
// lands (hitSpark). Blood on a hit hero stays.
export const gunEffects = (p) => weaponKey('m_szBulletTravelTracerParticle')(p) || weaponKey('m_szSelfBulletTravelTracerParticle')(p)
  || weaponKey('m_szChargedBulletTravelTracerParticle')(p) || weaponKey('m_szMuzzleFlashEffectName')(p) || hitSpark(p);
// Hero melee: the swing and hit of the light, heavy and air heavy attacks. The heavy wind-up (m_HoldBeginEffect,
// m_MeleeAttackParticle, m_MeleeActivateParticle) warns of the strike and stays, and so do the parry effects.
export const MELEE_ATTACKS = Object.freeze(['EAttackType_Light', 'EAttackType_Heavy', 'EAttackType_HeavyAir']);
export const meleeEffects = (p) => p.length === 4 && p[1] === 'm_mapAttacks' && MELEE_ATTACKS.includes(p[2])
  && (p[3] === 'm_MeleeSwingParticle' || p[3] === 'm_MeleeImpactParticle');
// Weapon-type records that are not a hero's gun: the Walker's and Patron's guns (their own cards), the base turret,
// and abilities that fire through a weapon record.
export const HERO_GUN_SKIP = Object.freeze(new Set([
  'citadel_weapon_bosstier2_set',
  'citadel_weapon_bosstier3_set',
  'citadel_weapon_base_defense_turret',
  'ability_artist_pullbrush',
  'ability_chessmaster_knightbuff_trigger',
  'ability_chessmaster_movechesspiece',
  'weapon_alternative_rmb+lmb_activate',
  'weapon_alternative_rmb_activate'
]));
// Each edit picks its records by name (`records`) or by m_eAbilityType (`abilityType`, minus `skip`; only records
// with a matching field), then blanks every matching field. The records and their field counts are pinned in
// scripts/removalPins.json: a new hero or a changed weapon stops generation until someone reviews it
// (`--accept-pins` accepts this run's list). `bindable` edits may count an added record as "explained" when
// heroes.vdata binds it to a hero (see pinsDiff).
export const ABILITY_EDITS = Object.freeze({
  walkers: {
    // The Walker's gun: bullet trail, muzzle flash and the spark per surface.
    gun: { records: ['citadel_weapon_bosstier2_set'], match: gunEffects }
  },
  patrons: {
    // The Patron's gun, the same nine fields.
    gun: { records: ['citadel_weapon_bosstier3_set'], match: gunEffects }
  },
  heroes: {
    // Every hero gun, alt-fire guns included (and the weapon_base records they were built from).
    gun: { abilityType: 'EAbilityType_Weapon', skip: HERO_GUN_SKIP, match: gunEffects, bindable: true },
    melee: { abilityType: 'EAbilityType_Melee', match: meleeEffects, bindable: true },
    // The line between a hero and the zipline, and the speed lines while riding. The path preview (where you will
    // attach) and the knockdown-protection buff stay.
    zipline: {
      records: ['citadel_ability_zip_line', 'ability_deadpack_zip_line'],
      match: ownKeys('m_ZipLineTetherParticle', 'm_ZipLineTetherAttachParticle', 'm_ZipLineTetherStartParticle', 'm_ZipLineSpeedParticle')
    }
  }
});

// The fields each abilities edit blanks: { '<unit>.<edit>': [{ record, fields: [path] }] }, from a walk over the
// strings of an abilities.vdata (binary: a preset template; text: GameTracking). Throws when a named record has
// nothing to blank, or a matched value is not a particle.
export function abilityFieldsFrom(walkStrings) {
  const abilityType = new Map();
  walkStrings((node) => {
    if (node.path.length === 2 && node.path[1] === 'm_eAbilityType') abilityType.set(node.path[0], node.value);
  });
  const found = {};
  for (const [unit, edits] of Object.entries(ABILITY_EDITS)) {
    for (const [id, edit] of Object.entries(edits)) {
      const key = `${unit}.${id}`;
      const takes = edit.records
        ? (record) => edit.records.includes(record)
        : (record) => abilityType.get(record) === edit.abilityType && !edit.skip?.has(record);
      const byRecord = new Map();
      walkStrings((node) => {
        if (!takes(node.path[0]) || !edit.match(node.path)) return;
        if (node.type !== 'string') throw new Error(`${node.path.join('/')} is type ${node.type}, expected string`);
        // Already blank in stock: nothing to remove.
        if (node.value === '') return;
        if (!node.value.endsWith('.vpcf')) throw new Error(`${node.path.join('/')} is ${JSON.stringify(node.value)}, expected a particle`);
        if (!byRecord.has(node.path[0])) byRecord.set(node.path[0], []);
        byRecord.get(node.path[0]).push(node.path.slice(1).join('/'));
      });
      const missing = (edit.records || []).filter((record) => !byRecord.has(record));
      if (missing.length > 0) throw new Error(`${key} found nothing in ${missing.join(', ')}`);
      found[key] = [...byRecord].map(([record, fields]) => ({ record, fields }));
    }
  }
  return found;
}

// { record: fieldCount } per edit key, the shape of scripts/removalPins.json.
export function abilityPins(abilityFields) {
  return Object.fromEntries(Object.entries(abilityFields).map(([key, edits]) => [key, Object.fromEntries(edits.map((edit) => [edit.record, edit.fields.length]).sort(([a], [b]) => a.localeCompare(b)))]));
}

// Pin keys whose records are found by name pattern (jungle camps): a record shaped like the pinned ones may come or go.
export const PATTERN_PIN_KEYS = Object.freeze(new Set(UNITS.filter((unit) => unit.recordPattern).flatMap((unit) => unit.effects.map((effect) => unitPinKey(unit.id, effect.id)))));
// Abilities edits where a new record is explained by heroes.vdata binding it to a hero.
export const BINDABLE_PIN_KEYS = Object.freeze(new Set(Object.entries(ABILITY_EDITS).flatMap(([unit, edits]) => Object.entries(edits).filter(([, edit]) => edit.bindable).map(([id]) => `${unit}.${id}`))));

// The template hero: its bindings are what every hero inherits, so it owns nothing (ADR 0001).
export const HERO_BASE = 'hero_base';

// Hero guns the game swaps in during play through an ability rather than a binding (hand-kept, ADR 0001):
// record -> hero record. Werewolf claws, Nurse healing needles, Priest crossbow, Familiar alt weapon.
export const HERO_GUN_OWNER_TABLE = Object.freeze({
  citadel_weapon_werewolf_claws: 'hero_werewolf',
  citadel_weapon_nurse_healing_needles: 'hero_nurse',
  citadel_weapon_priest_crossbow: 'hero_priest',
  ability_familiar_alt_weapon: 'hero_familiar'
});

const RELEASED = 'EHeroDevState_Release';

// What heroes.vdata says about heroes, from a walk of its binary KV3: `walk(visit, hooks)` is
// walkBinaryKv3Strings over it. -> { heroes: [every hero_* record but the template], bindings: Map record -> Set of
// hero records (template hero left out), released: [hero records, sorted] }. Released: m_bDisabled false and
// m_eHeroDevelopmentState EHeroDevState_Release (an absent m_bDisabled is the template's false).
export function heroesFrom(walk) {
  const heroes = new Set();
  const bindings = new Map();
  const state = new Map();
  const disabled = new Map();
  const icons = new Map();
  walk((node) => {
    const [hero, key] = node.path;
    if (!/^hero_/.test(hero) || hero === HERO_BASE) return;
    heroes.add(hero);
    if (node.path.length === 2 && key === 'm_strIconImageSmall' && typeof node.value === 'string') icons.set(hero, node.value);
    if (key === 'm_mapBoundAbilities' && typeof node.value === 'string' && node.value) {
      if (!bindings.has(node.value)) bindings.set(node.value, new Set());
      bindings.get(node.value).add(hero);
    } else if (node.path.length === 2 && key === 'm_eHeroDevelopmentState') state.set(hero, node.value);
  }, {
    onNode: (node) => {
      if (node.path.length !== 2 || node.path[1] !== 'm_bDisabled' || !/^hero_/.test(node.path[0])) return;
      if (node.type === KV3_TYPE.BOOLEAN_TRUE) disabled.set(node.path[0], true);
      else if (node.type === KV3_TYPE.BOOLEAN_FALSE) disabled.set(node.path[0], false);
      else throw new Error(`${node.path.join('/')} is type ${node.type}, expected a boolean`);
    }
  });
  const released = [...heroes].filter((hero) => state.get(hero) === RELEASED && disabled.get(hero) !== true).sort((a, b) => a.localeCompare(b));
  return { heroes: [...heroes], bindings, released, icons };
}

// The pak01 member of a hero's small portrait from its heroes.vdata m_strIconImageSmall: `file://{images}/heroes/x_sm.psd`
// -> `panorama/images/heroes/x_sm_psd.vtex_c` (a .png source keeps its extension the same way). null for anything else.
export function portraitMemberFrom(icon) {
  const match = /^file:\/\/\{images\}\/(heroes\/[a-z0-9_]+)\.([a-z]+)$/.exec(icon || '');
  return match ? `panorama/images/${match[1]}_${match[2]}.vtex_c` : null;
}

// The site's copy of a pak01 portrait member (the same name the generator writes under public/).
export const portraitSitePath = (member) => `assets/removal/images/${member.replace(/^panorama\/images\//, '').replace(/\.vtex_c$/, '.webp')}`;

// The owner of each Hero gun record (the records of `heroes.gun`): { record: hero record, or null for a gun with
// no hero (base templates, unused leftovers) }, sorted by record. A binding wins; the hand table covers the rest.
// A gun bound to several heroes belongs to its Released one (a gun shared with an unreleased hero is the Released
// hero's; with none Released it has no owner); the pins diff stops any later owner change for review. Throws on a gun
// two Released heroes share, a table entry that is stale (not a gun, already bound, or a hero heroes.vdata
// doesn't have), so a mistake fails here and not as a silently wrong owner.
export function gunOwnersFrom(gunRecords, bindings, heroes, released = [], table = HERO_GUN_OWNER_TABLE) {
  const guns = new Set(gunRecords);
  for (const [record, hero] of Object.entries(table)) {
    if (!guns.has(record)) throw new Error(`HERO_GUN_OWNER_TABLE: ${record} is not a Hero gun`);
    if (bindings.has(record)) throw new Error(`HERO_GUN_OWNER_TABLE: ${record} is bound to a hero in heroes.vdata; remove its table entry`);
    if (!heroes.includes(hero)) throw new Error(`HERO_GUN_OWNER_TABLE: ${record} names ${hero}, which heroes.vdata does not have`);
  }
  const owners = {};
  for (const record of [...guns].sort((a, b) => a.localeCompare(b))) {
    const bound = [...(bindings.get(record) || [])];
    if (bound.length > 1) {
      const live = bound.filter((hero) => released.includes(hero));
      if (live.length > 1) throw new Error(`${record} is bound to Released heroes ${live.join(', ')}; a Hero gun has one owner`);
      owners[record] = live[0] ?? null;
      continue;
    }
    owners[record] = bound[0] ?? table[record] ?? null;
  }
  return owners;
}

// Hero display names from the English hero-name localization (citadel_gc_hero_names_english.txt): hero record -> name,
// from the `"hero_x:n" "Name"` tokens.
export function heroNamesFrom(text) {
  const names = new Map();
  for (const match of text.matchAll(/^\s*"(hero_[a-z0-9_]+):n"\s+"([^"]*)"/gm)) names.set(match[1], match[2]);
  return names;
}

// Matches a bare key or a path ending in it.
export const BULLET_TRAIL_FIELD = /(^|\/)m_sz(Self|Charged)?BulletTravelTracerParticle$/;
export const hasBulletTrail = (fields) => fields.some((field) => BULLET_TRAIL_FIELD.test(field));

// The Hero list: one { id, name, portrait, guns } per Released hero, sorted by id, `guns` its owned Hero guns. A hero none of
// whose guns has a Bullet trail field in stock is left out. `gunEdits` is the `heroes.gun` list of
// { record, fields }. Throws for a Released hero without an English name or a small portrait (`icons`: hero -> m_strIconImageSmall).
export function heroListFrom({ released, owners, gunEdits, names, icons }) {
  const trail = new Map(gunEdits.map((edit) => [edit.record, hasBulletTrail(edit.fields)]));
  const list = [];
  for (const id of released) {
    if (!names.has(id)) throw new Error(`${id} is a Released hero with no English name (${id}:n) in the hero-name localization`);
    if (!portraitMemberFrom(icons.get(id))) throw new Error(`${id} is a Released hero with no usable small portrait (m_strIconImageSmall is ${JSON.stringify(icons.get(id))}) in heroes.vdata`);
    const guns = Object.keys(owners).filter((record) => owners[record] === id);
    if (!guns.some((record) => trail.get(record))) continue;
    list.push({ id, name: names.get(id), portrait: portraitSitePath(portraitMemberFrom(icons.get(id))), guns });
  }
  return list;
}

// Pin keys of the hero ownership: `heroes.owners` (gun record -> hero record, null for no hero) and `heroes.released`
// (Released hero record -> 1). A new entry with an owner (or a Released hero) is explained; see pinsDiff.
export const OWNER_PIN_KEY = 'heroes.owners';
export const RELEASED_PIN_KEY = 'heroes.released';
// The pin keys whose new entries are explained by having an owner (see pinsDiff).
export const ADDITIVE_PIN_KEYS = Object.freeze(new Set([OWNER_PIN_KEY, RELEASED_PIN_KEY]));
export const heroPins = (owners, released) => ({
  [OWNER_PIN_KEY]: owners,
  [RELEASED_PIN_KEY]: Object.fromEntries(released.map((hero) => [hero, 1]))
});
