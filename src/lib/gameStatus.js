// What the hourly watcher says about the game (game-status.json on this repo's `status` branch), turned into which
// Removal cards may be built and whether the Shop's data is older than the game.
//
// - A fresh status (checked within 3 hours, for the same manifest this page was built from): its stale cards are
//   blocked; state "unknown" keeps the last known blocks and adds a notice.
// - No fresh status: GameTracking's steam.inf decides. A newer game build than the page was built for blocks every
//   card as unverified; GameTracking unreachable too means a notice, and builds are allowed.
// - Kill-switch entries (`disabledCards`, '*' for all) apply from any status, fresh or not.
import { useEffect, useState } from 'preact/hooks';
import { GAME_BUILDS as BUILDS } from '../data/gameTargets.generated.js';
import { SAVED_EVENT, downloadFreshness, loadLastDownload } from './downloadInfo.js';

export const GAME_STATUS_URL = 'https://raw.githubusercontent.com/Hantu-Raya/custom-passive/status/game-status.json';
export const GAMETRACKING_STEAM_INF_URL = 'https://raw.githubusercontent.com/SteamTracking/GameTracking-Deadlock/master/game/citadel/steam.inf';
export const STATUS_MAX_AGE_MS = 3 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

// Game builds each part of the page was generated from: { data, presets, removal }.
export const GAME_BUILDS = BUILDS;

export const STALE_REASON = 'This removal was built for an older game version. It will be back after an update.';
export const UNVERIFIED_REASON = 'The game has updated since this removal was built, and it has not been checked yet. It will be back after an update.';
export const DISABLED_REASON = 'Switched off for now.';
export const UNCHECKED_NOTICE = 'Could not check the removals against the current game version. You can still build.';
export const UNKNOWN_NOTICE = 'Could not check the removals against the current game version. Removals known to be out of date stay off.';

export function parseSteamInfBuild(text) {
  const match = /^\s*ClientVersion\s*=\s*(\d+)/m.exec(text || '');
  return match ? Number(match[1]) : null;
}

function validStatus(value) {
  return value && value.format === 1 && typeof value.checkedAt === 'string' && Array.isArray(value.staleCards) ? value : null;
}

// -> { blocked: { [cardId]: reason }, notice, shop: { stale, upstream, builtFor, liveBuild }, checked, changedPaths }
// `changedPaths`: files the game changed since this site was built, from a fresh status only.
export function gameAvailability({ status, gtBuild = null, cardIds, builds = GAME_BUILDS, now = Date.now() }) {
  status = validStatus(status);
  const blocked = {};
  let notice = null;
  const sameManifest = !status?.builtFor || builds.removal === undefined || status.builtFor.removal === builds.removal;
  const fresh = Boolean(status && sameManifest && now - Date.parse(status.checkedAt) <= STATUS_MAX_AGE_MS);
  const liveBuild = fresh ? status.gt?.build ?? null : gtBuild;
  let shopStale = false;
  let upstream = false;
  if (fresh) {
    for (const id of status.staleCards) if (cardIds.includes(id)) blocked[id] = STALE_REASON;
    if (status.state === 'unknown') notice = UNKNOWN_NOTICE;
    shopStale = status.shop?.state === 'stale';
    upstream = Boolean(status.shop?.upstream);
  } else if (gtBuild !== null) {
    if (builds.removal !== undefined && gtBuild > builds.removal) for (const id of cardIds) blocked[id] = UNVERIFIED_REASON;
    shopStale = [builds.data, builds.presets].some((build) => build !== undefined && gtBuild > build);
  } else {
    notice = UNCHECKED_NOTICE;
  }
  for (const entry of status?.disabledCards || []) {
    for (const id of entry.id === '*' ? cardIds : [entry.id]) {
      if (cardIds.includes(id)) blocked[id] = entry.reason || DISABLED_REASON;
    }
  }
  return {
    blocked,
    notice,
    checked: fresh || gtBuild !== null,
    changedPaths: fresh ? (status.changes || []).map((change) => change.path) : [],
    // Fresh status only: the changed files behind each stale card, and the game's current CRC of each changed file.
    staleFiles: fresh ? staleFilesByCard(status.changes || []) : {},
    liveCrcs: fresh ? Object.fromEntries((status.changes || []).map((change) => [change.path, change.now?.crc ?? null])) : null,
    shop: { stale: shopStale, upstream, builtFor: builds.presets ?? builds.data ?? null, liveBuild }
  };
}

