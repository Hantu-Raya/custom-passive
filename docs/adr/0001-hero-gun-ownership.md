# Hero gun ownership: heroes.vdata bindings plus a hand-kept owner table

The Hero list removes the Bullet trail per hero, so each Hero gun must belong to exactly one hero. We take ownership from the game's own `m_mapBoundAbilities` in heroes.vdata, and keep a small hand-kept table (record → hero) for the few guns the game swaps in during play through an ability rather than a binding (Werewolf claws, Nurse healing needles, Priest crossbow, Familiar alt weapon). Both are pinned in `scripts/removalPins.json`: a new gun bound to a hero is accepted as explained, while a gun changing hero or a new unbound gun stops generation for review.

## Considered Options

- **Parse record names** (`citadel_weapon_haze_set` → Haze): rejected. Internal names don't match heroes (`hero_krill` owns `citadel_weapon_digger_set`), many records break the pattern, and leftover records would be attributed to heroes that no longer use them.
- **Trace ability and modifier references** (`m_NewWeaponAbility`, weapons bound inside modifiers) in the generator: rejected. Every new swap mechanic would need new tracing code, and a miss would silently attribute nothing; the hand table fails loudly instead.

## Consequences

- Guns bound to no hero (base templates such as `weapon_base`, unused leftovers) are always blanked when the Hero effects card is picked; they draw nothing in a match.
- Guns of heroes that aren't Released heroes are always blanked too; they aren't in the Hero list.
