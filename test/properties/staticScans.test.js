// SYNC-7 / SYNC-10 (static scans, not generative): scripts parse, and visible UI source carries no hard-coded batch date.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

test('SYNC-7: every script under scripts/ passes node --check (a missing binding is caught by the sync tests, a syntax error here)', () => {
  const files = readdirSync('scripts', { recursive: true }).filter((name) => name.endsWith('.mjs'));
  assert.ok(files.length >= 9);
  for (const file of files) execFileSync(process.execPath, ['--check', `scripts/${file}`], { stdio: 'pipe' });
});

test('SYNC-10: components and pages contain no literal MM/DD or MM_DD batch date (text comes from the generated metadata)', () => {
  const files = ['src/components', 'src/pages'].flatMap((dir) => readdirSync(dir, { recursive: true }).filter((name) => /\.(jsx|astro)$/.test(name)).map((name) => `${dir}/${name}`));
  assert.ok(files.length > 0);
  for (const file of files) {
    const text = readFileSync(file, 'utf8').replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(text, /(?<![\d.:/_-])(0[1-9]|1[0-2])[_/](0[1-9]|[12]\d|3[01])(?![\d_/-])/, file);
  }
});
