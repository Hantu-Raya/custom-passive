// scripts/removalPins.json: the reviewed records of each abilities edit (record -> field count) and of each
// npc_units effect (`units.<unit>.<effect>`: record -> slot count) in scripts/generate-removal-template.mjs. Shared with the update command and tests.

// Record-level difference between the pins and this run, per key: { added, removed, changed, explained }.
// "explained" (safe to accept without a person):
// - an abilities edit in `bindableKeys`: nothing removed or reshaped, and every added record is bound to a hero in
//   heroes.vdata (`bound`; null when it couldn't be read, which explains nothing);
// - a unit effect in `patternKeys` (records found by name pattern, like jungle camps): nothing reshaped, and every
//   added record has a count some pinned record already has. Records of such a unit may also go;
// - a hero ownership key in `additiveKeys` (`heroes.owners`: gun -> hero, `heroes.released`: hero -> 1): nothing
//   removed or changed, and every added entry has an owner (a new hero-bound gun, a newly Released hero). A gun
//   changing owner, or a new gun with no owner (null), is not explained. In `bound`, the hand-kept owner table counts
//   as a binding, so a new gun there is explained too.
// Anything else needs the owner.
export function pinsDiff(pinned, current, bound, bindableKeys, { patternKeys = new Set(), additiveKeys = new Set() } = {}) {
  const out = {};
  for (const key of new Set([...Object.keys(pinned), ...Object.keys(current)])) {
    const was = pinned[key] || {};
    const now = current[key] || {};
    const added = Object.fromEntries(Object.entries(now).filter(([record]) => !(record in was)));
    const removed = Object.fromEntries(Object.entries(was).filter(([record]) => !(record in now)));
    const changed = Object.fromEntries(Object.entries(now).filter(([record, count]) => record in was && was[record] !== count).map(([record, count]) => [record, [was[record], count]]));
    if (Object.keys(added).length + Object.keys(removed).length + Object.keys(changed).length === 0) continue;
    const reshaped = Object.keys(changed).length > 0;
    const known = new Set(Object.values(was));
    const explained = !reshaped && (additiveKeys.has(key)
      ? Object.keys(removed).length === 0 && Object.values(added).every((value) => value !== null && value !== undefined)
      : patternKeys.has(key)
      ? known.size > 0 && Object.values(added).every((count) => known.has(count))
      : bindableKeys.has(key) && bound !== null && Object.keys(removed).length === 0 && Object.keys(added).every((record) => bound.has(record)));
    out[key] = { added, removed, changed, explained };
  }
  return out;
}
