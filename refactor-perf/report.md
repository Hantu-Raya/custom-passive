All eight items are done and committed on `refactor-perf` (nine commits, one per item, plus a bench-harness tweak). The extracted VPK bytes are identical before and after for all four scenarios I built. `npm test` (167 tests) and `npm run build` pass, and the removal e2e spec passes 14/14.

## Golden equality

`scripts/bench/golden.mjs` drives `astro preview` in Chromium like a user would. It downloads each `.7z`, extracts it with the repo's own extractor and hashes the VPK. I ran it on the baseline build (`ceedbe4`) and on the final build. The baseline is stable: it gave the same hashes on two runs.

```
EQUAL  shopDefault              filter_for_passive_items_12_11.7z   pak04_dir.vpk 470417B  f570817f2871b529
EQUAL  shopPlusAllRemovals      filter_for_passive_items_12_11.7z   pak04_dir.vpk 756748B  515a5e802d63f64e
EQUAL  removalAutoWithShopPicks filter_for_passive_items_12_11.7z   pak04_dir.vpk 756748B  f86130c759f986b2
EQUAL  removalOnlyAllCards      removal_trooper_effects_12_11.7z    pak06_dir.vpk 286362B  26048363b3f75c8f
```

- **Scenarios:** "Shop + all removals" runs two ways, through the Shop-to-Removal handoff and through Removal's automatic build. The automatic path is the one the abilities fusion changes.
- **Fusion unit test:** `test/fusedAbilitiesPatch.test.js` compares the old compress → patch → recompress path with the new blank-then-compress path on all three preset templates. The bytes match.
- **Screenshots:** both pages at 1600×900 are pixel-identical to before after the font change, apart from 18 pixels on a button border that also differ between two baseline runs.
- **Archive bytes:** the `.7z` is not byte-stable, because 7z stores a timestamp. Archive sizes did match, and the VPK inside is what the hashes compare.

## Results

Five runs per side, alternating, on `astro preview`. Gzip is estimated by compressing each response (images and woff2 counted raw). The variance was tiny: weights and bytes were identical across runs. The ranges below are for timings only.

| | before | after |
|---|---|---|
| `/` load: requests / raw / gzip-est | 242 / 2715 KB / 2029 KB | 80 / 764 KB / 571 KB |
| `/` after first pointer input | 242 / 2029 KB gz | 84 / 787 KB gz |
| `/removal/` load: requests / raw / gzip-est | 30 / 1118 KB / 576 KB | 28 / 412 KB / 318 KB |
| Shop build #1: ms, median [range] | 353 [342–364] | 288 [282–296] |
| Shop build #2 | 219 [212–239] | 176 [175–179] |
| Removal auto build #1 | 567 [552–706] | 421 [416–430] |
| Removal auto build #2 | 435 [405–886] | 291 [283–301] |
| Removal-only build #1 | 202 [200–219] | 207 [198–424] |
| Removal-only build #2 | 140 [130–151] | 104 [100–115] |
| Fetched during build #1, gzip-est (Shop / auto / removal-only) | 1310 / 1427 / 961 KB | 1237 / 1360 / 972 KB |
| Fetched during build #2 (Shop / auto / removal-only) | 745 / 654 / 654 KB | 91 / 0 / 0 KB |

- **Hover art:** the "after first pointer input" row counts the hover art, which now loads on the first input instead of at first paint.
- **Removal-only build #1:** unchanged. It now fetches about 11 KB gz more, because the lazy chunks and slot data moved from page load to Build.
- **Localhost caveat:** this ran on localhost, so latency and bandwidth cost nothing. The saved bytes will matter more on a real connection than these timings show.
- **Limiter:** first-build time is CPU. The costs are the zstd-10 compress, the 7z `-mx=9` pass and wasm compile, and the template fetch is free on localhost. Removal-only is almost entirely the 7z step, which I can't speed up without changing the `.7z` bytes. Page weight was limited by the Shop's 156 icons and 12 fonts. The remaining Shop weight is the 40 selected icons plus the 7 Removal prompt icons.

