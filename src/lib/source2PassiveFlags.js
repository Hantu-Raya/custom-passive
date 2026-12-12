// Finds the m_bShowInPassiveItemsArea flag of every item record in an uncompressed abilities.vdata_c.
// The Binary KV3 parsing itself lives in source2Kv3Walker.js; this module only decides which nodes are flags.
import { toUint8Array } from './bytes.js';
import { KV3_TYPE, walkBinaryKv3Strings } from './source2Kv3Walker.js';

const FLAG_KEY = 'm_bShowInPassiveItemsArea';
const TYPE_FLAG_BIT = 0x80;
const SCAN_COMPLETE = Symbol('scan-complete');

function fail(message) {
  throw new Error(message);
}

function scanPassiveFlags(resourceBytes, candidateIds, options = {}) {
  const bytes = toUint8Array(resourceBytes, 'Passive flag template');
  const candidates = new Set(candidateIds);
  const remainingIds = options.stopWhenComplete === false ? null : new Set(candidateIds);
  const offsets = {};
  const selectedItemIds = [];
  const stringFlags = [];
  // recordAt[depth] is the candidate id whose object encloses (or is) the node at that depth, '' when none.
  const recordAt = [];
  let pendingStringRecord = '';
  let strings = [];

  const recorded = (record) => {
    if (!remainingIds) return;
    remainingIds.delete(record);
    if (remainingIds.size === 0) throw SCAN_COMPLETE;
  };

  const onNode = ({ path, type, typeOffset }) => {
    const depth = path.length;
    const key = depth > 0 && typeof path[depth - 1] === 'string' ? path[depth - 1] : '';
    const record = depth > 0 ? recordAt[depth - 1] : '';
    recordAt.length = depth;
    recordAt[depth] = type === KV3_TYPE.OBJECT && candidates.has(key) ? key : record;
    pendingStringRecord = '';
    if (!record || key !== FLAG_KEY) return;
    if (type === KV3_TYPE.BOOLEAN_TRUE || type === KV3_TYPE.BOOLEAN_FALSE) {
      // Patching overwrites the whole type byte, which would orphan a following flag byte.
      if (bytes[typeOffset] & TYPE_FLAG_BIT) fail(`Template flag for ${record} carries Binary KV3 type flags and cannot be patched`);
      offsets[record] = typeOffset;
      if (type === KV3_TYPE.BOOLEAN_TRUE) selectedItemIds.push(record);
      recorded(record);
    } else if (type === KV3_TYPE.STRING) {
      pendingStringRecord = record;
    } else {
      fail(`Template flag for ${record} is type ${type}, expected boolean true/false`);
    }
  };

  const visit = ({ value, slotOffset }) => {
    const record = pendingStringRecord;
    pendingStringRecord = '';
    if (!record) return;
    if (value === 'true') selectedItemIds.push(record);
    else if (value !== 'false') fail(`Template flag for ${record} is string ${value}, expected true/false`);
    const entry = { type: 'string', offset: slotOffset, trueStringId: -1, falseStringId: -1 };
    offsets[record] = entry;
    stringFlags.push(entry);
    recorded(record);
  };

  try {
    walkBinaryKv3Strings(bytes, visit, { onNode, onStrings: (table) => { strings = table; } });
  } catch (error) {
    if (error !== SCAN_COMPLETE) throw error;
  }
  const trueStringId = strings.indexOf('true');
  const falseStringId = strings.indexOf('false');
  // Patching writes these ids; without both words in the table a "true" would be written as the empty string.
  if (options.forPatching && stringFlags.length > 0 && (trueStringId < 0 || falseStringId < 0)) {
    fail('Template uses string flags but its string table lacks "true" and "false", so selections cannot be written');
  }
  for (const entry of stringFlags) {
    entry.trueStringId = trueStringId;
    entry.falseStringId = falseStringId;
    Object.freeze(entry);
  }
  return {
    offsets: Object.freeze(offsets),
    selectedItemIds: Object.freeze([...new Set(selectedItemIds)].sort())
  };
}

export function readPassiveFlagTemplate(resourceBytes, candidateIds) {
  return scanPassiveFlags(resourceBytes, candidateIds, { forPatching: true });
}

export function readPassiveFlagSelectedItemIds(resourceBytes, candidateIds) {
  return scanPassiveFlags(resourceBytes, candidateIds, { stopWhenComplete: false }).selectedItemIds;
}

export function assertCompletePassiveFlagOffsets(offsets, candidateIds) {
  const missing = [];
  for (const id of candidateIds) {
    if (offsets[id] === undefined) missing.push(id);
  }
  if (missing.length > 0) throw new Error(`Template is missing passive flag offsets for ${missing.length} item${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`);
}
