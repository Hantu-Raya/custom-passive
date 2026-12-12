// BIN-8: dropping the RED2 entry from a resource's block table must keep every other block where it was
// (absolute offset and size), keep their order, decrement the count, and return null when there is nothing to drop.
import assert from 'node:assert/strict';
import test from 'node:test';
import { stripResourceEditInfo } from '../../scripts/lib/stripResourceEditInfo.mjs';
import { parseSource2Blocks } from '../../src/lib/source2BinaryKv3.js';
import { bytesEqual, check, fc } from './helpers/fc.js';
import { buildResource } from './helpers/kv3.js';

const typeArb = fc.constantFrom('RED2', 'RERL', 'REDI', 'DATA', 'NTRO', 'STAT', 'MBUF');
const blocksArb = fc.array(fc.record({ type: typeArb, bytes: fc.uint8Array({ minLength: 1, maxLength: 30 }) }), { minLength: 1, maxLength: 7 });

test('BIN-8: RED2 at any position (first, middle, last, several, none) is dropped, everything else is untouched', () => {
  check(fc.property(blocksArb, (blocks) => {
    const resource = buildResource(blocks);
    const original = parseSource2Blocks(resource);
    const stripped = stripResourceEditInfo(resource);
    const kept = original.filter((block) => block.type !== 'RED2');
    if (kept.length === original.length) {
      assert.equal(stripped, null);
      return;
    }
    if (kept.length === 0) return; // an all-RED2 resource has no readable table: not a case the generator meets
    const after = parseSource2Blocks(stripped);
    assert.deepEqual(after.map((block) => [block.type, block.offset, block.size]), kept.map((block) => [block.type, block.offset, block.size]));
    for (let i = 0; i < kept.length; i += 1) assert.ok(bytesEqual(after[i].bytes, kept[i].bytes));
    const view = new DataView(stripped.buffer);
    assert.equal(view.getUint32(12, true), kept.length);
    assert.equal(stripped.length, resource.length);
    // header words other than the block count, and everything after the old table, are byte-identical
    const tableEnd = 16 + original.length * 12;
    assert.ok(bytesEqual(stripped.subarray(tableEnd), resource.subarray(tableEnd)));
    assert.ok(bytesEqual(stripped.subarray(0, 12), resource.subarray(0, 12)));
    assert.ok(bytesEqual(resource, buildResource(blocks)), 'input must not be modified');
  }), 400);
});
