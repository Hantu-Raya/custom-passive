// npm run doctor: checks this machine can regenerate the site's game data. One line per check; each failure ends
// with the fix. Changes nothing. Exit 0 when every required check passes, 20 otherwise (the update command's
// "machine not ready" code).
//
//   node scripts/doctor.mjs [--json] [--require-clean] [--require-gh] [--offline]
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { findEnvironment, readClientVersion, readSteamAppState } from './lib/environment.mjs';

export const EXIT_NOT_READY = 20;
const LIVE_STEAM_INF = 'https://raw.githubusercontent.com/SteamTracking/GameTracking-Deadlock/master/game/citadel/steam.inf';

function run(command, args) {
  try {
    return { ok: true, out: execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000 }) };
  } catch (error) {
    return { ok: false, out: `${error.stdout || ''}${error.stderr || ''}${error.message || ''}` };
  }
}

// GameTracking's copy of steam.inf: the newest build anyone has seen. null when offline.
export async function fetchLiveBuild() {
  try {
    const response = await fetch(LIVE_STEAM_INF, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) return null;
    const match = (await response.text()).match(/^\s*ClientVersion\s*=\s*(\d+)/m);
    return match ? Number(match[1]) : null;
  } catch {
    return null;
  }
}

// Every check: { id, ok, required, detail, fix }.
export async function runChecks({ requireClean = false, requireGh = false, offline = false } = {}) {
  const env = findEnvironment();
  const checks = [];
  const add = (id, ok, detail, fix, required = true) => checks.push({ id, ok: Boolean(ok), required, detail, fix: ok ? undefined : fix });

  const node = Number(process.versions.node.split('.')[0]);
  add('node', node >= 22, `Node ${process.versions.node}`, 'Install Node 22 or newer');

  const installed = readClientVersion(env.citadel);
  add('game', installed !== null, installed !== null ? `Deadlock ${installed} at ${env.citadel} (${env.sources.citadel})` : `No Deadlock install at ${env.citadel}`,
    'Install Deadlock through Steam, or set DEADLOCK_CITADEL to its game/citadel folder');

  const steam = readSteamAppState(env.steamManifest);
  if (steam) add('steam-idle', !steam.updating, steam.updating ? `Steam is updating Deadlock (StateFlags ${steam.stateFlags})` : 'Steam shows Deadlock fully installed',
    'Wait for Steam to finish updating Deadlock, then run again');

  const live = offline ? null : await fetchLiveBuild();
  if (live === null) add('live-build', true, offline ? 'Skipped (--offline)' : 'Could not reach GameTracking; the install could not be compared with the live build', undefined, false);
  else add('live-build', installed !== null && installed >= live, `Install ${installed ?? 'missing'}, live ${live}`, `Open Steam and update Deadlock (install ${installed}, live ${live})`);

  add('mods-repo', existsSync(`${env.modsRepo}/abilities/scripts`), `${env.modsRepo} (${env.sources.modsRepo})`, 'Clone Deadlock-mods-collection next to this repo, or set DEADLOCK_MODS_REPO');
  add('source2viewer', existsSync(env.source2Viewer), env.source2Viewer, 'Put Source2Viewer-CLI.exe at <mods>/.tmp/source2viewer-cli/');
  add('vpkedit', existsSync(env.vpkedit), env.vpkedit, 'Put vpkeditcli.exe at "<mods>/vpk cli/"');
  add('compiler', existsSync(env.compiler), env.compiler, 'Restore <mods>/sr2compiler/');

  const dotnet = run('dotnet', ['--list-runtimes']);
  const majors = [...(dotnet.out.matchAll(/Microsoft\.NETCore\.App (\d+)\./g))].map((match) => Number(match[1]));
  add('dotnet', majors.some((major) => major >= 9), dotnet.ok ? `.NET runtimes ${[...new Set(majors)].join(', ') || 'none'} (DOTNET_ROLL_FORWARD=${process.env.DOTNET_ROLL_FORWARD})` : 'dotnet not found',
    'Install the .NET 9 (or newer) runtime');

  const python = run(env.python, ['-c', 'import fontTools, brotli; print(fontTools.version)']);
  add('python', python.ok, python.ok ? `${env.python} with fontTools ${python.out.trim()}` : `${env.python} cannot import fontTools and brotli`, `Run: ${env.python} -m pip install fonttools brotli`);

  const ffmpeg = run(env.ffmpeg, ['-version']);
  add('ffmpeg', ffmpeg.ok, ffmpeg.ok ? ffmpeg.out.split('\n')[0] : 'ffmpeg not found', 'Install ffmpeg and put it on PATH, or set FFMPEG');

  const { templateArchiveCandidates } = await import('../e2e/helpers/templateArchive.js');
  const archive = templateArchiveCandidates().find((candidate) => existsSync(candidate));
  add('template-archive', Boolean(archive), archive || 'No local copy of the GameBanana template archive', 'Run: npm run sync:gamebanana');

  const status = run('git', ['status', '--porcelain']);
  const clean = status.ok && status.out.trim() === '';
  add('clean-tree', clean, clean ? 'Working tree clean' : `${status.out.trim().split('\n').length} changed or untracked paths`, 'Commit or stash first, so the update diff is only the update', requireClean);

  if (requireGh) {
    const gh = run('gh', ['auth', 'status']);
    add('gh', gh.ok, gh.ok ? 'gh signed in' : 'gh not signed in', 'Run: gh auth login');
  }
  return { env, installed, live, checks, ready: checks.every((check) => check.ok || !check.required) };
}

export function formatChecks(checks) {
  return checks.map((check) => `${check.ok ? 'ok  ' : check.required ? 'FAIL' : 'warn'} ${check.id.padEnd(16)} ${check.detail}${check.fix ? ` -> ${check.fix}` : ''}`).join('\n');
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const result = await runChecks({ requireClean: args.has('--require-clean'), requireGh: args.has('--require-gh'), offline: args.has('--offline') });
  if (args.has('--json')) console.log(JSON.stringify({ ready: result.ready, installed: result.installed, live: result.live, checks: result.checks }, null, 2));
  else console.log(`${formatChecks(result.checks)}\n${result.ready ? 'Ready.' : 'Not ready: fix the FAIL lines above.'}`);
  process.exitCode = result.ready ? 0 : EXIT_NOT_READY;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
