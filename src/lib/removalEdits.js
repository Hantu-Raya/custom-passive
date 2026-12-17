// /removal: patch selected removals into stock vdata templates and add the
// results to a VPK the user already built on the main page.
// A removal can blank strings in a stock npc_units.vdata_c, replace particle files with the game's empty particle
// (effects set on models and animation clips), replace death clips and whole files with patched templates (the
// snow material and snow carvers), and blank strings in the user's own abilities.vdata_c (effects of units whose
// weapons live there, like the Walker's gun).
import { NPC_REMOVAL_META as NPC_REMOVAL } from '../data/npcRemovalMeta.generated.js';
import { KV3_EMPTY_STRING_ID, walkBinaryKv3Strings } from './source2Kv3Walker.js';
import { sha256Hex, toUint8Array } from './bytes.js';
import { readVpk } from './vpkReader.js';
import { BULLET_TRAIL_FIELD } from './removalRules.js';

export const ABILITIES_PATH = 'scripts/abilities.vdata_c';

const NPC_UNITS_TARGET = Object.freeze({
  vpkPath: NPC_REMOVAL.vpkPath,
  templatePath: NPC_REMOVAL.templatePath,
  templateSha256: NPC_REMOVAL.templateSha256
});

const EMPTY_PARTICLE_TARGET = Object.freeze({
  vpkPath: NPC_REMOVAL.emptyParticle,
  templatePath: NPC_REMOVAL.emptyParticleTemplatePath,
  templateSha256: NPC_REMOVAL.emptyParticleSha256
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
  midBoss: 'assets/removal/images/minimap/super_neutral_marker_psd.webp',
  hero: 'assets/removal/images/heroes/haze_sm_psd.webp',
  // The seasonal snowball item icon: the only snow picture in pak01.
  snow: 'assets/removal/images/items/seasonal/2025_snowball_psd.webp'
});
const LOOK_ONLY = 'Only the look changes. Damage, range and timing stay the same.';

// The string slots of npc_units.vdata_c (about 100 KB) are only needed to build, so they load on demand:
// `await loadRemovalUnits()` before reading `edit.slots` or calling `edit.patch`. buildRemovalFiles does it itself.
let removalUnits = null;
let removalUnitsPromise = null;

export function loadRemovalUnits() {
  removalUnitsPromise ??= import('../data/npcRemovalUnits.generated.js').then((module) => {
    removalUnits = module.NPC_REMOVAL_UNITS;
    return removalUnits;
  });
  return removalUnitsPromise;
}

function loadedUnits() {
  if (!removalUnits) throw new Error('Removal slot data is not loaded yet: await loadRemovalUnits() first');
  return removalUnits;
}

// Every string slot of one unit, in the order the generator recorded them.
const slotsByUnit = new Map();
function unitSlots(unit) {
  if (!slotsByUnit.has(unit)) {
    const effects = loadedUnits()[unit];
    if (!effects) throw new Error(`No removal data for ${unit}`);
    slotsByUnit.set(unit, Object.freeze(Object.values(effects).flat()));
  }
  return slotsByUnit.get(unit);
}

// `overrides`: particle files the download replaces with the empty particle.
// `clips`: death animation clips the download replaces with a zero-scale copy (the body vanishes).
// `files`: whole files the download replaces with a patched template (fileOverrides in the generated data).
// `abilities`: [{ record, fields }] blanked in the user's abilities.vdata_c.
// `abilitiesLabel`: whose effects those are, for the status line ("the Walker's gun" effects).
function npcUnitsEdit({ unit, ...card }) {
  return Object.freeze({
    ...card,
    unit,
    changes: Object.freeze(card.changes.map((change) => Object.freeze(change))),
    target: NPC_UNITS_TARGET,
    get slots() { return unitSlots(unit); },
    patch: (bytes) => blankStringSlots(bytes, unitSlots(unit)),
    overrides: Object.freeze(Object.values(NPC_REMOVAL.particleOverrides[unit] || {}).flat()),
    // Zero-scale death clips: { path, templatePath, templateSha256, bones }, loaded like any template.
    clips: Object.freeze(Object.values(NPC_REMOVAL.clipOverrides[unit] || {}).flat().map((clip) => Object.freeze({ ...clip, vpkPath: clip.path }))),
    files: unitFiles(unit),
    abilities: unitAbilities(unit)
  });
}

