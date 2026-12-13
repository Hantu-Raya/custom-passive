// The hourly watcher (.github/workflows/game-watch.yml). Writes the status file the page reads and keeps the one
// game-drift issue in step with it:
//   1. drift against GameTracking master (game-drift.mjs); if GameTracking cannot be read, the last known stale
//      cards stay blocked and state is "unknown"
//   2. open kill-switch issues titled `disable: <card id>` become disabledCards
//   3. second signal: Steam's change number from steamcmd.net
//   4. a new GameBanana batch starts deploy.yml
//   5. create, update or close the game-drift issue
//   6. keepalive: re-enable this workflow so GitHub does not switch the schedule off after 60 quiet days
//
//   node scripts/game-watch.mjs --repo owner/name [--previous file] [--out dir] [--dry-run]
// Needs GITHUB_TOKEN (contents, issues and actions write). --dry-run reads but changes nothing on GitHub.
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { GAMEBANANA_MOD_SOURCE } from '../src/data/gamebananaSources.generated.js';
import { CARDS, remoteSnapshot, seasonalFor, triageSnapshot } from './game-drift.mjs';
import { driftIssue, driftStatus, withTriage } from './lib/gameDrift.mjs';
import { readGameManifest } from './lib/gameManifest.mjs';
import { DRIFT_LABEL, KILL_LABEL, disabledFromIssues, gamebananaPlan, issuePlan, steamSignal } from './lib/gameWatch.mjs';

const STEAMCMD_INFO = 'https://api.steamcmd.net/v1/info/1422450';
const GAMEBANANA_MDATE = `https://api.gamebanana.com/Core/Item/Data?itemtype=Mod&itemid=${GAMEBANANA_MOD_SOURCE.id}&fields=mdate&return_keys=1&format=json_min`;
const LABELS = {
  [DRIFT_LABEL]: { color: 'd93f0b', description: 'Deadlock changed files the site ships; opened and closed by the game watcher' },
  [KILL_LABEL]: { color: 'b60205', description: 'Title "disable: <card id>" switches that card off on the live site within the hour' }
};

function parseArgs(argv) {
  const options = { out: '.tmp/status', repo: process.env.GITHUB_REPOSITORY };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--repo') options.repo = argv[++i];
    else if (arg === '--previous') options.previous = argv[++i];
    else if (arg === '--out') options.out = argv[++i];
    else if (arg === '--dry-run') options.dryRun = true;
    else throw new Error(`Unknown flag ${arg}`);
  }
  if (!options.repo) throw new Error('--repo owner/name (or GITHUB_REPOSITORY) is required');
  return options;
}

async function getJson(url, headers = {}) {
  const response = await fetch(url, { headers: { 'User-Agent': 'custom-passive-game-watch', ...headers }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

function github(repo, token, dryRun, log) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'custom-passive-game-watch', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const call = async (method, route, body) => {
    const url = `https://api.github.com/repos/${repo}${route}`;
    if (method !== 'GET' && dryRun) {
      log(`dry run: ${method} ${route}`);
      return null;
    }
    const response = await fetch(url, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30000) });
    if (method === 'POST' && route === '/labels' && response.status === 422) return null; // the label exists
    if (!response.ok) throw new Error(`${method} ${route}: HTTP ${response.status} ${(await response.text()).slice(0, 200)}`);
    return response.status === 204 ? null : response.json();
  };
  return {
    call,
    openIssues: async (label) => (await call('GET', `/issues?labels=${label}&state=open&per_page=100`)).filter((issue) => !issue.pull_request)
  };
}

