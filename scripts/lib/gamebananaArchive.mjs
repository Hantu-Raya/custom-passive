// A GameBanana archive on this machine: the copy `npm run sync:gamebanana` keeps in .tmp/gamebanana/<mod>/<fileId>/,
// else the game's addons folder. Throws with every place it looked and the fix.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { GAMEBANANA_MOD_SOURCE } from '../../src/data/gamebananaSources.generated.js';

export function gameBananaArchiveCandidates({ fileName, fileId }, citadel) {
  return [
    fileId && path.resolve('.tmp/gamebanana', String(GAMEBANANA_MOD_SOURCE.id), String(fileId), fileName),
    citadel && path.join(citadel, 'addons', fileName)
  ].filter(Boolean);
}

export function findGameBananaArchive(source, citadel) {
  const candidates = gameBananaArchiveCandidates(source, citadel);
  const found = candidates.find((candidate) => existsSync(candidate));
  if (found) return found;
  throw new Error([`No local copy of ${source.fileName}. Run \`npm run sync:gamebanana\` to download it.`, 'Looked in:', ...candidates.map((candidate) => `  ${candidate}`)].join('\n'));
}
