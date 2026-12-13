import assert from 'node:assert/strict';
import test from 'node:test';
import { disabledFromIssues, gamebananaPlan, issuePlan, steamSignal } from '../scripts/lib/gameWatch.mjs';

test('kill-switch issues become disabled cards; other titles are ignored', () => {
  const issues = [
    { number: 31, title: 'disable: walker-effects', body: '\nWalkers crash the Hideout on 6950.\nMore detail.' },
    { number: 30, title: 'Disable: *', body: '' },
    { number: 32, title: 'disable: nonsense', body: 'x' },
    { number: 33, title: 'walkers are broken', body: 'x' }
  ];
  const result = disabledFromIssues(issues, ['walker-effects', 'snow']);
  assert.deepEqual(result.disabled, [
    { id: '*', reason: 'Switched off by the site owner.', issue: 30 },
    { id: 'walker-effects', reason: 'Walkers crash the Hideout on 6950.', issue: 31 }
  ]);
  assert.deepEqual(result.ignored, [32, 33]);
});

test('GameTracking is "behind" only when Steam moved six hours ago and GameTracking has not committed since', () => {
  const first = steamSignal(null, 100, '2026-12-20T00:00:00Z', '2026-12-19T00:00:00Z');
  assert.deepEqual(first, { changeNumber: 100, movedAt: null, gtBehind: false });
  const moved = steamSignal(first, 101, '2026-12-20T01:00:00Z', '2026-12-19T00:00:00Z');
  assert.deepEqual(moved, { changeNumber: 101, movedAt: '2026-12-20T01:00:00Z', gtBehind: false });
  assert.equal(steamSignal(moved, 101, '2026-12-20T06:59:00Z', '2026-12-19T00:00:00Z').gtBehind, false);
  assert.equal(steamSignal(moved, 101, '2026-12-20T07:00:00Z', '2026-12-19T00:00:00Z').gtBehind, true);
  assert.equal(steamSignal(moved, 101, '2026-12-20T07:00:00Z', '2026-12-20T02:00:00Z').gtBehind, false);
  // steamcmd.net down: keep what we knew.
  assert.equal(steamSignal(moved, null, '2026-12-20T07:00:00Z', null), moved);
});

test('one drift issue: opened on drift, rewritten when it changes, closed when current', () => {
  const stale = { state: 'stale', gt: { build: 6950 } };
  const current = { state: 'current', gt: { build: 6951 } };
  const body = '# Game update: Deadlock build 6950 (site was built for 6913)\n\nText\n';
  assert.deepEqual(issuePlan(stale, undefined, body), { action: 'create', title: 'Game update: Deadlock build 6950 (site was built for 6913)', body });
  assert.equal(issuePlan(stale, { number: 5, title: 'Game update: Deadlock build 6950 (site was built for 6913)', body }, body).action, 'none');
  assert.equal(issuePlan(stale, { number: 5, title: 'old', body }, body).action, 'update');
  const close = issuePlan(current, { number: 5 }, body);
  assert.equal(close.action, 'close');
  assert.match(close.comment, /6951/);
  assert.equal(issuePlan(current, undefined, body).action, 'none');
});

test('a GameBanana batch starts one deploy', () => {
  assert.deepEqual(gamebananaPlan(undefined, 100, 100), { mdate: 100, deploy: false });
  assert.deepEqual(gamebananaPlan(undefined, 100, 200), { mdate: 200, deploy: true });
  assert.deepEqual(gamebananaPlan(200, 100, 200), { mdate: 200, deploy: false });
  assert.deepEqual(gamebananaPlan(200, 100, null), { mdate: 200, deploy: false });
});
