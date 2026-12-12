import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PRESET_TEMPLATES } from '../src/lib/presetTemplates.js';
import { decompressZstdBytes } from '../src/lib/source2ResourceCompression.js';

// The browser downloads <template>.zst and decompresses it with the zstd wasm (the same module Build compresses with).
test('every preset template.zst decompresses, with the wasm decoder, to the exact verified template', async () => {
  for (const preset of PRESET_TEMPLATES) {
    const file = new URL(`../public/${preset.templatePath}`, import.meta.url);
    const raw = new Uint8Array(await readFile(file));
    const packed = new Uint8Array(await readFile(new URL(`${file.href}.zst`)));
    assert.ok(packed.byteLength < raw.byteLength / 5, `${preset.id} is compressed`);
    const unpacked = new Uint8Array(await decompressZstdBytes(packed));
    assert.ok(Buffer.from(unpacked).equals(Buffer.from(raw)), `${preset.id} bytes`);
    assert.equal(createHash('sha256').update(unpacked).digest('hex'), preset.templateSha256, `${preset.id} sha256`);
  }
});
