// Prototype for /removal: blank every lane-trooper bullet tracer and add the
// patched npc_units.vdata_c to a VPK the user already built on the main page.
import { TROOPER_TRACER_REMOVAL } from '../data/trooperTracerRemoval.generated.js';
import { KV3_EMPTY_STRING_ID } from './source2Kv3Walker.js';
import { readVpk } from './vpkReader.js';

const ABILITIES_PATH = 'scripts/abilities.vdata_c';

function normalizePath(filePath) {
  return String(filePath || '').replaceAll('\\', '/').replace(/^\/+/, '').toLowerCase();
}

async function sha256Hex(bytes) {
  const digest = await globalThis.crypto?.subtle?.digest('SHA-256', bytes);
  if (!digest) throw new Error('SHA-256 verification is unavailable in this browser');
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function loadTracerRemovalTemplate(metadata = TROOPER_TRACER_REMOVAL) {
  const response = await fetch(`${import.meta.env.BASE_URL}${metadata.templatePath}`);
  if (!response.ok) throw new Error(`Failed to load npc_units.vdata_c template (${response.status})`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const actual = await sha256Hex(bytes);
  if (actual !== metadata.templateSha256) throw new Error(`npc_units.vdata_c template SHA-256 mismatch: got ${actual}, expected ${metadata.templateSha256}`);
  return bytes;
}

// Returns an uncompressed copy with each tracer string id set to the empty string.
export function buildTracerRemovalVdata({ templateBytes, slots = TROOPER_TRACER_REMOVAL.slots }) {
  if (!templateBytes || templateBytes.byteLength === 0) throw new Error('Missing npc_units.vdata_c template');
  const out = new Uint8Array(templateBytes);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  for (const slot of slots) {
    if (!Number.isInteger(slot.offset) || slot.offset < 0 || slot.offset + 4 > out.byteLength) throw new Error(`Invalid tracer offset for ${slot.record}/${slot.weapon}`);
    const current = view.getInt32(slot.offset, true);
    if (current !== slot.stringId) throw new Error(`Template tracer for ${slot.record}/${slot.weapon} is string ${current}, expected ${slot.stringId}`);
    view.setInt32(slot.offset, KV3_EMPTY_STRING_ID, true);
  }
  return out;
}

// Reads the user's VPK, keeps every file, and adds or replaces npc_units.vdata_c.
export function mergeIntoCustomPassiveVpk({ vpkBytes, vdataBytes, vpkPath = TROOPER_TRACER_REMOVAL.vpkPath }) {
  const files = readVpk(vpkBytes);
  if (!files.some((file) => normalizePath(file.path) === ABILITIES_PATH)) {
    throw new Error(`Uploaded VPK has no ${ABILITIES_PATH}; build it on the Custom Passive page first`);
  }
  const target = normalizePath(vpkPath);
  const replaced = files.some((file) => normalizePath(file.path) === target);
  const kept = files.filter((file) => normalizePath(file.path) !== target);
  return { files: [...kept, { path: vpkPath, bytes: vdataBytes }], replaced, keptPaths: kept.map((file) => file.path) };
}