function staleFilesByCard(changes) {
  const byCard = {};
  for (const change of changes) for (const id of change.cards || []) (byCard[id] ||= []).push(change.path);
  return byCard;
}

async function fetchText(url, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, { cache: 'no-store', signal: controller.signal });
    return response.ok ? await response.text() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// The status, plus GameTracking's build when the status is missing or old. Never throws.
export async function loadGameAvailability({ cardIds, fetchImpl = globalThis.fetch, builds = GAME_BUILDS, now = Date.now() } = {}) {
  let status = null;
  try {
    status = validStatus(JSON.parse((await fetchText(GAME_STATUS_URL, fetchImpl)) || 'null'));
  } catch {
    status = null;
  }
  const first = gameAvailability({ status, cardIds, builds, now });
  if (first.checked) return first; // a fresh status: current, stale or unknown
  const gtBuild = parseSteamInfBuild(await fetchText(GAMETRACKING_STEAM_INF_URL, fetchImpl));
  return gameAvailability({ status, gtBuild, cardIds, builds, now });
}

// One check per page load, shared by every caller; the build waits on it, so a card can't be built before it lands.
let pending = null;
export function gameAvailabilityOnce(cardIds) {
  if (!pending) pending = loadGameAvailability({ cardIds });
  return pending;
}

export function useGameAvailability(cardIds) {
  const [availability, setAvailability] = useState(null);
  useEffect(() => {
    let cancelled = false;
    gameAvailabilityOnce(cardIds).then((value) => {
      if (!cancelled) setAvailability(value);
    });
    return () => { cancelled = true; };
  }, []);
  return availability;
}

// The freshness of the last download on this browser, once the game check is in; follows new downloads.
export function useDownloadFreshness(cardIds) {
  const availability = useGameAvailability(cardIds);
  const [record, setRecord] = useState(null);
  useEffect(() => {
    const load = () => setRecord(loadLastDownload());
    load();
    window.addEventListener(SAVED_EVENT, load);
    return () => window.removeEventListener(SAVED_EVENT, load);
  }, []);
  if (!availability) return null;
  return downloadFreshness(record, { changedPaths: availability.changedPaths, liveCrcs: availability.liveCrcs });
}

const NPC_UNITS_PATH = 'scripts/npc_units.vdata_c';
export const OWN_FILES_HINT = 'This removal was built for an older game version. Add your game files to build it from your game now.';
export const OWN_MISMATCH_REASON = 'Your game has changed this unit in a way this site does not know yet. It will be back after an update.';

// The blocks once own-game mode is in play. `cards`: [{ id, unit, target }] (a target means the card patches
// npc_units.vdata_c). `own`: { units: { unit: true | [keys] } } from src/lib/ownGame.js, or null.
// - A card blocked only because npc_units changed (fresh status) is unblocked by the player's own file, or
//   says that it can be.
// - With the player's file loaded, a unit whose records differ from the reviewed pins is blocked.
// - Switched-off cards and unverified blocks stay.
export function blocksWithOwnGame(availability, cards, own) {
  const blocked = { ...(availability?.blocked || {}) };
  const staleFiles = availability?.staleFiles || {};
  for (const card of cards) {
    if (!card.target) continue;
    const files = staleFiles[card.id] || [];
    const onlyNpcUnits = blocked[card.id] === STALE_REASON && files.length > 0 && files.every((file) => file === NPC_UNITS_PATH);
    if (!own) {
      if (onlyNpcUnits) blocked[card.id] = OWN_FILES_HINT;
      continue;
    }
    if (own.units[card.unit] !== true) {
      if (!blocked[card.id] || blocked[card.id] === STALE_REASON) blocked[card.id] = OWN_MISMATCH_REASON;
    } else if (onlyNpcUnits) {
      delete blocked[card.id];
    }
  }
  return blocked;
}
