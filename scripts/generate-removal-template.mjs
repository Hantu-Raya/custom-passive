// /removal generator: extracts the stock npc_units.vdata_c, stores it uncompressed as a template and
// records every string slot each removal blanks: troopers, Guardians, Walkers, Shrines, Patron, jungle, Mid-Boss.
// --reuse-template skips pak01: it re-reads the template already in public/ (its SHA-256 must match the
// generated data) and keeps the recorded stock hash and the extracted art.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { uncompressSource2Resource } from '../src/lib/source2BinaryKv3.js';
import { KV3_TYPE, walkBinaryKv3Strings } from '../src/lib/source2Kv3Walker.js';
import { decompressLz4Block } from './lib/lz4Block.mjs';
import { npcRemovalAllSource, npcRemovalMetaSource, npcRemovalUnitsSource } from './lib/npcRemovalSource.mjs';
import { zeroScaleClip } from './lib/zeroScaleClip.mjs';
import { patchKv3Doubles } from './lib/patchKv3Doubles.mjs';
import { subsetFont } from './lib/subsetFont.mjs';
import { zstdDecompressSync } from 'node:zlib';
import { findEnvironment, readClientVersion } from './lib/environment.mjs';
import { collectInputs, readGameManifest, writeGameManifestSection } from './lib/gameManifest.mjs';
import { pinsDiff } from './lib/removalPins.mjs';