// A card that leaves npc_units.vdata_c alone: abilities.vdata_c edits, particle overrides and whole-file
// replacements. A removals-only download (no passive filter) carries everything but the abilities edits.
function standaloneEdit({ unit, ...card }) {
  return Object.freeze({
    ...card,
    unit,
    changes: Object.freeze(card.changes.map((change) => Object.freeze(change))),
    target: null,
    slots: Object.freeze([]),
    patch: (bytes) => bytes,
    overrides: Object.freeze(Object.values(NPC_REMOVAL.particleOverrides[unit] || {}).flat()),
    clips: Object.freeze([]),
    files: unitFiles(unit),
    abilities: unitAbilities(unit)
  });
}

// { path, templatePath, templateSha256, vpkPath }, loaded like any template.
function unitFiles(unit) {
  return Object.freeze(Object.values(NPC_REMOVAL.fileOverrides?.[unit] || {}).flat().map((file) => Object.freeze({ ...file, vpkPath: file.path })));
}

function unitAbilities(unit) {
  return Object.freeze(Object.values(NPC_REMOVAL.abilities[unit] || {}).flat().map((edit) => Object.freeze(edit)));
}

// Every card, active or not (REMOVAL_EDITS below holds the active ones).
// One entry per card. Removals that share a target file are applied to one copy of its template, in this order.
// Every player-facing field (title, question, summary, scope, changes, note, units) avoids file, key and record names.
// `units` names who the card covers, for the Shop's question when it offers several cards.
const ALL_REMOVAL_EDITS = Object.freeze([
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
    summary: 'Guardians fire and strike without the bullet trail, muzzle flash, hit spark and strike effects, their head fire is out, and a fallen Guardian vanishes.',
    scope: 'Every Guardian, in the lanes and at the bases',
    icon: ICONS.guardian,
    changes: [
      { label: 'Bullet trail', text: 'Guardian shots leave no bullet trail. Lane Guardians and the Guardians at each base.' },
      { label: 'Muzzle flash', text: 'No flash at the gun when a Guardian fires.' },
      { label: 'Hit spark', text: 'No spark where a Guardian shot hits the ground, a wall or metal. Blood on a hit hero still shows.' },
      { label: 'Melee swing', text: 'Base Guardians strike up close without the hit effect. The wind-up before the strike still shows.' },
      { label: 'Melee hits', text: "Lane Guardians' punch, stomp and staff strikes land without the glow, dust, shockwave and swing trail. The glow before each strike still shows." },
      { label: 'Head fire', text: "No fire, embers or glow on a lane Guardian's head, for either team, and no flare when it wakes up." },
      { label: 'Body', text: 'A lane Guardian vanishes as it starts to fall, instead of falling and lying in the lane. Its death sound still plays.' }
    ],
    note: `${LOOK_ONLY} The beam toward a Guardian's target stays, so you can still see who it is aiming at, and so do the wind-ups that warn of a strike.`
  }),
  npcUnitsEdit({
    id: 'walker-effects',
    unit: 'walkers',
    units: 'Walkers',
    abilitiesLabel: "the Walker's gun",
    title: 'Walker effects',
    question: 'Remove Walker effects?',
    summary: 'Walkers fire and strike without the bullet trail, muzzle flash, hit spark and swing effect, show no effect while staggered, their head fire is out, and a fallen Walker vanishes.',
    scope: 'Every Walker',
    icon: ICONS.walker,
    changes: [
      { label: 'Melee swing', text: 'Walkers strike up close without the wind-up and swing effect.' },
      { label: 'Stagger', text: 'No effect on a Walker while it is staggered.' },
      { label: 'Head fire', text: "No fire, smoke, embers or glow on a Walker's head, for either team." },
      { label: 'Gun', text: 'Walker shots leave no bullet trail, muzzle flash or hit spark. Blood on a hit hero still shows. Needs a build with the passive filter: a removals-only download leaves the gun as is.' },
      { label: 'Body', text: 'A Walker vanishes as it starts to break apart, leaving no broken pieces behind. Its death sound still plays.' }
    ],
    note: `${LOOK_ONLY} The stomp warning, range ring, laser, rockets and shockwave stay; you can no longer see when a Walker is staggered.`
  }),
  npcUnitsEdit({
    id: 'shrine-effects',
    unit: 'shrines',
    units: 'Shrines',
    title: 'Shrine effects',
    question: 'Remove Shrine effects?',
    summary: 'Shrines fall without the destruction effect, and the Sapphire Shrines give off no smoke.',
    scope: "Both teams' Shrines",
    icon: ICONS.shrine,
    changes: [
      { label: 'Destruction', text: 'No explosion or falling debris when a Shrine is destroyed, for either team.' },
      { label: 'Smoke', text: 'No smoke rising from the Sapphire Shrines.' }
    ],
    note: 'Only the look changes. Shrines fall at the same moment; their shield, the beam that powers the Patron and their shockwave still show.'
  }),
  npcUnitsEdit({
    id: 'patron-effects',
    unit: 'patrons',
    units: 'the Patron',
    abilitiesLabel: "the Patron's gun",
    title: 'Patron effects',
    question: 'Remove Patron effects?',
    summary: 'The Patron fires without the bullet trail, muzzle flash and hit spark, loses its glow, effigy and core effects, and goes down without its death explosions.',
    scope: "Both teams' Patron",
    icon: ICONS.patron,
    changes: [
      { label: 'Death', text: 'No dying glow, blasts, beams or final explosion when a Patron goes down, for either team.' },
      { label: 'Gun', text: 'Patron shots leave no bullet trail, muzzle flash or hit spark. Blood on a hit hero still shows. Needs a build with the passive filter: a removals-only download leaves the gun as is.' },
      { label: 'Second-phase glow', text: 'No glowing energy around the Patron in its second phase, for either team.' },
      { label: 'Effigies', text: 'No flames on the Amber effigies and no glow on the Sapphire obelisks.' },
      { label: 'Core debris', text: "No wood debris floating around the Amber Patron's core." }
    ],
    note: "Only the look changes. The fight and its timing stay the same; the Patron's laser, bombs, rockets, shockwave, zaps and shields still show."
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
  }),
  standaloneEdit({
    id: 'hero-effects',
    unit: 'heroes',
    units: 'heroes',
    abilitiesLabel: 'hero gun, melee and zipline',
    title: 'Hero effects',
    question: 'Remove hero effects?',
    summary: 'Heroes shoot without the bullet trail, muzzle flash and hit spark, reload without the glow and sparks, melee without the swing and hit effects, and ride ziplines without the tether.',
    scope: 'Every hero, yours included',
    icon: ICONS.hero,
    changes: [
      { label: 'Bullet trail', text: 'Hero shots leave no bullet trail, for every hero and their alternate fire, your own shots included.' },
      { label: 'Muzzle flash', text: 'No flash at the gun when a hero fires.' },
      { label: 'Hit spark', text: 'No spark or impact effect where a hero shot lands. Blood on a hit hero still shows.' },
      { label: 'Melee', text: 'Light and heavy melee attacks swing and land without the swing trail and hit effect. The glow before a heavy melee and the parry effects still show.' },
      { label: 'Zipline', text: 'No line between a hero and the zipline and no speed lines while riding. The preview of where you will attach still shows.' },
      { label: 'Reload', text: 'No glow, sparks, smoke or steam from the gun while a hero reloads, for the 18 heroes whose reload has them. Reload items keep their effects.' }
    ],
    note: `${LOOK_ONLY} Hero abilities and items are untouched. Gun, melee and zipline need a build with the passive filter: a removals-only download carries only the reload effects.`
  }),
  standaloneEdit({
    id: 'snow',
    unit: 'snow',
    units: 'the winter snow',
    title: 'Snow',
    question: 'Remove the snow?',
    summary: 'While the seasonal snow is on, matches have no snow on the ground and no falling snow, abilities leave no marks in it, and the snow machine at the shop is off.',
    scope: 'Every match while the seasonal snow is on; the Hideout keeps its snow',
    icon: ICONS.snow,
    changes: [
      { label: 'Snow cover', text: 'No snow on the ground, roofs or ledges, so heroes leave no trails or footprints in it.' },
      { label: 'Falling snow', text: 'No snowflakes falling over the map.' },
      { label: 'Ability marks', text: 'Abilities no longer carve marks into the snow, which also spares the game that work.' },
      { label: 'Snow machine', text: 'The snow machine at the decorated shop stops blowing snow. The shop lights stay.' }
    ],
    note: `${LOOK_ONLY} Kelvin's ice, ice items, frozen Rejuvenator effects and the snowball event keep their effects.`
  })
]);

