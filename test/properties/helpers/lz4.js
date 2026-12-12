// Reference LZ4 block encoder for tests. It is written from the LZ4 block format spec, independently of
// scripts/lib/lz4Block.mjs: sequences of [token][literal length ext][literals][offset][match length ext].
// `plan` is a list of integers (from fast-check) that steers which back-reference offsets are tried, so
// overlapping matches (offset < length) and far references are both generated.

function pushLength(out, length) {
  let rest = length - 15;
  while (rest >= 255) {
    out.push(255);
    rest -= 255;
  }
  out.push(rest);
}

export function lz4Encode(input, plan = []) {
  const n = input.length;
  const out = [];
  const limit = n - 5; // the last 5 bytes are always literals
  let anchor = 0;
  let i = 0;
  let planIndex = 0;
  const nextPlan = () => (plan.length === 0 ? 0 : plan[planIndex++ % plan.length]);

  const emit = (end, offset, matchLength) => {
    const literalLength = end - anchor;
    const hasMatch = matchLength > 0;
    const token = (Math.min(literalLength, 15) << 4) | (hasMatch ? Math.min(matchLength - 4, 15) : 0);
    out.push(token);
    if (literalLength >= 15) pushLength(out, literalLength);
    for (let k = anchor; k < end; k += 1) out.push(input[k]);
    if (hasMatch) {
      out.push(offset & 0xff, offset >>> 8);
      if (matchLength - 4 >= 15) pushLength(out, matchLength - 4);
    }
  };

  while (i < limit) {
    let bestLength = 0;
    let bestOffset = 0;
    if (i > 0) {
      const random = Math.abs(nextPlan());
      const candidates = [1, 1 + (random % Math.min(i, 65535)), 1 + ((random >>> 4) % Math.min(i, 65535))];
      for (const offset of candidates) {
        if (offset > i) continue;
        let length = 0;
        while (i + length < limit && input[i + length] === input[i + length - offset]) length += 1;
        if (length > bestLength) {
          bestLength = length;
          bestOffset = offset;
        }
      }
    }
    if (bestLength >= 4) {
      emit(i, bestOffset, bestLength);
      i += bestLength;
      anchor = i;
    } else {
      i += 1;
    }
  }
  emit(n, 0, 0);
  return Uint8Array.from(out);
}