const ENVIRONMENT = findEnvironment();
const MODS_REPO = ENVIRONMENT.modsRepo;
const CITADEL = ENVIRONMENT.citadel;
const PAK01 = `${CITADEL}/pak01_dir.vpk`;
const VPKEDIT_CLI = `${MODS_REPO}/vpk cli/vpkeditcli.exe`;
const SOURCE2_VIEWER_CLI = `${MODS_REPO}/.tmp/source2viewer-cli/Source2Viewer-CLI.exe`;
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
// Base-game art and fonts for the /removal page. Everything lands under public/assets/removal/.
const ASSET_ROOT = 'public/assets/removal';
const PAK_IMAGES = Object.freeze([
  // One icon per Removal card: trooper, Guardian, Walker, Shrine, Patron, jungle, Mid-Boss (its minimap marker;
  // pak01 has no Mid-Boss portrait), heroes (Haze's small portrait), snow (the seasonal snowball item icon).
  'npcs/trooper_psd.vtex_c',
  'npcs/tier_1_boss_psd.vtex_c',
  'npcs/tier_2_boss_psd.vtex_c',
  'npcs/shield_generator_psd.vtex_c',
  'npcs/patron_psd.vtex_c',
  'npcs/neutrals/neutral_lantern_normal_psd.vtex_c',
  'minimap/super_neutral_marker_psd.vtex_c',
  'heroes/haze_sm_psd.vtex_c',
  'items/seasonal/2025_snowball_psd.vtex_c',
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
const GENERATED_META_PATH = 'src/data/npcRemovalMeta.generated.js';
const GENERATED_UNITS_PATH = 'src/data/npcRemovalUnits.generated.js';
// Earlier name of GENERATED_PATH, which held the hashes before they moved to GENERATED_META_PATH; --reuse-template
// reads either.
const LEGACY_GENERATED_PATH = 'src/data/trooperRemoval.generated.js';
const REUSE_TEMPLATE = process.argv.includes('--reuse-template');
// The reviewed record -> field-count list per abilities edit. `--accept-pins` rewrites it from this run.
const PINS_PATH = 'scripts/removalPins.json';
const ACCEPT_PINS = process.argv.includes('--accept-pins');
// Written when the pins don't match, for `npm run update:game` (and people) to read; the run then exits with
// EXIT_PINS so a caller can tell "needs review" from a failure.
const PINS_DIFF_PATH = '.tmp/update/pins-diff.json';
const EXIT_PINS = 3;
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
      // Base Guardians' melee hit. Their wind-up (m_MeleeActivateParticle) stays: it warns of the strike, like the
      // lane Guardians' wind-ups (see PARTICLE_OVERRIDES).
      { id: 'meleeSwing', match: ownKeys('m_MeleeSwingParticle'), records: BASE_GUARDIANS, perRecord: 1 }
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
    }, {
      // The glow around the Patron in its second phase, both teams.
      id: 'phaseTwoGlow',
      match: ownKeys('m_AmberPhase2AmbientParticle', 'm_SapphPhase2AmbientParticle'),
      perRecord: 2
    }, {
      // The flame (Amber) and obelisk (Sapphire) effects on the effigies.
      id: 'effigies',
      match: (p) => p.length === 3 && p[1] === 'm_EffigyModifier' && ['m_AmberEffigyEffect', 'm_SapphEffigyEffect'].includes(p[2]),
      perRecord: 2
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

// Effects set outside npc_units.vdata_c, on the unit's model and animation clips. Each listed particle is
// replaced in the download by the game's own empty particle, so it and every child it starts draw nothing.
// Only particles these units alone use belong here (each is named for its unit; see AGENTS.md for the check).
const EMPTY_PARTICLE = 'particles/generic/null.vpcf_c';
const EMPTY_PARTICLE_TEMPLATE = 'templates/removal/particles/null.vpcf_c.template';
const PARTICLE_OVERRIDES = Object.freeze({
  guardians: {
    // Team-coloured fire, embers and light on the brazier head, all match long (model).
    headFire: ['particles/trooper/tier1_boss_head_ambient.vpcf_c', 'particles/trooper/tier1_boss_head_ambient_friendly.vpcf_c'],
    // Flare when a Guardian wakes up (dormant_to_active_idle clip).
    wakeFlare: ['particles/trooper/tier1_boss_head_ambient_start.vpcf_c'],
    // Where each melee strike lands (melee_close_range_01/02 and melee_long_range_attack clips).
    // The wind-ups before them (tier1boss_melee_start, _staff_start, _stomp) stay: they warn of the hit.
    meleeHits: [
      'particles/npc/tier1boss/tier1boss_melee.vpcf_c',
      'particles/npc/tier1boss/tier1boss_melee_stomp_hit.vpcf_c',
      'particles/npc/tier1boss/tier1boss_melee_staff.vpcf_c',
      'particles/npc/tier1boss/tier1boss_melee_staff_backswing.vpcf_c'
    ]
  },
  walkers: {
    // Team-coloured fire, smoke, embers and light on the Walker's head, all match long (model).
    headFire: ['particles/npc/tier2boss/tier2_boss_head_ambient.vpcf_c', 'particles/npc/tier2boss/tier2_boss_head_enemy_ambient.vpcf_c']
  },
  shrines: {
    // Smoke rising from the Sapphire Shrine, all match long (model).
    smoke: ['particles/npc/shrine/shrine_sapphire_ambient_smoke.vpcf_c']
  },
  patrons: {
    // Wood debris around the Amber Patron's core (core_amber model).
    coreDebris: ['particles/npc/patron_amber/patron_amber_core_wood_debris.vpcf_c']
  },
  snow: {
    // The snow the machine at the decorated shop blows (and its child _snow). Only winter_shop_open_ambient (the
    // shop_xmas_01 model's effect) starts it; the shop's winter lights and traces stay. The only other snow-named
    // particle in dl_midtown, broken_winter_glow, is a single glow sprite at the souls dealer, not snow.
    shopSnowMachine: ['particles/environment/winter/winter_shop_open_ambient_snow_machine.vpcf_c']
  },
  heroes: {
    // The glow, sparks, smoke and steam of a hero's gun while reloading. No vdata names them: each hero's reload
    // clips start them. Picked from the 111 pak01 particles named *reload*: a byte search of every pak01_*.vpk plus
    // Source2Viewer's --vpk_search over decompressed KV3 found each one referenced only by its hero's reload_* clips
    // and model (and children only by these). The empty particle also silences every child. Left out: item effects
    // (instant_reload, active_reload_*, fire-rate buff pulses), doorman_anim_reload (its parry clips play it too),
    // particles only a model references (dyanmo_reload_smoke, wardern_temp_reload_core, forge_reload_ring: no clip
    // shows when they play) and the 16 nothing references.
    reload: [
      'particles/abilities/baba/baba_anim_reload.vpcf_c',
      'particles/abilities/doorman/doorman_anim_reload_blue.vpcf_c',
      'particles/abilities/drifter/drifter_anim_reload.vpcf_c',
      'particles/abilities/dynamo/dynamo_anim_reload_chamber_glow.vpcf_c',
      'particles/abilities/dynamo/dynamo_anim_reload_charge.vpcf_c',
      'particles/abilities/dynamo/dynamo_anim_reload_steam.vpcf_c',
      'particles/abilities/familiar/familiar_anim_reload.vpcf_c',
      'particles/abilities/frank/frank_anim_reload.vpcf_c',
      'particles/abilities/inferno/inferno_anim_reload.vpcf_c',
      'particles/abilities/mirage/mirage_anim_reload.vpcf_c',
      'particles/abilities/nano/nano_anim_reload_glow.vpcf_c',
      'particles/abilities/nano/nano_anim_reload_steam.vpcf_c',
      'particles/abilities/priest/priest_anim_reload.vpcf_c',
      'particles/abilities/ratking/ratking_anim_reload.vpcf_c',
      'particles/abilities/ratking/ratking_anim_reload_sparks.vpcf_c',
      'particles/abilities/ratking/ratking_anim_reload_start.vpcf_c',
      'particles/abilities/vampirebat/vampirebat_anim_reload.vpcf_c',
      'particles/weapon_fx/airheart/airheart_reload.vpcf_c',
      'particles/weapon_fx/airheart/airheart_reload_port.vpcf_c',
      'particles/weapon_fx/bookworm/bookworm_reload.vpcf_c',
      'particles/weapon_fx/fencer/fencer_reload.vpcf_c',
      'particles/weapon_fx/fencer/fencer_reload_sword_dissolve.vpcf_c',
      'particles/weapon_fx/fencer/fencer_reload_sword_dissolve_embers.vpcf_c',
      'particles/weapon_fx/fencer/fencer_reload_sword_materialize.vpcf_c',
      'particles/weapon_fx/forge/forge_reload_handle_charge.vpcf_c',
      'particles/weapon_fx/forge/forge_reload_sparks.vpcf_c',
      'particles/weapon_fx/necro/necro_weapon_reload_burst_erode.vpcf_c',
      'particles/weapon_fx/necro/necro_weapon_reload_burst_sparks.vpcf_c',
      'particles/weapon_fx/nurse/nurse_reload.vpcf_c',
      'particles/weapon_fx/nurse/nurse_reload_healing.vpcf_c'
    ]
  }
});

// Death animations replaced by a copy with every bone at scale 0 (scripts/lib/zeroScaleClip.mjs): the unit vanishes
// as its death starts and stays gone, since the graph holds the clip's last frame. Only clips a unit's death states
// play: the Guardian graph (animgraphs/animgraph2/npc_units/t1/t1_brazier_guardian.vnmgraph) picks one of its three
// falls; the Walker graph plays death, then death_end_loop. The Guardian's *_end_loop clips are unused.
const CLIP_OVERRIDES = Object.freeze({
  guardians: {
    body: [
      'models/npc/boss_tier_01_brazier_guardian/clips/t1_death_01.vnmclip_c',
      'models/npc/boss_tier_01_brazier_guardian/clips/t1_death_02_fall_fwd.vnmclip_c',
      'models/npc/boss_tier_01_brazier_guardian/clips/t1_death_02_fall_back.vnmclip_c'
    ]
  },
  walkers: {
    body: [
      'models/npc/boss_tier_02_sun_walker_v2/dmx/animation/death.vnmclip_c',
      'models/npc/boss_tier_02_sun_walker_v2/dmx/animation/death_end_loop.vnmclip_c'
    ]
  }
});
const CLIP_TEMPLATE_ROOT = 'templates/removal/clips';

// Whole files the download replaces, per unit and effect. The seasonal snow in a match is drawn by client.dll passes,
// not particles; no convar or video setting a player can set turns them off (E:/dll/snow_6909/FINDINGS.md). What an
// addon can do, as snow_lite/build.py in Deadlock-mods-collection does (the user confirmed cover and flakes gone):
// - `carvers`: scripts/snow_carvers.vdata_c with no carvers, so abilities stop carving marks and the per-particle
//   carver match returns at once. Compiled by resourcecompiler from `generic_data_type = "CitadelSnowCarverDef_t"`
//   alone and committed as the template (not Valve data); the run checks the stock file still has that schema.
// - `cover`: materials/dev/citadel_snow.vmat_c with g_flMaxHeight = -1e9 (the snow pixel shader discards every pixel
//   after its depth read) and g_flMaxSnowDepth = 0. Built from stock on every full run.
// - `snowfall`: materials/dev/citadel_snowfall.vmat_c, the falling flakes (the user still saw some with only the
//   cover patched). The citadel_snowfall vertex shader drops a column when its distance from the camera is past
//   g_flFarClip, and a flake when it is past g_flFarClip or nearer than g_flNearClip (stock 256), and sizes each
//   flake by g_flFlakeRadius. g_flFarClip = 1 culls every column and flake; g_flFlakeRadius = 0 leaves nothing to
//   draw if one got through. client.dll also reads g_flFarClip on the CPU for the column grid.
const FILE_TEMPLATE_ROOT = 'templates/removal/files';
const SNOW_CARVERS = 'scripts/snow_carvers.vdata_c';
const SNOW_CARVER_SCHEMA = 'CitadelSnowCarverDef_t';
const SNOW_VMAT = 'materials/dev/citadel_snow.vmat_c';
const SNOWFALL_VMAT = 'materials/dev/citadel_snowfall.vmat_c';
// Float material parameters set per patched material; nothing else in the file may change.
const MATERIAL_EDITS = Object.freeze({
  [SNOW_VMAT]: Object.freeze({ g_flMaxHeight: -1.0e9, g_flMaxSnowDepth: 0.0 }),
  [SNOWFALL_VMAT]: Object.freeze({ g_flFarClip: 1.0, g_flFlakeRadius: 0.0 })
});
const FILE_OVERRIDES = Object.freeze({
  snow: { carvers: [SNOW_CARVERS], cover: [SNOW_VMAT], snowfall: [SNOWFALL_VMAT] }
});

// Effects set in scripts/abilities.vdata_c, the file the Shop builds. Removal blanks them in the user's own build,
// found by record and field, so every preset works. The fields come from the Shop's preset templates.
const PRESET_ABILITIES_TEMPLATES = Object.freeze(['passive-only', 'passive-and-active', 'passive-and-active-no-behavior']
  .map((preset) => `public/templates/gamebanana/${preset}/scripts/abilities.vdata_c.template`));
// A gun's bullet trail (also the own-view and charged-shot trails some heroes have), muzzle flash and where a shot
// lands (hitSpark). Blood on a hit hero stays.
const gunEffects = (p) => weaponKey('m_szBulletTravelTracerParticle')(p) || weaponKey('m_szSelfBulletTravelTracerParticle')(p)
  || weaponKey('m_szChargedBulletTravelTracerParticle')(p) || weaponKey('m_szMuzzleFlashEffectName')(p) || hitSpark(p);
// Hero melee: the swing and hit of the light, heavy and air heavy attacks. The heavy wind-up (m_HoldBeginEffect,
// m_MeleeAttackParticle, m_MeleeActivateParticle) warns of the strike and stays, and so do the parry effects.
const MELEE_ATTACKS = Object.freeze(['EAttackType_Light', 'EAttackType_Heavy', 'EAttackType_HeavyAir']);
const meleeEffects = (p) => p.length === 4 && p[1] === 'm_mapAttacks' && MELEE_ATTACKS.includes(p[2])
  && (p[3] === 'm_MeleeSwingParticle' || p[3] === 'm_MeleeImpactParticle');
// Weapon-type records that are not a hero's gun: the Walker's and Patron's guns (their own cards), the base turret,
// and abilities that fire through a weapon record.
const HERO_GUN_SKIP = Object.freeze(new Set([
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
const ABILITY_EDITS = Object.freeze({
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
  // Subset to the glyphs the site renders and stored as WOFF2 (scripts/subset-font.py).
  for (const font of GAME_FONTS) subsetFont(`${CITADEL}/panorama/fonts/${font}`, path.join(ASSET_ROOT, 'fonts', font.replace(/\.(?:ttf|otf)$/, '.woff2')));
  console.log(`Extracted ${PAK_IMAGES.length} base-game images and ${GAME_FONTS.length} fonts to ${ASSET_ROOT}.`);
}

// --reuse-template: the template in public/ and the stock hash recorded with it.
async function reuseTemplate() {
  let generated = null;
  // The hashes live in the meta file; npcRemoval.generated.js only re-exports it.
  for (const candidate of [GENERATED_META_PATH, LEGACY_GENERATED_PATH]) {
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

// The empty particle and a check that every override target still exists in pak01.
async function collectParticleOverrides() {
  if (REUSE_TEMPLATE) {
    const generated = await readFile(GENERATED_META_PATH, 'utf8').catch(() => '');
    const recorded = generated.match(/emptyParticleSha256: "([0-9a-f]{64})"/)?.[1] || fail('--reuse-template needs emptyParticleSha256 from an earlier full run');
    const bytes = new Uint8Array(await readFile(`public/${EMPTY_PARTICLE_TEMPLATE}`));
    if (createHash('sha256').update(bytes).digest('hex') !== recorded) fail(`public/${EMPTY_PARTICLE_TEMPLATE} is not the recorded empty particle; run without --reuse-template`);
    return bytes;
  }
  const scratch = path.resolve('.tmp/removal/overrides');
  await rm(scratch, { recursive: true, force: true });
  for (const target of [EMPTY_PARTICLE, ...Object.values(PARTICLE_OVERRIDES).flatMap((unit) => Object.values(unit).flat())]) {
    const output = path.join(scratch, target);
    try {
      execFileSync(VPKEDIT_CLI, ['--no-progress', '--extract', target, '--output', output, PAK01], { stdio: 'pipe' });
      await readFile(output);
    } catch {
      fail(`pak01 has no ${target}; the game renamed or dropped it, review PARTICLE_OVERRIDES`);
    }
  }
  const bytes = new Uint8Array(await readFile(path.join(scratch, EMPTY_PARTICLE)));
  // particles/generic/null.vpcf is m_nMaxParticles = 0 with no operators or children; keep it that small.
  if (bytes.byteLength > 4096) fail(`${EMPTY_PARTICLE} is ${bytes.byteLength} bytes; check it is still empty`);
  await mkdir(path.dirname(`public/${EMPTY_PARTICLE_TEMPLATE}`), { recursive: true });
  await writeFile(`public/${EMPTY_PARTICLE_TEMPLATE}`, bytes);
  return bytes;
}

// Patched death clips: [unit][effect] = [{ path, templatePath, templateSha256, bones }].
async function collectClipOverrides() {
  const out = {};
  // --reuse-template: the clips recorded by the last full run, checked against the files in public/.
  const recorded = REUSE_TEMPLATE ? (await import(`${pathToFileURL(path.resolve(GENERATED_PATH)).href}?t=${Date.now()}`)).NPC_REMOVAL.clipOverrides || {} : {};
  for (const [unit, effects] of Object.entries(CLIP_OVERRIDES)) {
    out[unit] = {};
    for (const [effect, paths] of Object.entries(effects)) {
      out[unit][effect] = [];
      for (const clipPath of paths) {
        const templatePath = `${CLIP_TEMPLATE_ROOT}/${clipPath}.template`;
        let bytes;
        let bones;
        if (REUSE_TEMPLATE) {
          const previous = (recorded[unit]?.[effect] || []).find((clip) => clip.path === clipPath) || fail(`No recorded ${clipPath}; run without --reuse-template`);
          bytes = new Uint8Array(await readFile(`public/${templatePath}`));
          if (createHash('sha256').update(bytes).digest('hex') !== previous.templateSha256) fail(`public/${templatePath} is not the recorded clip; run without --reuse-template`);
          bones = previous.bones;
        } else {
          const scratch = path.resolve('.tmp/removal/clips', clipPath);
          try {
            execFileSync(VPKEDIT_CLI, ['--no-progress', '--extract', clipPath, '--output', scratch, PAK01], { stdio: 'pipe' });
          } catch {
            fail(`pak01 has no ${clipPath}; review CLIP_OVERRIDES`);
          }
          ({ bytes, bones } = zeroScaleClip(new Uint8Array(await readFile(scratch))));
          await mkdir(path.dirname(`public/${templatePath}`), { recursive: true });
          await writeFile(`public/${templatePath}`, bytes);
        }
        out[unit][effect].push({ path: clipPath, templatePath, templateSha256: createHash('sha256').update(bytes).digest('hex'), bones });
      }
    }
  }
  return out;
}

// Source2Viewer's text dump of a resource's DATA block.
function dataText(file) {
  return execFileSync(SOURCE2_VIEWER_CLI, ['-i', file, '-b', 'DATA'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

// The whole-file replacements: [unit][effect] = [{ path, templatePath, templateSha256 }].
async function collectFileOverrides() {
  const recorded = REUSE_TEMPLATE ? (await import(`${pathToFileURL(path.resolve(GENERATED_PATH)).href}?t=${Date.now()}`)).NPC_REMOVAL.fileOverrides || {} : {};
  const out = {};
  for (const [unit, effects] of Object.entries(FILE_OVERRIDES)) {
    out[unit] = {};
    for (const [effect, paths] of Object.entries(effects)) {
      out[unit][effect] = [];
      for (const filePath of paths) {
        const templatePath = `${FILE_TEMPLATE_ROOT}/${filePath}.template`;
        if (REUSE_TEMPLATE) {
          const previous = (recorded[unit]?.[effect] || []).find((file) => file.path === filePath) || fail(`No recorded ${filePath}; run without --reuse-template`);
          const bytes = new Uint8Array(await readFile(`public/${templatePath}`));
          if (createHash('sha256').update(bytes).digest('hex') !== previous.templateSha256) fail(`public/${templatePath} is not the recorded file; run without --reuse-template`);
          out[unit][effect].push(previous);
          continue;
        }
        const scratch = path.resolve('.tmp/removal/files', filePath);
        try {
          execFileSync(VPKEDIT_CLI, ['--no-progress', '--extract', filePath, '--output', scratch, PAK01], { stdio: 'pipe' });
        } catch {
          fail(`pak01 has no ${filePath}; review FILE_OVERRIDES`);
        }
        let bytes;
        if (filePath === SNOW_CARVERS) {
          // The committed empty file stands in for the stock one, so the stock schema must not have moved.
          if (!dataText(scratch).includes(`generic_data_type = "${SNOW_CARVER_SCHEMA}"`)) fail(`Stock ${filePath} is no longer ${SNOW_CARVER_SCHEMA}; rebuild the empty template`);
          bytes = new Uint8Array(await readFile(`public/${templatePath}`));
          const text = dataText(`public/${templatePath}`);
          // The text after the `<!-- kv3 ... -->` header line, between the outer braces.
          const body = (text.match(/\n\{([\s\S]*)\}\s*$/)?.[1] || '').trim();
          if (body !== `generic_data_type = "${SNOW_CARVER_SCHEMA}"`) fail(`public/${templatePath} is not an empty ${SNOW_CARVER_SCHEMA} file: ${body.slice(0, 200)}`);
        } else if (MATERIAL_EDITS[filePath]) {
          const edits = MATERIAL_EDITS[filePath];
          const stock = new Uint8Array(await readFile(scratch));
          const stockText = dataText(scratch);
          const stockValue = (name) => {
            const match = stockText.match(new RegExp(`m_name = "${name}"\\s*m_flValue = (-?[0-9.e+-]+)`));
            return match ? Number(match[1]) : fail(`Stock ${filePath} has no ${name}`);
          };
          try {
            bytes = patchKv3Doubles(stock, Object.entries(edits).map(([name, to]) => ({ name, from: stockValue(name), to })));
          } catch (error) {
            fail(`${filePath}: ${error.message}`);
          }
          await mkdir(path.dirname(`public/${templatePath}`), { recursive: true });
          await writeFile(`public/${templatePath}`, bytes);
          const patched = dataText(`public/${templatePath}`);
          for (const [name, to] of Object.entries(edits)) {
            const match = patched.match(new RegExp(`m_name = "${name}"\\s*m_flValue = (-?[0-9.e+-]+)`));
            if (!match || Number(match[1]) !== to) fail(`${filePath}: ${name} reads back as ${match?.[1]}, expected ${to}`);
          }
          // Read back, the material differs from stock in exactly one value line per edit.
          const body = (text) => text.slice(text.indexOf('--- Data for block')).split('\n');
          const [before, after] = [body(stockText), body(patched)];
          const changed = before.filter((line, index) => line !== after[index]).length;
          if (before.length !== after.length || changed !== Object.keys(edits).length) fail(`${filePath}: ${changed} lines changed, expected ${Object.keys(edits).length}`);
        } else {
          fail(`No builder for ${filePath}`);
        }
        out[unit][effect].push({ path: filePath, templatePath, templateSha256: createHash('sha256').update(bytes).digest('hex') });
      }
    }
  }
  return out;
}

// The [{ record, fields }] each abilities edit blanks; every preset template must have the same ones.
async function collectAbilityFields() {
  const found = {};
  for (const templatePath of PRESET_ABILITIES_TEMPLATES) {
    const template = uncompressSource2Resource(new Uint8Array(await readFile(templatePath)), { decompressLz4: decompressLz4Block, decompressZstd: zstdDecompressSync });
    const abilityType = new Map();
    walkBinaryKv3Strings(template, (node) => {
      if (node.path.length === 2 && node.path[1] === 'm_eAbilityType') abilityType.set(node.path[0], node.value);
    });
    for (const [unit, edits] of Object.entries(ABILITY_EDITS)) {
      for (const [id, edit] of Object.entries(edits)) {
        const key = `${unit}.${id}`;
        const takes = edit.records
          ? (record) => edit.records.includes(record)
          : (record) => abilityType.get(record) === edit.abilityType && !edit.skip?.has(record);
        const byRecord = new Map();
        walkBinaryKv3Strings(template, (node) => {
          if (!takes(node.path[0]) || !edit.match(node.path)) return;
          if (node.type !== KV3_TYPE.STRING) fail(`${templatePath}: ${node.path.join('/')} is type ${node.type}, expected string`);
          // Already blank in stock: nothing to remove.
          if (node.value === '') return;
          if (!node.value.endsWith('.vpcf')) fail(`${templatePath}: ${node.path.join('/')} is ${JSON.stringify(node.value)}, expected a particle`);
          if (!byRecord.has(node.path[0])) byRecord.set(node.path[0], []);
          byRecord.get(node.path[0]).push(node.path.slice(1).join('/'));
        });
        const missing = (edit.records || []).filter((record) => !byRecord.has(record));
        if (missing.length > 0) fail(`${templatePath}: ${key} found nothing in ${missing.join(', ')}`);
        const edits = [...byRecord].map(([record, fields]) => ({ record, fields }));
        if (found[key] && JSON.stringify(found[key]) !== JSON.stringify(edits)) fail(`${templatePath}: ${key} fields differ between presets`);
        found[key] = edits;
      }
    }
  }
  return found;
}

// { record: fieldCount } per edit key, the shape of scripts/removalPins.json.
function pinsOf(abilityFields) {
  return Object.fromEntries(Object.entries(abilityFields).map(([key, edits]) => [key, Object.fromEntries(edits.map((edit) => [edit.record, edit.fields.length]).sort(([a], [b]) => a.localeCompare(b)))]));
}

// Records heroes.vdata binds to a hero (any m_mapBoundAbilities slot of a hero_* record), read from the install.
// null when it can't be read (--reuse-template, or no game), which makes no difference "explained".
function heroBoundRecords() {
  if (REUSE_TEMPLATE) return null;
  try {
    const scratch = path.resolve('.tmp/removal/heroes.vdata_c');
    execFileSync(VPKEDIT_CLI, ['--no-progress', '--extract', 'scripts/heroes.vdata_c', '--output', scratch, PAK01], { stdio: 'pipe' });
    const heroes = uncompressSource2Resource(new Uint8Array(readFileSync(scratch)), { decompressLz4: decompressLz4Block, decompressZstd: zstdDecompressSync });
    const bound = new Set();
    walkBinaryKv3Strings(heroes, (node) => {
      if (/^hero_/.test(node.path[0]) && node.path[1] === 'm_mapBoundAbilities' && typeof node.value === 'string' && node.value) bound.add(node.value);
    });
    return bound;
  } catch {
    return null;
  }
}

// Compares this run's records with scripts/removalPins.json. A match continues; --accept-pins rewrites the file;
// otherwise the difference goes to PINS_DIFF_PATH and the run stops with EXIT_PINS.
async function checkPins(abilityFields) {
  const current = pinsOf(abilityFields);
  const pinned = JSON.parse(await readFile(PINS_PATH, 'utf8').catch(() => '{}'));
  const bindableKeys = new Set(Object.entries(ABILITY_EDITS).flatMap(([unit, edits]) => Object.entries(edits).filter(([, edit]) => edit.bindable).map(([id]) => `${unit}.${id}`)));
  const diff = pinsDiff(pinned, current, heroBoundRecords(), bindableKeys);
  if (Object.keys(diff).length === 0) return;
  if (ACCEPT_PINS) {
    await writeFile(PINS_PATH, `${JSON.stringify(current, null, 2)}\n`);
    console.log(`Accepted new pins in ${PINS_PATH}: ${Object.keys(diff).join(', ')}`);
    return;
  }
  await mkdir(path.dirname(PINS_DIFF_PATH), { recursive: true });
  await writeFile(PINS_DIFF_PATH, `${JSON.stringify(diff, null, 2)}\n`);
  for (const [key, { added, removed, changed, explained }] of Object.entries(diff)) {
    const lines = [
      ...Object.entries(added).map(([record, count]) => `+ ${record}: ${count} fields`),
      ...Object.entries(removed).map(([record, count]) => `- ${record}: ${count} fields`),
      ...Object.entries(changed).map(([record, [was, now]]) => `~ ${record}: ${was} -> ${now} fields`)
    ];
    console.error(`${key} (${explained ? 'explained: every new record is a hero\'s bound weapon' : 'needs the owner'}):\n  ${lines.join('\n  ')}`);
  }
  console.error(`Pins differ from ${PINS_PATH}. Review, then rerun with --accept-pins. Details: ${PINS_DIFF_PATH}`);
  process.exit(EXIT_PINS);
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

// { meta, units }: what the three generated files are written from (see scripts/lib/npcRemovalSource.mjs).
function generatedData({ template, stockSha256, slots, emptyParticle, abilityFields, clipOverrides, fileOverrides }) {
  return {
    meta: {
      vpkPath: VPK_MEMBER,
      templatePath: TEMPLATE_PATH,
      templateSha256: createHash('sha256').update(template).digest('hex'),
      stockSha256,
      emptyParticle: EMPTY_PARTICLE,
      emptyParticleTemplatePath: EMPTY_PARTICLE_TEMPLATE,
      emptyParticleSha256: createHash('sha256').update(emptyParticle).digest('hex'),
      particleOverrides: PARTICLE_OVERRIDES,
      clipOverrides,
      fileOverrides,
      abilities: Object.fromEntries(Object.entries(ABILITY_EDITS).map(([unit, edits]) => [unit, Object.fromEntries(Object.keys(edits).map((id) => [id, abilityFields[`${unit}.${id}`]]))]))
    },
    units: Object.fromEntries(UNITS.map((unit) => [unit.id, Object.fromEntries(unit.effects.map((effect) => [effect.id, slots[unit.id][effect.id]]))]))
  };
}

async function main() {
  const { template, stockSha256 } = REUSE_TEMPLATE ? await reuseTemplate() : await extractTemplate();
  const slots = collectSlots(template);
  const emptyParticle = await collectParticleOverrides();
  const abilityFields = await collectAbilityFields();
  await checkPins(abilityFields);
  const clipOverrides = await collectClipOverrides();
  const fileOverrides = await collectFileOverrides();
  if (!REUSE_TEMPLATE) {
    await mkdir(path.dirname(`public/${TEMPLATE_PATH}`), { recursive: true });
    await writeFile(`public/${TEMPLATE_PATH}`, template);
  }
  const { meta, units } = generatedData({ template, stockSha256, slots, emptyParticle, abilityFields, clipOverrides, fileOverrides });
  await writeFile(GENERATED_PATH, npcRemovalAllSource());
  await writeFile(GENERATED_META_PATH, npcRemovalMetaSource(meta));
  await writeFile(GENERATED_UNITS_PATH, npcRemovalUnitsSource(units));
  await rm(LEGACY_GENERATED_PATH, { force: true });
  for (const unit of UNITS) {
    console.log(`${unit.id}: ${unit.effects.map((effect) => `${slots[unit.id][effect.id].length} ${effect.id}`).join(', ')}`);
  }
  console.log(`Files: ${Object.values(fileOverrides).flatMap((effects) => Object.values(effects).flat()).map((file) => file.path).join(', ')}.`);
  console.log(`Clips: ${Object.entries(clipOverrides).map(([unit, effects]) => `${unit} ${Object.values(effects).flat().map((clip) => `${clip.path.split('/').pop()} (${clip.bones} bones)`).join(', ')}`).join('; ')}.`);
  console.log(`Overrides: ${Object.entries(PARTICLE_OVERRIDES).map(([unit, effects]) => `${unit} ${Object.values(effects).flat().length}`).join(', ')}; abilities: ${Object.entries(abilityFields).map(([key, edits]) => `${key} ${edits.reduce((sum, edit) => sum + edit.fields.length, 0)} in ${edits.length}`).join(', ')}.`);
  console.log(`Generated ${GENERATED_PATH} from ${template.byteLength} template bytes.`);
  if (!REUSE_TEMPLATE) {
    await extractStyleAssets();
    writeGameManifestSection('removal', removalManifestSection(clipOverrides, fileOverrides));
  } else if (!readGameManifest().sections.removal) {
    fail('src/data/gameManifest.generated.json has no removal section; run without --reuse-template once');
  }
}

// What this run read from the install, for src/data/gameManifest.generated.json (scripts/lib/gameManifest.mjs).
function removalManifestSection(clipOverrides, fileOverrides) {
  const unitsOf = (byUnit, toPaths) => Object.entries(byUnit).flatMap(([unit, effects]) => Object.values(effects).flat().map((entry) => ({ path: toPaths(entry), units: [unit] })));
  const pak = [
    { path: VPK_MEMBER, role: 'patched-from', units: UNITS.map((unit) => unit.id) },
    { path: EMPTY_PARTICLE, role: 'ships-whole' },
    ...unitsOf(PARTICLE_OVERRIDES, (entry) => entry).map((entry) => ({ ...entry, role: 'overridden' })),
    ...unitsOf(clipOverrides, (clip) => clip.path).map((entry) => ({ ...entry, role: 'patched-from' })),
    ...unitsOf(fileOverrides, (file) => file.path).map((entry) => ({ ...entry, role: entry.path === SNOW_CARVERS ? 'overridden' : 'patched-from' })),
    ...PAK_IMAGES.map((image) => ({ path: `panorama/images/${image}`, role: 'asset' }))
  ];
  return {
    clientVersion: readClientVersion(CITADEL),
    inputs: collectInputs({ citadel: CITADEL, pak, loose: GAME_FONTS.map((font) => ({ path: `panorama/fonts/${font}`, role: 'asset' })) })
  };
}

await main();
