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

const TROOPER_SLOTS = Object.freeze([
  ...TROOPER_REMOVAL.effects.tracers,
  ...TROOPER_REMOVAL.effects.muzzleFlash,
  ...TROOPER_REMOVAL.effects.meleeSwing
]);

// One entry per card. Removals that share a target file are applied to one copy of its template, in this order.
// Every player-facing field (title, question, summary, scope, changes, note) avoids file, key and record names.
export const REMOVAL_EDITS = Object.freeze([
  Object.freeze({
    id: 'trooper-effects',
    title: 'Trooper effects',
    question: 'Remove trooper effects?',
    summary: 'Troopers fire and swing without the bullet trail, muzzle flash and swing effect.',
    scope: 'Every lane trooper',
    icon: 'assets/removal/images/npcs/trooper_psd.webp',
    changes: Object.freeze([
      Object.freeze({ label: 'Bullet trail', text: 'Trooper shots leave no bullet trail, for their rifle shots and their lobbed shots. Every lane trooper: regular, medic, melee and the ones arriving by zipline.' }),
      Object.freeze({ label: 'Muzzle flash', text: 'No flash at the gun when a trooper fires, for rifle shots and lobbed shots. Every lane trooper.' }),
      Object.freeze({ label: 'Melee swing', text: 'Melee troopers attack without the swing effect. The other troopers have no swing to remove.' })
    ]),
    note: 'Only the look changes. Damage, range and timing stay the same, and heroes, guardians, walkers and jungle creatures are untouched.',
    target: NPC_UNITS_TARGET,
    slots: TROOPER_SLOTS,
    patch: (bytes) => blankStringSlots(bytes, TROOPER_SLOTS)
  })
]);

// Ids saved by earlier versions of the page, mapped to the removal that now covers them.
export const REMOVAL_ID_ALIASES = Object.freeze({
  'trooper-tracers': 'trooper-effects',
  'trooper-muzzle-flash': 'trooper-effects',
  'trooper-melee-swing': 'trooper-effects'
});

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
