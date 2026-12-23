# Updating Custom Passive after a Deadlock patch

This page is for the owner and for any coding agent. It is all you need to run an update.

The site ships copies of game files: the Shop's `abilities.vdata_c` templates, the Removal page's `npc_units.vdata_c`, death clips and snow materials, and the shop layout, images and fonts. When the game changes one of them, the copy must be rebuilt on a Windows machine that has Deadlock installed through Steam. `src/data/gameManifest.generated.json` records which game files each copy was built from, so the update command can tell what is out of date.

## The two commands

```
npm run doctor
npm run update:game
```

Run them from the repo root on a clean working tree. No flags or environment variables are needed when Deadlock is installed through Steam and `Deadlock-mods-collection` sits next to this repo.

`npm run doctor` checks the machine and prints one line per check. Each failing line ends with the fix. It changes nothing.

`npm run update:game` does the whole update:

1. Runs the doctor checks. It also stops if files other than generated ones have changed.
2. Waits up to 20 minutes for Steam to finish updating Deadlock to the live build (it polls every 15 seconds).
3. Compares the installed game with the manifest. If nothing the site uses has changed, it stops with exit 0.
4. Runs the generators that need it, in order: shop data, presets, Removal. A generator that runs makes every later one run too.
5. Runs them a second time and checks that nothing changes.
6. Checks that the installed build did not change during the run.
7. Runs `npm test`, `npm run build` and `npm run test:e2e`.
8. Checks that every changed file is a generated file.
9. Writes `.tmp/update-report.json` and `.tmp/update-summary.md`.

It prints at most 25 lines. Each step's full log is in `.tmp/update/<step>.log`. A full regeneration takes about 4 minutes, plus about 1 minute of browser tests.

## What to do with the exit code

| Exit | Meaning | Do this |
|---|---|---|
| 0 | Up to date, or regenerated with nothing to review | If files changed: `npm run update:game -- --open-pr` |
| 10 | Regenerated, and something needs a decision | Read `.tmp/update-summary.md`; see "Review items" |
| 20 | The machine is not ready | Do what the printed line says, then run again. Don't work around it |
| 1 | A step failed | Read the log named in the summary. Don't commit |

`--open-pr` reruns nothing after a run that regenerated: it creates the branch `game-update/<build>`, commits the changed generated files, pushes, and opens a PR whose body is that run's summary. If nothing was run yet, it does the whole update first. With `--dry-run` it stops after the local commit.

## Review items

Exit 10 means the report has a `review` list. There are three kinds: `pins`, and the two particle kinds, `referrers` and `candidate` (see "Particle review" below). Only `pins` can be `explained: true`.

**`pins`.** The Removal generator checks what it finds in the game against a reviewed list, `scripts/removalPins.json`. The list has two kinds of entry:

- `heroes.gun`, `heroes.melee`, `heroes.zipline`, `walkers.gun`, `patrons.gun`: the abilities records the hero, Walker and Patron cards blank, each with its field count.
- `units.<unit>.<effect>`, for example `units.troopers.tracers`: the `npc_units` records that have the effect, each with how many effect strings it has. A record pinned at `0` has the effect but it is already blank in the game.

The game added, removed or changed one of them. `.tmp/update/pins-diff.json` lists each record with `+` (added), `-` (removed) or `~` (count changed).

- `explained: true` covers two cases, and anyone, an agent included, may accept it with `npm run update:game -- --accept-pins`:
  - every change is a new record that `heroes.vdata` binds to a hero, such as a new hero's gun or melee;
  - a jungle camp came or went, and every new camp has the same counts as camps already in the list.
- `explained: false` needs the owner.
  - A new weapon record that no hero owns is usually an ability firing through a weapon record, and blanking it would hide an ability. Keep it out by adding it to `HERO_GUN_SKIP` in `scripts/generate-removal-template.mjs`, or accept it with `--accept-pins`.
  - A unit record that appeared or disappeared, or a count that changed, means the unit itself changed: a new trooper type, a Guardian with a new effect, an effect moved to another field. Check in game what the card removes now before accepting.

`--accept-pins` regenerates and checks everything again, so its own exit code is the result: exit 0 means continue with `--open-pr`. Running `npm run update:game` again afterwards is harmless: it reports nothing new and keeps the summary for the PR.

