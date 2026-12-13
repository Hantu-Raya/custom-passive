// npm run update:game: brings the site's game data up to date with the installed Deadlock, in a fixed order, and
// says what (if anything) needs a person. See docs/game-update.md.
//
//   node scripts/update-game.mjs [--open-pr [--dry-run]] [--accept-pins] [--force] [--skip-e2e] [--json] [--wait-minutes N]
//
// Exit codes: 0 up to date or regenerated cleanly, 10 needs review, 20 machine not ready, 1 a step failed.
// Prints at most 25 lines; full logs go to .tmp/update/<step>.log, the report to .tmp/update-report.json and
// .tmp/update-summary.md.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fetchLiveBuild, formatChecks, runChecks } from './doctor.mjs';
import { findEnvironment, readClientVersion, readSteamAppState } from './lib/environment.mjs';
import { readGameManifest, stalePakInputs } from './lib/gameManifest.mjs';
import { readVpkDirectory } from './lib/vpkDirectory.mjs';

export const EXIT = Object.freeze({ CLEAN: 0, FAILED: 1, REVIEW: 10, NOT_READY: 20 });
const EXIT_PINS = 3;
const LOG_ROOT = '.tmp/update';
const REPORT_PATH = '.tmp/update-report.json';
const SUMMARY_PATH = '.tmp/update-summary.md';
const PINS_DIFF_PATH = '.tmp/update/pins-diff.json';

// The only paths an update may change. Anything else in the diff fails the run.
export const ALLOWED_CHANGES = Object.freeze([
  /^src\/data\/[^/]+\.generated\.(?:js|json)$/,
  /^public\/templates\//,
  /^public\/assets\//,
  /^test\/fixtures\/templates\//,
  /^scripts\/removalPins\.json$/,
  /^scripts\/particleReview\.json$/
]);
export const isAllowedChange = (filePath) => ALLOWED_CHANGES.some((pattern) => pattern.test(filePath));

// Generators in dependency order: the presets read the item data, Removal reads the preset templates. A section
// that runs makes every later one run too.
export const GENERATORS = Object.freeze([
  { section: 'data', command: ['node', 'scripts/generate-custom-passive-data.mjs'] },
  { section: 'presets', command: ['npm', 'run', 'generate:presets'] },
  { section: 'removal', command: ['node', 'scripts/generate-removal-template.mjs'] }
]);

// Removal units and the cards that use them, for the in-game check list.
const CARD_BY_UNIT = Object.freeze({
  troopers: 'trooper-effects', guardians: 'guardian-effects', walkers: 'walker-effects', shrines: 'shrine-effects',
  patrons: 'patron-effects', jungle: 'jungle-effects', midBoss: 'mid-boss-effects', heroes: 'hero-effects', snow: 'snow'
});

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function git(args) {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}

// Changed and untracked paths, repo-relative with forward slashes.
export function changedPaths() {
  return git(['status', '--porcelain', '--untracked-files=all']).split('\n').filter(Boolean).map((line) => line.slice(3).replace(/^"|"$/g, '').split(' -> ').pop());
}

// Hash of every changed path's content, to compare two runs.
function changeSnapshot() {
  return Object.fromEntries(changedPaths().sort().map((filePath) => [filePath, existsSync(filePath) ? sha256(readFileSync(filePath)) : null]));
}

