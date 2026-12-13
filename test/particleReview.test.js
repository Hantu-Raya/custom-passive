import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NPC_REMOVAL_META } from '../src/data/npcRemovalMeta.generated.js';
import { REMOVAL_EDITS } from '../src/lib/removalEdits.js';
import { candidates, overriddenParticles, referrerChanges, reviewProblems } from '../scripts/lib/particleReview.mjs';

const review = JSON.parse(readFileSync(new URL('../scripts/particleReview.json', import.meta.url), 'utf8'));
const overrides = overriddenParticles(NPC_REMOVAL_META, REMOVAL_EDITS);

test('every overridden particle is reviewed, none is a gameplay signal, and the file has no stale entries', () => {
  assert.equal(overrides.length, 42);
  assert.deepEqual(reviewProblems(review, overrides), []);
  // The audit found each override referenced by its own unit's models, clips or parent particle only: no vdata, no map.
  for (const [path, entry] of Object.entries(review.overrides)) {
    assert.ok(entry.referencedBy.length > 0, `${path} has referrers`);
    assert.ok(entry.referencedBy.every((file) => /\.(vmdl_c|vnmclip_c|vpcf_c)$/.test(file)), `${path}: ${entry.referencedBy.join(', ')}`);
  }
});

test('a path missing from the review file, or accepted but not overridden, fails', () => {
  const { [overrides[0].path]: _, ...rest } = review.overrides;
  assert.match(reviewProblems({ ...review, overrides: rest }, overrides)[0], /has no entry/);
  const extra = { ...review, overrides: { ...review.overrides, 'particles/x/new.vpcf_c': { card: 'snow', referencedBy: [], gameplaySignal: false } } };
  assert.match(reviewProblems(extra, overrides).at(-1), /not in PARTICLE_OVERRIDES/);
  const signal = { ...review, overrides: { ...review.overrides, [overrides[0].path]: { ...review.overrides[overrides[0].path], gameplaySignal: true } } };
  assert.match(reviewProblems(signal, overrides)[0], /gameplay signal/);
});

test('a second model referencing an overridden particle is a referrers item naming both files', () => {
  const path = 'particles/npc/tier2boss/tier2_boss_head_ambient.vpcf_c';
  const was = review.overrides[path].referencedBy;
  const items = referrerChanges(review, { [path]: [...was, 'models/npc/new_unit/new_unit.vmdl_c'] });
  assert.deepEqual(items, [{ kind: 'referrers', path, card: 'walker-effects', added: ['models/npc/new_unit/new_unit.vmdl_c'], removed: [] }]);
  assert.ok(was.some((file) => file.endsWith('.vmdl_c')), 'the existing Walker model is named too');
  assert.deepEqual(referrerChanges(review, { [path]: was }), []);
});

test('a new reload particle is a candidate for the hero card; reviewed ones are not raised again', () => {
  const known = [...Object.keys(review.overrides), ...Object.keys(review.declined)];
  const items = candidates(review, [...known, 'particles/abilities/newhero/newhero_anim_reload.vpcf_c', 'particles/abilities/newhero/newhero_ult.vpcf_c']);
  assert.deepEqual(items, [{ kind: 'candidate', path: 'particles/abilities/newhero/newhero_anim_reload.vpcf_c', card: 'hero-effects' }]);
});
