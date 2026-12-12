// V11: the VPK tree sorted file names with localeCompare (locale and ICU dependent) and extensions/directories with the
// default sort (code-unit order). The same input could therefore produce different bytes on another machine.
// Names are now sorted in UTF-16 code-unit order like everything else. Shipped data must not change: exhaustively proven
// below for every selection of removal cards, against a frozen copy of the old writer under several locales.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ABILITIES_PATH, buildRemovalFiles, REMOVAL_EDITS } from '../../src/lib/removalEdits.js';
import { writeVpk } from '../../src/lib/vpkWriter.js';
import { bytesEqual, check, fc } from './helpers/fc.js';
import { legacyWriteVpk } from './helpers/legacyVpkWriter.js';
import { filesArb, parseVpkTree } from './helpers/vpk.js';

const compareUnits = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

test('V11: the tree lists extensions, directories and names in UTF-16 code-unit order', () => {
  check(fc.property(filesArb(10), (files) => {
    const { entries } = parseVpkTree(writeVpk(files));
    for (let i = 1; i < entries.length; i += 1) {
      const a = entries[i - 1];
      const b = entries[i];
      const order = compareUnits(a.ext, b.ext) || compareUnits(a.dir, b.dir) || compareUnits(a.name, b.name);
      assert.ok(order < 0, `${a.dir}/${a.name}.${a.ext} before ${b.dir}/${b.name}.${b.ext}`);
    }
  }), 300);
});

test('V11: the bytes do not depend on the platform collation: output is identical with localeCompare sabotaged', () => {
  check(fc.property(filesArb(10), (files) => {
    const expected = writeVpk(files);
    const original = String.prototype.localeCompare;
    String.prototype.localeCompare = function reversed(other) { return original.call(String(other), String(this)); };
    try {
      assert.ok(bytesEqual(writeVpk(files), expected));
    } finally {
      String.prototype.localeCompare = original;
    }
  }), 150);
});

test('V11 (class a, exhaustive): every selection of removal cards, with and without the Shop file, writes the same VPK bytes as the old locale-sorted writer in 7 locales', async () => {
  const loader = async (target) => new Uint8Array(readFileSync(`public/${target.templatePath}`));
  const ids = REMOVAL_EDITS.map((edit) => edit.id);
  assert.ok(ids.length <= 10, 'subset enumeration is 2^n');
  let sets = 0;
  const locales = [undefined, 'en-US', 'de', 'sv', 'tr', 'lt', 'da'];
  for (let mask = 1; mask < 2 ** ids.length; mask += 1) {
    const selected = ids.filter((_, index) => mask & (1 << index));
    const removal = await buildRemovalFiles(selected, loader);
    for (const withShop of [false, true]) {
      const files = [...(withShop ? [{ path: ABILITIES_PATH, bytes: new Uint8Array([1, 2, 3, 4]) }] : []), ...removal.map(({ path, bytes }) => ({ path, bytes }))];
      const now = writeVpk(files);
      for (const locale of locales) assert.ok(bytesEqual(now, legacyWriteVpk(files, locale)), `locale ${locale} selection ${selected.join('+')} shop ${withShop}`);
      sets += 1;
    }
  }
  assert.equal(sets, (2 ** ids.length - 1) * 2);
});