## Per item

1. **7z-wasm reuse:** one instance per page. A failed run drops the instance. The baseline refetched the 1.65 MB `7zz.wasm` on every click. Later builds now fetch nothing, and a test covers repeated archive writes and a bad archive.
2. **Fonts:** all 12 files are now subset woff2, about 151 KB in total. Names, weights and the radiance-semibold `unicode-range` are unchanged, and the generators now write woff2 through `scripts/subset-font.py`. Every string the site renders is static ASCII plus a few symbols the fonts lack, so Latin-1 + General Punctuation covers it.
3. **Tooltip art and icons:** the three tooltip headers and the star mask load on the first pointer or key input. The icon preload is now per tab, triggered by hover, focus or opening the tab.
4. **Fused abilities patch:** Removal's automatic build now blanks the abilities vdata before its single compression.
5. **Chunk split:**
   - New `shopStorage.js` keeps the saved-pick helpers out of the build code.
   - The Shop lazy-loads `packageBuilder` and `presetOffsets`.
   - `npcRemoval` is split into meta (loaded with the page) and units (loaded lazily at Build). `NPC_REMOVAL` stays as an aggregator for tests and scripts.
   - `presetTemplates` uses a generated id list instead of the item catalog.
   - `PASSIVE_FLAG_TYPE_OFFSETS` has its own module and is re-exported, so tests still work.
   - `test/generatedData.test.js` proves the committed files equal the generators' output.
   - JS per page: Shop 346 → 214 KB raw, Removal 298 → 81 KB raw.
6. **Precomputed offsets:** done. They are generated offline from the committed templates, with no game files. `test/presetOffsetsPrecomputed.test.js` proves they equal the runtime scan for every preset. Build uses them only while the template SHA matches, and falls back to the scan otherwise.
7. **Dead weight:**
   - A small plugin in `astro.config.mjs` removes the hashed wasm copies from `dist`, which is now 13 MB, down from 16 MB.
   - The 7 unused images (292 KB) are deleted, and the generator and the shopLayout test list no longer name them.
   - The reference grep for all 7 names across the whole repo exits 1 with 0 matching lines.
   - I also audited every file under `public/assets`. Only the dynamically named card textures lack a literal reference.
8. **zstd templates:** done, with no game files needed. Each preset gets a `.zst` of 392 KB, against 472 KB gzipped for the raw template. The SHA is still checked on the decompressed bytes. The raw templates stay in `public/` for tests and as a fallback, so the deploy is about 1.2 MB larger.

## Not done

- **Store-mode 7z (item 9):** it changes the downloaded `.7z` bytes, so it breaks "no changed output".
- **Splitting `global.css` (46 KB, about 10 KB gz) off Removal:** it is shared with the template gate, and I couldn't safely check the CSS ordering without the visual specs.
- **Removal's small templates as `.zst`:** the gain would be about 4 KB, so I left them.

## Tests

- **e2e project:** 26 passed, 46 failed. The failures are exactly the same 46 on the baseline, all `ENOENT` for `templete_12_11.7z`.
- **Visual project:** 5 failed, 1 passed, on both baseline and final. The same missing archive causes the failures.
- **Removal spec:** 14/14 pass.

## Things for the other agent and for you

- **`edit.slots` / `edit.patch`:** both now need `await loadRemovalUnits()` first. I added it at the top of `test/removalEdits.test.js`. `test/properties` or anything else that reads them synchronously needs the same call.
- **`source2ResourceCompression.js`:** I added one export, `decompressZstdBytes`. It isn't on your do-not-edit list.
- **`AGENTS.md`:** I left it alone. Its wasm and font notes still read correctly, but a line about woff2 and the new generator scripts would help.
- **Scratch files:** the benchmark JSON, golden JSONs and e2e logs are in `D:/web/`. The temporary baseline worktree is removed, and `ceedbe4` rebuilds it.