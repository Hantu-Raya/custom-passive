# Custom Passive Builder

## Scope

`custom-passive` is a static Astro + Preact app (<https://hantu-raya.github.io/custom-passive/>) for the GameBanana mod "Always Show Passive Items and Actives Icons" (mod 601444). Users verify the required GameBanana template archive, choose a preset, select shop items, and download a browser-built `.7z` containing one VPK with a patched `scripts/abilities.vdata_c`. Archive processing stays in the browser; there is no server runtime. Keep it that way: no server-only dependencies for build or download behavior.

A second page, `/custom-passive/removal/`, adds removals (stock VData edits; trooper bullet trail, muzzle flash and melee swing so far) to a build the Shop already made; see "Removal page".

The app deploys to GitHub Pages under `/custom-passive/`. Every runtime asset, template, WASM and Playwright URL must stay base-path safe.

Upstream ownership: the four GameBanana archives come from `F:/Users/FoxOS_User/Desktop/Deadlock-mods-collection/build_abilities_paks.ps1` (see that repo's `abilities/AGENTS.md`). This repo's generators compile from that repo's VData baselines and transform scripts, so a transform change there makes the generated templates disagree with the published archives until they are rebuilt, uploaded and synced here.

| Preset id | GameBanana archive | VPK member | Source transform |
|-----------|--------------------|------------|------------------|
| required template | `templete_MM_DD.7z` (spelling intentional) | `pak02_dir.vpk` | none |
| `passive-only` | `filter_for_passive_items_MM_DD.7z` | `pak04_dir.vpk` | `passive.py` on `abilities2.vdata` |
| `passive-and-active` | `filter_for_passive_and_active_items_yesbehaviour_MM_DD.7z` | `pak03_dir.vpk` | `active.py` |
| `passive-and-active-no-behavior` | `filter_for_passive_and_active_items_MM_DD.7z` | `pak05_dir.vpk` | `active_no_behavior.py` |

Presets only change the selected IDs and output template; every shop item stays available.

## Source ownership

```text
src/pages/index.astro (imports supportFooter.css, global.css, pageSwitch.css in that order)
  -> src/components/CustomPassiveShop.jsx (client:load)
       -> src/data/deadlockItems.generated.js
       -> src/lib/presetTemplates.js <- src/data/gamebananaSources.generated.js
       -> src/lib/packageBuilder.js
            -> source2PassiveFlags.js -> passiveFlagTemplate.js
            -> source2ResourceCompression.js -> vpkWriter.js -> archiveWriter.js -> download.js
       -> src/lib/tierBoard.js, shopFilterSelection.js, popularItems.js, webVersion.js
       -> src/lib/buildHandoff.js, removalEdits.js, removalSelection.js (the removal question; see "Removal page")
       -> src/components/PageSwitch.jsx, src/components/SupportFooter.jsx, src/components/TemplateGate.jsx (shared with /removal)
       -> src/lib/templateVerification.js (required archive SHA-256 and the 12-hour verification record; shared with /removal)
```

- `CustomPassiveShop.jsx` owns UI state: selected item IDs, active tab/search/filters, preset mode, template gate, status strings, predictive hover, the removal question, and build/download actions.
- `tierBoard.js` groups the catalog into the tier boards; `popularItems.js` is the Popular tab's deadlock-api client (Runtime rules); `webVersion.js` reads and compares `version.json` (Runtime rules).
- `bytes.js` normalizes byte inputs, `crc32.js` serves `vpkWriter.js`, and `nodeModuleShim.js` stands in for Node's `module` in the browser bundle (alias in `astro.config.mjs`).
- `deadlockItems.generated.js` provides `DEADLOCK_ITEMS` (catalog, search, tabs, icons, costs, activation badges), `PASSIVE_FLAG_TYPE_OFFSETS` (item ID → Binary KV3 passive-flag offset), and `TIER_COSTS`.
- `shopFilters.generated.js` provides deeply frozen `SHOP_FILTER_TREE` and `SHOP_FILTER_UI`, extracted from stock Panorama layouts/styles and English localization with oracle-verified memberships. `shopFilterSelection.js` shares the order-preserving group expansion, OR filtering and search predicate between UI and tests.
- `presetTemplates.js` adapts generated GameBanana metadata into `REQUIRED_GAMEBANANA_TEMPLATE` (including `downloadPageUrl`, `https://gamebanana.com/mods/download/601444#FileInfo_<fileId>`), `PRESET_TEMPLATE_IDS`, `PRESET_TEMPLATES` and `getPresetTemplate()`.
- `packageBuilder.js` loads templates and verifies their SHA-256, then assembles the package payload.
- `source2BinaryKv3.js` parses and rebuilds Source 2 resources and uncompresses zstd KV3 (our compiled templates) or LZ4 KV3 (stock game files, given `decompressLz4`); `source2PassiveFlags.js` scans passive-flag offsets; `passiveFlagTemplate.js` patches and reads flag bytes; `source2Kv3Walker.js` walks every string node with its key path and slot offset (Removal).
- `vpkWriter.js`/`vpkReader.js` write and read browser-safe VPK v2. `archiveWriter.js`/`archiveExtractor.js`/`sevenZipWasm.js` wrap `7z-wasm` and depend on `public/7zz.wasm`.
- `scripts/generate-custom-passive-data.mjs` is the authoritative catalog, default test template and WebP asset generator. `scripts/generate-preset-templates.mjs` generates the preset templates and verifies archive selections. `scripts/sync-gamebanana-mod.mjs` syncs GameBanana metadata. `scripts/inject-stock-external-refs.mjs` restores the stock RERL block after each compile.
- Source2Viewer cannot decode some 6779 textures (KV3 value type 26 in their RED2 edit-info block). `generate:data` recovers any referenced PNG that is still missing by extracting the raw `vtex_c`, dropping the RED2 block entry and decoding that copy; it logs which textures it recovered. Source2Viewer writes `exceptions.txt` to the working directory on such failures (gitignored).

## Template gate and build flow

- Startup gate: the user uploads or links the required template (currently `templete_12_11.7z`). The browser checks its SHA-256 against `REQUIRED_GAMEBANANA_TEMPLATE.sha256` and caches success for 12 hours under `custom-passive:template-verification:v1`. The gate and build-panel links open `downloadPageUrl`, not the mod page.
- Build: the selected preset names a public binary template in `public/templates/gamebanana/**/scripts/abilities.vdata_c.template`.
  1. `loadTemplateBytes()` fetches `${import.meta.env.BASE_URL}${templatePath}` and verifies its SHA-256. Preset templates download only when the user clicks Build.
  2. `source2PassiveFlags.js` scans the Binary KV3 bytes; `assertCompletePassiveFlagOffsets()` rejects incomplete templates.
  3. `passiveFlagTemplate.js` copies the bytes, resets every known flag to false, then sets the selected IDs true.
  4. `source2ResourceCompression.js` zstd-compresses Binary KV3 buffers and updates the Source 2 compressed-size fields.
  5. `vpkWriter.js` writes a VPK v2 with `scripts/abilities.vdata_c`; `archiveWriter.js` wraps it in a `.7z`; `download.js` triggers the download.
- Before any of that, Build & Download asks the removal question while `REMOVAL_EDITS` is not empty: No runs the steps above, Yes stops after step 5's VPK and hands it to `/removal/` (see "Removal page"). Clicking Build & Download again or Escape closes the question.

## Removal page

```text
src/pages/removal.astro (imports supportFooter.css, global.css, removal.css, pageSwitch.css in that order)
  -> src/components/RemovalPage.jsx (client:load)
       -> src/lib/removalEdits.js (REMOVAL_EDITS registry, patching, VPK merge) <- src/data/npcRemoval.generated.js
       -> src/lib/buildHandoff.js (last Shop build in IndexedDB), src/lib/removalSelection.js (picks in localStorage)
       -> src/components/PageSwitch.jsx, src/components/SupportFooter.jsx (both shared with the Shop)
```

- Flow: the Shop's Build & Download asks one question for all `REMOVAL_EDITS`: with one card its `question`, with several "Add removals to this build?" and "Effects of troopers, Guardians, … and the Mid-Boss." built from each card's `units`. No downloads as before and saves the VPK for Removal ("Add removals →" in the status line). Yes builds, saves the VPK in IndexedDB (`custom-passive` / `handoff` / `last-build`) and opens Removal with the picks saved in `custom-passive:removal-edits:v1`; when that key was never written, `pickRemovalsForYes()` picks every removal first (a saved empty list stays empty); without IndexedDB it falls back to the download. Removal can also take an uploaded `.7z` or `.vpk` that contains `scripts/abilities.vdata_c`. The output keeps the input's file name and VPK member and adds or replaces each target file (`scripts/npc_units.vdata_c`); every other file in the VPK is kept byte for byte.
- A removal is one `REMOVAL_EDITS` entry and one Pick/Picked card: id, `title`, `question` (the Shop's prompt), `summary`, `scope`, `units` (who it covers, for the Shop's question), a base-game icon, `changes` (one `{ label, text }` "What changes" sentence per effect), `note` (said once under them), target file (template path and SHA-256), the slots it blanks and a `patch(bytes)` that edits an uncompressed copy. Removals sharing a target are applied to one copy. `REMOVAL_ID_ALIASES` maps ids saved by earlier page versions (`trooper-tracers`, and the short-lived `trooper-muzzle-flash` / `trooper-melee-swing` toggles) to the removal that covers them now; `loadRemovalSelection()` applies it. Player-facing text names effects and units in player words, never files, keys or records; `test/removalEdits.test.js` rejects dev words.
- `trooper-effects` (one card, all three effects together; the user chose one card over per-effect toggles) sets each particle string to empty (string id `-1`, the encoding the stock file already uses), in the five lane-trooper records `trooper_base`, `trooper_zipline_container`, `trooper_normal`, `trooper_medic` and `trooper_melee` (each sets these keys itself, so nothing falls back to `weapon_base`; jungle `neutral_trooper_*` records are not lane troopers):
  - Bullet trail: `m_mapWeaponInfos/{primary,boss}/m_szBulletTravelTracerParticle`, 10 values.
  - Muzzle flash: `m_mapWeaponInfos/{primary,boss}/m_szMuzzleFlashEffectName`, 10 values.
  - Melee swing: `m_MeleeSwingParticle`, only `trooper_melee` (the others already hold `""`); the Walker's identical `npc_melee_swing.vpcf` is left alone.
  `primary` is the rifle shot, `boss` the lobbed shot. Source2Viewer's decompile of the patched file differs from stock in exactly those 21 lines.
- Building and jungle cards (the user chose one card per unit and which effects; warnings that carry game information stay: Guardian strike wind-ups, the Walker laser, rockets and shockwave, the Guardian beam, Guardian and Walker backdoor/invulnerability shields, the Walker stomp warning and range ring). Each blanks the same way, and `test/removalEdits.test.js` re-reads the template independently to check every named effect on every record is blank and nothing else changed:
  - `guardian-effects` (38): lane `npc_boss_tier1`, `alt_npc_boss_tier1` and base `npc_barrack_boss{,_amber,_sapphire}`: bullet trail, muzzle flash, hit spark (`m_strWeaponImpactEffect` plus `m_mapImpactEffects/{default,concrete,solidmetal,portals}`; `flesh`, the blood on a hit hero, stays), and on base Guardians `m_MeleeSwingParticle` (their wind-up `m_MeleeActivateParticle` stays, like the lane Guardians' wind-ups). Plus 7 particle overrides (below): head fire, wake-up flare and lane-Guardian melee hits, and 3 death clips (below). The beam (`m_BeamWeaponParticle`) stays: the user asked to keep it on lane and base Guardians.
  - `walker-effects` (12): `{,alt_}npc_boss_tier2{,_weak}`: melee activate and swing, and the stagger effect (`m_StaggerWatcherModifier/m_StaggeredModifier/m_strParticleEffect`). Plus 2 particle overrides (head fire), 2 death clips and the Walker gun in `abilities.vdata_c` (below).
  - `shrine-effects` (2): `destroyable_building` `m_AmberDeathParticle` / `m_SapphDeathParticle`. Plus 1 particle override: the Sapphire Shrine's ambient smoke (`particles/npc/shrine/shrine_sapphire_ambient_smoke`, a `particle` game-data entry on `shrine_sapphire.vmdl`). The Shrine models have no break pieces; the collapse is the destruction particle (Amber's is a debris simulation). The power beam to the Patron, the shields and the Shrine shockwave stay.
  - `patron-effects` (26): `{,alt_}npc_boss_tier3`: the Amber and Sapphire begin-dying, effigy, transform-up and large death explosions plus `m_PatronTransformDownEyeParticle`. Plus `m_{Amber,Sapph}Phase2AmbientParticle` (second-phase glow) and `m_EffigyModifier/m_{Amber,Sapph}EffigyEffect` (effigy flame, obelisk), 1 particle override (`particles/npc/patron_amber/patron_amber_core_wood_debris`, on `core_amber.vmdl`) and the Patron gun (`citadel_weapon_bosstier3_set` in `abilities.vdata_c`). The laser, bombs, rockets, shockwave, phase-1 pit, phase-2 zaps and shields stay; the bomb/rocket explosions, `m_ArmAttackGroundHit` and the hit response were left out as unsure. Its body is not hidden: `transforming_down` is a 5.5 s phase change (an invisible Patron that still fights) and its death clips play as the match ends.
  - `jungle-effects` (375): every `neutral_*` record (47 today): bullet trail, muzzle flash, hit spark and `m_DeathParticle` (`neutral_sinners_sacrifice` already holds `particles/generic/null.vpcf`).
  - `mid-boss-effects` (10): `npc_super_neutral`: bullet trail, muzzle flash, hit spark, `m_BeamWeaponParticle`, `m_DyingSmallExplosion` and `m_DyingFinalExplosion`.
- Model and animation effects (`particleOverrides` in the generated data, `PARTICLE_OVERRIDES` in the generator): effects the Guardian and Walker models and clips start themselves, which no vdata sets. The download adds the game's own empty particle (`particles/generic/null.vpcf_c`, `m_nMaxParticles = 0`, no operators or children; shipped as `public/templates/removal/particles/null.vpcf_c.template`, SHA-256 checked) under each target's path, so the effect and every child it starts draw nothing. Files come back from `buildRemovalFiles` with `compiled: true` and are not recompressed.
  - Guardian: `particles/trooper/tier1_boss_head_ambient{,_friendly}` (head fire, model `CitadelTeamRelativeParticleSettings_t`), `tier1_boss_head_ambient_start` (wake-up flare, `dormant_to_active_idle` clip), `particles/npc/tier1boss/tier1boss_melee`, `_stomp_hit`, `_staff`, `_staff_backswing` (melee hits in the `melee_*` clips). The wind-ups `tier1boss_melee_start`, `_staff_start` and `_stomp` stay: they warn of the strike.
  - Walker: `particles/npc/tier2boss/tier2_boss_head_ambient` and `tier2_boss_head_enemy_ambient` (head fire, model).
  - Only particles these units alone use may be listed: a byte search of every `pak01_*.vpk` (offsets mapped through the VPK directory) found them referenced only by the Guardian model and clips, the old Guardian model `models/npc/trooper/trooper_boss.vmdl_c`, and both Walker models (v1 and v2); no script uses the old models. Repeat that check before adding a target. The generator fails if a target leaves pak01.
- Death clips (`clipOverrides` in the generated data, `CLIP_OVERRIDES` in the generator): Guardian and Walker deaths are animations, not ragdolls or break pieces. The download replaces each death clip with a copy whose bones all have scale 0 (`scripts/lib/zeroScaleClip.mjs`), so the body vanishes as the death starts and stays gone (the graph holds the last frame); the death sound (a clip event) still plays. The user confirmed the first Guardian clip in game.
  - Guardian: its graph `animgraphs/animgraph2/npc_units/t1/t1_brazier_guardian.vnmgraph` picks `t1_death_01`, `t1_death_02_fall_fwd` or `t1_death_02_fall_back` by a float parameter; the `*_end_loop` clips and `tier1_death_fall_back*` are unused. Walker: its graph plays `death` ("Death Explosion") then `death_end_loop`. Base Guardians already fade out 2–4 s after death (`m_flDeathFadeTimeStart/End`), so their clips are left alone.
  - The clip format: DATA is Binary KV3 v5, LZ4 (frame size 16384), with the pose data in a blob. Header 56 is the blob count, 60 the blob total size, 64 the 2-byte value count (the walker now reads 64; files without blobs have 0 in all three), and buffer 2 keeps one uint32 per blob before the trailer, then the blob chunk sizes. Each bone's `m_trackCompressionSettings[i].m_scaleRange.m_flRangeStart` is a static scale stored as the bare type DOUBLE_ONE; the patch swaps those type bytes for DOUBLE_ZERO in buffer 2, writes buffer 2 back as a literal-only LZ4 block (the main buffers are single LZ4 blocks at any size; only blobs are chunked), updates header 84 and 52, and keeps every block before DATA byte for byte. `uncompressSource2Resource` drops the blob section, so never round-trip a clip through it. Check a new clip with Source2Viewer-CLI `-b DATA` (diff against stock: only the scale lines change) and `--test`.
  - The patched clips ship as `public/templates/removal/clips/<path>.template`, SHA-256 checked like the other templates; `--reuse-template` re-verifies them. The all-archive byte search found each clip referenced only by its unit's graph (and the Walker graph's `+default.vnmvar`).
- Abilities effects (`abilities` in the generated data, `ABILITY_EDITS` in the generator): the Walker's and the Patron's guns are `citadel_weapon_bosstier2_set` and `citadel_weapon_bosstier3_set` in `scripts/abilities.vdata_c`, the file the Shop builds. Removal decompresses the user's own copy (`uncompressSource2ResourceZstd`), blanks each gun's 9 fields by record and path (`blankAbilitiesFields`: tracer, muzzle flash, weapon impact and the non-flesh surface sparks; already-blank fields are skipped, a missing one fails), recompresses it and puts it back; only those strings and the KV3 header's compressed size change. The field list is read from the three preset templates, which must agree. An automatic build patches the abilities file it just built; a removals-only download has no abilities file, so it leaves the guns (and the hero gun, melee and zipline effects) out and says so in the status line (a stock one would replace the user's filter). The generated shape is `abilities.<unit>.<effect> = [{ record, fields }]`.
  - `hero-effects` (one card, the user's choice; vdata only, no particle files): `ABILITY_EDITS.heroes` blanks, in the user's abilities.vdata_c, every hero gun's bullet trail (`m_sz{,Self,Charged}BulletTravelTracerParticle`), muzzle flash, `m_strWeaponImpactEffect` and non-flesh surface sparks (`gun`: records of `m_eAbilityType` `EAbilityType_Weapon` minus `HERO_GUN_SKIP`, the boss guns, base turret and ability-fired weapon records; 785 fields in 88 records), the light, heavy and air-heavy melee swing and hit (`melee`: `EAbilityType_Melee`, `m_mapAttacks/EAttackType_{Light,Heavy,HeavyAir}/m_Melee{Swing,Impact}Particle`; 266 in 66) and the zipline tether and speed lines (`zipline`: `citadel_ability_zip_line`, `ability_deadpack_zip_line`; 8 in 2). Kept by the user's choice: the heavy-melee wind-up (`m_HoldBeginEffect`, `m_MeleeAttackParticle`, `m_MeleeActivateParticle`), parry effects, the zipline path preview and knockdown-protection buff, dash/jump/slide/sprint effects, and the swipe trails of Drifter/Fencer-style guns (`m_strSwipeTracerParticle*`) and projectile bodies (`m_mapProjectileInfos`). Record and field counts are pinned in the generator, so a new hero or changed gun fails `generate:removal` until reviewed. Reload effects have no vdata field: `PARTICLE_OVERRIDES.heroes.reload` replaces 30 particles (18 heroes) with the empty particle. They were picked from the 111 pak01 particles named `*reload*`: a byte search of every `pak01_*.vpk` (offsets mapped through the VPK directory) plus Source2Viewer-CLI `--vpk_search 'reload[a-z0-9_]*\.vpcf' --vpk_search_options regex` (which searches decompressed KV3, so it also finds vdata references the byte search misses), then `-b DATA` per referencing file to map each reference. Kept: only particles referenced by that hero's `reload*` clips (and model), whose parents are kept too; children go with their root. Left out: item effects (`instant_reload`, `active_reload_*`, fire-rate buff pulses), `doorman_anim_reload` (its parry clips play it too), particles only a model references (no clip shows when they play) and 16 nothing references. Repeat the search before adding a target. With **Removals only** the card carries just these overrides and the status line says the hero gun, melee and zipline effects were left out.
  - Icons (`ICONS` in `removalEdits.js`, one per card, extracted from pak01 via `PAK_IMAGES`): `npcs/tier_1_boss_psd` Guardian, `npcs/tier_2_boss_psd` Walker, `npcs/shield_generator_psd` Shrine, `npcs/patron_psd` Patron, `npcs/neutrals/neutral_lantern_normal_psd` jungle, and the Mid-Boss's minimap marker `minimap/super_neutral_marker_psd` (pak01 has no Mid-Boss portrait), and `heroes/haze_sm_psd` for heroes.
- "What changes" groups the picked cards' sentences under each card's title (shown once two or more are picked), each followed by its `note`.
- The download replaces the whole `npc_units.vdata_c`, so a stale template overrides new game data: run `npm run generate:removal` (part of `npm run check`) for every Deadlock update; set `DEADLOCK_CITADEL` (default `G:/SteamLibrary/.../citadel`; on this machine `F:/SteamLibrary/steamapps/common/Deadlock/game/citadel`) and `DEADLOCK_MODS_REPO` (for vpkeditcli and Source2Viewer-CLI; here `D:/Deadlock-mods-collection`). It extracts the stock `scripts/npc_units.vdata_c` from `pak01` with vpkeditcli, decodes its LZ4 KV3 (`scripts/lib/lz4Block.mjs`), stores it uncompressed under `public/templates/removal/`, writes the slots per unit and effect (`UNITS` table) to `src/data/npcRemoval.generated.js` (`NPC_REMOVAL.units.<unit>.<effect>`, each slot `{ record, weapon, field, offset, stringId, value }`), and fails when a listed record appears, disappears or changes its count of non-empty values (`recordPattern` units such as the jungle take every matching record; `blankIn` names records already blank in stock). `npm run generate:removal -- --reuse-template` skips pak01 when the game isn't installed: it re-derives the slots from the template in `public/`, checks its recorded SHA-256 and leaves the art alone. It also extracts the page's base-game art with Source2Viewer (the eight card icons listed above, `main_menu/nav_bg_01`, `global/wash_rectangle_bg_psd`, `main_menu/text_speckle_mask_main_psd`, `textures/paper_tile_1k_02_dark_psd`; vsvgs are written with `preserveAspectRatio="none"`) and copies Reaver, Retail Demo and Jost from `<citadel>/panorama/fonts` into `public/assets/removal/`. A dev server keeps serving 404s for files the generator recreated; restart it.
- Look: the Observer HUD editor (variant B) in the base game's painted language (`D:/deadlock-night-shift-hackathon/docs/guide/DESIGN.md` and `TASTE.md`). Base-game assets only. Retail Demo has letters, digits, space, comma and period only, so file names use Jost. The removal panel copies the `.shop-shell` / `.build-panel` geometry so the SHOP · REMOVAL switch sits on the same pixels on both pages (its 1px edge comes out of the padding); change both together, `e2e/removal.spec.js` checks the rects.
- `supportFooter.css` must load before `global.css` and `removal.css`: each page's placement and phone overrides win by order. Removal loads `global.css` only for the template gate's styles; `removal.css` loads after it and overrides the body, the focus ring (`:is(button, input, select, a, summary, label):focus-visible`, the same specificity as global's) and the strip's Shop placement.
- Starting build, in this order: the last Shop build (handoff); otherwise, once the template is verified, an **automatic build** (`data-origin="auto"`) made at download time by `src/lib/shopBuild.js` (lazy import, it pulls in the catalog): the Shop's saved picks (`custom-passive:selected-items:v2`, `SHOP_SELECTION_KEY`) on the Shop's saved preset (`custom-passive:preset-template:v1`, `SHOP_PRESET_KEY`, written when the user picks a preset; the Shop reopens on it, Passive Only when unset), so Passive + Actives keeps its active behavior (`..._yesbehaviour_...7z`, `pak03`). Built with the same calls as the Shop: byte-identical `abilities.vdata_c` for equal picks and preset. The Shop writes that key on every visit, so no key means the Shop was never used: Removal then warns ("You haven't picked items in the Shop…") and offers **With passive filter** (default; the Passive Only defaults) or **Removals only**, which downloads `removal_trooper_effects_<batch>.7z` with `pak06_dir.vpk` holding only `scripts/npc_units.vdata_c` (pak06 so it never replaces a filter's pak03-pak05). A dropped or chosen file always replaces the starting build.
- Template gate: a visit without a stored verification (`custom-passive:template-verification:v1`) shows the Shop's "Template required" gate (`TemplateGate.jsx`) before anything else. Removal passes no preset props, so the gate leaves out the "Template type" and "Preset selected" rows (its automatic build uses the preset saved on the Shop). Linking the archive on either page verifies both for 12 hours; a wrong archive keeps the gate and checks for a newer web version, like the Shop. Only the mismatch path is e2e-tested without `templete_MM_DD.7z`; the success path shares `storeTemplateVerification()` with the Shop.
- Stable E2E selectors: `page-switch`, `page-switch-shop`, `page-switch-removal`, `build-removal-prompt`, `build-prompt-yes`, `build-prompt-no`, `build-removal-link`, `removal-file`, `removal-source` (`data-origin` `shop`, `auto` or `file`), `removal-use-another`, `removal-auto-warning`, `removal-auto-filter`, `removal-auto-removals-only`, `removal-edit-<id>` (the card, `aria-pressed`), `removal-slots`, `removal-build`, `removal-status`, `donation-link`, `supporter-leaderboard-link`.

## Shipping changes (PR first)

Never push changes straight to `main`: every push to `main` deploys GitHub Pages. Ship through a pull request and merge only after the user approves it.

1. Work on a branch (`git switch -c <topic>`), run the checks in "Verification", commit, and `git push -u origin <topic>`.
2. Capture before/after screenshots for every visual change with Playwright at a fixed viewport: **before** against the live site (`https://hantu-raya.github.io/custom-passive/`, add a `?cb=` cache-buster), **after** against the branch (`npm run dev`, or `npm run build && npm run preview` for what Pages will serve). Seed `custom-passive:template-verification:v1` in `localStorage` to get past the template gate when the archive is not at hand.
3. Host the images on the orphan `pr-assets` branch, never on `main` or the topic branch: `git worktree add .tmp/pr-assets pr-assets` (first time: `git worktree add --orphan -b pr-assets .tmp/pr-assets`), copy them into `<topic>/`, commit and push. Embed them as `https://raw.githubusercontent.com/Hantu-Raya/custom-passive/pr-assets/<topic>/<file>.png` (the repo is public).
4. Open the PR with `gh pr create --base main --head <topic> --body-file <file>`. The body follows the `pr` skill's template and nothing else (no preamble, brief prose, the user's words from this file):
   - `## Summary`: the smallest view that makes the point (a `diff` of the component, file or call tree, a shallow file tree, pseudocode or a Mermaid diagram), each next to one line of text.
   - `## Evidence`: **Before:** / **After:** pairs; screenshots for visual changes, then the exact tests that now pass (`npm test`, the relevant `npx playwright test` specs) with counts, and any independent oracle (for VData, the Source2Viewer decompile diff).
   - `## Merge Danger`: **Door:** one-way or two-way (a revert plus redeploy makes most changes two-way; anything that rewrites user data, storage keys without aliases or published archives is one-way), then **Blast Radius:** in one word, with the ramifications (layout shift, mobile, other page, stored selections, game files).
5. After the user approves: merge (`gh pr merge <n> --merge`, keep the branch's commits), then watch the Pages run (`gh run watch`) and confirm `version.json` reports the merge commit. Delete the topic branch afterwards; keep `pr-assets`.

## Runtime rules

- ESM only (`type: module`; scripts and configs use `.mjs`). Use Node and npm, not Bun; Node 22.12+ locally, Node 22 in CI.
- Preact hooks come from `preact/hooks` and stay at component/custom-hook top level.
- Store selected IDs as immutable `Set` updates; persist sorted arrays under `custom-passive:selected-items:v2`.
- Guard browser-only APIs during static evaluation (`typeof window`/`typeof document`, optional `import.meta.env`).
- Prefix runtime paths with `import.meta.env.BASE_URL`; never hard-code `/`. Keep `public/7zz.wasm` and `public/zstd.wasm` at the base root.
- Fonts are subset woff2 (`scripts/subset-font.py`, called by the generators; needs python `fonttools` + `brotli`, generators only). Keep family names and weights when swapping a font.
- Not committed, derived from whatever preset templates exist: each `abilities.vdata_c.template.zst` (what the browser downloads; SHA-256 is checked on the decompressed bytes) and `src/data/presetPassiveFlagOffsets.generated.js`. `npm run derive:templates` makes them; `predev`, `prebuild` and `pretest` run it, so a template changed by `sync:gamebanana` in CI is picked up.
- Binary code uses `Uint8Array`/`DataView` little-endian reads and writes, patches copies, and never mutates source template bytes.
- Browser-reachable files must not import native compiler or tool scripts. Load heavy modules lazily (`vpkWriter.js`, `archiveWriter.js`, `7z-wasm`); zstd/xxhash init is promise-cached.
- Surface user-facing failures through status text and clear `Error` messages at binary, fetch, archive, template and validation boundaries.
- Popular is the only runtime feature that contacts `api.deadlock-api.com`: lazily load heroes and normal-mode item stats while the tab is open, with an explicit hourly-rounded 30-day window. Validate responses, session-cache successful raw rows for 10 minutes, share pending keys, abort after 8 seconds and ignore stale hero results. No guessed fallback or automatic 429 retry. Build/download remain browser-only and independent of the API.
- Stable E2E selectors: `template-gate`, `template-gate-preset`, `template-gate-file`, `template-gate-link`, `gamebanana-template-link`, `preset-template-select`, `selected-count`, `build-download`, `tab-selected`, `tab-popular`, `tab-all`, `tab-weapon`, `tab-spirit`, `tab-vitality`, `popular-hero-select`, `search-input`, `clear-search`, `filter-category-<slug>` (physical, spirit, defense, mobility, disruption, misc), `filter-option-<slugified-filter-id>`, `active-filters`, `active-filter-<slugified-filter-id>`, `clear-filters`, `item-card-${item.id}`, `verification-panel`, `verification-template`, `web-version-state`, `web-version-refresh`, `web-version-build`, `template-gate-web-version`, `template-gate-web-state`, `template-gate-refresh`, `template-gate-status`. Filter-id slugs are lowercase with non-alphanumeric runs replaced by `-` (for example, `Physical/Ammo` → `physical-ammo`).
- Behavior-coupled CSS classes: `is-predicted-hover`, `is-item-hovered`, `is-hover-related`, `item-hover-frame`, `catalog-board`, `catalog-list-board`.
- GameBanana compatibility is decided by generated MD5/SHA-256 metadata, never filenames.
- Web version: `astro.config.mjs` defines one `__WEB_BUILD__` id per build (short commit + build time); `src/pages/version.json.js` publishes it with the GameBanana batch as `${BASE_URL}version.json`. The build panel's Refresh button (`webVersion.js`) fetches it with `no-store` and a cache-busting query, reloads when the id differs (selection and verification persist in localStorage), and reopens the template gate if verification expired. The template gate has the same Refresh; when an uploaded archive fails the SHA-256 check it checks for a newer deployed build and, if one is live, turns the button into Update instead of reloading on its own. Radiance semibold's underscore is a 3-unit sliver, so its `@font-face` in `index.astro` excludes U+005F (file names fall back to a visible underscore); batches still display as `MM/DD`.

## Supporter leaderboard

- The rows are `SUPPORTERS` in `src/components/SupportFooter.jsx`; the strip shows on the Shop and on Removal.
- Treat the user-provided Ko-fi supporters CSV as authoritative for each update and include every row. Show blank, `Anonymous` and equivalent names as `Ko-fi Supporter`.
- Sort by descending `Total`; equal totals share a competition rank and keep CSV order.
- Publish only rank, display name and total USD. Keep every other CSV field out of source, tests, build output and browser output.
- Update the exact E2E leaderboard expectations, verify the built footer, and confirm the deployed Pages result.

## Source and generated files

Edit `src/components/`, `src/lib/`, `src/pages/`, `src/styles/`, `scripts/`, `test/` and `e2e/`. Never hand-edit `src/data/*.generated.js`, `public/templates/`, `public/assets/deadlock/`, `public/assets/removal/` or `test/fixtures/templates/`; change the generators instead. Generated metadata stays `Object.freeze`d. `generate:data` deletes and repopulates `public/assets/deadlock/`, so review its diff.

Never copy a GameBanana filter or template VData into `public/templates/`: newer archives can omit passive-flag fields, so templates are always rebuilt from the current local sources.

The nested `custom-passive/` directory is a gitignored stale copy; do not edit or grep it as source.

Generators assume these local paths. `DEADLOCK_MODS_REPO` replaces the mods checkout (default `F:/Users/FoxOS_User/Desktop/Deadlock-mods-collection`; on 2026-11-06 and 2026-12-11 it was `D:/Deadlock-mods-collection`) and `DEADLOCK_CITADEL` the game's `citadel` folder (default `G:/SteamLibrary/steamapps/common/Deadlock/game/citadel`; on 2026-11-06 and 2026-12-11 it was `F:/SteamLibrary/...`). The e2e specs take the template archive from `CUSTOM_PASSIVE_TEMPLATE_ARCHIVE`; without it they look under the default `G:` citadel and every template-dependent spec fails with ENOENT. If `sr2compiler` exits with "You must install or update .NET" (it targets .NET 9), set `DOTNET_ROLL_FORWARD=Major`.

- `<mods>/abilities/scripts/abilities.vdata`, `abilities2.vdata`, `passive.py`, `active.py`, `active_no_behavior.py`, `inject_stock_external_refs.py`
- `<mods>/sr2compiler/New folder.exe`, `<mods>/.tmp/source2viewer-cli/Source2Viewer-CLI.exe`, `<mods>/vpk cli/vpkeditcli.exe`
- `<citadel>/pak01_dir.vpk` and the English `citadel_gc_mod_names` localization under `<citadel>/resource/localization/`
- the four current GameBanana archives in `<citadel>/addons/` under their GameBanana filenames
- `ffmpeg` on `PATH` for WebP optimization

## Verification

```bash
npm test          # node:test unit/integration
npm run build
npm run test:e2e  # Playwright, http://127.0.0.1:4321/custom-passive/
npm run check     # generate:data + generate:presets + generate:removal + test + build + test:e2e
```

- After `npm run build` or a generator runs next to `npm run dev`, the dev server can fail with "Failed to fetch dynamically imported module .../.vite/deps/7z-wasm.js" (stale dependency cache) or 404 recreated public files. Restart it before trusting a failing e2e run. To test what Pages serves, `npm run build && npm run preview` and point Playwright's `baseURL` at it.
- With `CI` set, Playwright does not reuse a running server and stops on "port already used"; stop the dev server first.
- The `visual` project's baselines in `e2e/__screenshots__/` predate the SHOP · REMOVAL switch and the removal question in the build panel; refresh them (`npx playwright test --project=visual --update-snapshots`) on a machine with the template archive, then review the images.

UI or browser-build changes need at least `npm test`, `npm run build` and `npm run test:e2e`. Generator, template or catalog changes need `npm run check`. Playwright starts `npm run dev -- --host 127.0.0.1`, reuses an existing server outside CI, and uploads `addons/${REQUIRED_GAMEBANANA_TEMPLATE.fileName}`, so that archive must be present.

Prefer real generated data, real template bytes, real VPK round trips and real browser downloads; do not replace them with mocks. Tests use `node:test` with `node:assert/strict` and `@playwright/test`.

### Release checklist (new GameBanana batch)

- **Sync first.** `npm run sync:gamebanana` verifies archive MD5s, computes SHA-256 locally and writes metadata. It refuses downgrades unless `-- --allow-downgrade`, and keeps the current template with `-- --allow-missing-template` only when intended.
- **Put all four archives in `addons/`** under their GameBanana names and check their MD5s against `gamebananaSources.generated.js` (download with `https://gamebanana.com/dl/<fileId>`).
- **Mods repo must match the upload.** `generate:presets` verifies the selections against the GameBanana archives using the mods repo's current scripts. If that fails, the local transforms have moved past the published batch: rebuild and upload first, or use `-- --template-archive <path> --skip-source-archive-verification` only when deliberately shipping ahead of the archives.
- **Run `npm run check`** and commit the generated metadata, templates, fixture and assets together. Running the generators twice should produce no diff.
- **Deploy.** Through a PR (see "Shipping changes"). Pages deploys automatically on every push to `main`; `gh workflow run deploy.yml -R Hantu-Raya/custom-passive` still works for a manual run. CI syncs with `-- --allow-stale-metadata`, which keeps the last verified data if GameBanana is unreachable; never use it for a manual update.

## Property tests (`test/properties/`)

`npm run test:props` runs them (about 5 s; `npm test` includes them). fast-check, seed 20261213 fixed in
`helpers/fc.js`; explore with `FC_SEED=$RANDOM FC_RUNS=2000 npm run test:props`. A failure prints the seed and a shrunk counterexample.

- **Oracles are independent.** `helpers/kv3.js` is a Binary KV3 v5 *writer* (none/lz4/zstd, blobs, aux buffer, type flags) built from the
  format, with its own record of every node's offset; `helpers/lz4.js` is a reference LZ4 encoder; `helpers/vpk.js` parses VPK trees on its own;
  Node's libzstd/zlib verify zstd frames and CRCs.
- **Proven for all inputs generated** (bounds = the arbitraries: trees depth <= 3, <= 5 members, arrays <= 6, blobs <= 40 B, 100-1000 runs each):
  walker nodes/offsets/strings, passive-flag scan/patch round trip, LZ4 round trip and truncation, VPK round trip/ordering/duplicates/data-section,
  CRC-32, compress/uncompress size fields and zstd checksum, GameBanana classifier/URL/retry/fallback state machine, storage loaders, time labels.
- **Template gate (APP-2), under fast-check's scheduler:** `src/lib/templateGateFlow.js` (Removal's gate) runs up to 6 uploads/Refreshes whose
  starts, hashes and version checks complete in any order, following the UI rules (no action while the gate is closed; Refresh ignored during a
  check). The last upload decides the status, and a superseded upload never starts a version check. The Shop's handlers stay in
  `CustomPassiveShop.jsx` but use the same `createActionSequence` guard and `versionCheckFailureMessage` (APP-3, prefix never doubled).
- **Shop layout extraction (DATA-2):** `scripts/lib/shopCss.mjs` resolves every category/tier from random stock-shaped CSS (tier 1 inherits the
  generic label size and a zero margin-bottom; higher tiers missing either are refused).
- **Proven exhaustively over shipped data (finite):** all 484 removal slots, all 255 card selections x with/without Shop file (VPK bytes equal the
  old locale-sorted writer in 7 locales), all 5 clip templates, all 3 preset templates (156 flags each), the item catalog, 12 template-fallback combinations.
- **Shop filters (DATA-1, DATA-3):** `parseShopFilterTree` on generated stock layouts (labels on the button or nested at any depth among
  decoys, extra wrappers, comments; oracle drift refused). `filterItems` over the real catalog: OR of filter sets, groups = their leaves, search
  intersects and is idempotent. `deriveShopFilters` on generated VData records: outputs are stock leaves, unlisted/negative/zero/disabled
  properties and order change nothing, additions then exclusions, _base/m_strBase/_multibase splits derive the same, text KV3 round-trips.
- **No batch literals (SYNC-9):** no file in `test/` or `e2e/` may contain a batch tag from the current metadata (MM_DD or MM/DD, file names
  included). Derive names from the metadata (`archiveOutputFileName`, `WEB_VERSION.batch`); use made-up tags like `99_01` for inputs.
- **Not covered:** UI-1..UI-8 (visual), the Shop gate's own wiring (e2e covers it), anything needing game files or network.
- `helpers/legacyVpkWriter.js` is a frozen copy of the old writer used only to prove byte-identical output; delete it if the format changes on purpose.

