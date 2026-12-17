// The removals a user has picked, shared by the Shop's build question and the Removal page.
export const REMOVAL_SELECTION_KEY = 'custom-passive:removal-edits:v1';

// Ids from earlier page versions map through `aliases` to the removal that covers them now. The result is distinct,
// known ids in sorted order (the order saveRemovalSelection stores them in).
export function loadRemovalSelection(knownIds, aliases = {}) {
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(REMOVAL_SELECTION_KEY) || '[]');
    if (!Array.isArray(saved)) return [];
    return [...new Set(saved.map((id) => aliases[id] || id).filter((id) => knownIds.has(id)))].sort();
  } catch {
    return [];
  }
}

// Kept heroes (load: only ids in `knownIds`, distinct and sorted): Released heroes whose Bullet trail the Hero effects card leaves alone. Saved apart from the card picks.
export const KEPT_HEROES_KEY = 'custom-passive:removal-kept-heroes:v1';

export function loadKeptHeroes(knownIds) {
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(KEPT_HEROES_KEY) || '[]');
    if (!Array.isArray(saved)) return [];
    return [...new Set(saved.filter((id) => typeof id === 'string' && knownIds.has(id)))].sort();
  } catch {
    return [];
  }
}

// Ids the Hero list does not know (a hero disabled for a patch) stay in storage when `knownIds` is given, so the hero
// comes back Kept; only the in-memory set loses them.
export function saveKeptHeroes(ids, knownIds = null) {
  try {
    let unknown = [];
    if (knownIds) {
      try {
        const saved = JSON.parse(globalThis.localStorage?.getItem(KEPT_HEROES_KEY) || '[]');
        if (Array.isArray(saved)) unknown = saved.filter((id) => typeof id === 'string' && !knownIds.has(id));
      } catch {
        // A broken stored value has nothing to keep.
      }
    }
    globalThis.localStorage?.setItem(KEPT_HEROES_KEY, JSON.stringify([...new Set([...ids, ...unknown])].sort()));
  } catch {
    // Kept heroes still work for this visit.
  }
}

export function saveRemovalSelection(ids) {
  try {
    globalThis.localStorage?.setItem(REMOVAL_SELECTION_KEY, JSON.stringify([...new Set(ids)].sort()));
  } catch {
    // Selection still works for this visit.
  }
}

// "Yes" in the Shop's question: keep the picks saved last time on Removal (even none);
// only when nothing was ever saved, pick every removal it offered. Returns the picks Removal will open with.
export function pickRemovalsForYes(offeredIds, knownIds, aliases = {}) {
  let saved = null;
  try {
    saved = globalThis.localStorage?.getItem(REMOVAL_SELECTION_KEY) ?? null;
  } catch {
    saved = null;
  }
  if (saved !== null) return loadRemovalSelection(knownIds, aliases);
  const all = offeredIds.filter((id) => knownIds.has(id));
  saveRemovalSelection(all);
  return all;
}
