import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import { BINARY_KV3_BOOLEAN_FALSE } from '../src/lib/passiveFlagTemplate.js';
import { readPassiveFlagTemplate } from '../src/lib/source2PassiveFlags.js';
import { uncompressSource2Resource } from '../src/lib/source2BinaryKv3.js';
import { injectStockExternalRefs } from './inject-stock-external-refs.mjs';
import { murmurHash2 } from './lib/murmurhash2.mjs';
import { deriveShopFilters, parseShopFilterRecord } from './lib/shopFilters.mjs';
import { frozenSource, parseShopFilterTree } from './lib/shopFilterTree.mjs';
import { subsetFont } from './lib/subsetFont.mjs';

// The Deadlock-mods-collection checkout (DEADLOCK_MODS_REPO overrides it).
const MODS_REPO = (process.env.DEADLOCK_MODS_REPO || 'F:/Users/FoxOS_User/Desktop/Deadlock-mods-collection').replace(/\\/g, '/').replace(/\/$/, '');
const ABILITIES_SOURCE = `${MODS_REPO}/abilities/scripts/abilities.vdata`;
const SR2_COMPILER = `${MODS_REPO}/sr2compiler/New folder.exe`;
// The game's citadel folder (DEADLOCK_CITADEL overrides it, e.g. a Steam library on another drive).
const CITADEL = (process.env.DEADLOCK_CITADEL || 'G:/SteamLibrary/steamapps/common/Deadlock/game/citadel').replace(/\\/g, '/').replace(/\/$/, '');
const PAK01 = `${CITADEL}/pak01_dir.vpk`;
const SOURCE2_VIEWER_CLI = `${MODS_REPO}/.tmp/source2viewer-cli/Source2Viewer-CLI.exe`;
const VPKEDIT_CLI = `${MODS_REPO}/vpk cli/vpkeditcli.exe`;
const SHOP_FONT_ROOT = path.join(path.dirname(PAK01), 'panorama/fonts');
const SHOP_FONT_NAMES = Object.freeze(['valvepulp-bold.ttf', 'valveoracle-semibold.ttf', 'valveoracle-medium.ttf', 'radiance-regular.otf', 'radiance-bold.otf', 'radiance-semibold.otf']);
const SHOP_LAYOUT_PATHS = Object.freeze([
  'panorama/styles/citadel_hud_hero_shop.vcss_c',
  'panorama/styles/citadel_shop_mods_filtered.vcss_c',
  'panorama/styles/citadel_shop_mods_recommended.vcss_c',
  'panorama/styles/citadel_shop_mods_tier.vcss_c',
  'panorama/styles/citadel_shop_mod_view.vcss_c',
  'panorama/layout/citadel_hud_hero_shop.vxml_c',
  'panorama/layout/citadel_ui_shop_filters.vxml_c',
  'panorama/styles/citadel_ui_shop_filters.vcss_c',
  'panorama/styles/ability_property_icons.vcss_c'
]);

