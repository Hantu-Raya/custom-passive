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
