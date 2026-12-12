// Prototype for /removal: extracts the stock npc_units.vdata_c, stores it
// uncompressed as a template and records every lane-trooper tracer string slot.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { uncompressSource2Resource } from '../src/lib/source2BinaryKv3.js';
import { KV3_TYPE, walkBinaryKv3Strings } from '../src/lib/source2Kv3Walker.js';
import { decompressLz4Block } from './lib/lz4Block.mjs';

const MODS_REPO = (process.env.DEADLOCK_MODS_REPO || 'F:/Users/FoxOS_User/Desktop/Deadlock-mods-collection').replace(/\\/g, '/').replace(/\/$/, '');
const CITADEL = (process.env.DEADLOCK_CITADEL || 'G:/SteamLibrary/steamapps/common/Deadlock/game/citadel').replace(/\\/g, '/').replace(/\/$/, '');
const PAK01 = `${CITADEL}/pak01_dir.vpk`;
const VPKEDIT_CLI = `${MODS_REPO}/vpk cli/vpkeditcli.exe`;
const VPK_MEMBER = 'scripts/npc_units.vdata_c';
const TEMPLATE_PATH = 'templates/removal/scripts/npc_units.vdata_c.template';
const GENERATED_PATH = 'src/data/trooperTracerRemoval.generated.js';
// Lane troopers ("minions"). Jungle neutral_trooper_* records are not lane troopers.
const TROOPER_RECORD = /^trooper_/;
const TRACER_KEY = 'm_szBulletTravelTracerParticle';
const EXPECTED_RECORDS = Object.freeze(['trooper_base', 'trooper_zipline_container', 'trooper_normal', 'trooper_medic', 'trooper_melee']);

function fail(message) {
  console.error(message);
  process.exit(1);
}

async function main() {
  const extracted = path.resolve('.tmp/removal/stock/npc_units.vdata_c');
  await mkdir(path.dirname(extracted), { recursive: true });
  execFileSync(VPKEDIT_CLI, ['--no-progress', '--extract', VPK_MEMBER, '--output', extracted, PAK01], { stdio: 'pipe' });
  const stock = new Uint8Array(await readFile(extracted));
  const template = uncompressSource2Resource(stock, { decompressLz4: decompressLz4Block });

  const slots = [];
  walkBinaryKv3Strings(template, (node) => {
    const [record, mapKey, weapon, key] = node.path;
    if (node.path.length !== 4 || !TROOPER_RECORD.test(record) || mapKey !== 'm_mapWeaponInfos' || key !== TRACER_KEY) return;
    if (node.type !== KV3_TYPE.STRING) fail(`${node.path.join('/')} is type ${node.type}, expected string`);
    slots.push({ record, weapon, offset: node.slotOffset, stringId: node.stringId, value: node.value });
  });

  const records = [...new Set(slots.map((slot) => slot.record))];
  const missing = EXPECTED_RECORDS.filter((record) => !records.includes(record));
  if (missing.length > 0) fail(`Stock npc_units.vdata_c has no tracer for: ${missing.join(', ')}`);
  const unexpected = records.filter((record) => !EXPECTED_RECORDS.includes(record));
  if (unexpected.length > 0) fail(`New trooper records need review before shipping: ${unexpected.join(', ')}`);
  if (slots.some((slot) => slot.value === '')) fail('A trooper tracer is already empty in the stock file');

  await mkdir(path.dirname(`public/${TEMPLATE_PATH}`), { recursive: true });
  await writeFile(`public/${TEMPLATE_PATH}`, template);
  const source = [
    'export const TROOPER_TRACER_REMOVAL = Object.freeze({',
    `  vpkPath: ${JSON.stringify(VPK_MEMBER)},`,
    `  templatePath: ${JSON.stringify(TEMPLATE_PATH)},`,
    `  templateSha256: ${JSON.stringify(createHash('sha256').update(template).digest('hex'))},`,
    `  stockSha256: ${JSON.stringify(createHash('sha256').update(stock).digest('hex'))},`,
    '  slots: Object.freeze([',
    slots.map((slot) => `    Object.freeze(${JSON.stringify(slot)})`).join(',\n'),
    '  ])',
    '});',
    ''
  ].join('\n');
  await writeFile(GENERATED_PATH, source);
  for (const slot of slots) console.log(`${slot.record}/${slot.weapon}: ${slot.value} @${slot.offset}`);
  console.log(`Generated ${slots.length} trooper tracer slots and ${template.byteLength} template bytes.`);
}

await main();