const MODS_LOCALIZATION_URL = 'https://raw.githubusercontent.com/SteamTracking/GameTracking-Deadlock/master/game/citadel/resource/localization/citadel_mods/citadel_mods_english.txt';
const GC_MOD_NAMES_LOCALIZATION = `${CITADEL}/resource/localization/citadel_gc_mod_names/citadel_gc_mod_names_english.txt`;
const GC_MOD_NAMES_LOCALIZATION_URL = 'https://raw.githubusercontent.com/SteamTracking/GameTracking-Deadlock/master/game/citadel/resource/localization/citadel_gc_mod_names/citadel_gc_mod_names_english.txt';
const SHOP_LOCALIZATION = path.join(path.dirname(PAK01), 'resource/localization/citadel_main/citadel_main_english.txt');
const INCLUDE_PATTERN = /^\s*_include\s*=\s*\r?\n\s*\[\s*\r?\n(?:\s*resource_name:"[^"]+",?\s*\r?\n)+\s*\]\s*\r?\n/ms;
const PASSIVE_FLAG_LINE_PATTERN = /\n\s*m_bShowInPassiveItemsArea\s*=\s*(?:"(?:true|false)"|true|false)/g;
const TIER_COSTS = Object.freeze({ 1: 800, 2: 1600, 3: 3200, 4: 6400 });
const CATEGORY_BY_SLOT = Object.freeze({
  EItemSlotType_WeaponMod: 'weapon',
  EItemSlotType_Armor: 'vitality',
  EItemSlotType_Tech: 'spirit'
});
const REMOVE_FLAG_UPGRADES = Object.freeze([
  'upgrade_spellslinger_headshots',
  'upgrade_regenerating_bullet_shield',
  'upgrade_magic_shield',
  'upgrade_arcane_surge',
  'upgrade_kinetic_sash',
  'upgrade_chonky',
  'upgrade_critshot',
  'upgrade_close_quarter_combat',
  'upgrade_ultimate_burst',
  'upgrade_non_player_bonus_sacrifice',
  'upgrade_headshot_booster2',
  'upgrade_bulletshredimbue'
]);


function fail(message) {
  throw new Error(message);
}

async function assertReadable(filePath, label) {
  try {
    const s = await stat(filePath);
    if (!s.isFile()) fail(`${label} is not a file: ${filePath}`);
  } catch (error) {
    fail(`${label} is missing or unreadable: ${filePath}\n${error?.message || error}`);
  }
}

function stripRootInclude(content) {
  const matches = [...content.matchAll(new RegExp(INCLUDE_PATTERN.source, INCLUDE_PATTERN.flags + (INCLUDE_PATTERN.flags.includes('g') ? '' : 'g')))];
  if (matches.length > 1) fail(`Expected at most one root _include block in ${ABILITIES_SOURCE}, found ${matches.length}`);
  return matches.length === 1 ? content.replace(INCLUDE_PATTERN, '') : content;
}

function iterRecordSpans(content) {
  const lines = content.match(/.*(?:\r?\n|$)/g) || [];
  const headerPattern = /^[ \t][A-Za-z0-9_]+\s*=\s*$/;
  const spans = [];
  let depth = 0;
  let offset = 0;
  let blockStart = null;
  let blockDepth = 0;

  for (const line of lines) {
    if (line.length === 0) continue;
    const lineEnd = offset + line.length;
    if (blockStart === null && depth === 1 && headerPattern.test(line.replace(/\r?\n$/, ''))) {
      blockStart = offset;
      blockDepth = depth;
    }

    if (blockStart !== null) {
      blockDepth += countChar(line, '{') - countChar(line, '}');
      if (blockDepth === 1 && line.trimStart().startsWith('}')) {
        spans.push({ start: blockStart, end: lineEnd, block: content.slice(blockStart, lineEnd) });
        blockStart = null;
      }
      depth = blockDepth;
    } else {
      depth += countChar(line, '{') - countChar(line, '}');
    }
    offset = lineEnd;
  }

  if (blockStart !== null) spans.push({ start: blockStart, end: content.length, block: content.slice(blockStart) });
  return spans;
}

function countChar(value, char) {
  let count = 0;
  for (let i = 0; i < value.length; i += 1) if (value[i] === char) count += 1;
  return count;
}

function recordName(block) {
  const match = block.match(/^[ \t]([A-Za-z0-9_]+)\s*=\s*$/m);
  return match?.[1] || '';
}

function firstMatch(block, regex) {
  return block.match(regex)?.[1] || '';
}
function imageRawFromBlock(block) {
  return firstMatch(block, /m_strShopIconLarge\s*=\s*((?:resource_name:|panorama:)?"[^"]+")/) || firstMatch(block, /m_strAbilityImage\s*=\s*((?:resource_name:|panorama:)?"[^"]+")/);
}

function isAvailableShopIcon(imagePath) {
  return /^items\/(?:weapon|vitality|spirit)\/[^/]+\.png$/i.test(imagePath);
}

function isCandidateBlock(name, block) {
  if (!name.startsWith('upgrade_')) return false;
  if (!block.includes('_multibase')) return false;
  if (/m_bDisabled\s*=\s*true/.test(block)) return false;
  if (!Object.keys(CATEGORY_BY_SLOT).some((slot) => block.includes(`m_eItemSlotType = "${slot}"`))) return false;
  if (!/m_iItemTier\s*=\s*"EModTier_[1-4]"/.test(block)) return false;
  if (!/m_eAbilityActivation\s*=\s*"CITADEL_ABILITY_ACTIVATION_[A-Z_]+"/.test(block)) return false;
  const imagePath = normalizeImagePath(imageRawFromBlock(block));
  return isAvailableShopIcon(imagePath);
}

function titleFromId(id) {
  return id.replace(/^upgrade_/, '').split('_').filter(Boolean).map((part) => `${part[0]?.toUpperCase() || ''}${part.slice(1)}`).join(' ');
}

function activationBadge(block, name) {
  if (/imbue/i.test(name) || /imbue/i.test(block)) return 'imbue';
  const activation = firstMatch(block, /m_eAbilityActivation\s*=\s*"([^"]+)"/);
  return activation && activation !== 'CITADEL_ABILITY_ACTIVATION_PASSIVE' ? 'active' : '';
}

