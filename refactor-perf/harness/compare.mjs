// node scripts/bench/compare.mjs before.json after.json : exit 1 unless every scenario's VPK hashes are equal.
import { readFileSync } from 'node:fs';
const [a, b] = process.argv.slice(2).map((file) => JSON.parse(readFileSync(file, 'utf8')));
let failed = false;
for (const name of Object.keys(a)) {
  const before = JSON.stringify(a[name].vpks);
  const after = JSON.stringify(b[name]?.vpks);
  const same = before === after && a[name].fileName === b[name]?.fileName;
  failed ||= !same;
  console.log(`${same ? 'EQUAL    ' : 'DIFFERENT'} ${name}: ${a[name].fileName} ${a[name].vpks.map((v) => `${v.name} ${v.size}B ${v.sha256.slice(0, 16)}`).join(', ')}`);
  if (!same) console.log(`  before ${before}\n  after  ${after}`);
}
process.exit(failed ? 1 : 0);
