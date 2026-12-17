// src/data/gameManifest.generated.json: what each generator built from, so a later check (local or against
// GameTracking's pak01_dir.txt) can say exactly which generated files are stale. One section per generator; each
// generator rewrites only its own section. Output is sorted and stable, so an unchanged input gives no diff.
//
// A section: { clientVersion, inputs: [...] } where each input is one of
//   { kind: 'pak', path, crc, size, role, units? }   a pak01 member (crc and size as in GameTracking's pak01_dir.txt)
//   { kind: 'loose', path, sha256, role }           a file under the game's citadel folder, path relative to it
//   { kind: 'external', path, sha256, role }        anything else (mods repo, GameBanana archive), path as named
// Roles: 'ships-whole' (the download carries a copy), 'patched-from' (the download carries a patched copy),
// 'overridden' (the download replaces it with the empty particle), 'read' (data is derived from it), 'asset'
// (an image or font the site shows).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { readVpkDirectory } from './vpkDirectory.mjs';

export const GAME_MANIFEST_PATH = 'src/data/gameManifest.generated.json';
export const GAME_TARGETS_PATH = 'src/data/gameTargets.generated.js';
const ROLES = new Set(['ships-whole', 'patched-from', 'overridden', 'read', 'asset']);

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function readGameManifest(manifestPath = GAME_MANIFEST_PATH) {
  if (!existsSync(manifestPath)) return { format: 1, sections: {} };
  return JSON.parse(readFileSync(manifestPath, 'utf8'));
}

// Builds the inputs of one section from the install. `pak`: [{ path, role, units?, optional?, pinAbsent? }] (an
// optional member missing from pak01 is skipped; a pinAbsent one is recorded with crc and size null, so its return
// is drift); `without`: pak01 members to treat as absent (generate-removal-template --without); `loose`: [{ path, role }] relative to citadel; `external`:
// [{ path, file, role }] where `file` is read and `path` is what gets recorded.
export function collectInputs({ citadel, pak = [], loose = [], external = [], without = new Set() }) {
  const directory = pak.length > 0 ? readVpkDirectory(path.join(citadel, 'pak01_dir.vpk')) : new Map();
  for (const member of without) directory.delete(member);
  const inputs = [];
  const merged = new Map();
  for (const entry of pak) {
    if (!ROLES.has(entry.role)) throw new Error(`Unknown manifest role ${entry.role}`);
    const found = directory.get(entry.path) || (entry.pinAbsent ? { crc: null, size: null } : null);
    if (!found && entry.optional) continue;
    if (!found) throw new Error(`pak01 has no ${entry.path}`);
    const key = `${entry.path}\0${entry.role}`;
    const previous = merged.get(key);
    if (previous) {
      if (entry.units) previous.units = [...new Set([...(previous.units || []), ...entry.units])].sort();
      continue;
    }
    const input = { kind: 'pak', path: entry.path, crc: found.crc, size: found.size, role: entry.role, ...(entry.units ? { units: [...entry.units].sort() } : {}) };
    merged.set(key, input);
    inputs.push(input);
  }
  for (const entry of loose) {
    if (!ROLES.has(entry.role)) throw new Error(`Unknown manifest role ${entry.role}`);
    if (entry.optional && !existsSync(path.join(citadel, entry.path))) continue;
    inputs.push({ kind: 'loose', path: entry.path, sha256: sha256(readFileSync(path.join(citadel, entry.path))), role: entry.role });
  }
  for (const entry of external) {
    if (!ROLES.has(entry.role)) throw new Error(`Unknown manifest role ${entry.role}`);
    inputs.push({ kind: 'external', path: entry.path, sha256: sha256(readFileSync(entry.file)), role: entry.role });
  }
  return inputs.sort((a, b) => a.kind.localeCompare(b.kind) || a.path.localeCompare(b.path) || a.role.localeCompare(b.role));
}

export function writeGameManifestSection(name, section, manifestPath = GAME_MANIFEST_PATH) {
  const manifest = readGameManifest(manifestPath);
  manifest.format = 1;
  manifest.sections = { ...manifest.sections, [name]: section };
  manifest.sections = Object.fromEntries(Object.entries(manifest.sections).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  if (manifestPath === GAME_MANIFEST_PATH) writeFileSync(GAME_TARGETS_PATH, renderGameTargetsModule(manifest));
  return manifest;
}

// The part of the manifest the page needs, small enough to bundle: the game build of each section, and the pak01
// files a download carries copies of or is patched from, with the CRC the site was built from. `filter`: the Shop's
// abilities file (every passive filter, and the hero card, which edits it). `units`: the Removal units that ship it,
// [] for a file every card ships.
export function gameTargets(manifest) {
  const builds = {};
  const targets = {};
  for (const [section, { clientVersion, inputs }] of Object.entries(manifest.sections || {})) {
    builds[section] = clientVersion ?? null;
    for (const input of inputs) {
      if (input.kind !== 'pak') continue;
      const filter = section === 'presets' && input.path === 'scripts/abilities.vdata_c';
      const removal = section === 'removal' && input.role !== 'asset' && input.role !== 'read';
      if (!filter && !removal) continue;
      const target = targets[input.path] || (targets[input.path] = { crc: input.crc });
      if (filter) target.filter = true;
      if (removal) target.units = [...new Set([...(target.units || []), ...(input.units || [])])].sort();
    }
  }
  const sorted = Object.fromEntries(Object.keys(targets).sort().map((key) => [key, targets[key]]));
  return { builds, targets: sorted };
}

export function renderGameTargetsModule(manifest) {
  const { builds, targets } = gameTargets(manifest);
  return [
    '// Generated from gameManifest.generated.json by scripts/lib/gameManifest.mjs. Do not edit.',
    '// GAME_BUILDS: the game build each generator ran against. GAME_TARGETS: pak01 files a download carries copies of',
    '// or is patched from -> { crc, filter?, units? } (units: the Removal units that ship it, [] for every card).',
    `export const GAME_BUILDS = Object.freeze(${JSON.stringify(builds)});`,
    '',
    'export const GAME_TARGETS = Object.freeze({',
    ...Object.entries(targets).map(([key, value], index, all) => `  ${JSON.stringify(key)}: Object.freeze(${JSON.stringify(value)})${index < all.length - 1 ? ',' : ''}`),
    '});',
    ''
  ].join('\n');
}

// Inputs of every section whose pak01 member differs from `directory` (a Map from readVpkDirectory or
// parsePak01DirText): [{ section, path, role, units, was, now }] with `now` null when the file is gone.
export function stalePakInputs(manifest, directory) {
  const stale = [];
  for (const [section, { inputs }] of Object.entries(manifest.sections || {})) {
    for (const input of inputs) {
      if (input.kind !== 'pak') continue;
      const now = directory.get(input.path) || null;
      // Pinned absent (a dormant seasonal file) and still absent: current.
      if (!now && input.crc === null) continue;
      if (!now || now.crc !== input.crc || now.size !== input.size) {
        stale.push({ section, path: input.path, role: input.role, units: input.units || [], was: input.crc === null ? null : { crc: input.crc, size: input.size }, now: now && { crc: now.crc, size: now.size } });
      }
    }
  }
  return stale;
}
