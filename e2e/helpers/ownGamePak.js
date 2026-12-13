// A tiny stand-in for the player's pak01: a directory (pak01_dir.vpk) with one entry, scripts/npc_units.vdata_c, in
// archive 0 (pak01_000.vpk). Built from the committed template, optionally changed, so tests run without the game.
import { readFileSync } from 'node:fs';
import { crc32 } from '../../src/lib/crc32.js';
import { NPC_REMOVAL_META as NPC_REMOVAL } from '../../src/data/npcRemovalMeta.generated.js';
import { KV3_TYPE, walkBinaryKv3Strings } from '../../src/lib/source2Kv3Walker.js';
import { lz4LiteralBlock, readClipScales } from '../../src/lib/zeroScaleClip.js';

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

// A pak01 directory and its archives: `files` [{ path, bytes, archive }]. -> { directory, archives: { name: bytes } }
export function vpkPair(files) {
  const archives = {};
  const tree = [];
  const byExtension = new Map();
  for (const file of files) {
    const dot = file.path.lastIndexOf('.');
    const slash = file.path.lastIndexOf('/');
    const extension = file.path.slice(dot + 1);
    const folder = slash < 0 ? ' ' : file.path.slice(0, slash);
    const name = file.path.slice(slash + 1, dot);
    if (!byExtension.has(extension)) byExtension.set(extension, new Map());
    const folders = byExtension.get(extension);
    if (!folders.has(folder)) folders.set(folder, []);
    folders.get(folder).push({ ...file, name });
  }
  for (const [extension, folders] of byExtension) {
    tree.push(...cString(extension));
    for (const [folder, entries] of folders) {
      tree.push(...cString(folder));
      for (const entry of entries) {
        const archiveName = `pak01_${String(entry.archive).padStart(3, '0')}.vpk`;
        const before = archives[archiveName] || new Uint8Array(0);
        const record = new Uint8Array(18);
        const view = new DataView(record.buffer);
        view.setUint32(0, crc32(entry.bytes), true);
        view.setUint16(4, 0, true);
        view.setUint16(6, entry.archive, true);
        view.setUint32(8, before.byteLength, true);
        view.setUint32(12, entry.bytes.byteLength, true);
        view.setUint16(16, 0xffff, true);
        tree.push(...cString(entry.name), ...record);
        const grown = new Uint8Array(before.byteLength + entry.bytes.byteLength);
        grown.set(before, 0);
        grown.set(entry.bytes, before.byteLength);
        archives[archiveName] = grown;
      }
      tree.push(0);
    }
    tree.push(0);
  }
  tree.push(0);
  const header = new Uint8Array(28);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(0, 0x55aa1234, true);
  headerView.setUint32(4, 2, true);
  headerView.setUint32(8, tree.length, true);
  const directory = new Uint8Array(header.byteLength + tree.length);
  directory.set(header, 0);
  directory.set(Uint8Array.from(tree), header.byteLength);
  return { directory, archives };
}

// -> { directory, archive, crc }: npc_units alone, in pak01_000.vpk.
export function ownGamePak(npcUnits = TEMPLATE) {
  const { directory, archives } = vpkPair([{ path: 'scripts/npc_units.vdata_c', bytes: npcUnits, archive: 0 }]);
  return { directory, archive: archives['pak01_000.vpk'], crc: crc32(npcUnits) };
}

// Stand-ins for the stock files, made from the committed templates by undoing the generator's patch, so that
// patching them again gives the template bytes exactly. Not Valve's bytes, but the same shape.
const publicFile = (templatePath) => new Uint8Array(readFileSync(new URL(`../../public/${templatePath}`, import.meta.url)));

// A zero-scaled clip with every bone scale back at 1.0 (buffer 2 is one literal LZ4 block after zeroScaleClip).
export function stockClip(templatePath) {
  const template = publicFile(templatePath);
  const { dataBlock, compressed1, buffer2, scales, buffer2At } = readClipScales(template);
  const head = lz4LiteralBlock(buffer2).byteLength - buffer2.byteLength;
  const out = new Uint8Array(template);
  for (const node of scales) out[dataBlock.offset + 120 + compressed1 + head + buffer2At(node)] = KV3_TYPE.DOUBLE_ONE;
  return out;
}

// A patched snow material with its edited floats set to made-up stock values (unique in the file).
const STOCK_FLOATS = { g_flMaxHeight: 512.125, g_flMaxSnowDepth: 3.375, g_flFarClip: 1536.25, g_flFlakeRadius: 1.4375 };
export function stockMaterial(templatePath) {
  const out = publicFile(templatePath);
  const readable = Uint8Array.from(out);
  new DataView(readable.buffer).setUint16(6, 0, true);
  const names = new Map();
  const slots = new Map();
  walkBinaryKv3Strings(readable, (node) => { if (node.path.at(-1) === 'm_name') names.set(node.path.slice(0, -1).join('/'), node.value); }, {
    onScalar: (node) => { if (node.path.at(-1) === 'm_flValue' && node.type === KV3_TYPE.DOUBLE) slots.set(node.path.slice(0, -1).join('/'), node.slotOffset); }
  });
  const view = new DataView(out.buffer);
  for (const [key, name] of names) if (name in STOCK_FLOATS) view.setFloat64(slots.get(key), STOCK_FLOATS[name], true);
  return out;
}

// Every file the nine cards read from the game, as a pak01 pair: npc_units, the clips, the snow files, the empty
// particle and one placeholder per overridden particle. `drop`: paths to leave out.
export function fullGamePak({ npcUnits = TEMPLATE, drop = [] } = {}) {
  const files = [{ path: 'scripts/npc_units.vdata_c', bytes: npcUnits, archive: 0 }];
  for (const unit of Object.values(NPC_REMOVAL.clipOverrides)) for (const clip of Object.values(unit).flat()) files.push({ path: clip.path, bytes: stockClip(clip.templatePath), archive: 1 });
  for (const unit of Object.values(NPC_REMOVAL.fileOverrides)) {
    for (const file of Object.values(unit).flat()) {
      files.push({ path: file.path, bytes: file.path.endsWith('.vmat_c') ? stockMaterial(file.templatePath) : publicFile(file.templatePath), archive: 2 });
    }
  }
  files.push({ path: NPC_REMOVAL.emptyParticle, bytes: publicFile(NPC_REMOVAL.emptyParticleTemplatePath), archive: 3 });
  const overrides = new Set(Object.values(NPC_REMOVAL.particleOverrides).flatMap((unit) => Object.values(unit).flat()));
  for (const particle of overrides) files.push({ path: particle, bytes: Uint8Array.of(1, 2, 3, 4), archive: 3 });
  return vpkPair(files.filter((file) => !drop.includes(file.path)));
}

// For Playwright's setInputFiles.
export const asFile = (name, bytes) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
