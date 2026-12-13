# Lessons from building the game-update tooling

Mistakes made while building `update:game`, the watcher, own-game mode and the particle review (December 2026), and what to do instead. Read this before changing those parts. Each item cost at least one failed run or one PR round.

## Test the documented sequence, not only the parts

- `npm run update:game -- --open-pr`, run after a successful regeneration, used to stop at "up to date" and never open the PR. The command and the docs each looked right on their own; the bug showed only when the steps were run in the order the docs give them. After changing `update:game`, the drift issue body or `docs/game-update.md`, run the documented steps in order against a seeded state.
- The summary printed "explained" only when the value was true, so an agent could not see `explained: false` and opened the report JSON to check. Every word an agent is told to act on must appear in the output it is told to read.
- The issue said to run `update:game` again after `--accept-pins`. That second run overwrote the report the PR is built from. If a step reruns everything already, the instructions must say so and must not ask for another run.
- The issue body, the summary lines and `docs/game-update.md` are an interface. After changing the wording of an exit-code step, rerun the cold-start trial (see the PR for #31: a fresh agent, a seeded worktree, only the issue text).

## Prove refactors change nothing

- After moving generator code (rules, patchers, constants) into `src/lib`, run both `npm run generate:removal -- --reuse-template` and a full run from the install, and check `git status` shows no generated file changed.
- A generated module that mirrors another file (`gameTargets.generated.js` from the manifest) gets a unit test that renders it again and compares.
- New code that rebuilds what the generator builds (own-game mode) is tested for byte equality with template mode, on the real install where there is one (`test/ownGame.test.js`).

## Fixtures

- Don't commit Valve's stock files as fixtures. Build stock-shaped files from the committed templates by undoing the patch: clips with their bone scales set back to 1.0, materials with made-up stock floats (`e2e/helpers/ownGamePak.js`). Patching them again must give the template bytes exactly; check that first.
- No literal GameBanana batch tag in tests or comments: the SYNC-9 test fails on `12_11` anywhere under `test/` and `e2e/`. Use `01_02`-style placeholders or take the tag from the generated data.
- Download names carry the game build (`withGameBuild`). Tests take names from `getPresetTemplate(...).archiveOutputFileName` and `withGameBuild`, never from literals.
- Every e2e spec calls `mockGameStatus(page)` in `beforeEach`. A spec that forgets it hits GitHub and GameTracking for real.

## Screenshots

- A card screenshot taken right after render could miss its icon (`decoding="async"`) or catch the grid while a scrollbar shifts it by a fraction of a pixel. Wait for the box to stop moving and for every `<img>` to decode (`layoutSettled`, `imagesReady` in `e2e/visual.spec.js`).
- A hovered card keeps animating: settle before hovering, never after.
- A test that fails once and passes on rerun is still a bug. It failed inside `update:game` during the trial and stopped an agent's update. Fix it, then run it at least 100 times (`--repeat-each`), with 1 worker and with 4.

## Windows and tooling

- `cmd //c mklink /J` from bash failed without any message, so a worktree had no `node_modules`. Use `npm ci` in a new worktree.
- A new worktree also needs the local template archive: copy `.tmp/gamebanana/` from the main checkout, or `npm run doctor` fails on `template-archive`.
- Worktrees share branches. `--open-pr` makes `game-update/<build>`, so a second worktree can't make it again until the branch is deleted.
- Node needs `with { type: 'json' }` to import JSON; Vite accepts it too.
- Python's `subprocess` can't find `grep` on this machine; use the shell.
- Long tool output is summarized and indexed, which hides the line you needed. Print counts and the few lines that matter; read big files in ranges.

## Source 2 formats

- Materials (`vmat_c`) store a resource version in the header (`12` then `1`). The strict block parser refuses it, so `removalRules.js` parses a copy with the version cleared and patches the original bytes.
- `patchKv3Doubles` finds a double by its stock value and refuses when the value is not unique; that is why a value like 0 can't be patched by value. The stock snow values are unique today. If a patch is refused after an update, locate the value by name (the walker's `onScalar` gives its offset) instead of loosening the check.
- `zeroScaleClip` requires every bone scale to be stored as DOUBLE_ONE. A clip that is already patched is refused, which is how the tests tell stock-shaped fixtures from templates.

## GitHub

- Pages twice rejected a deploy with "Deployment failed, try again later" while the same files deployed fine from another commit. Before suspecting the code, compare the failing artifact with the last good one (`gh run download -n github-pages`). Then rerun the failed job after a minute; if that fails too, a new commit (a new SHA) gets through.
- A merged PR is not live until the deploy job has passed and the live page shows the change. Check both.

## Plans and data

- The plan was written before some later changes (`perRecord` moved into `removalPins.json`, the Shop never blocks). When the plan disagrees with the code, follow the code and say so in the PR.
- Hand-written lists in code drift. Lists of reviewed records or particles go in a pins or review file that the generator checks and that changes only through `--accept-pins` or `particle-review.mjs`.
