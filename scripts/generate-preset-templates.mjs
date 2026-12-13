import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path, { dirname } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import {
  GAMEBANANA_MOD_SOURCE,
  GAMEBANANA_PRESET_SOURCES,
  REQUIRED_GAMEBANANA_TEMPLATE_SOURCE
} from '../src/data/gamebananaSources.generated.js';
import { metadataModuleContent } from './sync-gamebanana-mod.mjs';
import { DEADLOCK_ITEMS } from '../src/data/deadlockItems.generated.js';
import { extractArchiveMember } from '../src/lib/archiveExtractor.js';
import { PRESET_TEMPLATES, REQUIRED_GAMEBANANA_TEMPLATE } from '../src/lib/presetTemplates.js';
import { readPassiveFlagSelectedItemIds } from '../src/lib/source2PassiveFlags.js';
import { uncompressSource2Resource } from '../src/lib/source2BinaryKv3.js';
import { readVpk } from '../src/lib/vpkReader.js';
import { injectStockExternalRefs } from './inject-stock-external-refs.mjs';
import { findEnvironment, readClientVersion } from './lib/environment.mjs';
import { collectInputs, writeGameManifestSection } from './lib/gameManifest.mjs';
import { findGameBananaArchive } from './lib/gamebananaArchive.mjs';

// The Deadlock-mods-collection checkout (DEADLOCK_MODS_REPO overrides it).
const ENVIRONMENT = findEnvironment();
const MODS_REPO = ENVIRONMENT.modsRepo;
const ABILITIES_SOURCE = `${MODS_REPO}/abilities/scripts/abilities.vdata`;
const ABILITIES_PASSIVE_SOURCE = `${MODS_REPO}/abilities/scripts/abilities2.vdata`;
const SR2_COMPILER = `${MODS_REPO}/sr2compiler/New folder.exe`;
const PASSIVE_TRANSFORM = `${MODS_REPO}/abilities/scripts/passive.py`;
const ACTIVE_TRANSFORM = `${MODS_REPO}/abilities/scripts/active.py`;
const ACTIVE_NO_BEHAVIOR_TRANSFORM = `${MODS_REPO}/abilities/scripts/active_no_behavior.py`;
// The game's citadel folder (DEADLOCK_CITADEL overrides it, e.g. a Steam library on another drive).
const CITADEL = ENVIRONMENT.citadel;
// The sync cache first, then the game's addons folder (scripts/lib/gamebananaArchive.mjs).
const archivePathFor = (source) => {
  try {
    return findGameBananaArchive(source, CITADEL);
  } catch (error) {
    fail(error.message);
  }
};
const GENERATED_METADATA_PATH = 'src/data/gamebananaSources.generated.js';
const TEMPLATE_ARCHIVE_OPTION = '--template-archive';
const SKIP_SOURCE_ARCHIVE_VERIFICATION = process.argv.includes('--skip-source-archive-verification');
const templateArchiveOptionIndex = process.argv.indexOf(TEMPLATE_ARCHIVE_OPTION);
const REQUIRED_TEMPLATE_ARCHIVE_PATH = templateArchiveOptionIndex === -1
  ? archivePathFor(REQUIRED_GAMEBANANA_TEMPLATE_SOURCE)
  : process.argv[templateArchiveOptionIndex + 1];
if (!REQUIRED_TEMPLATE_ARCHIVE_PATH) fail(`${TEMPLATE_ARCHIVE_OPTION} requires an archive path`);

const PRESETS = Object.freeze([
  Object.freeze({
    id: 'passive-only',
    sourcePath: ABILITIES_PASSIVE_SOURCE,
    transformPath: PASSIVE_TRANSFORM,
    outputPath: 'public/templates/gamebanana/passive-only/scripts/abilities.vdata_c.template'
  }),
  Object.freeze({
    id: 'passive-and-active',
    sourcePath: ABILITIES_SOURCE,
    transformPath: ACTIVE_TRANSFORM,
    outputPath: 'public/templates/gamebanana/passive-and-active/scripts/abilities.vdata_c.template'
  }),
  Object.freeze({
    id: 'passive-and-active-no-behavior',
    sourcePath: ABILITIES_SOURCE,
    transformPath: ACTIVE_NO_BEHAVIOR_TRANSFORM,
    outputPath: 'public/templates/gamebanana/passive-and-active-no-behavior/scripts/abilities.vdata_c.template'
  })
]);

