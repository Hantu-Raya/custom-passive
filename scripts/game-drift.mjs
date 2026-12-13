// Checks the game manifest against GameTracking, with no game install: which files the site ships copies of
// have changed since it was built. Writes the status file and the drift issue body.
//
//   node scripts/game-drift.mjs                  GameTracking master over the network
//   node scripts/game-drift.mjs --gt [clone]     a local GameTracking clone (default ../gt-deadlock), at --rev
//   node scripts/game-drift.mjs --replay A..B    walk the clone's history from A to B (commits, or build numbers)
//
// Other flags: --out <dir> (default .tmp), --rev <rev> (default HEAD), --path <text> (replay: only changes whose
// path contains it), --json (print the status or the replay as JSON). Exit 0 when the check ran (current or
// stale; see "state"), 1 when it could not.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { NPC_REMOVAL_META } from '../src/data/npcRemovalMeta.generated.js';
import { NPC_REMOVAL_UNITS } from '../src/data/npcRemovalUnits.generated.js';
import { SEASONAL, convarDefault } from '../src/lib/removalRules.js';
import { DORMANT_REMOVALS, REMOVAL_EDITS } from '../src/lib/removalEdits.js';
import { compareDirectory, driftIssue, driftStatus, manifestPins, replayDrift, withTriage } from './lib/gameDrift.mjs';
import { CONVARS_TEXT, TRIAGE_TEXTS, classifyDrift, predictRemoval, seasonalNotes, triageLines, unitFieldsOf } from './lib/gameDriftClassify.mjs';
import { readGameManifest } from './lib/gameManifest.mjs';
import { REVIEW_PATH, candidates } from './lib/particleReview.mjs';
import { parsePak01DirText } from './lib/vpkDirectory.mjs';

const GT_REPO = 'SteamTracking/GameTracking-Deadlock';
const PAK01_DIR = 'game/citadel/pak01_dir.txt';
const STEAM_INF = 'game/citadel/steam.inf';

// Dormant seasonal cards too: their files are pinned, and a change to them names the card.
export const CARDS = [...REMOVAL_EDITS, ...DORMANT_REMOVALS].map(({ id, unit, title }) => ({ id, unit, title }));

function parseArgs(argv) {
  const options = { out: '.tmp', rev: 'HEAD' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => argv[++i];
    if (arg === '--gt') options.gt = argv[i + 1] && !argv[i + 1].startsWith('--') ? value() : true;
    else if (arg === '--replay') options.replay = value();
    else if (arg === '--rev') options.rev = value();
    else if (arg === '--out') options.out = value();
    else if (arg === '--path') options.path = value();
    else if (arg === '--json') options.json = true;
    else throw new Error(`Unknown flag ${arg}`);
  }
  return options;
}

function clonePath(gt) {
  const candidate = typeof gt === 'string' ? gt : process.env.GAMETRACKING_REPO || path.resolve('..', 'gt-deadlock');
  if (!existsSync(path.join(candidate, '.git'))) throw new Error(`No GameTracking clone at ${candidate}; pass --gt <path> or set GAMETRACKING_REPO`);
  return candidate;
}