export async function watch(options) {
  const lines = [];
  const log = (line) => {
    lines.push(line);
    console.log(line);
  };
  const now = new Date().toISOString();
  const previous = options.previous && existsSync(options.previous) ? JSON.parse(readFileSync(options.previous, 'utf8')) : null;
  const gh = github(options.repo, process.env.GITHUB_TOKEN, options.dryRun, log);
  const manifest = readGameManifest();

  // 1. Drift. Without GameTracking the last known blocks stay, so a failed fetch never unblocks a card.
  let status;
  try {
    const snapshot = await remoteSnapshot();
    if (snapshot.directory.size === 0) throw new Error('pak01_dir.txt is empty');
    status = withTriage(driftStatus({ manifest, directory: snapshot.directory, cards: CARDS, gt: snapshot, checkedAt: now, seasonal: await seasonalFor(manifest, snapshot) }), await triageSnapshot(manifest, snapshot));
    log(`GameTracking ${snapshot.commit.slice(0, 7)} (build ${snapshot.build}): ${status.state}, ${status.changes.length} changed file(s)${status.triage ? `, triage ${status.triage.class}` : ''}`);
  } catch (error) {
    status = {
      ...(previous || { format: 1, gt: {}, builtFor: {}, staleCards: [], shop: { state: 'current', upstream: false }, changes: [] }),
      checkedAt: now,
      state: 'unknown',
      error: `Could not read GameTracking: ${error.message}`
    };
    log(status.error);
  }

  // 2. Kill switch.
  const kill = disabledFromIssues(await gh.openIssues(KILL_LABEL), [...CARDS.map((card) => card.id)]);
  status.disabledCards = kill.disabled;
  if (kill.disabled.length) log(`Switched off: ${kill.disabled.map((entry) => `${entry.id} (#${entry.issue})`).join(', ')}`);
  if (kill.ignored.length) log(`Ignored kill-switch issues (title is not "disable: <card id>"): ${kill.ignored.map((n) => `#${n}`).join(', ')}`);

  // 3. Second signal.
  let changeNumber = null;
  try {
    changeNumber = (await getJson(STEAMCMD_INFO)).data['1422450']._change_number ?? null;
  } catch (error) {
    log(`steamcmd.net: ${error.message}`);
  }
  status.steam = steamSignal(previous?.steam, changeNumber, now, status.gt?.time);
  status.notes = status.steam.gtBehind ? ['GameTracking may be behind: Steam reports a change to the app and GameTracking has had no commit for six hours.'] : [];
  if (status.steam.gtBehind) log(status.notes[0]);

  // 4. GameBanana.
  let liveMdate = null;
  try {
    liveMdate = (await getJson(GAMEBANANA_MDATE)).mdate ?? null;
  } catch (error) {
    log(`GameBanana: ${error.message}`);
  }
  const banana = gamebananaPlan(previous?.gamebanana?.mdate, GAMEBANANA_MOD_SOURCE.mdate, liveMdate);
  status.gamebanana = { mdate: banana.mdate };
  if (banana.deploy) {
    log(`New GameBanana batch (mdate ${liveMdate}): starting deploy.yml`);
    await gh.call('POST', '/actions/workflows/deploy.yml/dispatches', { ref: 'main' });
  }

  // 5. The drift issue. An unknown state leaves it alone.
  if (status.state !== 'unknown') {
    for (const [name, label] of Object.entries(LABELS)) await gh.call('POST', '/labels', { name, ...label });
    const [open] = await gh.openIssues(DRIFT_LABEL);
    const body = driftIssue(status, CARDS) + (status.notes.length ? `\n## Note\n\n${status.notes.join('\n')}\n` : '');
    const plan = issuePlan(status, open, body);
    if (plan.action === 'create') {
      const created = await gh.call('POST', '/issues', { title: plan.title, body: plan.body, labels: [DRIFT_LABEL] });
      log(`Opened drift issue${created ? ` #${created.number}` : ''}`);
    } else if (plan.action === 'update') {
      await gh.call('PATCH', `/issues/${plan.number}`, { title: plan.title, body: plan.body });
      log(`Updated drift issue #${plan.number}`);
    } else if (plan.action === 'close') {
      await gh.call('POST', `/issues/${plan.number}/comments`, { body: plan.comment });
      await gh.call('PATCH', `/issues/${plan.number}`, { state: 'closed', state_reason: 'completed' });
      log(`Closed drift issue #${plan.number}`);
    }
  }

  // 6. Keepalive.
  await gh.call('PUT', '/actions/workflows/game-watch.yml/enable');

  mkdirSync(options.out, { recursive: true });
  writeFileSync(path.join(options.out, 'game-status.json'), `${JSON.stringify(status, null, 2)}\n`);
  log(`Wrote ${path.join(options.out, 'game-status.json')}`);
  return { status, lines };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  watch(parseArgs(process.argv.slice(2))).then(() => process.exit(0), (error) => {
    console.error(`game-watch: ${error.message}`);
    process.exit(1);
  });
}