// The Hero effects card's Bullet trail sentence for the Kept heroes (ids): up to KEPT_NAMED_MAX Kept heroes are
// named after "except"; more than that, the heroes that still lose their trail are named instead.
const KEPT_NAMED_MAX = 5;
function joinNames(names) {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
}
export function bulletTrailText(keptIds, heroes = releasedHeroes()) {
  const kept = new Set(keptIds);
  const byName = (a, b) => a.localeCompare(b, 'en');
  const keptNames = heroes.filter((hero) => kept.has(hero.id)).map((hero) => hero.name).sort(byName);
  const removedNames = heroes.filter((hero) => !kept.has(hero.id)).map((hero) => hero.name).sort(byName);
  const cardText = ALL_REMOVAL_EDITS.find((edit) => edit.id === 'hero-effects').changes.find((change) => change.label === 'Bullet trail').text;
  if (keptNames.length === 0) return cardText;
  if (keptNames.length <= KEPT_NAMED_MAX) return `${cardText.replace(/\.$/, '')}, except ${joinNames(keptNames)}.`;
  if (removedNames.length === 0) return 'No hero loses its bullet trail: every hero is kept, their alternate fire and your own shots included.';
  return `Hero shots leave no bullet trail for ${joinNames(removedNames)}, with their alternate fire, your own shots included.`;
}

