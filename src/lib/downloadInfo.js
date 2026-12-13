// What a download was made from, so a player can tell later that the game has moved on:
// - custom_passive_build.txt inside every VPK (site build, game version, filter, removals, the game files it was
//   made from), and README.txt beside the VPK in every .7z
// - the game version in the archive name
// - the same record in localStorage; on a later visit the page compares it with the game files this site was built
//   from (GAME_TARGETS) and with the watcher's status, and asks for a rebuild when a file it carries has changed.
import { GAME_BUILDS, GAME_TARGETS } from '../data/gameTargets.generated.js';

export const BUILD_INFO_PATH = 'custom_passive_build.txt';
export const LAST_DOWNLOAD_KEY = 'custom-passive:last-download:v1';
export const SITE_URL = 'https://hantu-raya.github.io/custom-passive/';
export const ABILITIES_TARGET = 'scripts/abilities.vdata_c';

// The game version a download is for: the newest section this site was generated against.
export const SITE_GAME_BUILD = Math.max(0, ...Object.values(GAME_BUILDS).filter(Number.isFinite)) || null;

// "filter_for_passive_items_12_11.7z" -> "filter_for_passive_items_12_11_game6913.7z"
export function withGameBuild(fileName, build = SITE_GAME_BUILD) {
  if (!build) return fileName;
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? `${fileName.slice(0, dot)}_game${build}${fileName.slice(dot)}` : `${fileName}_game${build}`;
}

// The game files a download depends on -> { path: crc }. `filter`: it carries a passive filter (the Shop's abilities
// file). `cards`: the picked Removal cards ({ unit, abilities }); a card that edits abilities depends on that file too.
export function downloadTargets({ filter = false, cards = [] }, targets = GAME_TARGETS) {
  const units = new Set(cards.map((card) => card.unit));
  const needsAbilities = filter || cards.some((card) => card.abilities?.length > 0);
  const picked = {};
  for (const [filePath, target] of Object.entries(targets)) {
    const forCards = target.units && cards.length > 0 && (target.units.length === 0 || target.units.some((unit) => units.has(unit)));
    if (forCards || (target.filter && needsAbilities)) picked[filePath] = target.crc;
  }
  return picked;
}

// { madeAt, gameBuild, site, batch, filter, items, cards: [{ id, title }], targets, ownFiles, fileName }
// `ownFiles`: target paths built from the player's own game files (own-game mode); their CRC is the player's.
export function downloadRecord({ filter = null, items = 0, cards = [], targets, ownFiles = [], fileName, site, batch, madeAt = new Date().toISOString() }) {
  return {
    madeAt,
    gameBuild: SITE_GAME_BUILD,
    site: site || 'local',
    batch: batch || null,
    filter,
    items,
    cards: cards.map((card) => ({ id: card.id, title: card.title })),
    targets,
    ownFiles,
    fileName
  };
}

export function buildInfoText(record) {
  const filter = record.filter ? `${record.filter}${record.items ? `, ${record.items} items` : ''}` : 'none';
  return [
    `Custom Passive download, made ${record.madeAt.replace('T', ' ').slice(0, 16)} UTC at ${SITE_URL}`,
    `Game version: ${record.gameBuild ?? 'unknown'}`,
    `Site build: ${record.site}${record.batch ? ` (batch ${record.batch.replace('_', '/')})` : ''}`,
    `Passive filter: ${filter}`,
    `Removals: ${record.cards.length ? record.cards.map((card) => card.title).join(', ') : 'none'}`,
    ...(record.ownFiles?.length ? [`Built from your own game files: ${record.ownFiles.join(', ')}`] : []),
    'Rebuild it after every Deadlock update. Game files it was made from:',
    ...Object.entries(record.targets).map(([filePath, crc]) => `${filePath} CRC:${crc}`),
    ''
  ].join('\r\n');
}

export function buildInfoFile(record) {
  return { path: BUILD_INFO_PATH, bytes: new TextEncoder().encode(buildInfoText(record)), compiled: true };
}

