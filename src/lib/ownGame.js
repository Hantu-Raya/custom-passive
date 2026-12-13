// Own-game mode: the unit cards are built from the player's own scripts/npc_units.vdata_c instead of the site's copy,
// so they match the player's game even right after an update. The player picks pak01_dir.vpk, then the archive it
// names; only that file's slice is read (src/lib/gamePak.js). The same rules the generator uses find the slots; a unit
// whose records or counts differ from the reviewed pins is not built from that file.
import PINS from '../../scripts/removalPins.json' with { type: 'json' };
import { archiveFileName, parseVpkDirectoryEntries, readPakEntry } from './gamePak.js';
import { decompressLz4Block } from './lz4Block.js';
import { collectUnitSlots, unitsMatchingPins } from './removalRules.js';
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
  return { entry, archiveName: entry.archive === null ? DIRECTORY_FILE_NAME : archiveFileName(entry.archive), directoryFile };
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

// Both steps from a folder handle. -> readOwnNpcUnits's result plus `folder` (the citadel handle, to keep).
export async function readOwnFromFolder(handle) {
  const folder = await citadelFolder(handle);
  const directoryFile = await (await folder.getFileHandle(DIRECTORY_FILE_NAME)).getFile();
  const step = await readOwnDirectory(directoryFile);
  const archive = step.entry.archive === null ? null : await child(folder, step.archiveName, 'file');
  if (step.entry.archive !== null && !archive) throw new Error(`${step.archiveName} is missing from that folder; let Steam verify Deadlock's files.`);
  const archiveFile = archive ? await archive.getFile() : directoryFile;
  return { ...(await readOwnNpcUnits(step, archiveFile)), folder };
}
