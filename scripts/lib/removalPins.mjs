// scripts/removalPins.json: the reviewed records (and their field counts) of each abilities edit in
// scripts/generate-removal-template.mjs. Shared with the update command and tests.

// Record-level difference between the pins and this run, per edit key: { added, removed, changed, explained }.
// "explained" (safe to accept without a person) only when the edit is `bindable`, nothing was removed or changed
// shape, and every added record is bound to a hero in heroes.vdata. Anything else needs the owner.
export function pinsDiff(pinned, current, bound, bindableKeys) {
  const out = {};
  for (const key of new Set([...Object.keys(pinned), ...Object.keys(current)])) {
    const was = pinned[key] || {};
    const now = current[key] || {};
    const added = Object.fromEntries(Object.entries(now).filter(([record]) => !(record in was)));
    const removed = Object.fromEntries(Object.entries(was).filter(([record]) => !(record in now)));
    const changed = Object.fromEntries(Object.entries(now).filter(([record, count]) => record in was && was[record] !== count).map(([record, count]) => [record, [was[record], count]]));
    if (Object.keys(added).length + Object.keys(removed).length + Object.keys(changed).length === 0) continue;
    const explained = bindableKeys.has(key) && bound !== null && Object.keys(removed).length === 0 && Object.keys(changed).length === 0
      && Object.keys(added).every((record) => bound.has(record));
    out[key] = { added, removed, changed, explained };
  }
  return out;
}
