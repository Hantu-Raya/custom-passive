// Own-game mode: the unit cards are built from the player's own scripts/npc_units.vdata_c instead of the site's copy,
// so they match the player's game even right after an update. The player picks pak01_dir.vpk, then the archive it
// names; only that file's slice is read (src/lib/gamePak.js). The same rules the generator uses find the slots; a unit
// whose records or counts differ from the reviewed pins is not built from that file.
import PINS from '../../scripts/removalPins.json' with { type: 'json' };
import { archiveFileName, parseVpkDirectoryEntries, readPakEntry } from './gamePak.js';
import { decompressLz4Block } from './lz4Block.js';
import { NPC_REMOVAL_META as NPC_REMOVAL } from '../data/npcRemovalMeta.generated.js';
import { REMOVAL_EDITS } from './removalEdits.js';
import { MATERIAL_EDITS, SNOW_CARVERS, collectUnitSlots, isSnowCarverFile, patchSnowMaterial, unitsMatchingPins } from './removalRules.js';
import { zeroScaleClip } from './zeroScaleClip.js';
import { uncompressSource2Resource } from './source2BinaryKv3.js';

export const OWN_NPC_UNITS_PATH = 'scripts/npc_units.vdata_c';
export const DIRECTORY_FILE_NAME = 'pak01_dir.vpk';

// Step 1: the directory. -> { entry, archiveName } where archiveName is the file to pick next.
export async function readOwnDirectory(directoryFile) {
  if (directoryFile.name.toLowerCase() !== DIRECTORY_FILE_NAME) {
    throw new Error(`That is ${directoryFile.name}. Pick ${DIRECTORY_FILE_NAME} from Deadlock\\game\\citadel.`);
  }
  const entries = parseVpkDirectoryEntries(new Uint8Array(await directoryFile.arrayBuffer()));
  const entry = entries.get(OWN_NPC_UNITS_PATH);
  if (!entry) throw new Error(`${DIRECTORY_FILE_NAME} has no ${OWN_NPC_UNITS_PATH}; is it Deadlock's?`);
  return { entry, entries, archiveName: entry.archive === null ? DIRECTORY_FILE_NAME : archiveFileName(entry.archive), directoryFile };
}

// Step 2: the archive. -> { bytes (uncompressed), crc ('00' + 8 hex, as in the manifest), slots, units, archiveName }
// `units`: { unit: true | [mismatched pin keys] }.
export async function readOwnNpcUnits({ entry, archiveName, directoryFile }, archiveFile) {
  if (entry.archive === null) archiveFile = directoryFile;
  else if (archiveFile.name.toLowerCase() !== archiveName) throw new Error(`That is ${archiveFile.name}. Pick ${archiveName} from the same folder as ${DIRECTORY_FILE_NAME}.`);
  const stock = await readPakEntry(entry, archiveFile);
  const bytes = uncompressSource2Resource(stock, { decompressLz4: decompressLz4Block });
  const { slots, pins } = collectUnitSlots(bytes);
  return {
    bytes,
    crc: entry.crc.toString(16).padStart(10, '0'),
    slots,
    units: unitsMatchingPins(pins, PINS),
    archiveName
  };
}

// One pick instead of two, where the browser can open a folder (showDirectoryPicker: Chromium desktop).
export const canPickFolder = () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

async function child(handle, name, kind) {
  try {
    return kind === 'directory' ? await handle.getDirectoryHandle(name) : await handle.getFileHandle(name);
  } catch {
    return null;
  }
}

// The citadel folder from whichever the player picked: Deadlock, Deadlock\game or Deadlock\game\citadel. Only
// these names are opened; the folder is never listed.
export async function citadelFolder(handle) {
  for (const route of [[], ['citadel'], ['game', 'citadel']]) {
    let folder = handle;
    for (const name of route) folder = folder && await child(folder, name, 'directory');
    if (folder && await child(folder, DIRECTORY_FILE_NAME, 'file')) return folder;
  }
  throw new Error(`That folder has no ${DIRECTORY_FILE_NAME}. Pick the Deadlock folder, or Deadlock\\game\\citadel.`);
}

const crcText = (entry) => entry.crc.toString(16).padStart(10, '0');

// Every other game file the removal cards use, from the player's folder (each may sit in another archive; only its
// slice is read). -> { files: { path: { bytes, crc } }, covered: [path], failed: { path: message } }
// - death clips: zero-scaled copies of the player's clips; snow materials: the player's, with MATERIAL_EDITS
// - the empty particle: the player's own copy
// - snow_carvers: the committed empty file stays; the player's must still have its schema
// - overridden particles: nothing is read; each must still exist, or the override would do nothing
export async function readOwnCardFiles(folder, entries, directoryFile, cards = REMOVAL_EDITS) {
  const archives = new Map();
  const archiveFor = async (entry) => {
    if (entry.archive === null) return directoryFile;
    const name = archiveFileName(entry.archive);
    if (!archives.has(name)) archives.set(name, child(folder, name, 'file').then((handle) => handle && handle.getFile()));
    const file = await archives.get(name);
    if (!file) throw new Error(`${name} is missing from that folder; let Steam verify Deadlock's files.`);
    return file;
  };
  const files = {};
  const covered = [];
  const failed = {};
  const take = async (filePath, make) => {
    if (filePath in files || covered.includes(filePath) || filePath in failed) return;
    const entry = entries.get(filePath);
    if (!entry) {
      failed[filePath] = `Your game no longer has ${filePath}.`;
      return;
    }
    try {
      const bytes = make ? await make(await readPakEntry(entry, await archiveFor(entry))) : null;
      if (bytes) files[filePath] = { bytes, crc: crcText(entry) };
      covered.push(filePath);
    } catch (error) {
      failed[filePath] = error?.message || String(error);
    }
  };
  for (const card of cards) {
    for (const clip of card.clips || []) await take(clip.path, (stock) => zeroScaleClip(stock).bytes);
    for (const file of card.files || []) {
      if (file.path === SNOW_CARVERS) {
        await take(file.path, (stock) => {
          if (!isSnowCarverFile(stock)) throw new Error(`${SNOW_CARVERS} has a new schema`);
          return null;
        });
      } else if (MATERIAL_EDITS[file.path]) {
        await take(file.path, (stock) => patchSnowMaterial(file.path, stock));
      }
    }
    for (const particle of card.overrides || []) await take(particle, null);
    if ((card.overrides || []).length > 0) await take(NPC_REMOVAL.emptyParticle, (stock) => stock);
  }
  return { files, covered, failed };
}

// Both steps from a folder handle, plus every other file the cards use. -> readOwnNpcUnits's result plus
// readOwnCardFiles's and `folder` (the citadel handle, to keep).
export async function readOwnFromFolder(handle) {
  const folder = await citadelFolder(handle);
  const directoryFile = await (await folder.getFileHandle(DIRECTORY_FILE_NAME)).getFile();
  const step = await readOwnDirectory(directoryFile);
  const archive = step.entry.archive === null ? null : await child(folder, step.archiveName, 'file');
  if (step.entry.archive !== null && !archive) throw new Error(`${step.archiveName} is missing from that folder; let Steam verify Deadlock's files.`);
  const archiveFile = archive ? await archive.getFile() : directoryFile;
  const npcUnits = await readOwnNpcUnits(step, archiveFile);
  return { ...npcUnits, ...(await readOwnCardFiles(folder, step.entries, directoryFile)), folder };
}
