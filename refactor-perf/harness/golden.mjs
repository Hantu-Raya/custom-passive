// Golden equality: build the same selections on a deployed build (astro preview) and print the SHA-256 of each
// extracted VPK. Run it on two builds and diff the output (compare.mjs).
//   node scripts/bench/golden.mjs http://127.0.0.1:4401/custom-passive/ > before.json
import { SCENARIOS, launch, vpkHashes } from './harness.mjs';

const base = process.argv[2];
if (!base) throw new Error('usage: golden.mjs <base url ending in /custom-passive/>');
const browser = await launch();
const out = {};
for (const [name, scenario] of Object.entries(SCENARIOS)) {
  const [build] = await scenario(browser, base, 1);
  out[name] = { fileName: build.fileName, vpks: await vpkHashes(build.archive, build.fileName) };
}
await browser.close();
console.log(JSON.stringify(out, null, 2));
