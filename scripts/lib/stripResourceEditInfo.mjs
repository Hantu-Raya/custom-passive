// Returns a copy of a compiled resource without its RED2 block-table entry, or null when it has none.
// Source2Viewer (19.2 through 20.0 and master as of 2026-10-14) cannot read KV3 value type 26, which
// Deadlock 6779 textures use in their RED2 edit-info block, so it skips those textures. The pixels live
// in DATA and the streamed tail, so a copy with the RED2 entry dropped from the block table decodes.
export function stripResourceEditInfo(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tableStart = 8 + view.getUint32(8, true);
  const count = view.getUint32(12, true);
  const out = bytes.slice();
  const outView = new DataView(out.buffer);
  let kept = 0;
  for (let index = 0; index < count; index += 1) {
    const entry = tableStart + index * 12;
    if (String.fromCharCode(...bytes.subarray(entry, entry + 4)) === 'RED2') continue;
    const target = tableStart + kept * 12;
    const absoluteOffset = entry + 4 + view.getUint32(entry + 4, true);
    out.set(bytes.subarray(entry, entry + 4), target);
    outView.setUint32(target + 4, absoluteOffset - (target + 4), true);
    outView.setUint32(target + 8, view.getUint32(entry + 8, true), true);
    kept += 1;
  }
  if (kept === count) return null;
  outView.setUint32(12, kept, true);
  return out;
}
