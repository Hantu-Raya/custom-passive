// /removal generator: extracts the stock npc_units.vdata_c, stores it uncompressed as a template and
// records every string slot each removal blanks: troopers, Guardians, Walkers, Shrines, Patron, jungle, Mid-Boss.
// --reuse-template skips pak01: it re-reads the template already in public/ (its SHA-256 must match the
// generated data) and keeps the recorded stock hash and the extracted art.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { uncompressSource2Resource } from '../src/lib/source2BinaryKv3.js';
import { KV3_TYPE, walkBinaryKv3Strings } from '../src/lib/source2Kv3Walker.js';
import { decompressLz4Block } from './lib/lz4Block.mjs';

const MODS_REPO = (process.env.DEADLOCK_MODS_REPO || 'F:/Users/FoxOS_User/Desktop/Deadlock-mods-collection').replace(/\\/g, '/').replace(/\/$/, '');
const CITADEL = (process.env.DEADLOCK_CITADEL || 'G:/SteamLibrary/steamapps/common/Deadlock/game/citadel').replace(/\\/g, '/').replace(/\/$/, '');
const PAK01 = `${CITADEL}/pak01_dir.vpk`;
const VPKEDIT_CLI = `${MODS_REPO}/vpk cli/vpkeditcli.exe`;
const SOURCE2_VIEWER_CLI = `${MODS_REPO}/.tmp/source2viewer-cli/Source2Viewer-CLI.exe`;
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
// Base-game art and fonts for the /removal page. Everything lands under public/assets/removal/.
const ASSET_ROOT = 'public/assets/removal';
const PAK_IMAGES = Object.freeze([
  // One icon per Removal card: trooper, Guardian, Walker, Shrine, Patron, jungle, Mid-Boss (its minimap marker;
  // pak01 has no Mid-Boss portrait).
  'npcs/trooper_psd.vtex_c',
  'npcs/tier_1_boss_psd.vtex_c',
  'npcs/tier_2_boss_psd.vtex_c',
  'npcs/shield_generator_psd.vtex_c',
  'npcs/patron_psd.vtex_c',
  'npcs/neutrals/neutral_lantern_normal_psd.vtex_c',
  'minimap/super_neutral_marker_psd.vtex_c',
  'main_menu/nav_bg_01.vsvg_c',
  'global/wash_rectangle_bg_psd.vtex_c',
  'main_menu/text_speckle_mask_main_psd.vtex_c',
  'textures/paper_tile_1k_02_dark_psd.vtex_c'
]);
// Retail Demo has letters, digits, space, comma and period only; Jost (full set, real underscore) covers file names and the rest.
const GAME_FONTS = Object.freeze(['reaver-bold.otf', 'retaildemo-regular.otf', 'retaildemo-semibold.otf', 'retaildemo-bold.otf', 'jost-regular.ttf', 'jost-medium.ttf']);
const VPK_MEMBER = 'scripts/npc_units.vdata_c';
const TEMPLATE_PATH = 'templates/removal/scripts/npc_units.vdata_c.template';
const GENERATED_PATH = 'src/data/npcRemoval.generated.js';
// Earlier name of GENERATED_PATH; --reuse-template reads either.
const LEGACY_GENERATED_PATH = 'src/data/trooperRemoval.generated.js';
const REUSE_TEMPLATE = process.argv.includes('--reuse-template');
// Values that already draw nothing: there is nothing to remove.
const ALREADY_BLANK = new Set(['', 'particles/generic/null.vpcf']);

// Lane troopers ("minions"). Jungle neutral_trooper_* records are not lane troopers.
const ALL_TROOPERS = Object.freeze(['trooper_base', 'trooper_zipline_container', 'trooper_normal', 'trooper_medic', 'trooper_melee']);
// Lane Guardians (alt_ is the same unit in the other map layout) and the Guardians at each base.
const LANE_GUARDIANS = Object.freeze(['npc_boss_tier1', 'alt_npc_boss_tier1']);
const BASE_GUARDIANS = Object.freeze(['npc_barrack_boss', 'npc_barrack_boss_amber', 'npc_barrack_boss_sapphire']);
const WALKERS = Object.freeze(['npc_boss_tier2', 'alt_npc_boss_tier2', 'npc_boss_tier2_weak', 'alt_npc_boss_tier2_weak']);

