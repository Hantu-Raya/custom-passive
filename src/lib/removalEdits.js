// /removal: patch selected removals into stock vdata templates and add the
// results to a VPK the user already built on the main page.
import { TROOPER_REMOVAL } from '../data/trooperRemoval.generated.js';
import { KV3_EMPTY_STRING_ID } from './source2Kv3Walker.js';
import { readVpk } from './vpkReader.js';

const ABILITIES_PATH = 'scripts/abilities.vdata_c';

const NPC_UNITS_TARGET = Object.freeze({
  vpkPath: TROOPER_REMOVAL.vpkPath,
  templatePath: TROOPER_REMOVAL.templatePath,
  templateSha256: TROOPER_REMOVAL.templateSha256
});

// One card per group. `note` is said once under the group's changes, in player words.
export const REMOVAL_GROUPS = Object.freeze([
  Object.freeze({
    id: 'troopers',
    title: 'Troopers',
    question: 'Remove trooper effects?',
    summary: 'Turn off trooper shot and swing effects.',
    note: 'Only the look changes. Damage, range and timing stay the same, and heroes, guardians, walkers and jungle creatures are untouched.',
    icon: 'assets/removal/images/npcs/trooper_psd.webp'
  })
]);

// One entry per toggle. Removals that share a target file are applied to one copy of its template, in this order.
// `label` is the toggle, `change` is the "What changes" line; both avoid file and key names.
export const REMOVAL_EDITS = Object.freeze([
  Object.freeze({
    id: 'trooper-tracers',
    group: 'troopers',
    label: 'Bullet trail',
    title: 'Trooper bullet trails',
    change: 'Trooper shots leave no bullet trail, for their rifle shots and their lobbed shots. Every lane trooper: regular, medic, melee and the ones arriving by zipline.',
    target: NPC_UNITS_TARGET,
    slots: TROOPER_REMOVAL.effects.tracers,
    patch: (bytes) => blankStringSlots(bytes, TROOPER_REMOVAL.effects.tracers)
  }),
  Object.freeze({
    id: 'trooper-muzzle-flash',
    group: 'troopers',
    label: 'Muzzle flash',
    title: 'Trooper muzzle flash',
    change: 'No flash at the gun when a trooper fires, for rifle shots and lobbed shots. Every lane trooper.',
    target: NPC_UNITS_TARGET,
    slots: TROOPER_REMOVAL.effects.muzzleFlash,
    patch: (bytes) => blankStringSlots(bytes, TROOPER_REMOVAL.effects.muzzleFlash)
  }),
  Object.freeze({
    id: 'trooper-melee-swing',
    group: 'troopers',
    label: 'Melee swing',
    title: 'Melee trooper swing',
    change: 'Melee troopers attack without the swing effect. The other troopers have no swing to remove.',
    target: NPC_UNITS_TARGET,
    slots: TROOPER_REMOVAL.effects.meleeSwing,
    patch: (bytes) => blankStringSlots(bytes, TROOPER_REMOVAL.effects.meleeSwing)
  })
]);

export function removalsInGroup(groupId) {
  return REMOVAL_EDITS.filter((edit) => edit.group === groupId);
}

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
    if (!Number.isInteger(slot.offset) || slot.offset < 0 || slot.offset + 4 > bytes.byteLength) throw new Error(`Invalid string offset for ${slot.record}${slot.weapon ? `/${slot.weapon}` : ''}`);
    const current = view.getInt32(slot.offset, true);
    if (current !== slot.stringId) throw new Error(`Template string for ${slot.record}${slot.weapon ? `/${slot.weapon}` : ''} is ${current}, expected ${slot.stringId}`);
    view.setInt32(slot.offset, KV3_EMPTY_STRING_ID, true);
  }
  return bytes;
}

// Returns an uncompressed copy with each trooper tracer set to the empty string.
export function buildTracerRemovalVdata({ templateBytes, slots = TROOPER_REMOVAL.effects.tracers }) {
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
