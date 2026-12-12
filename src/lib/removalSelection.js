// The removals a user has picked, shared by the Shop's build prompt and the Removal page.
export const REMOVAL_SELECTION_KEY = 'custom-passive:removal-edits:v1';

export function loadRemovalSelection(knownIds) {
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(REMOVAL_SELECTION_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((id) => knownIds.has(id)) : [];
  } catch {
    return [];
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
export function pickRemovalsForYes(offeredIds, knownIds) {
  let saved = null;
  try {
    saved = globalThis.localStorage?.getItem(REMOVAL_SELECTION_KEY) ?? null;
  } catch {
    saved = null;
  }
  if (saved !== null) return loadRemovalSelection(knownIds);
  const all = offeredIds.filter((id) => knownIds.has(id));
  saveRemovalSelection(all);
  return all;
}