// The line the Removal page shows when a saved pick names an out-of-season card.
export function dormantPicksText(titles) {
  const names = titles.length > 1 ? `${titles.slice(0, -1).join(', ')} and ${titles.at(-1)}` : titles[0];
  return titles.length > 1
    ? `${names} are out of season, so they are not built until their season returns. Your picks are kept for then.`
    : `${names} is out of season, so it is not built until its season returns. Your pick is kept for then.`;
}

// Cards whose season is dormant (`seasonal` in the generated data, SEASONAL in src/lib/removalRules.js) are left
// out of the active list: hidden on the page and in the Shop, and skipped when a saved pick names them.
export function splitBySeason(cards, seasonal = {}) {
  const dormant = (card) => seasonal[card.unit]?.state === 'dormant';
  return { active: cards.filter((card) => !dormant(card)), dormant: cards.filter(dormant) };
}

const BY_SEASON = splitBySeason(ALL_REMOVAL_EDITS, NPC_REMOVAL.seasonal);
export const REMOVAL_EDITS = Object.freeze(BY_SEASON.active);
// { id, unit, title } of every dormant card.
export const DORMANT_REMOVALS = Object.freeze(BY_SEASON.dormant.map(({ id, unit, title }) => Object.freeze({ id, unit, title })));
const DORMANT_IDS = new Set(DORMANT_REMOVALS.map((card) => card.id));

// Ids saved by earlier versions of the page, mapped to the removal that now covers them. A retired card's id maps
// to null, so a saved pick of it is dropped and the id is never reused.
export const REMOVAL_ID_ALIASES = Object.freeze({
  'trooper-tracers': 'trooper-effects',
  'trooper-muzzle-flash': 'trooper-effects',
  'trooper-melee-swing': 'trooper-effects'
});

const EDIT_BY_ID = new Map(REMOVAL_EDITS.map((edit) => [edit.id, edit]));

function normalizePath(filePath) {
  return String(filePath || '').replaceAll('\\', '/').replace(/^\/+/, '').toLowerCase();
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
  // Check every slot before writing any, so a stale template is refused without being half blanked.
  for (const slot of slots) {
    const where = `${slot.record}/${slot.field ?? slot.weapon ?? ''}`;
    if (!Number.isInteger(slot.offset) || slot.offset < 0 || slot.offset + 4 > bytes.byteLength) throw new Error(`Invalid string offset for ${where}`);
    const current = view.getInt32(slot.offset, true);
    if (current !== slot.stringId) throw new Error(`Template string for ${where} is ${current}, expected ${slot.stringId}`);
  }
  for (const slot of slots) view.setInt32(slot.offset, KV3_EMPTY_STRING_ID, true);
  return bytes;
}

// Returns an uncompressed copy with each trooper tracer set to the empty string.
export function buildTracerRemovalVdata({ templateBytes, slots = loadedUnits().troopers.tracers }) {
  if (!templateBytes || templateBytes.byteLength === 0) throw new Error('Missing npc_units.vdata_c template');
  return blankStringSlots(toUint8Array(templateBytes, 'npc_units.vdata_c template').slice(), slots);
}

