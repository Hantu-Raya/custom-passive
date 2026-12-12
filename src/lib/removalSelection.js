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

// "Yes" in the Shop's prompt: keep earlier picks and add the removals it offered.
export function addRemovalsToSelection(ids, knownIds) {
  saveRemovalSelection([...loadRemovalSelection(knownIds), ...ids.filter((id) => knownIds.has(id))]);
}