// Matchers take a node path: [record, ...keys].
const weaponKey = (key) => (p) => p.length === 4 && p[1] === 'm_mapWeaponInfos' && p[3] === key;
const ownKeys = (...keys) => (p) => p.length === 2 && keys.includes(p[1]);
const nestedKey = (...keys) => (p) => p.length === keys.length + 1 && keys.every((key, index) => p[index + 1] === key);
// Where a shot lands: the weapon's impact effect and the spark per surface. Flesh (blood on a hit hero) stays.
const hitSpark = (p) => p[1] === 'm_mapWeaponInfos'
  && ((p.length === 4 && p[3] === 'm_strWeaponImpactEffect') || (p.length === 6 && p[3] === 'm_mapImpactEffects' && p[4] !== 'flesh' && p[5] === 'm_strParticle'));
const tracers = (perRecord) => ({ id: 'tracers', match: weaponKey('m_szBulletTravelTracerParticle'), perRecord });
const muzzleFlash = (perRecord) => ({ id: 'muzzleFlash', match: weaponKey('m_szMuzzleFlashEffectName'), perRecord });
const HIT_SPARK = Object.freeze({ id: 'hitSpark', match: hitSpark, perRecord: 5 });
const BEAM = Object.freeze({ id: 'beam', match: ownKeys('m_BeamWeaponParticle'), perRecord: 1 });

// One group per unit (one Removal card each). Each effect says where its particle strings sit and which records
// must have them, `perRecord` times each. A game update that adds or drops a record fails here instead of
// shipping a partial edit. Compiled records carry every key themselves, so blanking never falls back to a parent.
// `records` lists a unit's records; `recordPattern` takes every matching record (jungle camps come and go).
// `blankIn` names records where the effect is already blank in stock.
const UNITS = Object.freeze([
  {
    id: 'troopers',
    records: ALL_TROOPERS,
    effects: [
      tracers(2),
      muzzleFlash(2),
      // Only the melee trooper swings; trooper_base and weapon_base define no swing to inherit.
      { id: 'meleeSwing', match: ownKeys('m_MeleeSwingParticle'), records: ['trooper_melee'], perRecord: 1 }
    ]
  },
  {
    id: 'guardians',
    records: [...LANE_GUARDIANS, ...BASE_GUARDIANS],
    effects: [
      tracers(1),
      muzzleFlash(1),
      HIT_SPARK,
      // The Guardian beam (m_BeamWeaponParticle) stays: the user wants to keep seeing who a Guardian is aiming at.
      // Base Guardians also strike up close; lane Guardians have no melee.
      { id: 'meleeSwing', match: ownKeys('m_MeleeActivateParticle', 'm_MeleeSwingParticle'), records: BASE_GUARDIANS, perRecord: 2 }
    ]
  },
  {
    id: 'walkers',
    records: WALKERS,
    effects: [
      { id: 'meleeSwing', match: ownKeys('m_MeleeActivateParticle', 'm_MeleeSwingParticle'), perRecord: 2 },
      { id: 'stagger', match: nestedKey('m_StaggerWatcherModifier', 'm_StaggeredModifier', 'm_strParticleEffect'), perRecord: 1 }
    ]
  },
  {
    id: 'shrines',
    records: ['destroyable_building'],
    effects: [{ id: 'destruction', match: ownKeys('m_AmberDeathParticle', 'm_SapphDeathParticle'), perRecord: 2 }]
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
      ),
      perRecord: 9
    }]
  },
  {
    id: 'jungle',
    recordPattern: /^neutral_/,
    effects: [
      tracers(1),
      muzzleFlash(1),
      HIT_SPARK,
      // Sinner's Sacrifice already dies without a burst.
      { id: 'death', match: ownKeys('m_DeathParticle'), perRecord: 1, blankIn: ['neutral_sinners_sacrifice'] }
    ]
  },
  {
    id: 'midBoss',
    records: ['npc_super_neutral'],
    effects: [
      tracers(1),
      muzzleFlash(1),
      HIT_SPARK,
      BEAM,
      { id: 'death', match: ownKeys('m_DyingSmallExplosion', 'm_DyingFinalExplosion'), perRecord: 2 }
    ]
  }
]);