// Applies the selected removals' npc_units edits, particle overrides and clip overrides. Returns
// [{ path, bytes, compiled }]: npc_units.vdata_c comes back uncompressed (compiled: false) for the caller to
// compress; each override (the stock empty particle, or a patched clip) is a compiled file as is (compiled: true). Abilities edits need the user's own file: see patchAbilitiesVdata.
// `ownNpcUnits` ({ bytes, slots, files? } from src/lib/ownGame.js): build npc_units.vdata_c from the player's own
// file and the slots the shared rules found in it, and take any clip, material or empty particle in `files`
// ({ path: { bytes } }, the folder pick) from the player's game too, instead of the site's templates.
// A dormant card in `selectedIds` (a saved pick) is skipped, not an error.
export async function buildRemovalFiles(selectedIds, loadTemplate = loadRemovalTemplate, { ownNpcUnits = null, dormantIds = DORMANT_IDS } = {}) {
  selectedIds = selectedIds.filter((id) => !dormantIds.has(id));
  const ownFile = (filePath) => ownNpcUnits?.files?.[filePath]?.bytes;
  const load = async (target) => ownFile(target.vpkPath ?? target.path) || loadTemplate(target);
  const edits = REMOVAL_EDITS.filter((edit) => selectedIds.includes(edit.id));
  const unknown = selectedIds.filter((id) => !EDIT_BY_ID.has(id));
  if (unknown.length > 0) throw new Error(`Unknown removal: ${unknown.join(', ')}`);
  if (edits.length === 0) throw new Error('Pick at least one removal');
  await loadRemovalUnits();
  const byTarget = new Map();
  for (const edit of edits.filter((entry) => entry.target)) {
    const group = byTarget.get(edit.target.vpkPath) || { target: edit.target, edits: [] };
    group.edits.push(edit);
    byTarget.set(edit.target.vpkPath, group);
  }
  const files = [];
  for (const { target, edits: group } of byTarget.values()) {
    if (ownNpcUnits && target.vpkPath === NPC_UNITS_TARGET.vpkPath) {
      const bytes = new Uint8Array(ownNpcUnits.bytes);
      for (const edit of group) blankStringSlots(bytes, Object.values(ownNpcUnits.slots[edit.unit] || {}).flat());
      files.push({ path: target.vpkPath, bytes, compiled: false });
      continue;
    }
    const bytes = new Uint8Array(await loadTemplate(target));
    for (const edit of group) edit.patch(bytes);
    files.push({ path: target.vpkPath, bytes, compiled: false });
  }
  const overrides = [...new Set(edits.flatMap((edit) => edit.overrides))];
  if (overrides.length > 0) {
    const empty = new Uint8Array(await load(EMPTY_PARTICLE_TARGET));
    for (const overridePath of overrides) files.push({ path: overridePath, bytes: empty, compiled: true });
  }
  for (const clip of edits.flatMap((edit) => edit.clips)) {
    files.push({ path: clip.path, bytes: new Uint8Array(await load(clip)), compiled: true });
  }
  for (const file of edits.flatMap((edit) => edit.files)) {
    files.push({ path: file.path, bytes: new Uint8Array(await load(file)), compiled: true });
  }
  return files;
}

// The abilities.vdata_c edits of the selected removals, as [{ record, fields }]; empty when none.
// Kept heroes (ids from heroList) keep their Bullet trail: those fields drop out of the edits of the guns they own.
export function abilitiesEditsFor(selectedIds, keptHeroIds = []) {
  const edits = REMOVAL_EDITS.filter((edit) => selectedIds.includes(edit.id)).flatMap((edit) => edit.abilities);
  const listed = new Set((NPC_REMOVAL.heroList || []).map((hero) => hero.id));
  const kept = new Set(keptHeroIds.filter((id) => listed.has(id)));
  if (kept.size === 0) return edits;
  const owners = NPC_REMOVAL.heroGunOwners || {};
  return edits.flatMap((edit) => {
    if (!kept.has(owners[edit.record])) return [edit];
    const fields = edit.fields.filter((field) => !BULLET_TRAIL_FIELD.test(field));
    if (fields.length === edit.fields.length) return [edit];
    return fields.length > 0 ? [Object.freeze({ ...edit, fields })] : [];
  });
}