const PASSIVE_FLAG_LINE_PATTERN = /\n\s*m_bShowInPassiveItemsArea\s*=\s*(?:"(?:true|false)"|true|false)/g;
const CANDIDATE_IDS = new Set(DEADLOCK_ITEMS.map((item) => item.id));
const PRESET_TEMPLATE_BY_ID = new Map(PRESET_TEMPLATES.map((preset) => [preset.id, preset]));

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function fail(message) {
  throw new Error(message);
}

function recordName(block) {
  const match = block.match(/^[ \t]([A-Za-z0-9_]+)\s*=\s*$/m);
  return match?.[1] || '';
}

function countChar(value, char) {
  let count = 0;
  for (const current of value) if (current === char) count += 1;
  return count;
}

function* iterRecordSpans(content) {
  const recordStartPattern = /^[ \t][A-Za-z0-9_]+\s*=\s*\r?\n[ \t]*\{/gm;
  for (const match of content.matchAll(recordStartPattern)) {
    const start = match.index;
    let cursor = start;
    let depth = 0;
    while (cursor < content.length) {
      const nextOpen = content.indexOf('{', cursor);
      const nextClose = content.indexOf('}', cursor);
      if (nextOpen !== -1 && nextOpen < nextClose) {
        depth += 1;
        cursor = nextOpen + 1;
      } else if (nextClose !== -1) {
        depth -= 1;
        cursor = nextClose + 1;
        if (depth === 0) {
          while (cursor < content.length && /[ \t\r\n]/.test(content[cursor])) cursor += 1;
          yield { start, end: cursor, block: content.slice(start, cursor) };
          break;
        }
      } else {
        fail(`Unterminated record near offset ${start}`);
      }
    }
  }
}

function withStablePassiveFlags(content) {
  const spans = iterRecordSpans(content);
  const pieces = [];
  let cursor = 0;
  const activationPattern = /m_eAbilityActivation\s*=\s*"CITADEL_ABILITY_ACTIVATION_[A-Z_]+"/;
  for (const span of spans) {
    const name = recordName(span.block);
    if (!CANDIDATE_IDS.has(name)) continue;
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

async function compileTemplate(vdataContent, presetId) {
  const root = path.resolve(`.tmp/custom-passive-preset-templates/${presetId}`);
  const sourceRoot = path.join(root, 'abilities');
  const sourcePath = path.join(sourceRoot, 'scripts/abilities.vdata');
  const compiledPath = path.join(root, 'abilities_compiled/scripts/abilities.vdata_c');
  await rm(root, { recursive: true, force: true });
  await mkdir(dirname(sourcePath), { recursive: true });
  await writeFile(sourcePath, vdataContent, 'utf8');
  const result = await runProcess(SR2_COMPILER, [sourceRoot], { timeoutMs: 180000 });
  if (result.code !== 0 && !existsSync(compiledPath)) {
    fail(`SR2 compiler failed with exit code ${result.code}\n${result.stderr || result.stdout}`);
  }
  if (!existsSync(compiledPath)) fail(`Compiled template not found: ${compiledPath}`);
  injectStockExternalRefs(compiledPath, sourcePath);
  return new Uint8Array(await readFile(compiledPath));
}


async function transformedSource(preset) {
  const root = path.resolve(`.tmp/custom-passive-preset-sources/${preset.id}`);
  const sourcePath = path.join(root, 'abilities.vdata');
  await rm(root, { recursive: true, force: true });
  await mkdir(root, { recursive: true });
  await writeFile(sourcePath, await readFile(preset.sourcePath, 'utf8'), 'utf8');
  const result = await runProcess('python', [preset.transformPath, sourcePath, sourcePath], { timeoutMs: 120000 });
  if (result.code !== 0) fail(`${path.basename(preset.transformPath)} failed with exit code ${result.code}\n${result.stderr || result.stdout}`);
  return await readFile(sourcePath, 'utf8');
}

async function verifyRequiredTemplateArchive() {
  const archiveBytes = new Uint8Array(await readFile(REQUIRED_TEMPLATE_ARCHIVE_PATH));
  const archiveSha256 = sha256(archiveBytes);
  if (archiveSha256 !== REQUIRED_GAMEBANANA_TEMPLATE.sha256) {
    fail(`${REQUIRED_GAMEBANANA_TEMPLATE.fileName} SHA-256 mismatch: got ${archiveSha256}, expected ${REQUIRED_GAMEBANANA_TEMPLATE.sha256}`);
  }
  return archiveSha256;
}

async function verifyPresetSelection(preset) {
  const metadata = PRESET_TEMPLATE_BY_ID.get(preset.id);
  if (!metadata) fail(`Missing preset metadata for ${preset.id}`);
  const archivePath = archivePathFor(metadata.sourceArchive);
  const archiveBytes = new Uint8Array(await readFile(archivePath));
  const archiveSha256 = sha256(archiveBytes);
  if (archiveSha256 !== metadata.sourceArchive.sha256) {
    fail(`${metadata.sourceArchive.fileName} SHA-256 mismatch: got ${archiveSha256}, expected ${metadata.sourceArchive.sha256}`);
  }
  const vpkBytes = await extractArchiveMember(archiveBytes, metadata.sourceArchive.fileName, metadata.sourceArchive.archiveMember);
  const vdataBytes = readVpk(vpkBytes).find((file) => file.path === 'scripts/abilities.vdata_c')?.bytes;
  if (!vdataBytes) fail(`${metadata.sourceArchive.fileName} is missing scripts/abilities.vdata_c`);
  const normalizedVdataBytes = uncompressSource2Resource(vdataBytes, { decompressZstd: zstdDecompressSync });
  const selectedItemIds = readPassiveFlagSelectedItemIds(normalizedVdataBytes, DEADLOCK_ITEMS.map((item) => item.id));
  if (JSON.stringify(selectedItemIds) !== JSON.stringify(metadata.presetItemIds)) {
    fail(`${metadata.sourceArchive.fileName} preset item ids changed: got ${selectedItemIds.length}, expected ${metadata.presetItemIds.length}`);
  }
  return { archiveSha256, selectedCount: selectedItemIds.length };
}

async function buildPresetTemplate(preset) {
  const compiled = await compileTemplate(withStablePassiveFlags(await transformedSource(preset)), preset.id);
  const templateBytes = uncompressSource2Resource(compiled, { decompressZstd: zstdDecompressSync });
  await mkdir(dirname(preset.outputPath), { recursive: true });
  await writeFile(preset.outputPath, templateBytes);
  return {
    id: preset.id,
    outputPath: preset.outputPath,
    templateSha256: sha256(templateBytes),
    bytes: templateBytes.byteLength
  };
}

async function updateGeneratedTemplateHashes(results) {
  const templateSha256ById = new Map(results.map((result) => [result.id, result.templateSha256]));
  const presetSources = Object.freeze({
    passiveOnly: Object.freeze({
      ...GAMEBANANA_PRESET_SOURCES.passiveOnly,
      templateSha256: templateSha256ById.get('passive-only')
    }),
    passiveAndActive: Object.freeze({
      ...GAMEBANANA_PRESET_SOURCES.passiveAndActive,
      templateSha256: templateSha256ById.get('passive-and-active')
    }),
    passiveAndActiveNoBehavior: Object.freeze({
      ...GAMEBANANA_PRESET_SOURCES.passiveAndActiveNoBehavior,
      templateSha256: templateSha256ById.get('passive-and-active-no-behavior')
    })
  });
  await writeFile(GENERATED_METADATA_PATH, metadataModuleContent({
    modSource: GAMEBANANA_MOD_SOURCE,
    requiredTemplate: REQUIRED_GAMEBANANA_TEMPLATE_SOURCE,
    presetSources
  }));
}

const archiveSha256 = await verifyRequiredTemplateArchive();
console.log(`${REQUIRED_GAMEBANANA_TEMPLATE.fileName}: verified archive sha256 ${archiveSha256}`);
if (SKIP_SOURCE_ARCHIVE_VERIFICATION) {
  console.warn('Skipping source archive verification; rebuilding templates from local Deadlock sources.');
} else {
  for (const preset of PRESETS) {
    const selection = await verifyPresetSelection(preset);
    console.log(`${preset.id}: verified ${selection.selectedCount} selected ids from source archive sha256 ${selection.archiveSha256}`);
  }
}
const results = [];
for (const preset of PRESETS) {
  const result = await buildPresetTemplate(preset);
  results.push(result);
  console.log(`${result.id}: wrote ${result.outputPath} (${result.bytes} bytes, template sha256 ${result.templateSha256})`);
}
await updateGeneratedTemplateHashes(results);

// What this run read, for src/data/gameManifest.generated.json (scripts/lib/gameManifest.mjs): the stock
// abilities.vdata_c whose external references are injected, and the mods repo sources and transforms.
const modsInput = (file, role = 'read') => ({ path: `Deadlock-mods-collection/${path.relative(MODS_REPO, file).replace(/\\/g, '/')}`, file, role });
writeGameManifestSection('presets', {
  clientVersion: readClientVersion(CITADEL),
  inputs: collectInputs({
    citadel: CITADEL,
    pak: [{ path: 'scripts/abilities.vdata_c', role: 'read' }],
    external: [...new Set(PRESETS.flatMap((preset) => [preset.sourcePath, preset.transformPath]))].map((file) => modsInput(file))
  })
});