function fail(message) {
  console.error(message);
  process.exit(1);
}

// Decodes each pak01 image (vtex_c to PNG then WebP, vsvg_c to SVG) and copies the game fonts.
async function extractStyleAssets() {
  const scratch = path.resolve('.tmp/removal/assets');
  await rm(scratch, { recursive: true, force: true });
  await rm(ASSET_ROOT, { recursive: true, force: true });
  for (const image of PAK_IMAGES) {
    const member = `panorama/images/${image}`;
    execFileSync(SOURCE2_VIEWER_CLI, ['-i', PAK01, '--vpk_filepath', member, '-o', scratch, '-d'], { stdio: 'pipe' });
    const isSvg = image.endsWith('.vsvg_c');
    const decoded = path.join(scratch, member.replace(/\.(vtex|vsvg)_c$/, isSvg ? '.svg' : '.png'));
    const output = path.join(ASSET_ROOT, 'images', image.replace(/\.(vtex|vsvg)_c$/, isSvg ? '.svg' : '.webp'));
    await mkdir(path.dirname(output), { recursive: true });
    // Stock vsvgs keep their aspect ratio when scaled; the page stretches the shape to the box it backs
    // (Panorama draws them at 100% 100% the same way), so the copy says so.
    if (isSvg) await writeFile(output, (await readFile(decoded, 'utf8')).replace(/<svg\b(?![^>]*preserveAspectRatio)/, '<svg preserveAspectRatio="none"'));
    else execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', decoded, '-c:v', 'libwebp', '-quality', '82', '-compression_level', '6', output], { stdio: 'pipe' });
  }
  await mkdir(path.join(ASSET_ROOT, 'fonts'), { recursive: true });
  for (const font of GAME_FONTS) await copyFile(`${CITADEL}/panorama/fonts/${font}`, path.join(ASSET_ROOT, 'fonts', font));
  console.log(`Extracted ${PAK_IMAGES.length} base-game images and ${GAME_FONTS.length} fonts to ${ASSET_ROOT}.`);
}

// --reuse-template: the template in public/ and the stock hash recorded with it.
async function reuseTemplate() {
  let generated = null;
  for (const candidate of [GENERATED_PATH, LEGACY_GENERATED_PATH]) {
    generated = await readFile(candidate, 'utf8').catch(() => null);
    if (generated) break;
  }
  if (!generated) fail('--reuse-template needs the generated removal data from an earlier full run');
  const recorded = (key) => generated.match(new RegExp(`${key}: "([0-9a-f]{64})"`))?.[1] || fail(`Generated removal data has no ${key}`);
  const template = new Uint8Array(await readFile(`public/${TEMPLATE_PATH}`));
  const actual = createHash('sha256').update(template).digest('hex');
  if (actual !== recorded('templateSha256')) fail(`public/${TEMPLATE_PATH} is ${actual}, not the recorded template; run without --reuse-template`);
  return { template, stockSha256: recorded('stockSha256') };
}

async function extractTemplate() {
  const extracted = path.resolve('.tmp/removal/stock/npc_units.vdata_c');
  await mkdir(path.dirname(extracted), { recursive: true });
  execFileSync(VPKEDIT_CLI, ['--no-progress', '--extract', VPK_MEMBER, '--output', extracted, PAK01], { stdio: 'pipe' });
  const stock = new Uint8Array(await readFile(extracted));
  return { template: uncompressSource2Resource(stock, { decompressLz4: decompressLz4Block }), stockSha256: createHash('sha256').update(stock).digest('hex') };
}

// Every record name in the file, for units given by recordPattern.
function recordNames(template) {
  const names = new Set();
  walkBinaryKv3Strings(template, (node) => names.add(node.path[0]));
  return [...names];
}

