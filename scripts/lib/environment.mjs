// Where the generators find the game, the mods repo and their tools, with no settings needed on a normal Windows
// machine. Order for each: the environment variable, then detection, then the old fixed default (kept so an error
// message still names a path). `findEnvironment()` never throws; `doctor` reports what is missing and how to fix it.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const DEADLOCK_APP_ID = 1422450;
const LEGACY_CITADEL = 'G:/SteamLibrary/steamapps/common/Deadlock/game/citadel';
const LEGACY_MODS_REPO = 'F:/Users/FoxOS_User/Desktop/Deadlock-mods-collection';

// The resource compiler in the mods repo targets an older .NET than most machines have; roll forward like the
// mods repo's own wrappers do. Set once, inherited by every child process.
process.env.DOTNET_ROLL_FORWARD ??= 'Major';

const slash = (value) => String(value).replace(/\\/g, '/').replace(/\/$/, '');

function steamRoots() {
  const roots = [];
  if (process.env.STEAM_PATH) roots.push(process.env.STEAM_PATH);
  if (process.platform === 'win32') {
    for (const key of ['HKCU\\Software\\Valve\\Steam', 'HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam']) {
      try {
        const out = execFileSync('reg', ['query', key], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        const match = out.match(/(?:SteamPath|InstallPath)\s+REG_SZ\s+(.+)/);
        if (match) roots.push(match[1].trim());
      } catch {
        // No such key.
      }
    }
    roots.push('C:/Program Files (x86)/Steam');
  } else {
    roots.push(path.join(process.env.HOME || '', '.steam/steam'), path.join(process.env.HOME || '', '.local/share/Steam'));
  }
  return [...new Set(roots.map(slash))];
}

// Every Steam library folder (from libraryfolders.vdf), the Steam install first.
export function steamLibraries() {
  const libraries = [];
  for (const root of steamRoots()) {
    libraries.push(root);
    const vdf = path.join(root, 'steamapps/libraryfolders.vdf');
    if (!existsSync(vdf)) continue;
    for (const match of readFileSync(vdf, 'utf8').matchAll(/"path"\s+"([^"]+)"/g)) libraries.push(slash(match[1].replace(/\\\\/g, '\\')));
  }
  return [...new Set(libraries)];
}

// The Steam library holding Deadlock: { library, citadel, manifest } or null.
export function findDeadlockInstall() {
  for (const library of steamLibraries()) {
    const manifest = path.join(library, `steamapps/appmanifest_${DEADLOCK_APP_ID}.acf`);
    const citadel = path.join(library, 'steamapps/common/Deadlock/game/citadel');
    if (existsSync(manifest) && existsSync(path.join(citadel, 'pak01_dir.vpk'))) return { library, citadel: slash(citadel), manifest: slash(manifest) };
  }
  return null;
}

export function readClientVersion(citadel) {
  const inf = path.join(citadel, 'steam.inf');
  if (!existsSync(inf)) return null;
  const match = readFileSync(inf, 'utf8').match(/^\s*ClientVersion\s*=\s*(\d+)\s*$/m);
  return match ? Number(match[1]) : null;
}

// Steam's own view of the install: StateFlags 4 is "fully installed"; anything else means an update is pending or
// running. Returns { stateFlags, buildId, updating } or null when there is no manifest.
export function readSteamAppState(manifestPath) {
  if (!manifestPath || !existsSync(manifestPath)) return null;
  const text = readFileSync(manifestPath, 'utf8');
  const field = (name) => text.match(new RegExp(`"${name}"\\s+"([^"]*)"`))?.[1];
  const stateFlags = Number(field('StateFlags'));
  return { stateFlags, buildId: field('buildid') || null, updating: stateFlags !== 4 };
}

function findModsRepo(repoRoot) {
  const candidates = [
    process.env.DEADLOCK_MODS_REPO,
    path.resolve(repoRoot, '..', 'Deadlock-mods-collection'),
    path.resolve(repoRoot, '..', '..', 'Deadlock-mods-collection'),
    ...(process.platform === 'win32' ? 'CDEFG'.split('').map((drive) => `${drive}:/Deadlock-mods-collection`) : []),
    LEGACY_MODS_REPO
  ].filter(Boolean);
  return slash(candidates.find((candidate) => existsSync(path.join(candidate, 'abilities/scripts'))) || candidates[0]);
}

// Paths only; nothing here checks a version or runs a tool.
export function findEnvironment(repoRoot = process.cwd()) {
  const install = process.env.DEADLOCK_CITADEL ? null : findDeadlockInstall();
  const citadel = slash(process.env.DEADLOCK_CITADEL || install?.citadel || LEGACY_CITADEL);
  const modsRepo = findModsRepo(repoRoot);
  return {
    citadel,
    pak01: `${citadel}/pak01_dir.vpk`,
    steamManifest: install?.manifest || findDeadlockInstall()?.manifest || null,
    modsRepo,
    source2Viewer: `${modsRepo}/.tmp/source2viewer-cli/Source2Viewer-CLI.exe`,
    vpkedit: `${modsRepo}/vpk cli/vpkeditcli.exe`,
    compiler: `${modsRepo}/sr2compiler/New folder.exe`,
    python: process.env.PYTHON || 'python',
    ffmpeg: process.env.FFMPEG || 'ffmpeg',
    sources: {
      citadel: process.env.DEADLOCK_CITADEL ? 'DEADLOCK_CITADEL' : install ? 'Steam library' : 'default',
      modsRepo: process.env.DEADLOCK_MODS_REPO ? 'DEADLOCK_MODS_REPO' : 'detected'
    }
  };
}
