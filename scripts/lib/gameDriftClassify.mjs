// Triage for a drift report: what the owner should expect before regenerating. The Removal rules are run on
// GameTracking's decompiled vdata text and compared with what the site was built from.
//
//   regen   The rules give the same records, fields and counts. Regenerate and run the tests.
//   review  Predicted records differ, a clip, material or the null particle changed or went, or the text could not
//           be read. Regenerate, read the pin diff, do the in-game checks listed.
//   stop    A vdata now names a particle a card overrides. Do not regenerate until the particle is reviewed.
//
// Two notes ride along and are not classes: `candidates` (new particles matching a card's watch pattern) and,
// later, seasonal states. Classes are kept only where the action differs.
import { pinsDiff } from './removalPins.mjs';
import { parseKv3Text, walkKv3Text } from './kv3Text.mjs';
import { KV3_TYPE } from '../../src/lib/source2Kv3Walker.js';
import { ADDITIVE_PIN_KEYS, BINDABLE_PIN_KEYS, HERO_GUN_OWNER_TABLE, PATTERN_PIN_KEYS, SEASONAL, abilityFieldsFrom, abilityPins, collectUnitSlotsFrom, convarDefault, gunOwnersFrom, heroPins, heroesFrom } from '../../src/lib/removalRules.js';

export const CLASSES = Object.freeze(['regen', 'review', 'stop']);
const RANK = Object.fromEntries(CLASSES.map((name, index) => [name, index]));

// The decompiled vdata the triage reads: name -> { gt: path in GameTracking, pak: the compiled file in pak01 }.
export const TRIAGE_TEXTS = Object.freeze({
  npcUnits: { gt: 'game/citadel/pak01_dir/scripts/npc_units.vdata', pak: 'scripts/npc_units.vdata_c' },
  abilities: { gt: 'game/citadel/pak01_dir/scripts/abilities.vdata', pak: 'scripts/abilities.vdata_c' },
  heroes: { gt: 'game/citadel/pak01_dir/scripts/heroes.vdata', pak: 'scripts/heroes.vdata_c' },
  modifiers: { gt: 'game/citadel/pak01_dir/scripts/modifiers.vdata', pak: 'scripts/modifiers.vdata_c' }
});

const NPC_UNITS = 'scripts/npc_units.vdata_c';
const ABILITIES = 'scripts/abilities.vdata_c';
const HEROES = 'scripts/heroes.vdata_c';
const isUnitKey = (key) => key.startsWith('units.');

// What the rules give on GameTracking text: { pins, unitFields: ['record field'], bound,
// particles: { 'scripts/x.vdata_c': Set of particle paths it names, as `.vpcf_c` } }.
// `texts` holds the TRIAGE_TEXTS contents. Throws when a text can't be parsed or a rule refuses it.
export function predictRemoval(texts) {
  const trees = {};
  for (const name of Object.keys(TRIAGE_TEXTS)) {
    if (typeof texts[name] !== 'string') throw new Error(`no ${name} text`);
    try {
      trees[name] = parseKv3Text(texts[name]);
    } catch (error) {
      throw new Error(`${name}: ${error.message}`);
    }
  }
  const walker = (name) => (visit) => walkKv3Text(trees[name], visit);
  const units = collectUnitSlotsFrom(walker('npcUnits'));
  const abilityFields = abilityFieldsFrom(walker('abilities'));
  // heroes.vdata as the generator reads it: strings through `visit`, booleans through `onNode` (as binary KV3 types).
  const heroes = heroesFrom((visit, { onNode }) => walkKv3Text(trees.heroes, (node) => {
    visit(node);
    if (node.type === 'boolean') onNode({ path: node.path, type: node.value ? KV3_TYPE.BOOLEAN_TRUE : KV3_TYPE.BOOLEAN_FALSE });
  }));
  const owners = gunOwnersFrom(abilityFields['heroes.gun'].map((edit) => edit.record), heroes.bindings, heroes.heroes, heroes.released);
  const particles = {};
  for (const [name, { pak }] of Object.entries(TRIAGE_TEXTS)) {
    particles[pak] = new Set();
    walkKv3Text(trees[name], (node) => {
      if (node.type === 'string' && node.value.endsWith('.vpcf')) particles[pak].add(`${node.value}_c`);
    });
  }
  return {
    pins: { ...abilityPins(abilityFields), ...units.pins, ...heroPins(owners, heroes.released) },
    unitFields: unitFieldsOf(units.slots),
    bound: new Set([...heroes.bindings.keys(), ...Object.keys(HERO_GUN_OWNER_TABLE)]),
    particles
  };
}

