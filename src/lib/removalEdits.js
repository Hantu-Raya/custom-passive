// /removal: patch selected removals into stock vdata templates and add the
// results to a VPK the user already built on the main page.
import { NPC_REMOVAL } from '../data/npcRemoval.generated.js';
import { KV3_EMPTY_STRING_ID } from './source2Kv3Walker.js';
import { readVpk } from './vpkReader.js';

const ABILITIES_PATH = 'scripts/abilities.vdata_c';

const NPC_UNITS_TARGET = Object.freeze({
  vpkPath: NPC_REMOVAL.vpkPath,
  templatePath: NPC_REMOVAL.templatePath,
  templateSha256: NPC_REMOVAL.templateSha256
});

// Base-game icons extracted from pak01 by scripts/generate-removal-template.mjs (PAK_IMAGES).
const ICONS = Object.freeze({
  trooper: 'assets/removal/images/npcs/trooper_psd.webp',
  guardian: 'assets/removal/images/npcs/tier_1_boss_psd.webp',
  walker: 'assets/removal/images/npcs/tier_2_boss_psd.webp',
  shrine: 'assets/removal/images/npcs/shield_generator_psd.webp',
  patron: 'assets/removal/images/npcs/patron_psd.webp',
  jungle: 'assets/removal/images/npcs/neutrals/neutral_lantern_normal_psd.webp',
  // pak01 has no Mid-Boss portrait; this is its minimap marker.
  midBoss: 'assets/removal/images/minimap/super_neutral_marker_psd.webp'
});
const LOOK_ONLY = 'Only the look changes. Damage, range and timing stay the same.';

// Every string slot of one unit, in the order the generator recorded them.
function unitSlots(unit) {
  const effects = NPC_REMOVAL.units[unit];
  if (!effects) throw new Error(`No removal data for ${unit}`);
  return Object.freeze(Object.values(effects).flat());
}

function npcUnitsEdit({ unit, ...card }) {
  const slots = unitSlots(unit);
  return Object.freeze({
    ...card,
    changes: Object.freeze(card.changes.map((change) => Object.freeze(change))),
    target: NPC_UNITS_TARGET,
    slots,
    patch: (bytes) => blankStringSlots(bytes, slots)
  });
}

