// Review workflow for the particles the Removal cards replace with the empty particle (PARTICLE_OVERRIDES in
// scripts/generate-removal-template.mjs). Needs the game install and Source2Viewer (`npm run doctor`).
//
//   node scripts/particle-review.mjs referrers [--json] [--accept]   audit who references each override
//   node scripts/particle-review.mjs candidates [--json]             new particles a card watches for
//   node scripts/particle-review.mjs accept <path> --card <id> --reason "..."
//   node scripts/particle-review.mjs decline <path> --reason "..."
//
// referrers: one Source2Viewer search per overridden particle over pak01 (compiled files are searched decompressed)
// and the map VPKs; a referrer set that differs from scripts/particleReview.json is a review item. --accept writes
// the current sets. candidates: particle paths in pak01 matching a card's `watch` pattern with no decision yet.
// accept records a reviewed override (then add the path to PARTICLE_OVERRIDES; `npm test` checks both agree);
// decline records a candidate that must not be raised again. Exit 0 when nothing needs review, 10 when something
// does, 1 on an error.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { NPC_REMOVAL_META } from '../src/data/npcRemovalMeta.generated.js';
import { parseVpkDirectoryEntries } from '../src/lib/gamePak.js';
import { REMOVAL_EDITS } from '../src/lib/removalEdits.js';
import { findEnvironment, readClientVersion } from './lib/environment.mjs';
import { REVIEW_PATH, candidates, overriddenParticles, referrerChanges } from './lib/particleReview.mjs';

const run = promisify(execFile);
export const EXIT_REVIEW = 10;

export function readReview(file = REVIEW_PATH) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function writeReview(review, file = REVIEW_PATH) {
  const sorted = (object) => Object.fromEntries(Object.keys(object).sort().map((key) => [key, object[key]]));
  writeFileSync(file, `${JSON.stringify({ ...review, overrides: sorted(review.overrides), declined: sorted(review.declined) }, null, 2)}\n`);
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Files in pak01 and the map VPKs whose (decompressed) contents name `particle`, the particle itself excluded.
async function referrersOf(env, particle) {
  const pattern = escape(particle.replace(/_c$/, ''));
  const search = async (input) => {
    if (!existsSync(input)) return [];
    const { stdout } = await run(env.source2Viewer, ['-i', input, '--vpk_search', pattern, '--vpk_search_options', 'regex'], { maxBuffer: 64 * 1024 * 1024, env: { ...process.env, DOTNET_ROLL_FORWARD: 'Major' } });
    return stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => /\.[a-z0-9_]+_c$/i.test(line));
  };
  const hits = [...await search(env.pak01), ...await search(path.join(env.citadel, 'maps'))];
  return [...new Set(hits)].filter((file) => file !== particle).sort();
}

// A few searches at a time: each one reads the whole directory.
async function mapLimited(items, limit, task) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < items.length) {
      const index = next++;
      out[index] = await task(items[index]);
    }
  }));
  return out;
}

export async function auditReferrers({ accept = false } = {}) {
  const env = findEnvironment();
  if (!existsSync(env.source2Viewer)) throw new Error(`Source2Viewer not found at ${env.source2Viewer}; run npm run doctor`);
  const review = readReview();
  const overrides = overriddenParticles(NPC_REMOVAL_META, REMOVAL_EDITS);
  const sets = await mapLimited(overrides, 6, (override) => referrersOf(env, override.path));
  const current = Object.fromEntries(overrides.map((override, index) => [override.path, sets[index]]));
  const items = referrerChanges(review, current);
  if (accept) {
    for (const override of overrides) {
      review.overrides[override.path] = { ...(review.overrides[override.path] || { card: override.card, gameplaySignal: false, reason: '', inGameChecked: null }), referencedBy: current[override.path] };
    }
    review.searchedAtBuild = readClientVersion(env.citadel);
    writeReview(review);
  }
  return { items, current, build: readClientVersion(env.citadel) };
}

export function findCandidates() {
  const env = findEnvironment();
  const particles = [...parseVpkDirectoryEntries(readFileSync(env.pak01)).keys()].filter((file) => file.startsWith('particles/') && file.endsWith('.vpcf_c'));
  return candidates(readReview(), particles);
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const options = { command, positional: [] };
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--json') options.json = true;
    else if (rest[i] === '--accept') options.accept = true;
    else if (rest[i] === '--card') options.card = rest[++i];
    else if (rest[i] === '--reason') options.reason = rest[++i];
    else options.positional.push(rest[i]);
  }
  return options;
}

function printItems(items, json) {
  if (json) {
    console.log(JSON.stringify(items, null, 2));
    return;
  }
  for (const item of items) {
    if (item.kind === 'referrers') console.log(`${item.path} (${item.card}): +${item.added.join(', +') || ' none'}; -${item.removed.join(', -') || ' none'}`);
    else console.log(`candidate ${item.path} (${item.card})`);
  }
  console.log(items.length ? `${items.length} item(s) to review. See docs/game-update.md, "Particle review".` : 'Nothing to review.');
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.command === 'referrers') {
    const { items } = await auditReferrers({ accept: options.accept });
    printItems(options.accept ? [] : items, options.json);
    if (options.accept) console.log(`Wrote the current referrers to ${REVIEW_PATH}.`);
    return options.accept || items.length === 0 ? 0 : EXIT_REVIEW;
  }
  if (options.command === 'candidates') {
    const items = findCandidates();
    printItems(items, options.json);
    return items.length === 0 ? 0 : EXIT_REVIEW;
  }
  if (options.command === 'accept' || options.command === 'decline') {
    const [particle] = options.positional;
    if (!particle || !options.reason) throw new Error(`Usage: ${options.command} <path>${options.command === 'accept' ? ' --card <id>' : ''} --reason "..."`);
    const review = readReview();
    if (options.command === 'accept') {
      if (!REMOVAL_EDITS.some((edit) => edit.id === options.card)) throw new Error(`--card must be one of ${REMOVAL_EDITS.map((edit) => edit.id).join(', ')}`);
      delete review.declined[particle];
      review.overrides[particle] = { card: options.card, referencedBy: [], gameplaySignal: false, reason: options.reason, inGameChecked: null };
      writeReview(review);
      console.log(`Accepted ${particle} for ${options.card}. Add it to PARTICLE_OVERRIDES in scripts/generate-removal-template.mjs, run npm run generate:removal, then node scripts/particle-review.mjs referrers --accept.`);
    } else {
      if (review.overrides[particle]) throw new Error(`${particle} is an accepted override; remove it from PARTICLE_OVERRIDES and ${REVIEW_PATH} first`);
      review.declined[particle] = options.reason;
      writeReview(review);
      console.log(`Declined ${particle}; it will not be raised again.`);
    }
    return 0;
  }
  throw new Error('Commands: referrers [--json] [--accept], candidates [--json], accept <path> --card <id> --reason "...", decline <path> --reason "..."');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((code) => process.exit(code), (error) => {
    console.error(`particle-review: ${error.message}`);
    process.exit(1);
  });
}
