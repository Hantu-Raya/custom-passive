import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { findDeadlockInstall, readClientVersion, readSteamAppState, steamLibraries } from '../scripts/lib/environment.mjs';
import { formatChecks } from '../scripts/doctor.mjs';

// A Steam install whose libraryfolders.vdf points at a second library that holds Deadlock.
function fakeSteam({ stateFlags = 4 } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'steam-'));
  const steam = path.join(root, 'Steam');
  const library = path.join(root, 'Library');
  mkdirSync(path.join(steam, 'steamapps'), { recursive: true });
  writeFileSync(path.join(steam, 'steamapps/libraryfolders.vdf'), `"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"${steam.replace(/\\/g, '\\\\')}"\n\t}\n\t"1"\n\t{\n\t\t"path"\t\t"${library.replace(/\\/g, '\\\\')}"\n\t}\n}\n`);
  const citadel = path.join(library, 'steamapps/common/Deadlock/game/citadel');
  mkdirSync(citadel, { recursive: true });
  writeFileSync(path.join(citadel, 'pak01_dir.vpk'), '');
  writeFileSync(path.join(citadel, 'steam.inf'), 'ClientVersion=6913\nServerVersion=6913\n');
  writeFileSync(path.join(library, 'steamapps/appmanifest_1422450.acf'), `"AppState"\n{\n\t"appid"\t\t"1422450"\n\t"StateFlags"\t\t"${stateFlags}"\n\t"buildid"\t\t"27334807"\n}\n`);
  return { steam, library, citadel };
}

test('Deadlock is found in any Steam library listed in libraryfolders.vdf', (t) => {
  const { steam, library, citadel } = fakeSteam();
  const previous = process.env.STEAM_PATH;
  process.env.STEAM_PATH = steam;
  t.after(() => { if (previous === undefined) delete process.env.STEAM_PATH; else process.env.STEAM_PATH = previous; });
  const slash = (value) => value.replace(/\\/g, '/');
  assert.ok(steamLibraries().includes(slash(library)));
  const install = findDeadlockInstall();
  assert.equal(install.citadel, slash(citadel));
  assert.equal(readClientVersion(install.citadel), 6913);
  assert.deepEqual(readSteamAppState(install.manifest), { stateFlags: 4, buildId: '27334807', updating: false });
});

test('Steam state other than "fully installed" reads as updating', () => {
  const { library } = fakeSteam({ stateFlags: 1026 });
  assert.equal(readSteamAppState(path.join(library, 'steamapps/appmanifest_1422450.acf')).updating, true);
  assert.equal(readSteamAppState(path.join(library, 'missing.acf')), null);
});

test('doctor prints one line per check, with the fix on failures only', () => {
  const text = formatChecks([
    { id: 'game', ok: true, required: true, detail: 'Deadlock 6913' },
    { id: 'ffmpeg', ok: false, required: true, detail: 'ffmpeg not found', fix: 'Install ffmpeg' },
    { id: 'clean-tree', ok: false, required: false, detail: '3 changed paths', fix: 'Commit or stash first' }
  ]);
  assert.deepEqual(text.split('\n'), [
    'ok   game             Deadlock 6913',
    'FAIL ffmpeg           ffmpeg not found -> Install ffmpeg',
    'warn clean-tree       3 changed paths -> Commit or stash first'
  ]);
});
