# Custom Passive Builder

A site that builds Deadlock mods in the browser: a Shop that sets item passive flags, and a Removal page that strips chosen visual effects from the game.

## Language

### Removal

**Removal card**:
One unit's or group's set of effect removals on the Removal page, picked or left as a whole.
_Avoid_: Edit, toggle, option

**Hero effects card**:
The Removal card that strips gun, melee, zipline and reload effects from heroes.
_Avoid_: Hero card, hero removal

**Hero gun**:
A gun the game binds to a hero, alt-fire and second guns included. A hero may have several.
_Avoid_: Weapon record, hero weapon

**Released hero**:
A hero the game ships as playable: not disabled, not debug, not in testing. Only Released heroes appear in the Hero list.
_Avoid_: Active hero, playable hero

**Bullet trail**:
The line a shot draws through the air between the gun and where it lands.
_Avoid_: Tracer, bullet tracer

**Hero list**:
The per-hero ticks inside the expanded Hero effects card, saying whose Bullet trail is removed.
_Avoid_: Optionals, hero picker, sub-options

**Kept hero**:
A hero left unticked in the Hero list, whose Bullet trail still shows.
_Avoid_: Excluded hero, skipped hero

**Shop build**:
A download built through the Shop's passive filter; the only download that carries Hero gun, melee and zipline removals.
_Avoid_: Full build, filter build

**Removals-only download**:
A download of Removal cards without a Shop build; it carries only effects replaced by particle files.
_Avoid_: Removal build, plain download