// Returns { unitId: { effectId: [slot] } } and fails on anything a reviewer should see first.
function collectSlots(template) {
  const names = recordNames(template);
  const units = UNITS.map((unit) => ({ ...unit, records: unit.records || names.filter((name) => unit.recordPattern.test(name)) }));
  const unitByRecord = new Map(units.flatMap((unit) => unit.records.map((record) => [record, unit])));
  const slots = Object.fromEntries(units.map((unit) => [unit.id, Object.fromEntries(unit.effects.map((effect) => [effect.id, []]))]));
  const blank = new Set();
  walkBinaryKv3Strings(template, (node) => {
    const unit = unitByRecord.get(node.path[0]);
    if (!unit) return;
    for (const effect of unit.effects) {
      if (!effect.match(node.path)) continue;
      const where = `${unit.id}.${effect.id} ${node.path.join('/')}`;
      if (node.type !== KV3_TYPE.STRING) fail(`${where} is type ${node.type}, expected string`);
      // Already blank in stock (e.g. m_MeleeSwingParticle on the ranged troopers): nothing to remove.
      if (ALREADY_BLANK.has(node.value)) {
        blank.add(`${unit.id}.${effect.id}/${node.path[0]}`);
        continue;
      }
      if (!node.value.endsWith('.vpcf')) fail(`${where} is ${JSON.stringify(node.value)}, expected a particle`);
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
    if (unit.records.length === 0) fail(`Stock npc_units.vdata_c has no ${unit.id} records`);
    for (const effect of unit.effects) {
      const found = slots[unit.id][effect.id];
      const expected = (effect.records || unit.records).filter((record) => !(effect.blankIn || []).includes(record));
      const records = [...new Set(found.map((slot) => slot.record))];
      const missing = expected.filter((record) => !records.includes(record));
      if (missing.length > 0) fail(`Stock npc_units.vdata_c has no ${unit.id}.${effect.id} for: ${missing.join(', ')}`);
      const unexpected = records.filter((record) => !expected.includes(record));
      if (unexpected.length > 0) fail(`Records with ${unit.id}.${effect.id} need review before shipping: ${unexpected.join(', ')}`);
      for (const record of effect.blankIn || []) {
        if (!blank.has(`${unit.id}.${effect.id}/${record}`)) fail(`${unit.id}.${effect.id}: ${record} is no longer blank in stock; review it`);
      }
      for (const record of expected) {
        const count = found.filter((slot) => slot.record === record).length;
        if (count !== effect.perRecord) fail(`${unit.id}.${effect.id}: ${record} has ${count} slots, expected ${effect.perRecord}`);
      }
    }
  }
  return slots;
}

function generatedSource({ template, stockSha256, slots }) {
  const freezeList = (list, indent) => [
    'Object.freeze([',
    list.map((slot) => `${indent}  Object.freeze(${JSON.stringify(slot)})`).join(',\n'),
    `${indent}])`
  ].join('\n');
  return [
    '// Generated by scripts/generate-removal-template.mjs; do not edit.',
    'export const NPC_REMOVAL = Object.freeze({',
    `  vpkPath: ${JSON.stringify(VPK_MEMBER)},`,
    `  templatePath: ${JSON.stringify(TEMPLATE_PATH)},`,
    `  templateSha256: ${JSON.stringify(createHash('sha256').update(template).digest('hex'))},`,
    `  stockSha256: ${JSON.stringify(stockSha256)},`,
    '  units: Object.freeze({',
    UNITS.map((unit) => [
      `    ${unit.id}: Object.freeze({`,
      unit.effects.map((effect) => `      ${effect.id}: ${freezeList(slots[unit.id][effect.id], '      ')}`).join(',\n'),
      '    })'
    ].join('\n')).join(',\n'),
    '  })',
    '});',
    ''
  ].join('\n');
}

async function main() {
  const { template, stockSha256 } = REUSE_TEMPLATE ? await reuseTemplate() : await extractTemplate();
  const slots = collectSlots(template);
  if (!REUSE_TEMPLATE) {
    await mkdir(path.dirname(`public/${TEMPLATE_PATH}`), { recursive: true });
    await writeFile(`public/${TEMPLATE_PATH}`, template);
  }
  await writeFile(GENERATED_PATH, generatedSource({ template, stockSha256, slots }));
  await rm(LEGACY_GENERATED_PATH, { force: true });
  for (const unit of UNITS) {
    console.log(`${unit.id}: ${unit.effects.map((effect) => `${slots[unit.id][effect.id].length} ${effect.id}`).join(', ')}`);
  }
  console.log(`Generated ${GENERATED_PATH} from ${template.byteLength} template bytes.`);
  if (!REUSE_TEMPLATE) await extractStyleAssets();
}

await main();