function normalizeImagePath(raw) {
  const cleaned = raw
    .replace(/^resource_name:/, '')
    .replace(/^panorama:/, '')
    .replace(/^"/, '')
    .replace(/"$/, '')
    .replace(/^file:\/\/\{images\}\//, '')
    .replace(/^panorama\/images\//, '')
    .replace(/\.psd$/i, '.png')
    .replace(/\.vtex_c$/i, '.png')
    .replace(/\\/g, '/');
  return cleaned.replace(/^\/+/, '');
}

function parseCandidate(span, localization, filterContext) {
  const name = recordName(span.block);
  const slot = Object.keys(CATEGORY_BY_SLOT).find((value) => span.block.includes(`m_eItemSlotType = "${value}"`));
  const tier = Number(firstMatch(span.block, /m_iItemTier\s*=\s*"EModTier_([1-4])"/));
  const imageRaw = imageRawFromBlock(span.block);
  const token = name.toLowerCase();
  return {
    id: name,
    statsId: murmurHash2(name.toLowerCase()),
    category: CATEGORY_BY_SLOT[slot],
    tier,
    cost: TIER_COSTS[tier],
    defaultSelected: /m_bShowInPassiveItemsArea\s*=\s*(?:"true"|true)/.test(span.block),
    legacyRemoveWarning: REMOVE_FLAG_UPGRADES.includes(name),
    activationBadge: activationBadge(span.block, name),
    shopFilters: deriveShopFilters(filterContext.records.get(name), filterContext),
    label: localization.get(token) || titleFromId(name),
    description: localization.get(`${token}_desc`) || '',
    imagePath: normalizeImagePath(imageRaw),
    iconUrl: ''
  };
}
function parseLocalizationText(text, map) {
  const tokenPattern = /"([^"]+)"\s+"((?:\\.|[^"])*)"/g;
  for (const match of text.matchAll(tokenPattern)) {
    const key = match[1].replace(/^#/, '').toLowerCase();
    map.set(key, match[2].replace(/\\n/g, ' ').replace(/\\"/g, '"').trim());
  }
}

async function readLocalizationSource(localPath, url) {
  if (localPath && existsSync(localPath)) return await readFile(localPath, 'utf8');
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return await response.text();
}

async function loadLocalization() {
  const map = new Map();
  parseLocalizationText(await readFile(SHOP_LOCALIZATION, 'utf8'), map);
  try {
    parseLocalizationText(await readLocalizationSource(null, MODS_LOCALIZATION_URL), map);
  } catch (error) {
    console.warn(`[warn] mod description localization failed; descriptions may be empty: ${error?.message || error}`);
  }
  try {
    parseLocalizationText(await readLocalizationSource(GC_MOD_NAMES_LOCALIZATION, GC_MOD_NAMES_LOCALIZATION_URL), map);
  } catch (error) {
    console.warn(`[warn] shop-name localization failed; falling back to generated labels: ${error?.message || error}`);
  }
  return map;
}

function withStablePassiveFlags(content, candidateIds) {
  const spans = iterRecordSpans(content);
  const pieces = [];
  let cursor = 0;
  const activationPattern = /m_eAbilityActivation\s*=\s*"CITADEL_ABILITY_ACTIVATION_[A-Z_]+"/;
  for (const span of spans) {
    const name = recordName(span.block);
    if (!candidateIds.has(name)) continue;
    let block = span.block.replace(PASSIVE_FLAG_LINE_PATTERN, '');
    const activationMatch = block.match(activationPattern);
    if (!activationMatch) fail(`Candidate ${name} is missing an ability activation line`);
    block = `${block.slice(0, activationMatch.index + activationMatch[0].length)}\n            m_bShowInPassiveItemsArea = false${block.slice(activationMatch.index + activationMatch[0].length)}`;
    pieces.push(content.slice(cursor, span.start), block);
    cursor = span.end;
  }
  pieces.push(content.slice(cursor));
  return pieces.join('');
}

async function runProcess(command, args, options = {}) {
  const timeoutMs = options.timeoutMs || 180000;
  return await new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], ...options.spawn });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`${path.basename(command)} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    child.stdout?.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr?.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

async function compileTemplate(vdataContent) {
  const root = path.resolve('.tmp/custom-passive-compile');
  const sourceRoot = path.join(root, 'abilities');
  const sourcePath = path.join(sourceRoot, 'scripts/abilities.vdata');
  const compiledPath = path.join(root, 'abilities_compiled/scripts/abilities.vdata_c');
  await rm(root, { recursive: true, force: true });
  await mkdir(path.dirname(sourcePath), { recursive: true });
  await writeFile(sourcePath, vdataContent, 'utf8');
  const result = await runProcess(SR2_COMPILER, [sourceRoot], { timeoutMs: 180000 });
  if (result.code !== 0 && !existsSync(compiledPath)) {
    fail(`SR2 compiler failed with exit code ${result.code}\n${result.stderr || result.stdout}`);
  }
  if (!existsSync(compiledPath)) fail(`Compiled template not found: ${compiledPath}`);
  injectStockExternalRefs(compiledPath, sourcePath);
  return new Uint8Array(await readFile(compiledPath));
}


function generatedDataSource(items, offsets) {
  return `export const DEADLOCK_ITEMS = Object.freeze(${JSON.stringify(items, null, 2)});\n\nexport const PASSIVE_FLAG_TYPE_OFFSETS = Object.freeze(${JSON.stringify(offsets, null, 2)});\n\nexport const TIER_COSTS = Object.freeze(${JSON.stringify(TIER_COSTS, null, 2)});\n`;
}

function decompiledPngPath(imagePath) {
  return `panorama/images/${imagePath.replace(/\.png$/i, '_psd.png')}`;
}

function webpPath(pngPath) {
  return pngPath.replace(/\.png$/i, '.webp');
}

function referencedShopSurfacePaths(filterAssets = new Set()) {
  const paths = new Set([
    'panorama/images/shop/card_backer_png.png',
    'panorama/images/shop/catalog/backer_star_test_png.png',
    'panorama/images/shop/catalog/catalog_shop_bg_spirit_psd.png',
    'panorama/images/shop/catalog/catalog_shop_bg_vitality_psd.png',
    'panorama/images/shop/catalog/catalog_shop_bg_weapon_psd.png',
    'panorama/images/shop/catalog/catalog_shop_tab_shape_psd.png',
    'panorama/images/shop/catalog/catalog_shop_tab_edge_overlay_psd.png',
    'panorama/images/shop/catalog/catalog_shop_tab_icon_all_psd.png',
    'panorama/images/shop/catalog/catalog_shop_tab_icon_recommendations_psd.png',
    'panorama/images/shop/catalog/catalog_shop_generic_bg2_psd.png',
    'panorama/images/shop/catalog/catalog_shop_popular_bg_psd.png',
    'panorama/images/shop/catalog/catalog_shop_top_recommendations_header_psd.png',
    'panorama/images/shop/catalog/catalog_shop_filter_bg_psd.png',
    'panorama/images/shop/catalog/catalog_shop_builds_header_bg_psd.png',
    'panorama/images/shop/catalog/filters/shop_filtered_tree_header_full_psd.png',
    'panorama/images/shop/catalog/pricetag_tier1_psd.png',
    'panorama/images/shop/catalog/pricetag_tier2_psd.png',
    'panorama/images/shop/catalog/pricetag_tier3_psd.png',
    'panorama/images/shop/catalog/pricetag_tier4_psd.png',
    'panorama/images/shop/catalog/price_currency_psd.png',
    'panorama/images/shop/catalog/catalog_shop_tab_icon_builds_psd.png',
    'panorama/images/shop/catalog/catalog_shop_tab_icon_spirit_psd.png',
    'panorama/images/shop/catalog/catalog_shop_tab_icon_vitality_psd.png',
    'panorama/images/shop/catalog/catalog_shop_tab_icon_weapon_psd.png',
    'panorama/images/shop/catalog/catalog_tooltip_header_spirit_psd.png',
    'panorama/images/shop/catalog/catalog_tooltip_header_vitality_psd.png',
    'panorama/images/shop/catalog/catalog_tooltip_header_weapon_psd.png'
  ]);
  for (const filterAsset of filterAssets) paths.add(filterAsset);
  for (const name of ['physical', 'magic', 'defense', 'mobility', 'disruption', 'misc']) paths.add(`panorama/images/shop/catalog/filters/sigil_${name}_psd.png`);
  for (const name of ['filter_nav_backer_psd', 'filter_backer_dot_pattern_psd']) paths.add(`panorama/images/shop/catalog/filters/${name}.png`);
  for (const category of ['spirit', 'vitality', 'weapon']) {
    for (let tier = 1; tier <= 4; tier += 1) paths.add(`panorama/images/shop/catalog/cards/card_backer_${category}_t${tier}_psd.png`);
  }
  for (let index = 1; index <= 3; index += 1) {
    paths.add(`panorama/images/shop/catalog/cards/icon_mask0${index}_psd.png`);
    paths.add(`panorama/images/shop/catalog/cards/shopitem_papertexture0${index}_psd.png`);
  }
  for (let index = 1; index <= 4; index += 1) paths.add(`panorama/images/shop/catalog/cards/shopitem_paperwear0${index}_psd.png`);
  return paths;
}

function referencedAssetPaths(items, filterAssets) {
  const paths = referencedShopSurfacePaths(filterAssets);
  for (const item of items) paths.add(decompiledPngPath(item.imagePath));
  return paths;
}

async function listFiles(root) {
  const out = [];
  const entries = await readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(root, entry.name);
    if (entry.isDirectory()) out.push(...await listFiles(fullPath));
    else out.push(fullPath);
  }
  return out;
}

async function pruneUnreferencedAssets(assetRoot, keepPaths) {
  const files = await listFiles(assetRoot);
  for (const file of files) {
    const relativePath = path.relative(assetRoot, file).replace(/\\/g, '/');
    if (!keepPaths.has(relativePath)) await rm(file, { force: true });
  }
}

async function convertPngToWebp(pngPath, outputPath) {
  const result = await runProcess(process.env.FFMPEG || 'ffmpeg', [
    '-y',
    '-loglevel', 'error',
    '-i', pngPath,
    '-c:v', 'libwebp',
    '-quality', '82',
    '-compression_level', '6',
    outputPath
  ], { timeoutMs: 120000 });
  if (result.code !== 0) fail(`ffmpeg failed while converting ${pngPath} to WebP`);
}

async function optimizeExtractedAssets(assetRoot, pngPaths) {
  let converted = 0;
  for (const pngPath of pngPaths) {
    if (!pngPath.endsWith('.png')) continue;
    const inputPath = path.join(assetRoot, pngPath);
    if (!existsSync(inputPath)) continue;
    const outputPath = path.join(assetRoot, webpPath(pngPath));
    await mkdir(path.dirname(outputPath), { recursive: true });
    await convertPngToWebp(inputPath, outputPath);
    await rm(inputPath, { force: true });
    converted += 1;
  }
  console.log(`Optimized ${converted} Deadlock PNG assets to WebP.`);
}

// Source2Viewer (19.2 through 20.0 and master as of 2026-10-14) cannot read KV3 value type 26, which
// Deadlock 6779 textures use in their RED2 edit-info block, so it skips those textures. The pixels live
// in DATA and the streamed tail, so a copy with the RED2 entry dropped from the block table decodes.
function stripResourceEditInfo(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tableStart = 8 + view.getUint32(8, true);
  const count = view.getUint32(12, true);
  const out = bytes.slice();
  const outView = new DataView(out.buffer);
  let kept = 0;
  for (let index = 0; index < count; index += 1) {
    const entry = tableStart + index * 12;
    if (String.fromCharCode(...bytes.subarray(entry, entry + 4)) === 'RED2') continue;
    const target = tableStart + kept * 12;
    const absoluteOffset = entry + 4 + view.getUint32(entry + 4, true);
    out.set(bytes.subarray(entry, entry + 4), target);
    outView.setUint32(target + 4, absoluteOffset - (target + 4), true);
    outView.setUint32(target + 8, view.getUint32(entry + 8, true), true);
    kept += 1;
  }
  if (kept === count) return null;
  outView.setUint32(12, kept, true);
  return out;
}

async function recoverUndecodedTextures(assetRoot, pngPaths) {
  const missing = [...pngPaths].filter((pngPath) => pngPath.endsWith('.png') && !existsSync(path.join(assetRoot, pngPath)));
  if (missing.length === 0) return;
  const scratch = path.resolve('.tmp/vtex-recovery');
  await rm(scratch, { recursive: true, force: true });
  await mkdir(scratch, { recursive: true });
  const recovered = [];
  for (const pngPath of missing) {
    const rawPath = path.join(scratch, path.basename(pngPath, '.png') + '.vtex_c');
    const extract = await runProcess(VPKEDIT_CLI, ['--no-progress', '--extract', pngPath.replace(/\.png$/, '.vtex_c'), '--output', rawPath, PAK01], { timeoutMs: 120000 });
    if (extract.code !== 0 || !existsSync(rawPath)) continue;
    const stripped = stripResourceEditInfo(new Uint8Array(await readFile(rawPath)));
    if (!stripped) continue;
    await writeFile(rawPath, stripped);
    await runProcess(SOURCE2_VIEWER_CLI, ['-i', rawPath, '-o', scratch, '-d'], { timeoutMs: 120000 });
    const decoded = path.join(scratch, path.basename(pngPath));
    if (!existsSync(decoded)) continue;
    await mkdir(path.dirname(path.join(assetRoot, pngPath)), { recursive: true });
    await copyFile(decoded, path.join(assetRoot, pngPath));
    recovered.push(pngPath);
  }
  await rm(scratch, { recursive: true, force: true });
  if (recovered.length > 0) console.log(`Recovered ${recovered.length} texture(s) Source2Viewer could not decode: ${recovered.join(', ')}`);
}

async function maybeExtractAssets(items, filterAssets) {
  const assetRoot = path.resolve('public/assets/deadlock');
  await rm(assetRoot, { recursive: true, force: true });
  await mkdir(assetRoot, { recursive: true });
  const extractJobs = [
    { label: 'item icons', filter: 'panorama/images/items/' },
    { label: 'shop surfaces', filter: 'panorama/images/shop/', extension: 'vtex_c' },
    { label: 'filter property icons', filter: 'panorama/images/icons/properties/', extension: 'vsvg_c' }
  ];
  for (const job of extractJobs) {
    try {
      const args = ['-i', PAK01, '-o', assetRoot, '-d', '-f', job.filter, '-e', job.extension || 'vtex_c'];
      const result = await runProcess(SOURCE2_VIEWER_CLI, args, { timeoutMs: 120000 });
      if (result.code !== 0) console.warn(`[warn] Source2Viewer ${job.label} extraction failed with exit code ${result.code}; CSS/glyph fallbacks will be used.`);
    } catch (error) {
      console.warn(`[warn] Source2Viewer ${job.label} extraction failed; CSS/glyph fallbacks will be used: ${error?.message || error}`);
    }
  }
  for (const asset of filterAssets) {
    if (existsSync(path.join(assetRoot, asset))) continue;
    const member = asset.replace(/\.png$/, '.vtex_c').replace(/\.svg$/, '.vsvg_c');
    const result = await runProcess(SOURCE2_VIEWER_CLI, ['-i', PAK01, '--vpk_filepath', member, '-o', assetRoot, '-d'], { timeoutMs: 120000 });
    if (result.code !== 0) fail(`Source2Viewer required filter asset extraction failed: ${member}`);
  }
  const assetPaths = referencedAssetPaths(items, filterAssets);
  await pruneUnreferencedAssets(assetRoot, assetPaths);
  await recoverUndecodedTextures(assetRoot, assetPaths);
  await optimizeExtractedAssets(assetRoot, assetPaths);
  const missingSurfaces = [...referencedShopSurfacePaths(filterAssets)].map(webpPath).filter((surfacePath) => !existsSync(path.join(assetRoot, surfacePath)));
  if (missingSurfaces.length > 0) fail(`Missing required shop surface WebP(s): ${missingSurfaces.join(', ')}`);
  const fontRoot = path.join(assetRoot, 'panorama/fonts');
  await mkdir(fontRoot, { recursive: true });
  // Subset to the glyphs the site renders and stored as WOFF2 (scripts/subset-font.py).
  for (const name of SHOP_FONT_NAMES) subsetFont(path.join(SHOP_FONT_ROOT, name), path.join(fontRoot, name.replace(/\.(?:ttf|otf)$/, '.woff2')));
  for (const item of items) {
    const pngPath = decompiledPngPath(item.imagePath);
    const itemWebpPath = webpPath(pngPath);
    if (existsSync(path.join(assetRoot, itemWebpPath))) item.iconUrl = `assets/deadlock/${itemWebpPath}`;
    else if (existsSync(path.join(assetRoot, pngPath))) item.iconUrl = `assets/deadlock/${pngPath}`;
  }
}

function parseShopCss(text, rules) {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*@(?:define|import)\b[^;]*;/gm, '');
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const declarations = {};
    for (const declaration of body.split(';')) {
      const match = declaration.match(/^\s*([\w-]+)\s*:\s*([\s\S]+?)\s*$/);
      if (match) declarations[match[1]] = match[2];
    }
    for (const selector of selectors.split(',')) {
      const key = selector.trim().replace(/\s+/g, ' ');
      rules.set(key, { ...rules.get(key), ...declarations });
    }
  }
}

function shopStyleValue(rules, selector, property) {
  const value = rules.get(selector)?.[property];
  if (value === undefined) fail(`Missing stock shop layout field: ${selector} { ${property} }`);
  return value;
}

function shopPixels(value, label) {
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)px$/.test(value)) fail(`Unparsable stock shop layout field ${label}: ${value}`);
  return Number(value.slice(0, -2));
}

function shopMargin(value, label) {
  const values = value.split(/\s+/).map((part) => shopPixels(part, label));
  if (values.length < 1 || values.length > 4) fail(`Unparsable stock shop layout margin ${label}: ${value}`);
  const [top, right = top, bottom = top, left = right] = values;
  return { top, right, bottom, left };
}

async function extractShopLayout(localization, items) {
  const root = path.resolve('.tmp/custom-passive-shop-layout');
  await rm(root, { recursive: true, force: true });
  await mkdir(root, { recursive: true });
  const listing = await runProcess(SOURCE2_VIEWER_CLI, ['-i', PAK01, '-l']);
  if (listing.code !== 0) fail(`Source2Viewer shop layout listing failed: ${listing.stderr || listing.stdout}`);
  const crcs = new Map([...listing.stdout.matchAll(/^(.+?)\s+CRC:([0-9a-f]+)\s+size:\d+\s*$/gmi)].map(([, filePath, crc]) => [filePath.trim().replace(/\\/g, '/'), crc.toLowerCase()]));
  const files = [];
  const rules = new Map();
  let xml = '';
  let filterXml = '';
  for (const filePath of SHOP_LAYOUT_PATHS) {
    const crc = crcs.get(filePath);
    if (!crc) fail(`Missing stock shop layout CRC: ${filePath}`);
    files.push({ path: filePath, crc });
    const result = await runProcess(SOURCE2_VIEWER_CLI, ['-i', PAK01, '--vpk_filepath', filePath, '-o', root, '-d']);
    if (result.code !== 0) fail(`Source2Viewer stock shop layout extraction failed for ${filePath}: ${result.stderr || result.stdout}`);
    const decompiledPath = path.join(root, filePath.replace(/\.vcss_c$/, '.css').replace(/\.vxml_c$/, '.xml'));
    await assertReadable(decompiledPath, 'Decompiled stock shop layout');
    const text = await readFile(decompiledPath, 'utf8');
    if (filePath.endsWith('.vcss_c')) {
      parseShopCss(text, rules);
      for (const [, name, color] of text.matchAll(/@define\s+(\w+)Color:\s*(#[\da-f]+);/gi)) rules.set(`@filter-color-${name}`, { color });
    } else if (filePath.endsWith('citadel_ui_shop_filters.vxml_c')) filterXml = text;
    else xml = text;
  }

  const steamInfoPath = path.join(path.dirname(PAK01), 'steam.inf');
  await assertReadable(steamInfoPath, 'Deadlock steam.inf');
  const clientVersion = Number((await readFile(steamInfoPath, 'utf8')).match(/^\s*ClientVersion\s*=\s*(\d+)\s*$/m)?.[1]);
  if (!Number.isSafeInteger(clientVersion) || clientVersion <= 0) fail(`Missing or unparsable ClientVersion in ${steamInfoPath}`);
  const pixels = (selector, property) => shopPixels(shopStyleValue(rules, selector, property), `${selector} { ${property} }`);
  const categoryTiers = {};
  for (const [category, showing] of [['weapon', 'Weapon'], ['spirit', 'Spirit'], ['vitality', 'Vitality']]) {
    categoryTiers[category] = {};
    for (let tier = 1; tier <= 4; tier += 1) {
      const selector = `.Showing${showing}Only CitadelShopModsFiltered .tierRow.EModTier_${tier}`;
      const costSelector = `${selector} .CostLabel`;
      categoryTiers[category][tier] = {
        x: pixels(selector, 'x'),
        y: pixels(selector, 'y'),
        width: pixels(selector, 'width'),
        costLabel: {
          fontSize: tier === 1 && rules.get(`${costSelector} Label`)?.['font-size'] === undefined
            ? pixels('CitadelShopModsFiltered .tierRow .CostLabel Label', 'font-size')
            : pixels(`${costSelector} Label`, 'font-size'),
          marginLeft: pixels(costSelector, 'margin-left'),
          marginTop: pixels(costSelector, 'margin-top'),
          // Stock T1 omits margin-bottom; Panorama's panel margin defaults to zero.
          marginBottom: tier === 1 && rules.get(costSelector)?.['margin-bottom'] === undefined ? 0 : pixels(costSelector, 'margin-bottom')
        }
      };
    }
  }

  const navOrder = [];
  for (const [, attributes] of xml.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<Panel\b([^>]*)>/g)) {
    const classes = attributes.match(/\bclass\s*=\s*["']([^"']*)["']/)?.[1]?.split(/\s+/) || [];
    if (!classes.includes('NavigationButton')) continue;
    const id = attributes.match(/\bid\s*=\s*["']([^"']+)["']/)?.[1];
    if (!id || navOrder.includes(id)) fail('Missing or duplicate stock NavigationButton panel id');
    navOrder.push(id);
  }
  if (navOrder.length === 0) fail('Missing stock NavigationButton panels');
  const passiveModsFlow = shopStyleValue(rules, '#PassiveModsContainer', 'flow-children');
  if (!['none', 'right', 'down', 'right-wrap', 'down-wrap'].includes(passiveModsFlow)) fail(`Unparsable stock passive mod flow: ${passiveModsFlow}`);
  const opacityValue = shopStyleValue(rules, 'CitadelShopModsFiltered .tierRow.EmptyTier', 'opacity');
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(opacityValue) || Number(opacityValue) > 1) fail(`Unparsable stock empty tier opacity: ${opacityValue}`);
  const layout = {
    provenance: { clientVersion, files: files.filter((file) => !/shop_filters|ability_property_icons/.test(file.path)) },
    mainPanel: { width: pixels('#MainPanel', 'width'), height: pixels('#MainPanel', 'height') },
    mod: { width: pixels('CitadelShopMod', 'width'), height: pixels('CitadelShopMod', 'height'), margin: pixels('CitadelShopMod', 'margin') },
    passiveModsFlow,
    categoryTiers,
    modTiersMargin: shopMargin(shopStyleValue(rules, 'CitadelShopModsFiltered #ModTiers', 'margin'), 'CitadelShopModsFiltered #ModTiers'),
    emptyTier: { opacity: Number(opacityValue), height: pixels('CitadelShopModsFiltered .tierRow.EmptyTier', 'height') },
    navOrder
  };
  console.log(`Generated stock shop layout for ClientVersion ${clientVersion}: ${JSON.stringify(layout.provenance)}`);
  const oracle = JSON.parse(await readFile('test/fixtures/shop-filter-oracle.json', 'utf8'));
  const filters = parseShopFilterTree(filterXml, rules, localization, items, oracle);
  filters.ui.provenance = { clientVersion, files: files.filter((file) => /shop_filters|ability_property_icons/.test(file.path)), localization: 'resource/localization/citadel_main/citadel_main_english.txt' };
  return { layout, filters };
}

async function main() {
  await Promise.all([
    assertReadable(ABILITIES_SOURCE, 'ABILITIES_SOURCE'),
    assertReadable(SR2_COMPILER, 'SR2_COMPILER'),
    assertReadable(PAK01, 'PAK01'),
    assertReadable(SOURCE2_VIEWER_CLI, 'SOURCE2_VIEWER_CLI'),
    assertReadable(VPKEDIT_CLI, 'VPKEDIT_CLI'),
    ...SHOP_FONT_NAMES.map((name) => assertReadable(path.join(SHOP_FONT_ROOT, name), `Required shop font ${name}`))
  ]);

  const localization = await loadLocalization();
  const rawContent = await readFile(ABILITIES_SOURCE, 'utf8');
  const content = stripRootInclude(rawContent);
  const spans = iterRecordSpans(content);
  const filterContext = { records: new Map(spans.map((span) => [recordName(span.block), parseShopFilterRecord(span.block)])) };
  const candidates = spans.filter((span) => isCandidateBlock(recordName(span.block), span.block));
  if (candidates.length === 0) fail('No available shop item candidates found in abilities.vdata');
  const items = candidates.map((span) => parseCandidate(span, localization, filterContext)).sort((a, b) => a.category.localeCompare(b.category) || a.tier - b.tier || a.label.localeCompare(b.label));
  const candidateIds = new Set(items.map((item) => item.id));
  const compileContent = withStablePassiveFlags(content, candidateIds);
  const compiled = await compileTemplate(compileContent);
  const template = uncompressSource2Resource(compiled, { decompressZstd: zstdDecompressSync });
  const offsets = readPassiveFlagTemplate(template, [...candidateIds]).offsets;
  const missing = items.filter((item) => offsets[item.id] === undefined).map((item) => item.id);
  if (missing.length > 0) fail(`Missing passive flag offsets for ${missing.length} item(s): ${missing.join(', ')}`);
  for (const item of items) {
    if (template[offsets[item.id]] !== BINARY_KV3_BOOLEAN_FALSE) fail(`Generated template byte for ${item.id} is ${template[offsets[item.id]]}, expected ${BINARY_KV3_BOOLEAN_FALSE}`);
  }
  const { layout: shopLayout, filters } = await extractShopLayout(localization, items);
  await maybeExtractAssets(items, filters.assetPaths);
  await mkdir('test/fixtures/templates/custom_passive/scripts', { recursive: true });
  await mkdir('src/data', { recursive: true });
  await writeFile('test/fixtures/templates/custom_passive/scripts/abilities.vdata_c.template', template);
  await writeFile('src/data/deadlockItems.generated.js', generatedDataSource(items, offsets));
  await writeFile('src/data/shopLayout.generated.js', `export const SHOP_LAYOUT = Object.freeze(${JSON.stringify(shopLayout, null, 2)});\n`);
  await writeFile('src/data/shopFilters.generated.js', `export const SHOP_FILTER_TREE = ${frozenSource(filters.tree)};\n\nexport const SHOP_FILTER_UI = ${frozenSource(filters.ui)};\n`);
  console.log(`Generated ${items.length} items and ${template.byteLength} template bytes.`);
}

await main();
