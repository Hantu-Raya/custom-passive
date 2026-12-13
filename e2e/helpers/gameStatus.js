import { readFileSync } from 'node:fs';
import { GAME_STATUS_URL, GAMETRACKING_STEAM_INF_URL } from '../../src/lib/gameStatus.js';

const manifest = JSON.parse(readFileSync(new URL('../../src/data/gameManifest.generated.json', import.meta.url), 'utf8'));
export const GAME_BUILDS = Object.fromEntries(Object.entries(manifest.sections).map(([section, value]) => [section, value.clientVersion]));

// A status the watcher would publish for this manifest right now; `fields` override it.
export function gameStatus(fields = {}) {
  return {
    format: 1, checkedAt: new Date().toISOString(), gt: { commit: 'e2e', time: null, build: GAME_BUILDS.removal }, builtFor: GAME_BUILDS,
    state: 'current', staleCards: [], shop: { state: 'current', upstream: false }, changes: [], disabledCards: [], ...fields
  };
}

// Keeps every test off the network: the status is current unless `status` says otherwise (null: missing), and
// GameTracking answers `steamInfBuild` (null: unreachable).
export async function mockGameStatus(page, { status = gameStatus(), steamInfBuild = null } = {}) {
  await page.route(GAME_STATUS_URL, (route) => (status ? route.fulfill({ json: status }) : route.fulfill({ status: 404, body: '' })));
  await page.route(GAMETRACKING_STEAM_INF_URL, (route) => (steamInfBuild ? route.fulfill({ body: `ClientVersion=${steamInfBuild}\n` }) : route.abort()));
}
