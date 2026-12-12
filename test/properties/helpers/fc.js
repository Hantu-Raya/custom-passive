// Shared fast-check configuration. Every property runs with a fixed seed so a failure is reproducible;
// override with FC_SEED / FC_RUNS to explore (e.g. FC_SEED=$RANDOM FC_RUNS=2000 npm run test:props).
import fc from 'fast-check';

export { fc };
export const SEED = Number(process.env.FC_SEED ?? 20261213);
const RUN_SCALE = Number(process.env.FC_RUNS ?? 0);

// check(property, runs): asserts `property` with the project seed. `runs` is the default budget for this property.
export function check(property, runs = 200) {
  fc.assert(property, { seed: SEED, numRuns: RUN_SCALE > 0 ? RUN_SCALE : runs, endOnFailure: false });
}

export const bytesArb = (maxLength = 64) => fc.uint8Array({ minLength: 0, maxLength });

export function concatBytes(...parts) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.byteLength;
  }
  return out;
}

export function bytesEqual(left, right) {
  if (left.byteLength !== right.byteLength) return false;
  for (let i = 0; i < left.byteLength; i += 1) if (left[i] !== right[i]) return false;
  return true;
}
