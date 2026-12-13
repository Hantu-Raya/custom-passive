import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}{ext}',
  expect: {
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide'
    }
  },
  projects: [
    {
      name: 'e2e',
      testMatch: /(custom-passive|categoryBoards|tierBoard|shopRail|shopFilters|removal|ownGame)\.spec\.js$/
    },
    // Own-game mode reads the player's files with File.slice: checked in the other two engines as well.
    // Needs `npx playwright install firefox webkit` once.
    { name: 'own-game-firefox', testMatch: 'ownGame.spec.js', use: { ...devices['Desktop Firefox'] } },
    { name: 'own-game-webkit', testMatch: 'ownGame.spec.js', use: { ...devices['Desktop Safari'] } },
    {
      name: 'visual',
      testMatch: 'visual.spec.js',
      use: {
        viewport: { width: 1600, height: 900 },
        deviceScaleFactor: 1,
        reducedMotion: 'reduce'
      }
    }
  ],
  use: {
    baseURL: 'http://127.0.0.1:4321/custom-passive/'
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1',
    url: 'http://127.0.0.1:4321/custom-passive/',
    reuseExistingServer: !process.env.CI,
    timeout: 120000
  }
});
