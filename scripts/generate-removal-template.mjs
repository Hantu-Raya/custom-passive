// /removal generator: extracts the stock npc_units.vdata_c, stores it
// uncompressed as a template and records every lane-trooper tracer string slot.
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
  'npcs/trooper_psd.vtex_c',
  'main_menu/nav_bg_01.vsvg_c',
  'global/wash_rectangle_bg_psd.vtex_c',
  'main_menu/text_speckle_mask_main_psd.vtex_c',
  'textures/paper_tile_1k_02_dark_psd.vtex_c'
]);
// Retail Demo has letters, digits, space, comma and period only; Jost (full set, real underscore) covers file names and the rest.
const GAME_FONTS = Object.freeze(['reaver-bold.otf', 'retaildemo-regular.otf', 'retaildemo-semibold.otf', 'retaildemo-bold.otf', 'jost-regular.ttf', 'jost-medium.ttf']);
const VPK_MEMBER = 'scripts/npc_units.vdata_c';
const TEMPLATE_PATH = 'templates/removal/scripts/npc_units.vdata_c.template';
const GENERATED_PATH = 'src/data/trooperRemoval.generated.js';
// Lane troopers ("minions"). Jungle neutral_trooper_* records are not lane troopers.
const TROOPER_RECORD = /^trooper_/;
const ALL_TROOPERS = Object.freeze(['trooper_base', 'trooper_zipline_container', 'trooper_normal', 'trooper_medic', 'trooper_melee']);
// One row per removable effect: where its particle string sits in a trooper record, and which records
// must have it. A game update that adds or drops a trooper record fails here instead of shipping a partial edit.
// Each trooper record sets these keys itself, so blanking them never falls back to weapon_base.
const EFFECTS = Object.freeze([
  { id: 'tracers', match: (p) => p.length === 4 && p[1] === 'm_mapWeaponInfos' && p[3] === 'm_szBulletTravelTracerParticle', records: ALL_TROOPERS, perRecord: 2 },
  { id: 'muzzleFlash', match: (p) => p.length === 4 && p[1] === 'm_mapWeaponInfos' && p[3] === 'm_szMuzzleFlashEffectName', records: ALL_TROOPERS, perRecord: 2 },
  // Only the melee trooper swings; trooper_base and weapon_base define no swing to inherit.
  { id: 'meleeSwing', match: (p) => p.length === 2 && p[1] === 'm_MeleeSwingParticle', records: Object.freeze(['trooper_melee']), perRecord: 1 }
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

async function main() {
  const extracted = path.resolve('.tmp/removal/stock/npc_units.vdata_c');
  await mkdir(path.dirname(extracted), { recursive: true });
  execFileSync(VPKEDIT_CLI, ['--no-progress', '--extract', VPK_MEMBER, '--output', extracted, PAK01], { stdio: 'pipe' });
  const stock = new Uint8Array(await readFile(extracted));
  const template = uncompressSource2Resource(stock, { decompressLz4: decompressLz4Block });

  const effects = Object.fromEntries(EFFECTS.map((effect) => [effect.id, []]));
  walkBinaryKv3Strings(template, (node) => {
    if (!TROOPER_RECORD.test(node.path[0])) return;
    for (const effect of EFFECTS) {
      if (!effect.match(node.path)) continue;
      if (node.type !== KV3_TYPE.STRING) fail(`${node.path.join('/')} is type ${node.type}, expected string`);
      // Already empty in stock (e.g. m_MeleeSwingParticle on the ranged troopers): nothing to remove.
      if (node.value === '') continue;
      effects[effect.id].push({
        record: node.path[0],
        weapon: node.path.length === 4 ? node.path[2] : null,
        offset: node.slotOffset,
        stringId: node.stringId,
        value: node.value
      });
    }
  });

  for (const effect of EFFECTS) {
    const slots = effects[effect.id];
    const records = [...new Set(slots.map((slot) => slot.record))];
    const missing = effect.records.filter((record) => !records.includes(record));
    if (missing.length > 0) fail(`Stock npc_units.vdata_c has no ${effect.id} for: ${missing.join(', ')}`);
    const unexpected = records.filter((record) => !effect.records.includes(record));
    if (unexpected.length > 0) fail(`New trooper records with ${effect.id} need review before shipping: ${unexpected.join(', ')}`);
    if (slots.length !== effect.records.length * effect.perRecord) fail(`${effect.id}: ${slots.length} slots, expected ${effect.records.length * effect.perRecord}`);
  }

  await mkdir(path.dirname(`public/${TEMPLATE_PATH}`), { recursive: true });
  await writeFile(`public/${TEMPLATE_PATH}`, template);
  const source = [
    'export const TROOPER_REMOVAL = Object.freeze({',
    `  vpkPath: ${JSON.stringify(VPK_MEMBER)},`,
    `  templatePath: ${JSON.stringify(TEMPLATE_PATH)},`,
    `  templateSha256: ${JSON.stringify(createHash('sha256').update(template).digest('hex'))},`,
    `  stockSha256: ${JSON.stringify(createHash('sha256').update(stock).digest('hex'))},`,
    '  effects: Object.freeze({',
    EFFECTS.map((effect) => [
      `    ${effect.id}: Object.freeze([`,
      effects[effect.id].map((slot) => `      Object.freeze(${JSON.stringify(slot)})`).join(',\n'),
      '    ])'
    ].join('\n')).join(',\n'),
    '  })',
    '});',
    ''
  ].join('\n');
  await writeFile(GENERATED_PATH, source);
  for (const effect of EFFECTS) {
    for (const slot of effects[effect.id]) console.log(`${effect.id}: ${slot.record}${slot.weapon ? `/${slot.weapon}` : ''} ${slot.value} @${slot.offset}`);
  }
  console.log(`Generated ${EFFECTS.map((effect) => `${effects[effect.id].length} ${effect.id}`).join(', ')} slots and ${template.byteLength} template bytes.`);
  await extractStyleAssets();
}

await main();