// 'record field' for every unit slot, sorted: what the pins' counts alone don't show (a slot that moved).
export function unitFieldsOf(slots) {
  return Object.values(slots).flatMap((effects) => Object.values(effects).flatMap((list) => list.map((slot) => `${slot.record} ${slot.field}`))).sort();
}

// The class of one changed file and why, from the differences classifyDrift computed.
function classifyChange(change, { unitDiff, abilityDiff, textError }) {
  const roles = new Set(change.uses.map((use) => use.role));
  const ruled = (diffKeys, fieldsMoved) => {
    if (textError) return ['review', `could not run the rules on the GameTracking text (${textError})`];
    if (diffKeys.length || fieldsMoved) return ['review', `the rules give different records: ${[...diffKeys, ...(fieldsMoved ? ['unit fields moved'] : [])].join(', ')}`];
    return ['regen', 'the rules give the same records, fields and counts'];
  };
  // A particle a card overrides: the site ships the empty particle in its place whatever the stock file holds. One
  // that went means the override does nothing now.
  if (roles.has('overridden') && change.path.endsWith('.vpcf_c')) {
    return change.change === 'removed' ? ['review', 'a particle a card overrides is gone; the override does nothing now'] : ['regen', 'the site ships the empty particle in its place'];
  }
  // The Shop never blocks: a changed or new input is a rebuild. One that went would fail its generator.
  if (change.path !== ABILITIES && change.uses.every((use) => use.section !== 'removal')) {
    return change.change === 'removed' ? ['review', 'a Shop input is gone from the game'] : ['regen', 'a Shop input'];
  }
  if (change.change !== 'modified' && !(roles.size === 1 && roles.has('asset'))) {
    return ['review', change.change === 'removed' ? 'the file is gone from the game' : 'a file the site expects to be absent now exists'];
  }
  if (change.path === NPC_UNITS) return ruled(unitDiff, unitDiff.fieldsMoved);
  // heroes.vdata decides the owners and Released pins, which sit with the abilities diff (`heroes.*`).
  if (change.path === ABILITIES || change.path === HEROES) return ruled(abilityDiff, false);
  if (roles.size === 1 && roles.has('asset')) return ['regen', 'an image or font'];
  if (change.path.endsWith('.vnmclip_c')) return ['review', 'an animation clip the site patches; in-game check'];
  if (change.path.endsWith('.vmat_c')) return ['review', 'a material the site patches; in-game check'];
  if (roles.has('ships-whole')) return ['review', 'the empty particle every override points at; in-game check'];
  if (roles.has('overridden')) return ['review', 'the site replaces this file whole; compare what changed'];
  return ['review', 'no triage rule for this file'];
}

// The triage of a drift report.
//   changes     compareDirectory/driftStatus changes ({ path, change, uses })
//   before      { pins, unitFields } the site was built from (committed data, or the previous replay step), or { error }
//   after       predictRemoval() at the reported build, or { error } when it could not run
//   overridden  { path: [reviewed referrer] } for every particle a card overrides (`.vpcf_c`, from particleReview.json)
//   candidates  [{ path, card }] new particles matching a card's watch pattern (a note, not a class)
// -> { class, changes: [{ path, class, why }], pins: pinsDiff output, stop: [{ path, vdata }], candidates }
// `stop` lists an overridden particle named by a vdata that is not one of its reviewed referrers.
export function classifyDrift({ changes, before, after, overridden = {}, candidates = [] }) {
  const textError = after?.error || (after ? null : 'not read') || (before?.error ? `and not at the build compared with: ${before.error}` : null);
  const pins = textError ? {} : pinsDiff(before.pins, after.pins, after.bound ?? null, BINDABLE_PIN_KEYS, { patternKeys: PATTERN_PIN_KEYS, additiveKeys: ADDITIVE_PIN_KEYS });
  const unitDiff = Object.keys(pins).filter(isUnitKey);
  unitDiff.fieldsMoved = !textError && JSON.stringify(before.unitFields) !== JSON.stringify(after.unitFields);
  const abilityDiff = Object.keys(pins).filter((key) => !isUnitKey(key));
  const stop = textError ? [] : Object.entries(overridden).flatMap(([path, reviewed]) => Object.entries(after.particles)
    .filter(([vdata, named]) => named.has(path) && !reviewed.includes(vdata)).map(([vdata]) => ({ path, vdata })))
    .sort((a, b) => (a.path + a.vdata < b.path + b.vdata ? -1 : 1));
  const classified = changes.map((change) => {
    const named = stop.filter((item) => item.vdata === change.path).map((item) => item.path);
    if (named.length) return { path: change.path, class: 'stop', why: `names ${named.join(', ')}, which a card overrides` };
    const [name, why] = classifyChange(change, { unitDiff, abilityDiff, textError });
    return { path: change.path, class: name, why };
  });
  let worst = classified.reduce((acc, item) => (RANK[item.class] > RANK[acc] ? item.class : acc), 'regen');
  if (stop.length) worst = 'stop';
  return { class: changes.length ? worst : null, changes: classified, pins, stop, candidates };
}