// The game files listed in an earlier custom_passive_build.txt -> { path: crc } (empty for anything else).
export function parseBuildInfoTargets(bytes) {
  const text = typeof bytes === 'string' ? bytes : new TextDecoder().decode(bytes);
  const targets = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^(\S+) CRC:([0-9a-f]+)$/.exec(line.trim());
    if (match) targets[match[1]] = match[2];
  }
  return targets;
}

export function readmeText(record, memberName) {
  return [
    `${memberName}: Custom Passive for Deadlock game version ${record.gameBuild ?? 'unknown'}.`,
    '',
    `Put ${memberName} in Deadlock\\game\\citadel\\addons (make the folder if it is missing).`,
    '',
    'After every Deadlock update, make this download again on the site, with the same picks:',
    SITE_URL,
    'A download made for an older game version can show old effects or stop working.',
    ...(record.ownFiles?.length ? ['Its unit data came from your own game files: give the site your game files again when you rebuild.'] : []),
    '',
    `What it contains is listed in ${BUILD_INFO_PATH} inside ${memberName}.`,
    ''
  ].join('\r\n');
}

export function readmeMember(record, memberName) {
  return { name: 'README.txt', bytes: new TextEncoder().encode(readmeText(record, memberName)) };
}

function storage() {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export const SAVED_EVENT = 'custom-passive:last-download';

export function saveLastDownload(record) {
  try {
    storage()?.setItem(LAST_DOWNLOAD_KEY, JSON.stringify(record));
  } catch {
    // Private mode or a full quota: the download itself still carries the info.
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SAVED_EVENT));
}

export function loadLastDownload() {
  try {
    const value = JSON.parse(storage()?.getItem(LAST_DOWNLOAD_KEY) || 'null');
    return value && typeof value.targets === 'object' && value.targets ? value : null;
  } catch {
    return null;
  }
}

// Is the last download still right for the game? -> { state, gameBuild, files }
//   'current'  every file it carries matches what this site was built from, and the watcher reports no change
//   'rebuild'  this site now has newer copies of some of them: a rebuild fixes it
//   'wait'     the game changed them, but this site has not been updated yet
// `changedPaths`: files the watcher reports as changed since this site was built (fresh status only).
// Files built from the player's own game (`record.ownFiles`) are compared with the game's current CRC instead:
// `liveCrcs` (path -> CRC of changed files, from a fresh status; null without one). Without a fresh status
// their state is unknown and they count as current.
export function downloadFreshness(record, { targets = GAME_TARGETS, changedPaths = [], liveCrcs = null } = {}) {
  if (!record) return null;
  const own = new Set(record.ownFiles || []);
  const entries = Object.entries(record.targets).filter(([filePath]) => !own.has(filePath));
  const ownOld = Object.entries(record.targets).filter(([filePath, crc]) => own.has(filePath) && liveCrcs !== null
    && (filePath in liveCrcs ? liveCrcs[filePath] : targets[filePath]?.crc) !== crc).map(([filePath]) => filePath);
  const newer = [...entries.filter(([filePath, crc]) => targets[filePath]?.crc !== crc).map(([filePath]) => filePath), ...ownOld];
  if (newer.length) return { state: 'rebuild', gameBuild: record.gameBuild, files: newer, ...(ownOld.length ? { ownFiles: true } : {}) };
  const changed = new Set(changedPaths);
  const waiting = entries.filter(([filePath]) => changed.has(filePath)).map(([filePath]) => filePath);
  if (waiting.length) return { state: 'wait', gameBuild: record.gameBuild, files: waiting };
  return { state: 'current', gameBuild: record.gameBuild, files: [] };
}

export function freshnessText(freshness) {
  if (!freshness || freshness.state === 'current') return null;
  const made = `Your last download was made for game version ${freshness.gameBuild ?? 'unknown'}.`;
  return freshness.state === 'rebuild'
    ? `${made} The game has changed files it carries since. Rebuild it${freshness.ownFiles ? ' with your game files' : ''}.`
    : `${made} The game has changed files it carries since. This site will have the update soon; rebuild it then.`;
}
