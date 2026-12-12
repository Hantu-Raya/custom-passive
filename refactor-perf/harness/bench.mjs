// Before/after benchmark on two `astro preview` servers, alternating A,B,A,B... so drift hits both sides equally.
//   node scripts/bench/bench.mjs <A base url> <B base url> [runs=5] > result.json
// Per run and side: page weight and request count for / and /removal/ (raw, gzip-estimated; 4 s idle settle after
// load), then first and second "Build & Download" (wall ms from the click that starts the build to the download
// event; bytes of the archive; bytes fetched during the build), for the Shop and for Removal.
import { SCENARIOS, launch, pageWeight } from './harness.mjs';

const [urlA, urlB, runsArg] = process.argv.slice(2);
const runs = Number(runsArg || 5);
const sides = { A: urlA, B: urlB };
const results = { A: [], B: [] };
const browser = await launch();

async function once(base) {
  const out = {};
  out.shop = await pageWeight(browser, base);
  out.removal = await pageWeight(browser, `${base}removal/`);
  const settle = async (page) => { await page.waitForLoadState('networkidle'); };
  const strip = (builds) => builds.map(({ ms, bytes, net }) => ({ ms, bytes, netRaw: net?.raw, netGz: net?.gz, netRequests: net?.requests }));
  out.shopBuilds = strip(await SCENARIOS.shopDefault(browser, base, 2));
  out.removalAutoBuilds = strip(await SCENARIOS.removalAutoWithShopPicks(browser, base, 2));
  out.removalOnlyBuilds = strip(await SCENARIOS.removalOnlyAllCards(browser, base, 2));
  return out;
}

for (let run = 0; run < runs; run += 1) {
  const order = run % 2 === 0 ? ['A', 'B'] : ['B', 'A'];
  for (const side of order) {
    results[side].push(await once(sides[side]));
    process.stderr.write(`run ${run + 1}/${runs} ${side} done\n`);
  }
}
await browser.close();
console.log(JSON.stringify(results));
