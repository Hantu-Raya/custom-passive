// A tiny stand-in for the player's pak01: a directory (pak01_dir.vpk) with one entry, scripts/npc_units.vdata_c, in
// archive 0 (pak01_000.vpk). Built from the committed template, optionally changed, so tests run without the game.
import { readFileSync } from 'node:fs';
import { crc32 } from '../../src/lib/crc32.js';

export const TEMPLATE = new Uint8Array(readFileSync(new URL('../../public/templates/removal/scripts/npc_units.vdata_c.template', import.meta.url)));

// The template with one string replaced by another of the same length (strings appear once in its string table).
export function withString(bytes, from, to) {
  if (from.length !== to.length) throw new Error('Same length only');
  const copy = Buffer.from(bytes);
  const at = copy.indexOf(from);
  if (at < 0 || copy.indexOf(from, at + 1) >= 0) throw new Error(`${from} must appear exactly once`);
  copy.write(to, at, 'latin1');
  return new Uint8Array(copy);
}

// A key renamed, as the 6711 update did to weapon keys: every unit with a muzzle flash stops matching its pins.
export const RENAMED_KEY = () => withString(TEMPLATE, 'm_szMuzzleFlashEffectName', 'm_szMuzzleFlashEffectNamX');
// A newer file the rules still accept: a trooper tracer now points at another particle.
export const CHANGED_VALUE = () => withString(TEMPLATE, 'particles/weapon_fx/trooper/trooper_bullet_travel.vpcf', 'particles/weapon_fx/trooper/trooper_bullet_trave2.vpcf');

function cString(text) {
  return [...Buffer.from(`${text}\0`, 'latin1')];
}

// -> { directory: Uint8Array, archive: Uint8Array, crc }
export function ownGamePak(npcUnits = TEMPLATE) {
  const crc = crc32(npcUnits);
  const entry = new Uint8Array(18);
  const view = new DataView(entry.buffer);
  view.setUint32(0, crc, true);
  view.setUint16(4, 0, true); // no preload
  view.setUint16(6, 0, true); // archive 0
  view.setUint32(8, 0, true); // offset
  view.setUint32(12, npcUnits.byteLength, true);
  view.setUint16(16, 0xffff, true);
  const tree = Uint8Array.from([...cString('vdata_c'), ...cString('scripts'), ...cString('npc_units'), ...entry, 0, 0, 0]);
  const header = new Uint8Array(28);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(0, 0x55aa1234, true);
  headerView.setUint32(4, 2, true);
  headerView.setUint32(8, tree.byteLength, true);
  const directory = new Uint8Array(header.byteLength + tree.byteLength);
  directory.set(header, 0);
  directory.set(tree, header.byteLength);
  return { directory, archive: new Uint8Array(npcUnits), crc };
}

// For Playwright's setInputFiles.
export const asFile = (name, bytes) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