function git(clone, args) {
  return execFileSync('git', ['-C', clone, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

export function buildFromSteamInf(text) {
  const match = text.match(/^\s*ClientVersion\s*=\s*(\d+)/m);
  return match ? Number(match[1]) : null;
}

function localSnapshot(clone, rev) {
  const [commit, time] = git(clone, ['log', '-1', '--format=%H %cI', rev]).trim().split(' ');
  return {
    commit,
    time,
    build: buildFromSteamInf(git(clone, ['show', `${commit}:${STEAM_INF}`])),
    directory: parsePak01DirText(git(clone, ['show', `${commit}:${PAK01_DIR}`])),
    readText: async (file) => git(clone, ['show', `${commit}:${file}`])
  };
}

async function fetchText(url, headers = {}) {
  const response = await fetch(url, { headers: { 'User-Agent': 'custom-passive-game-drift', ...headers }, signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.text();
}

// Resolves master to a commit first, then reads both files at that commit, so they always come from one build.
export async function remoteSnapshot() {
  const auth = process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};
  const head = JSON.parse(await fetchText(`https://api.github.com/repos/${GT_REPO}/commits/master`, { Accept: 'application/vnd.github+json', ...auth }));
  const raw = (file) => fetchText(`https://raw.githubusercontent.com/${GT_REPO}/${head.sha}/${file}`);
  const [steamInf, pak01] = await Promise.all([raw(STEAM_INF), raw(PAK01_DIR)]);
  return { commit: head.sha, time: head.commit.committer.date, build: buildFromSteamInf(steamInf), directory: parsePak01DirText(pak01), readText: raw };
}

// What the site was built from, in the shape predictRemoval gives: the pins and the unit slots it committed.
function committedRemoval() {
  return { pins: JSON.parse(readFileSync('scripts/removalPins.json', 'utf8')), unitFields: unitFieldsOf(NPC_REMOVAL_UNITS) };
}

function particleReview() {
  return JSON.parse(readFileSync(REVIEW_PATH, 'utf8'));
}

// The reviewed referrers of every overridden particle: { path: [file] }.
function overriddenOf(review) {
  return Object.fromEntries(Object.entries(review.overrides).map(([path, entry]) => [path, entry.referencedBy || []]));
}

const particlePaths = (directory) => [...directory.keys()].filter((path) => path.startsWith('particles/') && path.endsWith('.vpcf_c'));

// The rules on the snapshot's GameTracking text, or { error } when it can't be read or a rule refuses it.
async function predictSnapshot(snapshot) {
  try {
    const texts = Object.fromEntries(await Promise.all(Object.entries(TRIAGE_TEXTS).map(async ([name, { gt }]) => [name, await snapshot.readText(gt)])));
    return predictRemoval(texts);
  } catch (error) {
    return { error: error.message };
  }
}

// The triage of a snapshot against the committed data; null when nothing changed.
export async function triageSnapshot(manifest, snapshot) {
  const changes = compareDirectory(manifestPins(manifest), snapshot.directory);
  if (changes.length === 0) return null;
  const review = particleReview();
  return classifyDrift({
    changes,
    before: committedRemoval(),
    after: await predictSnapshot(snapshot),
    overridden: overriddenOf(review),
    candidates: candidates(review, particlePaths(snapshot.directory))
  });
}

async function readConvars(snapshot) {
  try {
    return await snapshot.readText(CONVARS_TEXT);
  } catch {
    return null;
  }
}

// The seasonal notes for a snapshot, against the seasonal states the site was built with.
export async function seasonalFor(manifest, snapshot) {
  return seasonalNotes({ seasons: NPC_REMOVAL_META.seasonal, convars: await readConvars(snapshot), changes: compareDirectory(manifestPins(manifest), snapshot.directory) });
}

// "A..B" as commits; a bare number is the GameTracking commit whose subject starts with that build.
function replaySteps(clone, range) {
  const [from, to] = range.split('..');
  if (!from || !to) throw new Error('--replay needs <from>..<to>');
  const resolve = (ref) => {
    if (!/^\d{4,5}$/.test(ref)) return git(clone, ['rev-parse', ref]).trim();
    const commit = git(clone, ['log', '-1', '--format=%H', `--grep=^${ref} |`, 'HEAD', '--', PAK01_DIR]).trim();
    if (!commit) throw new Error(`No GameTracking commit for build ${ref} that touches pak01_dir.txt`);
    return commit;
  };
  const first = resolve(from);
  const last = resolve(to);
  const commits = [first, ...git(clone, ['log', '--reverse', '--format=%H', `${first}..${last}`, '--', PAK01_DIR]).split('\n').filter(Boolean)];
  return commits.map((commit) => localSnapshot(clone, commit));
}

// Triage for every replayed event. Each event is compared with the rules' output at the previous event (the start
// of the range first), as if the owner regenerated at once. Candidates are particles added since the commit before
// the event that match a watch pattern, whatever was decided about them since.
async function replayTriage(events, steps) {
  const review = particleReview();
  const overridden = overriddenOf(review);
  const undecided = { ...review, overrides: {}, declined: {} };
  // Today's rules may not fit old builds (fields were renamed); such a step is review, and the comparison starts
  // again at the first step the rules accept.
  let before = await predictSnapshot(steps[0]);
  const index = new Map(steps.map((step, i) => [step.commit, i]));
  const convarWas = {};
  for (const event of events) {
    const i = index.get(event.commit);
    const step = steps[i];
    const was = steps[i - 1].directory;
    const after = await predictSnapshot(step);
    const added = particlePaths(step.directory).filter((path) => !was.has(path));
    event.triage = classifyDrift({ changes: event.changes, before, after, overridden, candidates: candidates(undecided, added) });
    // Seasonal: a seasonal file in the event, or a switch whose default moved since the event before.
    const convars = await readConvars(step);
    event.seasonal = seasonalNotes({ changes: event.changes });
    for (const [unit, entry] of Object.entries(SEASONAL)) {
      const value = convars === null ? null : convarDefault(convars, entry.convar);
      if (convarWas[unit] !== undefined && value !== convarWas[unit]) event.seasonal.push(`seasonal ${unit} (${entry.id}): ${entry.convar} default ${convarWas[unit] ?? 'absent'} -> ${value ?? 'absent'}`);
      convarWas[unit] = value;
    }
    before = after;
  }
}

// The triage as JSON: Sets dropped, the pin difference kept as pinsDiff gives it.
function triageJson(triage) {
  return triage && { class: triage.class, changes: triage.changes, pins: triage.pins, stop: triage.stop, candidates: triage.candidates };
}

function printReplay(events, steps, filter) {
  const shown = filter ? events.filter((event) => event.changes.some((change) => change.path.includes(filter))) : events;
  const mark = { modified: '~', added: '+', removed: '-' };
  for (const event of shown) {
    const changes = event.changes.filter((change) => !filter || change.path.includes(filter));
    const list = changes.slice(0, 4).map((change) => `${mark[change.change]}${change.path}`).join(', ');
    console.log(`${event.build} ${(event.triage?.class || '-').padEnd(6)} ${event.time.slice(0, 10)} ${event.commit.slice(0, 7)}  ${changes.length} file(s): ${list}${changes.length > 4 ? ', ...' : ''}`);
    if (event.triage) for (const text of triageLines(event.triage)) console.log(`    ${text}`);
    for (const text of event.seasonal || []) console.log(`    ${text}`);
  }
  console.log(`${shown.length} of ${steps.length - 1} GameTracking commits changed ${filter ? `a path containing "${filter}"` : 'a file the site uses'} (pinned at ${steps[0].build}).`);
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const manifest = readGameManifest();
  if (options.replay) {
    const steps = replaySteps(clonePath(options.gt), options.replay);
    const events = replayDrift(manifest, steps);
    await replayTriage(events, steps);
    if (options.json) console.log(JSON.stringify(events.map(({ build, commit, time, changes, triage, seasonal }) => ({ build, commit, time, changes: changes.map(({ path: file, change, was, now }) => ({ path: file, change, was, now })), triage: triageJson(triage), seasonal })), null, 2));
    else printReplay(events, steps, options.path);
    return 0;
  }
  const snapshot = options.gt ? localSnapshot(clonePath(options.gt), options.rev) : await remoteSnapshot();
  if (snapshot.directory.size === 0) throw new Error('GameTracking pak01_dir.txt is empty or unreadable');
  const status = withTriage(driftStatus({ manifest, directory: snapshot.directory, cards: CARDS, gt: snapshot, seasonal: await seasonalFor(manifest, snapshot) }), await triageSnapshot(manifest, snapshot));
  mkdirSync(options.out, { recursive: true });
  writeFileSync(path.join(options.out, 'game-status.json'), `${JSON.stringify(status, null, 2)}\n`);
  writeFileSync(path.join(options.out, 'game-drift.md'), driftIssue(status, CARDS));
  if (options.json) console.log(JSON.stringify(status, null, 2));
  else {
    console.log(`GameTracking ${snapshot.commit.slice(0, 7)} (build ${snapshot.build}): ${status.state}, ${status.changes.length} changed file(s)`);
    if (status.triage) {
      console.log(`Triage: ${status.triage.class}`);
      for (const change of status.changes.filter((item) => item.class !== 'regen')) console.log(`  ${change.class} ${change.path}: ${change.why}`);
      for (const text of status.triage.lines) console.log(`  ${text}`);
    }
    for (const line of status.seasonal) console.log(line);
    if (status.staleCards.length) console.log(`Stale cards: ${status.staleCards.join(', ')}`);
    if (status.shop.state === 'stale') console.log(`Shop: stale${status.shop.upstream ? ' (presets need a new GameBanana batch)' : ''}`);
    console.log(`Wrote ${path.join(options.out, 'game-status.json')} and game-drift.md`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((code) => process.exit(code), (error) => {
    console.error(`game-drift: ${error.message}`);
    process.exit(1);
  });
}
