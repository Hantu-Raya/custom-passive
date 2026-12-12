import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'subset-font.py');

// Writes the game font `source` to `target` (.woff2), subset to the glyphs the site renders.
export function subsetFont(source, target) {
  execFileSync(process.env.PYTHON || 'python', [SCRIPT, source, target], { stdio: 'inherit' });
}
