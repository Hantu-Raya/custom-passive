// /removal: patch selected removals into stock vdata templates and add the
// results to a VPK the user already built on the main page.
import { TROOPER_TRACER_REMOVAL } from '../data/trooperTracerRemoval.generated.js';
import { KV3_EMPTY_STRING_ID } from './source2Kv3Walker.js';
import { readVpk } from './vpkReader.js';

const ABILITIES_PATH = 'scripts/abilities.vdata_c';

// One entry per selectable removal. Removals that share a target file are
// applied to one copy of its template, in this order.
export const REMOVAL_EDITS = Object.freeze([
  Object.freeze({
    id: 'trooper-tracers',
    title: 'Trooper tracers',
    summary: 'Troopers shoot without a bullet trail.',
    scope: 'Rifle and lob shots, all 5 trooper types',
    icon: 'assets/removal/images/npcs/trooper_psd.webp',
    target: Object.freeze({
      vpkPath: TROOPER_TRACER_REMOVAL.vpkPath,
      templatePath: TROOPER_TRACER_REMOVAL.templatePath,
      templateSha256: TROOPER_TRACER_REMOVAL.templateSha256
    }),
    changes: TROOPER_TRACER_REMOVAL.slots.map((slot) => `${slot.record} ${slot.weapon}`),
    patch: (bytes) => blankStringSlots(bytes, TROOPER_TRACER_REMOVAL.slots)
  })
]);

const EDIT_BY_ID = new Map(REMOVAL_EDITS.map((edit) => [edit.id, edit]));

function normalizePath(filePath) {
  return String(filePath || '').replaceAll('\\', '/').replace(/^\/+/, '').toLowerCase();
}

async function sha256Hex(bytes) {
  const digest = await globalThis.crypto?.subtle?.digest('SHA-256', bytes);
  if (!digest) throw new Error('SHA-256 verification is unavailable in this browser');
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

const templatePromises = new Map();

export function loadRemovalTemplate(target) {
  if (!templatePromises.has(target.templatePath)) {
    const promise = (async () => {
      const response = await fetch(`${import.meta.env.BASE_URL}${target.templatePath}`);
      if (!response.ok) throw new Error(`Failed to load ${target.vpkPath} template (${response.status})`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      const actual = await sha256Hex(bytes);
      if (actual !== target.templateSha256) throw new Error(`${target.vpkPath} template SHA-256 mismatch: got ${actual}, expected ${target.templateSha256}`);
      return bytes;
    })();
    promise.catch(() => templatePromises.delete(target.templatePath));
    templatePromises.set(target.templatePath, promise);
  }
  return templatePromises.get(target.templatePath);
}

// Sets each recorded string slot to the empty string, in place.
export function blankStringSlots(bytes, slots) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (const slot of slots) {
    if (!Number.isInteger(slot.offset) || slot.offset < 0 || slot.offset + 4 > bytes.byteLength) throw new Error(`Invalid string offset for ${slot.record}/${slot.weapon}`);
    const current = view.getInt32(slot.offset, true);
    if (current !== slot.stringId) throw new Error(`Template string for ${slot.record}/${slot.weapon} is ${current}, expected ${slot.stringId}`);
    view.setInt32(slot.offset, KV3_EMPTY_STRING_ID, true);
  }
  return bytes;
}

// Returns an uncompressed copy with each trooper tracer set to the empty string.
export function buildTracerRemovalVdata({ templateBytes, slots = TROOPER_TRACER_REMOVAL.slots }) {
  if (!templateBytes || templateBytes.byteLength === 0) throw new Error('Missing npc_units.vdata_c template');
  return blankStringSlots(new Uint8Array(templateBytes), slots);
}

// Applies the selected removals and returns uncompressed [{ path, bytes }], one per target file.
export async function buildRemovalFiles(selectedIds, loadTemplate = loadRemovalTemplate) {
  const edits = REMOVAL_EDITS.filter((edit) => selectedIds.includes(edit.id));
  const unknown = selectedIds.filter((id) => !EDIT_BY_ID.has(id));
  if (unknown.length > 0) throw new Error(`Unknown removal: ${unknown.join(', ')}`);
  if (edits.length === 0) throw new Error('Pick at least one removal');
  const byTarget = new Map();
  for (const edit of edits) {
    const group = byTarget.get(edit.target.vpkPath) || { target: edit.target, edits: [] };
    group.edits.push(edit);
    byTarget.set(edit.target.vpkPath, group);
  }
  const files = [];
  for (const { target, edits: group } of byTarget.values()) {
    const bytes = new Uint8Array(await loadTemplate(target));
    for (const edit of group) edit.patch(bytes);
    files.push({ path: target.vpkPath, bytes });
  }
  return files;
}

// Reads the user's VPK, keeps every file, and adds or replaces each given file.
export function mergeIntoCustomPassiveVpk({ vpkBytes, files }) {
  const existing = readVpk(vpkBytes);
  if (!existing.some((file) => normalizePath(file.path) === ABILITIES_PATH)) {
    throw new Error(`Uploaded VPK has no ${ABILITIES_PATH}; build it on the Custom Passive page first`);
  }
  const incoming = new Set(files.map((file) => normalizePath(file.path)));
  const kept = existing.filter((file) => !incoming.has(normalizePath(file.path)));
  const replaced = existing.filter((file) => incoming.has(normalizePath(file.path))).map((file) => file.path);
  return { files: [...kept, ...files], replaced, keptPaths: kept.map((file) => file.path) };
}