// One entry per card. Removals that share a target file are applied to one copy of its template, in this order.
// Every player-facing field (title, question, summary, scope, changes, note, units) avoids file, key and record names.
// `units` names who the card covers, for the Shop's question when it offers several cards.
export const REMOVAL_EDITS = Object.freeze([
  npcUnitsEdit({
    id: 'trooper-effects',
    unit: 'troopers',
    units: 'troopers',
    title: 'Trooper effects',
    question: 'Remove trooper effects?',
    summary: 'Troopers fire and swing without the bullet trail, muzzle flash and swing effect.',
    scope: 'Every lane trooper',
    icon: ICONS.trooper,
    changes: [
      { label: 'Bullet trail', text: 'Trooper shots leave no bullet trail, for their rifle shots and their lobbed shots. Every lane trooper: regular, medic, melee and the ones arriving by zipline.' },
      { label: 'Muzzle flash', text: 'No flash at the gun when a trooper fires, for rifle shots and lobbed shots. Every lane trooper.' },
      { label: 'Melee swing', text: 'Melee troopers attack without the swing effect. The other troopers have no swing to remove.' }
    ],
    note: `${LOOK_ONLY} Heroes and every other unit are untouched.`
  }),
  npcUnitsEdit({
    id: 'guardian-effects',
    unit: 'guardians',
    units: 'Guardians',
    title: 'Guardian effects',
    question: 'Remove Guardian effects?',
    summary: 'Guardians fire and strike without the bullet trail, muzzle flash, hit spark, beam and swing effect.',
    scope: 'Every Guardian, in the lanes and at the bases',
    icon: ICONS.guardian,
    changes: [
      { label: 'Bullet trail', text: 'Guardian shots leave no bullet trail. Lane Guardians and the Guardians at each base.' },
      { label: 'Muzzle flash', text: 'No flash at the gun when a Guardian fires.' },
      { label: 'Hit spark', text: 'No spark where a Guardian shot hits the ground, a wall or metal. Blood on a hit hero still shows.' },
      { label: 'Beam', text: 'No beam from a Guardian toward its target.' },
      { label: 'Melee swing', text: 'Base Guardians strike up close without the wind-up and hit effect. Lane Guardians have no melee.' }
    ],
    note: `${LOOK_ONLY} Without the beam it is harder to see who a Guardian is aiming at.`
  }),
  npcUnitsEdit({
    id: 'walker-effects',
    unit: 'walkers',
    units: 'Walkers',
    title: 'Walker effects',
    question: 'Remove Walker effects?',
    summary: 'Walkers strike without the wind-up and swing effect, and show no effect while staggered.',
    scope: 'Every Walker',
    icon: ICONS.walker,
    changes: [
      { label: 'Melee swing', text: 'Walkers strike up close without the wind-up and swing effect.' },
      { label: 'Stagger', text: 'No effect on a Walker while it is staggered.' }
    ],
    note: `${LOOK_ONLY} The stomp warning and range ring stay; you can no longer see when a Walker is staggered.`
  }),
  npcUnitsEdit({
    id: 'shrine-effects',
    unit: 'shrines',
    units: 'Shrines',
    title: 'Shrine effects',
    question: 'Remove Shrine effects?',
    summary: 'Shrines fall without the destruction effect.',
    scope: "Both teams' Shrines",
    icon: ICONS.shrine,
    changes: [
      { label: 'Destruction', text: 'No explosion when a Shrine is destroyed, for either team.' }
    ],
    note: 'Only the look changes. Shrines fall at the same moment, and their shield still shows.'
  }),
  npcUnitsEdit({
    id: 'patron-effects',
    unit: 'patrons',
    units: 'the Patron',
    title: 'Patron effects',
    question: 'Remove Patron effects?',
    summary: 'The Patron goes down without its death explosions.',
    scope: "Both teams' Patron",
    icon: ICONS.patron,
    changes: [
      { label: 'Death', text: 'No dying glow, blasts, beams or final explosion when a Patron goes down, for either team.' }
    ],
    note: "Only the look changes. The fight and its timing stay the same, and the Patron's attacks and shields still show."
  }),
  npcUnitsEdit({
    id: 'jungle-effects',
    unit: 'jungle',
    units: 'jungle creatures',
    title: 'Jungle creature effects',
    question: 'Remove jungle creature effects?',
    summary: 'Jungle creatures fire and die without the bullet trail, muzzle flash, hit spark and death burst.',
    scope: 'Every jungle camp',
    icon: ICONS.jungle,
    changes: [
      { label: 'Bullet trail', text: "Jungle creature shots leave no trail. Every camp, small to large, and the Sinner's Sacrifice vault." },
      { label: 'Muzzle flash', text: 'No flash when a jungle creature fires.' },
      { label: 'Hit spark', text: 'No spark where a jungle creature shot hits the ground, a wall or metal. Blood on a hit hero still shows.' },
      { label: 'Death burst', text: 'Jungle creatures die without the burst effect.' }
    ],
    note: `${LOOK_ONLY} Rewards are untouched, and the Mid-Boss has its own card.`
  }),
  npcUnitsEdit({
    id: 'mid-boss-effects',
    unit: 'midBoss',
    units: 'the Mid-Boss',
    title: 'Mid-Boss effects',
    question: 'Remove Mid-Boss effects?',
    summary: 'The Mid-Boss fires and dies without its bullet trail, muzzle flash, hit spark, beam and death explosions.',
    scope: 'The Mid-Boss',
    icon: ICONS.midBoss,
    changes: [
      { label: 'Bullet trail', text: 'Mid-Boss shots leave no bullet trail.' },
      { label: 'Muzzle flash', text: 'No flash at the gun when the Mid-Boss fires.' },
      { label: 'Hit spark', text: 'No spark where a Mid-Boss shot hits the ground, a wall or metal. Blood on a hit hero still shows.' },
      { label: 'Beam', text: 'No beam from the Mid-Boss toward its target.' },
      { label: 'Death explosions', text: 'No blasts or final explosion when the Mid-Boss dies.' }
    ],
    note: `${LOOK_ONLY} The Rejuvenator it drops is untouched.`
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
    const where = `${slot.record}/${slot.field ?? slot.weapon ?? ''}`;
    if (!Number.isInteger(slot.offset) || slot.offset < 0 || slot.offset + 4 > bytes.byteLength) throw new Error(`Invalid string offset for ${where}`);
    const current = view.getInt32(slot.offset, true);
    if (current !== slot.stringId) throw new Error(`Template string for ${where} is ${current}, expected ${slot.stringId}`);
    view.setInt32(slot.offset, KV3_EMPTY_STRING_ID, true);
  }
  return bytes;
}

// Returns an uncompressed copy with each trooper tracer set to the empty string.
export function buildTracerRemovalVdata({ templateBytes, slots = NPC_REMOVAL.units.troopers.tracers }) {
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
