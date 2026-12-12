// Writes <template>.zst next to each preset's committed abilities.vdata_c.template. The browser downloads the .zst
// (about 17% smaller than the gzip the host would send) and decompresses it with the zstd wasm it already loads for
// Build; the SHA-256 check stays on the decompressed bytes. Needs no game files. Not committed: `npm run derive:templates` (prebuild, pretest, predev) regenerates it from whatever templates exist.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { constants, zstdCompressSync, zstdDecompressSync } from 'node:zlib';
import { PRESET_TEMPLATES } from '../src/lib/presetTemplates.js';

for (const preset of PRESET_TEMPLATES) {
  const file = new URL(`../public/${preset.templatePath}`, import.meta.url);
  const raw = new Uint8Array(await readFile(file));
  const sha256 = createHash('sha256').update(raw).digest('hex');
  if (sha256 !== preset.templateSha256) throw new Error(`${preset.id}: template is ${sha256}, expected ${preset.templateSha256}`);
  const packed = zstdCompressSync(raw, { params: { [constants.ZSTD_c_compressionLevel]: 19 } });
  if (!Buffer.from(zstdDecompressSync(packed)).equals(Buffer.from(raw))) throw new Error(`${preset.id}: zstd round trip failed`);
  await writeFile(new URL(`${file.href}.zst`), packed);
  console.log(`${preset.id}: ${raw.length} -> ${packed.length} bytes`);
}