// Which manifest inputs no longer match the install: [{ section, path, kind, role, units }].
export function staleInputs(manifest, env, directory) {
  const stale = stalePakInputs(manifest, directory).map((entry) => ({ ...entry, kind: 'pak' }));
  for (const [section, { inputs }] of Object.entries(manifest.sections || {})) {
    for (const input of inputs) {
      if (input.kind === 'pak') continue;
      const file = input.kind === 'loose'
        ? path.join(env.citadel, input.path)
        : path.join(env.modsRepo, input.path.replace(/^Deadlock-mods-collection\//, ''));
      const now = existsSync(file) ? sha256(readFileSync(file)) : null;
      if (now !== input.sha256) stale.push({ section, path: input.path, kind: input.kind, role: input.role, units: [] });
    }
  }
  return stale;
}

// The generators to run, given the stale sections; everything after the first one runs.
export function generatorsToRun(staleSections, { force = false } = {}) {
  const first = GENERATORS.findIndex((generator) => force || staleSections.has(generator.section));
  return first === -1 ? [] : GENERATORS.slice(first);
}

// npm's own CLI script, run with this Node: no shell (Windows can't spawn npm.cmd without one), same npm as `npm run`.
function npmCli() {
  const candidates = [process.env.npm_execpath, path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')];
  return candidates.find((candidate) => candidate && /\.c?js$/.test(candidate) && existsSync(candidate)) || null;
}

function runLogged(name, command, args) {
  mkdirSync(LOG_ROOT, { recursive: true });
  const log = path.join(LOG_ROOT, `${name}.log`);
  const started = Date.now();
  if (command === 'npm') {
    const cli = npmCli();
    if (!cli) throw new Error('Cannot find npm-cli.js next to Node; run through `npm run update:game`');
    [command, args] = [process.execPath, [cli, ...args]];
  } else if (command === 'node') {
    command = process.execPath;
  }
  return new Promise((resolve) => {
    const out = createWriteStream(log);
    const child = spawn(command, args, { env: process.env });
    child.stdout.pipe(out, { end: false });
    child.stderr.pipe(out, { end: false });
    child.on('close', (code) => {
      out.end();
      resolve({ name, ok: code === 0, code, log: log.replace(/\\/g, '/'), seconds: Math.round((Date.now() - started) / 1000) });
    });
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Waits until Steam is idle and the install has caught up with the live build. Returns null when ready, or the
// reason it gave up.
async function waitForInstall(env, live, minutes, say) {
  const deadline = Date.now() + minutes * 60000;
  for (let first = true; ; first = false) {
    const installed = readClientVersion(env.citadel);
    const steam = readSteamAppState(env.steamManifest);
    const behind = live !== null && installed !== null && installed < live;
    if (!steam?.updating && !behind) return null;
    if (Date.now() > deadline) return `Install is ${installed}, live is ${live ?? 'unknown'}${steam?.updating ? ', and Steam is still updating' : ''}. Open Steam and update Deadlock, then run again.`;
    if (first) say(`Waiting up to ${minutes} min for Steam (install ${installed}, live ${live ?? '?'})...`);
    await sleep(15000);
  }
}

function restoreGenerated(paths) {
  const tracked = new Set(git(['ls-files']).split('\n'));
  const toCheckout = paths.filter((filePath) => isAllowedChange(filePath) && tracked.has(filePath));
  if (toCheckout.length > 0) git(['checkout', '--', ...toCheckout]);
  for (const filePath of paths.filter((entry) => isAllowedChange(entry) && !tracked.has(entry))) spawnSync('git', ['clean', '-fdq', '--', filePath]);
}

function summaryLines(report) {
  const builtFor = (report.build.builtFor || [report.build.manifest]).filter(Boolean).join(', ') || '?';
  const lines = [`# Game update: build ${report.build.install ?? '?'} (site was built for ${builtFor}; live ${report.build.live ?? '?'})`, ''];
  lines.push(`Result: ${report.result} (exit ${report.exit})`);
  if (report.message) lines.push(report.message);
  if (report.stale.length > 0) {
    const bySection = {};
    for (const entry of report.stale) (bySection[entry.section] ||= []).push(entry.path);
    for (const [section, paths] of Object.entries(bySection)) lines.push(`- ${section}: ${paths.length} changed input(s): ${paths.slice(0, 4).join(', ')}${paths.length > 4 ? ', ...' : ''}`);
  }
  if (report.ran.length > 0) lines.push(`Ran: ${report.ran.join(', ')}`);
  // Say explained: true or false on every item; an agent acts on that word alone.
  for (const item of report.review) lines.push(`Review (${item.kind}, explained: ${item.explained ? 'true' : 'false, needs the owner'}): ${item.summary}. Accept: \`${item.accept}\``);
  if (report.ingameChecks.length > 0) lines.push(`In-game checks owed: ${report.ingameChecks.join(', ')} (see docs/game-update.md)`);
  // A pins stop is a review item, not a failure.
  const failed = report.steps.filter((step) => !step.ok && !(step.code === EXIT_PINS && report.review.length > 0));
  for (const step of failed) lines.push(`Failed: ${step.name} (exit ${step.code}); log ${step.log}`);
  if (report.changedFiles > 0) lines.push(`Changed files: ${report.changedFiles}`);
  if (report.result === 'regenerated' && report.exit === EXIT.CLEAN) lines.push('Next: npm run update:game -- --open-pr');
  return lines.slice(0, 20);
}

function finish(report, { json }) {
  mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  const lines = summaryLines(report);
  writeFileSync(SUMMARY_PATH, `${lines.join('\n')}\n`);
  if (json) console.log(JSON.stringify(report, null, 2));
  else console.log([...lines.filter(Boolean), `Report: ${REPORT_PATH}`].slice(0, 25).join('\n'));
  process.exitCode = report.exit;
  return report;
}

// The last run's report if it regenerated files for this install and they are still the only changes.
// A run that stopped only for particle review counts once a fresh check finds nothing left (the owner accepted or
// declined each item with scripts/particle-review.mjs).
async function lastRegeneration(install, say) {
  if (!existsSync(REPORT_PATH) || !existsSync(SUMMARY_PATH)) return null;
  const report = JSON.parse(readFileSync(REPORT_PATH, 'utf8'));
  const changed = changedPaths();
  if (report.build?.install !== install || changed.length === 0 || !changed.every(isAllowedChange)) return null;
  if (report.result === 'regenerated' && report.exit === EXIT.CLEAN) return report;
  const particleOnly = report.result === 'needs review' && report.review?.length > 0 && report.review.every((item) => PARTICLE_KINDS.has(item.kind));
  if (!particleOnly) return null;
  const left = await particleReview(say);
  if (left.length > 0) return null;
  return finish({ ...report, review: [], result: 'regenerated', exit: EXIT.CLEAN, changedFiles: changed.length }, { json: false });
}

// Particle overrides: who references each one, and new particles a card watches for (scripts/particle-review.mjs).
const PARTICLE_KINDS = new Set(['referrers', 'candidate']);
async function particleReview(say) {
  const { auditReferrers, findCandidates } = await import('./particle-review.mjs');
  say('Auditing particle overrides...');
  const { items } = await auditReferrers();
  return [...items, ...findCandidates()].map((item) => (item.kind === 'referrers'
    ? {
      kind: 'referrers', key: item.path, explained: false,
      summary: `${item.path} (${item.card}): referenced by ${item.added.length} new file(s)${item.added.length ? ` (${item.added.slice(0, 2).join(', ')})` : ''}, ${item.removed.length} gone`,
      accept: 'node scripts/particle-review.mjs referrers --accept', decline: 'remove the particle from PARTICLE_OVERRIDES in scripts/generate-removal-template.mjs'
    }
    : {
      kind: 'candidate', key: item.path, explained: false,
      summary: `new particle ${item.path} matches what ${item.card} watches for`,
      accept: `node scripts/particle-review.mjs accept ${item.path} --card ${item.card} --reason "..."`,
      decline: `node scripts/particle-review.mjs decline ${item.path} --reason "..."`
    }));
}

// Branch, commit, push, PR (body: the summary). `dryRun` stops after the local commit.
function openPullRequest(report, { dryRun = false } = {}) {
  const branch = `game-update/${report.build.install}`;
  git(['switch', '-c', branch]);
  const paths = changedPaths().filter(isAllowedChange);
  git(['add', '--', ...paths]);
  git(['commit', '-q', '-m', `Game update ${report.build.install}: regenerate ${report.ran.join(', ')}`]);
  if (dryRun) return `dry run: committed ${paths.length} file(s) on ${branch}; not pushed. PR body: ${SUMMARY_PATH}`;
  git(['push', '-q', '-u', 'origin', branch]);
  // The summary without its "Next:" line, which tells the operator to open this very PR.
  const body = path.join(path.dirname(SUMMARY_PATH), 'update-pr-body.md');
  writeFileSync(body, readFileSync(SUMMARY_PATH, 'utf8').split('\n').filter((line) => !line.startsWith('Next: ')).join('\n'));
  const pr = spawnSync('gh', ['pr', 'create', '--base', 'main', '--head', branch, '--title', `Game update ${report.build.install}`, '--body-file', body], { encoding: 'utf8' });
  if (pr.status !== 0) throw new Error(`gh pr create: ${pr.stderr}`);
  return pr.stdout.trim();
}

export async function updateGame(options = {}) {
  const { openPr = false, dryRun = false, acceptPins = false, force = false, skipE2e = false, json = false, waitMinutes = 20 } = options;
  const say = (line) => { if (!json) console.log(line); };
  const env = findEnvironment();
  const manifest = readGameManifest();
  const manifestBuild = Math.max(0, ...Object.values(manifest.sections || {}).map((section) => section.clientVersion || 0)) || null;
  const builtFor = [...new Set(Object.values(manifest.sections || {}).map((section) => section.clientVersion).filter(Boolean))].sort((a, b) => a - b);
  const report = { build: { manifest: manifestBuild, builtFor, install: readClientVersion(env.citadel), live: null }, stale: [], ran: [], review: [], ingameChecks: [], steps: [], changedFiles: 0, result: '', exit: EXIT.CLEAN };

  // 1. The machine. Being behind the live build is waited out below; anything else stops here.
  const doctor = await runChecks({ requireGh: openPr });
  report.build.live = doctor.live;
  const blocking = doctor.checks.filter((check) => !check.ok && check.required && !['live-build', 'steam-idle'].includes(check.id));
  const foreign = changedPaths().filter((filePath) => !isAllowedChange(filePath));
  if (foreign.length > 0) blocking.push({ id: 'clean-tree', ok: false, required: true, detail: `${foreign.length} changed paths outside the update's files (${foreign.slice(0, 3).join(', ')})`, fix: 'Commit or stash them first' });
  if (blocking.length > 0) {
    return finish({ ...report, result: 'machine not ready', message: formatChecks(blocking), exit: EXIT.NOT_READY }, { json });
  }

  // 2. Steam and the live build.
  const waiting = await waitForInstall(env, doctor.live ?? await fetchLiveBuild(), waitMinutes, say);
  if (waiting) return finish({ ...report, result: 'machine not ready', message: waiting, exit: EXIT.NOT_READY }, { json });
  const startBuild = readClientVersion(env.citadel);
  report.build.install = startBuild;

  // 3. What changed since the data was built.
  report.stale = staleInputs(manifest, env, readVpkDirectory(env.pak01));
  const staleSections = new Set(report.stale.map((entry) => entry.section));
  for (const generator of GENERATORS) if (!manifest.sections?.[generator.section]) staleSections.add(generator.section);
  const plan = generatorsToRun(staleSections, { force: force || acceptPins });
  if (plan.length === 0) {
    // `--open-pr` after a run that regenerated: the files are already in place, so open the PR from that run's
    // report and summary instead of running everything again.
    // Without --open-pr, keep that run's report (the PR body) and point at the next step.
    const previous = await lastRegeneration(startBuild, say);
    if (previous && openPr) {
      say(`PR: ${openPullRequest(previous, { dryRun })}`);
      return previous;
    }
    if (previous) {
      say(`Nothing new since the last run, which regenerated ${previous.changedFiles} file(s) for build ${startBuild}; its summary is still ${SUMMARY_PATH}.`);
      say('Next: npm run update:game -- --open-pr');
      process.exitCode = EXIT.CLEAN;
      return previous;
    }
    return finish({ ...report, result: 'up to date' }, { json });
  }

  // 4. Generate, twice: the second run must change nothing.
  const runAll = async (round) => {
    for (const generator of plan) {
      const args = generator.command.slice(1);
      if (generator.section === 'removal' && acceptPins && round === 1) args.push('--accept-pins');
      const step = await runLogged(`${generator.section}${round === 2 ? '-again' : ''}`, generator.command[0], args);
      report.steps.push(step);
      if (round === 1) report.ran.push(generator.section);
      if (step.code === EXIT_PINS && generator.section === 'removal') return 'pins';
      if (!step.ok) return 'failed';
    }
    return 'ok';
  };
  say(`Regenerating: ${plan.map((generator) => generator.section).join(', ')}`);
  const first = await runAll(1);
  if (first === 'pins') {
    const diff = existsSync(PINS_DIFF_PATH) ? JSON.parse(readFileSync(PINS_DIFF_PATH, 'utf8')) : {};
    for (const [key, entry] of Object.entries(diff)) {
      const count = (object) => Object.keys(object).length;
      report.review.push({
        kind: 'pins', key, explained: entry.explained,
        summary: `${key}: +${count(entry.added)} -${count(entry.removed)} ~${count(entry.changed)} records (${Object.keys(entry.added).concat(Object.keys(entry.removed), Object.keys(entry.changed)).slice(0, 3).join(', ')})`,
        detail: PINS_DIFF_PATH, accept: 'npm run update:game -- --accept-pins', decline: key.startsWith('units.') ? 'the unit changed in the game: check the card in game before accepting' : 'add the record to HERO_GUN_SKIP (or the edit\'s rule) in scripts/generate-removal-template.mjs'
      });
    }
    report.changedFiles = changedPaths().length;
    return finish({ ...report, result: 'needs review', exit: EXIT.REVIEW }, { json });
  }
  if (first === 'failed') return finish({ ...report, result: 'failed', exit: EXIT.FAILED }, { json });
  const afterFirst = changeSnapshot();
  const second = await runAll(2);
  if (second !== 'ok') return finish({ ...report, result: 'failed', message: 'The second generator run failed', exit: EXIT.FAILED }, { json });
  const afterSecond = changeSnapshot();
  const unstable = [...new Set([...Object.keys(afterFirst), ...Object.keys(afterSecond)])].filter((filePath) => afterFirst[filePath] !== afterSecond[filePath]);
  if (unstable.length > 0) return finish({ ...report, result: 'failed', message: `Not byte-stable across two runs: ${unstable.slice(0, 5).join(', ')}`, exit: EXIT.FAILED }, { json });

  // 5. Steam must not have changed the install under us.
  if (readClientVersion(env.citadel) !== startBuild) {
    restoreGenerated(changedPaths());
    return finish({ ...report, result: 'machine not ready', message: `The install changed from ${startBuild} during the run; generated files restored. Run again.`, exit: EXIT.NOT_READY }, { json });
  }

  // 6. Tests, build, browser tests.
  const checks = [['test', 'npm', ['test']], ['build', 'npm', ['run', 'build']], ...(skipE2e ? [] : [['e2e', 'npm', ['run', 'test:e2e']]])];
  for (const [name, command, args] of checks) {
    say(`Running ${name}...`);
    const step = await runLogged(name, command, args);
    report.steps.push(step);
    if (!step.ok) return finish({ ...report, result: 'failed', exit: EXIT.FAILED }, { json });
  }

  // 7. Only generated files may have changed.
  const changed = changedPaths();
  report.changedFiles = changed.length;
  const outside = changed.filter((filePath) => !isAllowedChange(filePath));
  if (outside.length > 0) return finish({ ...report, result: 'failed', message: `Changed outside the allow-list: ${outside.slice(0, 5).join(', ')}`, exit: EXIT.FAILED }, { json });

  report.ingameChecks = [...new Set(report.stale.filter((entry) => entry.section === 'removal' && ['patched-from', 'overridden', 'ships-whole'].includes(entry.role))
    .flatMap((entry) => entry.units.length > 0 ? entry.units.map((unit) => CARD_BY_UNIT[unit] || unit) : ['removal']))].sort();
  if (report.stale.some((entry) => entry.section !== 'removal')) report.ingameChecks.push('shop-build');
  // 8. When Removal was regenerated, the particle overrides are audited too (about a minute).
  if (report.ran.includes('removal')) {
    const items = await particleReview(say);
    if (items.length > 0) return finish({ ...report, review: items, result: 'needs review', exit: EXIT.REVIEW }, { json });
  }
  const result = finish({ ...report, result: changed.length > 0 ? 'regenerated' : 'up to date' }, { json });
  if (openPr && changed.length > 0) say(`PR: ${openPullRequest(report, { dryRun })}`);
  return result;
}

function parseArgs(argv) {
  const has = (flag) => argv.includes(flag);
  const waitIndex = argv.indexOf('--wait-minutes');
  return {
    openPr: has('--open-pr'), dryRun: has('--dry-run'), acceptPins: has('--accept-pins'), force: has('--force'), skipE2e: has('--skip-e2e'), json: has('--json'),
    waitMinutes: waitIndex === -1 ? 20 : Number(argv[waitIndex + 1])
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await updateGame(parseArgs(process.argv.slice(2)));
  } catch (error) {
    console.error(`update:game failed: ${error?.message || error}`);
    process.exitCode = EXIT.FAILED;
  }
}
