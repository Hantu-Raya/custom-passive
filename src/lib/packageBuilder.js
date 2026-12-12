import { PASSIVE_FLAG_TYPE_OFFSETS } from '../data/passiveFlagOffsets.generated.js';
import { buildPassiveVdataBytes } from './passiveFlagTemplate.js';
import { compressSource2Resource, decompressZstdBytes } from './source2ResourceCompression.js';
import { sha256Hex } from './bytes.js';

export const OUTPUT_VDATA_PATH = 'scripts/abilities.vdata_c';

const templatePromises = new Map();


// The browser downloads <path>.zst, derived from the template at build time (scripts/generate-template-zst.mjs).
// The SHA-256 check in loadTemplateBytes runs on the decompressed bytes, so a stale .zst fails loudly.
async function fetchTemplateBytes(templatePath, label) {
  const response = await fetch(`${import.meta.env.BASE_URL}${templatePath}.zst`);
  if (!response.ok) throw new Error(`Failed to load ${label} template (${response.status})`);
  return new Uint8Array(await decompressZstdBytes(new Uint8Array(await response.arrayBuffer())));
}

export async function loadTemplateBytes({ templatePath, templateSha256, label = 'abilities.vdata_c' }) {
  const cacheKey = `${templatePath}:${templateSha256 || ''}`;
  if (!templatePromises.has(cacheKey)) {
    templatePromises.set(cacheKey, fetchTemplateBytes(templatePath, label).then(async (bytes) => {
      if (templateSha256) {
        const actualSha256 = await sha256Hex(bytes);
        if (actualSha256 !== templateSha256) {
          throw new Error(`${label} template SHA-256 mismatch: got ${actualSha256}, expected ${templateSha256}`);
        }
      }
      return bytes;
    }).catch((error) => {
      templatePromises.delete(cacheKey);
      throw error;
    }));
  }
  return templatePromises.get(cacheKey);
}


export function buildCustomPassivePackage({ templateBytes, selectedItemIds, offsets = PASSIVE_FLAG_TYPE_OFFSETS }) {
  const sortedSelectedItemIds = [...new Set(selectedItemIds || [])].sort();
  const vdataBytes = buildPassiveVdataBytes({
    templateBytes,
    selectedItemIds: sortedSelectedItemIds,
    offsets
  });
  return {
    files: [{ path: OUTPUT_VDATA_PATH, bytes: vdataBytes }],
    selectedItemIds: sortedSelectedItemIds,
    vdataBytes
  };
}


export async function buildCompressedCustomPassivePackage(options) {
  const built = buildCustomPassivePackage(options);
  const compressedVdataBytes = await compressSource2Resource(built.vdataBytes);
  return {
    ...built,
    files: [{ path: OUTPUT_VDATA_PATH, bytes: compressedVdataBytes }],
    vdataBytes: compressedVdataBytes,
    uncompressedVdataBytes: built.vdataBytes
  };
}