// Lines for the drift issue and the replay: the pin difference, one line per key.
export function pinLines(pins) {
  return Object.entries(pins).map(([key, { added, removed, changed, explained }]) => {
    const parts = [
      ...Object.entries(added).map(([record, count]) => `+ ${record}: ${count}`),
      ...Object.entries(removed).map(([record, count]) => `- ${record}: ${count}`),
      ...Object.entries(changed).map(([record, [was, now]]) => `~ ${record}: ${was} -> ${now}`)
    ];
    return `${key} (explained: ${explained}): ${parts.join('; ')}`;
  });
}

// The triage lines under an event or a status: files that are not regen (unless `files` is false; the issue's table
// has them), the pin difference, stop and candidates.
export function triageLines(triage, { files = true } = {}) {
  return [
    ...(files ? triage.changes.filter((item) => item.class !== 'regen').map((item) => `${item.class} ${item.path}: ${item.why}`) : []),
    ...pinLines(triage.pins).map((line) => `pins ${line}`),
    ...triage.stop.map((item) => `stop ${item.path} is named by ${item.vdata}`),
    ...triage.candidates.map((item) => `note: candidate ${item.path} (${item.card})`)
  ];
}

// Where GameTracking keeps the convar dump the seasonal notes read.
export const CONVARS_TEXT = 'DumpSource2/convars.txt';

// The `seasonal` notes: lines about each seasonal card (SEASONAL) whose switch or files moved. Not a class: a season
// ending leaves an active card that does nothing, which is harmless, and one coming back shows up as drift anyway.
//   seasons   { unit: { id, state } } the site was built with (NPC_REMOVAL_META.seasonal)
//   convars   GameTracking's convars.txt, null when it could not be read, undefined to check the files only
//   changes   the drift's changes ({ path, change })
export function seasonalNotes({ seasons = {}, convars, changes = [], seasonal = SEASONAL }) {
  const lines = [];
  for (const [unit, entry] of Object.entries(seasonal)) {
    const state = seasons[unit]?.state || 'active';
    const label = seasons[unit] ? `${unit} (${entry.id}, ${state})` : `${unit} (${entry.id})`;
    const value = typeof convars === 'string' ? convarDefault(convars, entry.convar) : undefined;
    if (convars === null) lines.push(`seasonal ${label}: could not read ${CONVARS_TEXT}`);
    else if (value === undefined) {
      // No convar text given: files only.
    } else if (value === null) lines.push(`seasonal ${label}: ${entry.convar} is gone from ${CONVARS_TEXT}; the season may be over for good`);
    else if (state === 'active' && value !== entry.on) lines.push(`seasonal ${label}: ${entry.convar} now defaults to ${value}; the season may be over, and the card does nothing until it is back`);
    else if (state === 'dormant' && value === entry.on) lines.push(`seasonal ${label}: ${entry.convar} defaults to ${value} again; the season may be back`);
    const verb = { modified: 'changed', added: 'is back', removed: 'is gone' };
    for (const item of changes.filter((change) => entry.files.includes(change.path))) lines.push(`seasonal ${label}: ${item.path} ${verb[item.change]}`);
  }
  return lines;
}
