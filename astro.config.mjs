import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';

function currentCommit() {
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return process.env.GITHUB_SHA?.slice(0, 7) || 'local';
  }
}

// One id per build, shared by the page bundle and dist/version.json.
const builtAt = new Date().toISOString();
const commit = currentCommit();
const webBuild = { buildId: `${commit}-${builtAt}`, commit, builtAt };

// The game build each generated part of the page came from, for the game-status check (src/lib/gameStatus.js).
const gameManifest = JSON.parse(readFileSync(fileURLToPath(new URL('./src/data/gameManifest.generated.json', import.meta.url)), 'utf8'));
const gameBuilds = Object.fromEntries(Object.entries(gameManifest.sections || {}).map(([section, value]) => [section, value.clientVersion]));

// 7z-wasm and zstd-wasm each hold a default `new URL('x.wasm', import.meta.url)`, which Vite emits as a hashed copy
// in _astro (1.9 MB). Both are always started with an explicit path (locateFile / init), so the copies are never
// requested: the browser loads public/7zz.wasm and public/zstd.wasm at the base root.
function dropUnusedWasmCopies() {
  return {
    name: 'drop-unused-wasm-copies',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const fileName of Object.keys(bundle)) {
        if (bundle[fileName].type === 'asset' && fileName.endsWith('.wasm')) delete bundle[fileName];
      }
    }
  };
}

export default defineConfig({
  site: 'https://hantu-raya.github.io',
  base: '/custom-passive/',
  integrations: [preact()],
  vite: {
    plugins: [dropUnusedWasmCopies()],
    define: {
      __WEB_BUILD__: JSON.stringify(webBuild),
      __GAME_BUILDS__: JSON.stringify(gameBuilds)
    },
    resolve: {
      alias: {
        module: fileURLToPath(new URL('./src/lib/nodeModuleShim.js', import.meta.url))
      }
    }
  }
});