Other generator failures, such as an effect string that is no longer a particle or a particle override that left pak01, exit 1 with the generator's message in `.tmp/update/removal.log`. They need the owner.

## Particle review

Some cards replace particles with the game's empty particle (`PARTICLE_OVERRIDES` in `scripts/generate-removal-template.mjs`: the Guardian's head fire, every hero's reload glow, and others). That is only safe while nothing else plays those particles. `scripts/particleReview.json` records, for each of the 42 overridden particles, every file in the game that references it. It also holds a name pattern per card to watch for new particles, and the particles already looked at and declined.

When Removal is regenerated, `npm run update:game` audits these (about a minute, with Source2Viewer) and stops with exit 10 on either kind:

- **`referrers`**: a file that references an overridden particle appeared or went away. A new model or clip referencing it means the empty particle would also hide the effect there. Look at what the new file is, then either keep the override (`node scripts/particle-review.mjs referrers --accept`) or remove the particle from `PARTICLE_OVERRIDES`.
- **`candidate`**: a new particle matches what a card watches for, for example a new hero's `*_reload*` particle (this would have caught Baba at 6757 and Airheart at 6779). Check who references it (`Source2Viewer-CLI --vpk_search`) and look at it in game. Then either:
  - **accept it**: `node scripts/particle-review.mjs accept <path> --card <id> --reason "..."`, then add it to `PARTICLE_OVERRIDES`, run `npm run generate:removal` and `node scripts/particle-review.mjs referrers --accept`, and commit that in its own PR;
  - **decline it**: `node scripts/particle-review.mjs decline <path> --reason "..."`. A declined particle is not raised again.

Both kinds need the owner. An agent posts the summary and stops. After every item is decided, `npm run update:game -- --open-pr` checks again and opens the PR when nothing is left.

`npm test` fails when an override has no entry, an entry is no longer an override, or an entry is marked as a gameplay signal.

You can run the audits by hand at any time: `node scripts/particle-review.mjs referrers` and `node scripts/particle-review.mjs candidates` (`--json` for the list). Each exits 10 when something needs review.

## In-game checks

The summary lists `In-game checks owed`: the cards whose game files changed (for example `guardian-effects` when a Guardian death clip changed) and `shop-build` when the Shop's inputs changed. Before the PR is merged, someone must build a download with those cards in game and look at the effects the card's "What changes" list names. List what you checked in the PR. An agent cannot do these checks.

## What you must not do

- Don't edit `*.generated.js`, `*.generated.json` or anything under `public/templates/` by hand.
- Don't edit `scripts/removalPins.json` by hand. Use `--accept-pins`.
- Don't update visual baselines in `e2e/__screenshots__/` as part of a game update.
- Don't commit a file outside the update's own changes. The command fails if one changed.
- Don't touch the mods repo. If the Shop's presets need a new GameBanana batch, tell the owner.
- Don't set environment variables to make `doctor` pass unless its fix line says so.

## If you are an agent

0. If the `game-drift` issue says `## Triage: stop`, do not run anything: post its `stop` lines and stop.
1. Run `npm run doctor`, then `npm run update:game`.
2. Exit 0 with changes: run `npm run update:game -- --open-pr`, post the PR link where you were asked, and stop.
3. Exit 10: if every `Review` line says `explained: true`, run `npm run update:game -- --accept-pins` and follow its exit code. If any says `explained: false`, post `.tmp/update-summary.md` and stop.
4. Exit 20: post the failing line and stop.
5. Exit 1: post the failing step's name and the last 20 lines of its log, and stop.

You are done when the PR is open, CI is green, and the PR body lists any in-game checks still owed.

Agents may be assigned `game-drift` issues. A cold-start trial (an agent given only the issue, on this machine) on 2026-12-14 finished the plain update in 5 tool calls, stopped at a review item that needs the owner without accepting it, and accepted explained pins and opened the PR, each twice.

## Flags

