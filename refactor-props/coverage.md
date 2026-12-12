# Property and invariant coverage

## Table: bug/invariant → test → status → mutant that failed it
All test files are under `test/properties/`. Every mutant was run once with seed 20261213 and reverted, none committed. The "failed first" test is the first to go red.

| Id | Test file : test | Status | Mutant (failed first) |
|---|---|---|---|
| BIN-1/2/3 | `kv3Walker.properties.test.js`: the four BIN tests | held | read count at 60; blob → fail; trailer ignores blob words (all failed `V1` first) |
| V1 | `V1-scan-header-offset.properties.test.js` | counterexample found + fixed | — |
| V1 extras | same file | found while fixing: the scanner also rejected empty-string ids and blob nodes | — |
| BIN-11 | `passiveFlags.properties.test.js` | held | complete-check disabled; offset+1 (failed `V1`) |
| V5 | `V5-string-flag-words.properties.test.js` | counterexample + fixed | — |
| V6 | `V6-flag-type-bit.properties.test.js` | counterexample + fixed | — |
| BIN-4/5 | `lz4.properties.test.js` | held | overlap copy via `set` (failed `BIN-7`); size check removed (failed `BIN-5`) |
| crc32 | `vpk.properties.test.js` | held | poly changed |
| VPK round trip / header / corruption | `vpk.properties.test.js` | held | `fileDataSize+1` (failed `V10`'s padding test); entry CRC^1 (failed the V11 exhaustive test) |
| V8 | `V8-duplicate-paths.properties.test.js` | counterexample + fixed | — |
| V9 | `V9-typed-array-views.properties.test.js` | counterexample + fixed | — |
| V10 | `V10-entry-outside-data-section.properties.test.js` | counterexample + fixed | — |
| V11 | `V11-locale-independent-order.properties.test.js` | counterexample + fixed; shipped bytes proven identical | — |
| BIN-7 | `BIN7-blob-resource-round-trip.properties.test.js` | counterexample (synthetic + all 5 clips) + fixed | — |
| BIN-10 | `compression.properties.test.js` | held | header 84 +1; checksum bit not set |
| zstd flag | `zstd-checksum-flag.properties.test.js` | counterexample + fixed | — |
| APP-5 | `removalSelection.properties.test.js` | held | dedupe removed (failed `V13` first); alias lookup removed |
| APP-6 | same file | held | "keep saved" branch removed |
| V13 | `V13-load-sorted.properties.test.js` | counterexample + fixed | — |
| APP-1 | `webVersion.properties.test.js` | held | `ceil`→`floor` |
| V15 | same file | held (`builtAt` must be present, as documented) | `builtAt` check removed |
| V14 | `V14-labels-total.properties.test.js` | counterexample + fixed | — |
| V16 | `V16-newer-means-newer.properties.test.js` | **contract, not a bug** (fix reverted: a deployed build older than the page is a rollback, and open pages must reload; e2e agrees) | the reverted builtAt-ordering logic (counterexample: equal builtAt, different buildId) |
| APP-9 | `templateVerification.properties.test.js` | held | no `removeItem`; expiry check weakened |
| V12 | `V12-blocked-storage.properties.test.js` | counterexample + fixed | — |
| APP-4 | `shopPicks.properties.test.js` | held | preset ignored; invalid id stored |
| popularItems | `popularItems.properties.test.js` | held | window `ceil`; 22%→25% and cache TTL `<=` survived, oracles strengthened, both now killed |
| H1 | `H1-handoff-rejects-empty.properties.test.js` | counterexample + fixed (new finding) | — |
| SYNC-1..6 | `gamebananaSync.properties.test.js` | held | hex `{4,6}`; 520 removed; `append` for `set`; attempts without `max(1)`; stale-flag check dropped; generated fallback made writable |
| SYNC year wrap | `SYNC-year-wrap.properties.test.js` | new violation + fixed | year ignored |
| BIN-8 | `bin8-strip-edit-info.properties.test.js` | held (needed extraction) | relative offset not rebased |
| BIN-6 | `clips.properties.test.js` | held | field 52 not updated; scale byte off by one |
| BIN-12 / APP-7 | `removalData.invariants.test.js` | held | `stringId` check disabled |
| SYNC-8, V2, V4/V6, BIN-9, catalog | `shippedTemplates.invariants.test.js` | held (V2 kept as a documented finding) | — |
| SYNC-7, SYNC-10 | `staticScans.test.js` | held (`node --check` plus a literal-date scan) | — |

Each "counterexample + fixed" row has its own commit with the failing property and the fix together. The "—" rows were run against the old code (stash or old logic) rather than with a mutant.

## Byte-identical proof
- **V11:** the old `vpkWriter` is frozen as `helpers/legacyVpkWriter.js`. 254 path sets (127 card selections, with and without the Shop file) built from the real patched bytes come out equal to it, byte for byte, in 7 locales: default, en-US, de, sv, tr, lt, da.
- **V8/V9/V10, `source2*`, walker, passive scan:** the old VPK writer is checked as above. The preset-template scans and the shipped-template invariants are covered by the shipped-template tests, and the full suite still passes.
- **Scan speed:** `readPassiveFlagTemplate` on the real template went from about 36 ms to about 60 ms, and `readPassiveFlagSelectedItemIds` from about 44 ms to about 73 ms.
- **Not byte-compared:** compress/uncompress output for the real templates (the unchanged template sha-256 pins cover the shipped files).

## Fixes beyond your list
- **SYNC year wrap (found, fixed):** batch tags are `MM_DD` with no year and were ranked `MM*100+DD`. After New Year, `01_05` ranks below `12_28`, so the sync would keep picking December and refuse January's batch as a "downgrade". The current batch is `12_11`, so this lands within weeks. Tags are now dated by upload year; ordering within a year is unchanged.
- **V5:** a string-flag template without both `"true"` and `"false"` in its table is now rejected when read for patching.
- **V6:** a flag whose type byte carries the 0x80 bit is now rejected.
- **BIN-7:** `uncompressSource2Resource` now throws when the header says the resource has blobs, instead of silently dropping them.
- **H1:** the build handoff no longer stores or returns a zero-byte build.
- **V14:** `formatTimeLeft`/`describeAge` caps and fallbacks are my choices: non-numbers read like 0 (1m), counts cap at 99h 59m, unknown or absurd ages read "a while ago". Please confirm these are the texts you want.
- **V8 scope:** duplicates are rejected case-insensitively, not just on exact path match, since Source 2 looks VPK paths up case-insensitively. This is a stricter contract than "exact duplicates only".
- **V16 rule:** a deployed build is "newer" only if its `builtAt` is later; when either time is unknown, any other build still counts.

## Findings kept, not fixed
- **V2/V3/V4:** the static offset table only fits the passive-only preset. Re-importing a build from the other presets, or from Shop output (zstd), still misparses. This lives in `filterImport.js`, which I don't own.
- **BIN-10 / stale field 52:** field 52 stays stale after uncompress (297926 versus 2365578 for the real templates). Fixing it would change shipped template hashes. The test documents the exact set of header fields that differ.
- **CRC:** `readVpk` does not verify entry CRCs. I left it as is, since the game doesn't force it and real mod VPKs come from other tools.
- **Verification record expiry:** the stored expiry isn't capped at now + 12h.
- **Gate re-opens when storage is blocked:** `RemovalPage` calls `storeTemplateVerification()` and then immediately `loadStoredTemplateVerification()`. With blocked storage the gate reopens, because the page can't see the in-memory expiry.


## Integrator changes after the agent run

- **V9 (passiveFlagTemplate, removalEdits) and BIN-12 (blankStringSlots validates every slot before writing):** fixed in files the agent did not own. Their two `todo` tests are now real tests; both fail on the old code and pass on the new one.
- **V16 reverted,** see the row above. The property now pins "update ⇔ buildId differs".

## Judge review of bug → test coverage

The rubric was frozen before any test was read. It covered 27 of the 34 node-testable bugs (those whose tests name the id): 24 got `property`, 2 `weaker` and 1 `example`. I read all 4 flags:

- **BIN-9, SYNC-8:** exhaustive over the 3 shipped templates, which is the whole finite domain. Accepted.
- **SYNC-4:** covered by the `SYNC-2/4` test, which runs NaN, ±Infinity, −3, 0, 2.7, "5" and more through both retry paths. The judge's unit missed it because the title names "SYNC-2/4". Accepted.
- **SYNC-7:** genuinely weaker. `node --check` finds syntax errors, not unresolved identifiers. Kept as a known gap.

Of the 7 ids no test names:

- **APP-8:** covered by the exhaustive 127-selection test, which asserts the exact output path set.
- **Not covered:** APP-2 and APP-3 need an extraction out of `CustomPassiveShop.jsx`. DATA-1 and DATA-3 rely on the existing example tests. DATA-2 and SYNC-9 have none.
