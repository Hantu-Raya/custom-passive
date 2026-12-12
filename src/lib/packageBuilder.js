import { PASSIVE_FLAG_TYPE_OFFSETS } from '../data/passiveFlagOffsets.generated.js';
import { buildPassiveVdataBytes } from './passiveFlagTemplate.js';
import { compressSource2Resource, decompressZstdBytes } from './source2ResourceCompression.js';
import { sha256Hex } from './bytes.js';

export const OUTPUT_VDATA_PATH = 'scripts/abilities.vdata_c';

const templatePromises = new Map();


// Preset templates ship twice: <path>.zst (what the browser downloads, about 17% smaller than gzip) and the raw
// <path> (tests, scripts, and the fallback if the .zst is missing). Both give the same bytes, checked by SHA-256.
async function fetchTemplateBytes(templatePath, label) {
  const templateUrl = `${import.meta.env.BASE_URL}${templatePath}`;
  const packed = await fetch(`${templateUrl}.zst`).catch(() => null);
  if (packed?.ok) {
    return new Uint8Array(await decompressZstdBytes(new Uint8Array(await packed.arrayBuffer())));
  }
  const response = await fetch(templateUrl);
  if (!response.ok) throw new Error(`Failed to load ${label} template (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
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
