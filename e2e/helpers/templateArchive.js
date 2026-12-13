// The GameBanana template archive the Shop and Removal gates ask for. The specs upload it, so they need a local copy.
// Found without any setting: CUSTOM_PASSIVE_TEMPLATE_ARCHIVE if set, else the copy `npm run sync:gamebanana` keeps in
// .tmp/gamebanana/<mod>/<fileId>/, else the game's addons folder in any Steam library.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { GAMEBANANA_MOD_SOURCE, REQUIRED_GAMEBANANA_TEMPLATE_SOURCE } from '../../src/data/gamebananaSources.generated.js';

const DEADLOCK_ADDONS = 'steamapps/common/Deadlock/game/citadel/addons';

// Steam library roots from libraryfolders.vdf, plus the default install. Missing files mean none found.
function steamLibraries() {
  const roots = new Set();
  const steam = [process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Steam'), 'C:/Program Files (x86)/Steam'].filter(Boolean);
  for (const root of steam) {
    roots.add(root);
    const vdf = path.join(root, 'steamapps/libraryfolders.vdf');
    if (!existsSync(vdf)) continue;
    for (const match of readFileSync(vdf, 'utf8').matchAll(/"path"\s+"([^"]+)"/g)) roots.add(match[1].replace(/\\\\/g, '/'));
  }
  return [...roots];
}

export function templateArchiveCandidates() {
  const { fileName, fileId } = REQUIRED_GAMEBANANA_TEMPLATE_SOURCE;
  return [
    process.env.CUSTOM_PASSIVE_TEMPLATE_ARCHIVE,
    path.resolve('.tmp/gamebanana', String(GAMEBANANA_MOD_SOURCE.id), String(fileId), fileName),
    ...steamLibraries().map((root) => path.join(root, DEADLOCK_ADDONS, fileName))
  ].filter(Boolean);
}

// The first candidate that exists. Throws with every place it looked and the command that fixes it.
export function requiredTemplateArchive() {
  const candidates = templateArchiveCandidates();
  const found = candidates.find((candidate) => existsSync(candidate));
  if (found) return found;
  throw new Error([
    `No local copy of ${REQUIRED_GAMEBANANA_TEMPLATE_SOURCE.fileName}. Run \`npm run sync:gamebanana\` to download it, or set CUSTOM_PASSIVE_TEMPLATE_ARCHIVE.`,
    'Looked in:',
    ...candidates.map((candidate) => `  ${candidate}`)
  ].join('\n'));
}