| Flag | Effect |
|---|---|
| `--open-pr` | Branch, commit and open the PR when files changed |
| `--dry-run` | With `--open-pr`: commit on the branch, but don't push or open the PR |
| `--accept-pins` | Accept the pin changes this run finds (reruns every generator) |
| `--force` | Regenerate everything even if nothing changed |
| `--skip-e2e` | Skip the browser tests (the PR's CI still runs unit tests and the build) |
| `--json` | Print only the report |
| `--wait-minutes N` | Wait up to N minutes for Steam (default 20) |

If GameTracking can't be reached, the command can't see the live build. It continues with the installed game and doesn't wait.

## The watcher

`.github/workflows/game-watch.yml` runs every hour at :17 and can be started by hand from the Actions tab. It needs no game install.

- It runs `npm run game:drift` against GameTracking and publishes the result as `game-status.json` on the `status` branch. The field `checkedAt` is the time of the last check.
- When a file the site ships has changed, it opens one issue labelled `game-drift`. That issue is the task: it lists the changed files and the cards they affect, and it says what to run. The watcher rewrites the issue while the drift changes and closes it once every file matches the manifest again, which happens after the update PR is merged.
- When a new GameBanana batch appears, it starts a deploy, which picks up the batch.
- It also records Steam's change number from steamcmd.net. If Steam changed the app six hours ago and GameTracking has not committed since, the status and the issue say "GameTracking may be behind".
- If GameTracking can't be read, the status says `unknown` and keeps the last known stale cards.
- It triages each drift before anyone runs anything: see [Triage](#triage).
- It notes seasonal changes (a season's switch or files): see [Seasonal cards](#seasonal-cards).

If `checkedAt` is more than three hours old, the schedule has stopped. Open the Actions tab, enable "Game watch" if it is disabled, and run it. You can always run `npm run update:game` yourself; it compares the installed game with the manifest and does not need the watcher.

### Triage

`game:drift` and the watcher run the Removal rules (`src/lib/removalRules.js`) on GameTracking's decompiled `npc_units`, `abilities`, `heroes` and `modifiers` vdata and compare the result with what the site was built from (`scripts/removalPins.json` and the committed unit slots). Each changed file gets a class, shown in the issue's table, and the issue gets the worst of them. Classes exist only where the action differs:

| Class | When | What to do |
|---|---|---|
| `regen` | The rules give the same records, fields and counts; or the file is an image, a font, a Shop input or a particle a card overrides | Run `update:game` as the issue says. Expect a clean run. |
| `review` | The pins differ (the issue lists them, with `explained`), a unit slot moved, a clip, material or the empty particle changed, a file came or went, or the rules refuse the text | Run `update:game`; expect exit 10 or in-game checks. |
| `stop` | A vdata now names a particle a card overrides, and that vdata is not one of the particle's reviewed referrers | Do not regenerate. The owner runs `node scripts/particle-review.mjs referrers` at the new build and either records the referrer with `--accept` or takes the override out of the card. |

New particles matching a card's watch pattern are listed as `note: candidate` lines; they are not a class. `update:game` still decides: the triage is a forecast from GameTracking, and the install is the truth.

`npm run game:drift -- --gt --replay <build>..HEAD` prints the class of every past drift and its reasons. Builds before 6785 come out `review` because today's rules name records that did not exist yet (`ability_deadpack_zip_line`); that is the rules refusing old text, not a fault.

### Seasonal cards

Some cards only do something while a season is on. `SEASONAL` in `src/lib/removalRules.js` lists them (today: Snow, `winter-2026`) with the stock files each is built from and the convar that switches the season (`citadel_seasonal_snow`, default `true` while it runs).

| State | When | What visitors see |
|---|---|---|
| `active` | pak01 has every file of the season | The card, as normal |
| `dormant` | pak01 lacks any of them | No card. A saved pick stays saved, is not built, and the page says so in one line |
| `retired` | The owner decided the season is not coming back | No card. Its id maps to `null` in `REMOVAL_ID_ALIASES`, so a saved pick is dropped and the id is never reused |

- The generator decides `active` or `dormant` on every full run and records it under `seasonal` in `npcRemovalMeta.generated.js`. A dormant card's files are pinned in the manifest as absent, so their return is drift: the watcher opens an issue, the triage says `review`, and the next update builds the card again. Do the in-game check then, because Valve may have changed how the snow is drawn.
- A picture the game dropped (the snowball icon) keeps the committed copy and is pinned as absent too.
- The drift report adds `seasonal` lines (in the status, the log and a `## Seasonal` section of the issue): the convar's default left `on` while the card is active, or came back while it is dormant, or its line is gone; or a seasonal file changed, came back or went. They are notes, not a class. A season that ends by the convar alone leaves an active card that does nothing, which is harmless. Valve can also switch the convar from the server; that gives no signal at all.
- Retiring is a code change, made by hand: delete the card from `src/lib/removalEdits.js`, its entry from `SEASONAL`, its unit from `FILE_OVERRIDES`, `PARTICLE_OVERRIDES` and (if no other card uses the picture) `PAK_IMAGES` in `scripts/generate-removal-template.mjs`, and its overrides and watch pattern from `scripts/particleReview.json`; add `'<id>': null` to `REMOVAL_ID_ALIASES`; regenerate and run the tests.
- The tests skip their snow-only checks while the snow is dormant, so a season ending does not fail `update:game`.
- To see what a season ending does without waiting for one: `node scripts/generate-removal-template.mjs --without <pak01 path>` (repeatable) treats those files as absent. Never commit its output.

### Christmas items in the Shop

The Christmas Broker's items (icon folder `items/seasonal/christmas`) are in the catalog with `season: 'christmas'`. They have a Christmas tab, and All Items and its search include them. The Weapon, Spirit and Vitality boards leave them out, as the game does. The tab goes away by itself once the game's data has no such items; then update the counts in `test/christmasItems.test.js` and in the tests that say 225.

**When the catalog gains items**, `generate:presets` and `sync:gamebanana` each expect the other's new output, so `update:game` fails at the presets. Run these once, in this order, then `npm run update:game -- --force`:

```
npm run generate:data
node scripts/generate-preset-templates.mjs --skip-source-archive-verification
npm run sync:gamebanana
```

The published filter files must already hold the new items. The last command checks the presets against them.

### Switching a card off

To switch a card off at once, for example when it crashes the game after a patch:

1. Open an issue titled `disable: <card id>`, for example `disable: walker-effects`. Use `disable: *` for every card. The first line of the body is the reason visitors see.
2. Add the label `kill-switch`. Only people with triage rights can add it.

The watcher runs as soon as the label is added and lists the card in `disabledCards`. The Removal page reads the status on each visit (GitHub caches it for up to 5 minutes), shows the card as off with your reason, and leaves it out of every build. Close the issue to switch the card back on.

### What visitors see

- A card whose game files changed is shown as off: "This removal was built for an older game version. It will be back after an update." It comes back when the update PR is merged and the watcher runs again.
- A card that is off because the game changed files it carries can be built from the player's own files. Under "Your game files" on Removal, Chrome and Edge pick the Deadlock folder once (remembered for later visits); the page then reads `npc_units.vdata_c`, the death clips, the snow materials and the empty particle from the player's game and patches them the way the generator does, and checks that every overridden particle still exists. Other browsers pick `pak01_dir.vpk` and the archive it names, which covers `npc_units.vdata_c` only. Only the needed slices are read. A unit whose records differ from `scripts/removalPins.json`, or a file that can't be patched, keeps its card off until an update. Switched-off cards stay off.
- If the status is more than 3 hours old and GameTracking shows a newer game build than the site was built for, every card is off until the status is fresh again.
- If neither the status nor GameTracking can be reached, Removal says it could not check, and builds are allowed.
- The Shop is never blocked. Its verification panel gains a "Game" row and a note when the game has changed since its filter was built.
- Every download names the game version it was made for: in the archive name (`..._game6913.7z`), in `custom_passive_build.txt` inside the VPK (which also lists the game files it was made from), and in `README.txt` beside it. The page keeps the same record in the browser.
- On a later visit, if this site now has newer copies of files the last download carries, the Shop, Removal and the Template gate say "Your last download was made for game version N. The game has changed files it carries since. Rebuild it.", with a Rebuild button on the Shop and on Removal. If the game changed those files and this site has not been updated yet, the line says to wait for the update instead.

Card ids: `trooper-effects`, `guardian-effects`, `walker-effects`, `shrine-effects`, `patron-effects`, `jungle-effects`, `mid-boss-effects`, `hero-effects`, `snow`.