// Released heroes for the Hero list, sorted by display name: [{ id, name, guns, portrait }].
export function releasedHeroes() {
  return (NPC_REMOVAL.heroList || [])
    .map(({ id, name, portrait }) => ({ id, name, portrait }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id));
}

// Kept heroes (ids) whose Bullet trail is already blank in this build's abilities.vdata_c: the build went through
// Hero effects before, so a Kept hero cannot get its trail back from it. Reads the field values of the heroes' guns
// in the uncompressed bytes; a hero counts when it has Bullet trail fields and every one is blank.
export function keptHeroesWithBlankTrail(bytes, keptHeroIds) {
  const heroes = (NPC_REMOVAL.heroList || []).filter((hero) => keptHeroIds.includes(hero.id));
  if (heroes.length === 0) return [];
  const guns = new Set(heroes.flatMap((hero) => hero.guns));
  const values = new Map();
  walkBinaryKv3Strings(bytes, (node) => {
    if (guns.has(node.path[0]) && BULLET_TRAIL_FIELD.test(node.path.join('/'))) values.set(node.path.join('/'), node.value);
  });
  return heroes
    .filter((hero) => {
      const own = [...values].filter(([key]) => hero.guns.includes(key.split('/')[0]));
      return own.length > 0 && own.every(([, value]) => value === '');
    })
    .map((hero) => hero.id);
}

// Same, for a compiled (zstd) abilities.vdata_c.
export async function keptHeroesWithBlankTrailIn(compiledBytes, keptHeroIds) {
  const { uncompressSource2ResourceZstd } = await import('./source2ResourceCompression.js');
  return keptHeroesWithBlankTrail(await uncompressSource2ResourceZstd(compiledBytes), keptHeroIds);
}

// Blanks each { record, fields } string in an uncompressed abilities.vdata_c, in place, found by walking it, so any
// preset or item build works. A field already blank (a build that went through Removal before) is left as is;
// a missing record or field fails, since the edit would be partial.
export function blankAbilitiesFields(bytes, abilityEdits) {
  const wanted = new Map(abilityEdits.flatMap(({ record, fields }) => fields.map((field) => [`${record}/${field}`, null])));
  walkBinaryKv3Strings(bytes, (node) => {
    const key = node.path.join('/');
    if (wanted.has(key)) wanted.set(key, node);
  });
  const missing = [...wanted].filter(([, node]) => !node).map(([key]) => key);
  if (missing.length > 0) throw new Error(`This build's ${ABILITIES_PATH} has no ${missing.join(', ')}; rebuild it on the Shop`);
  const slots = [...wanted.values()]
    .filter((node) => node.value !== '')
    .map((node) => ({ record: node.path[0], field: node.path.slice(1).join('/'), offset: node.slotOffset, stringId: node.stringId }));
  return blankStringSlots(bytes, slots);
}

// Applies the abilities edits to a compiled (zstd) abilities.vdata_c from a Shop build and recompresses it.
export async function patchAbilitiesVdata(compiledBytes, abilityEdits) {
  const { compressSource2Resource, uncompressSource2ResourceZstd } = await import('./source2ResourceCompression.js');
  const bytes = await uncompressSource2ResourceZstd(compiledBytes);
  blankAbilitiesFields(bytes, abilityEdits);
  return compressSource2Resource(bytes);
}

// Finds abilities.vdata_c among a build's files and returns it with the abilities edits applied.
export async function patchAbilitiesInFiles(files, abilityEdits) {
  const abilities = files.find((file) => normalizePath(file.path) === ABILITIES_PATH);
  if (!abilities) throw new Error(`This build has no ${ABILITIES_PATH} to edit`);
  return { path: abilities.path, bytes: await patchAbilitiesVdata(abilities.bytes, abilityEdits) };
}

// "scripts/npc_units.vdata_c, 9 effect files and 5 animation files": file paths for the status line, overrides counted.
export function describeFilePaths(paths) {
  const effects = paths.filter((filePath) => normalizePath(filePath).startsWith('particles/'));
  const clips = paths.filter((filePath) => normalizePath(filePath).endsWith('.vnmclip_c'));
  const named = paths.filter((filePath) => !effects.includes(filePath) && !clips.includes(filePath));
  const counted = (list, noun) => list.length > 0 && `${list.length} ${noun}${list.length === 1 ? '' : 's'}`;
  const parts = [...named, counted(effects, 'effect file'), counted(clips, 'animation file')].filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] || '';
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
