// Gate G2 only (not merged): the own-game prototype in three engines.
import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config.mjs';

export default defineConfig({
  ...base,
  timeout: 120000,
  projects: ['chromium', 'firefox', 'webkit'].map((name) => ({
    name,
    testMatch: 'ownGameProto.spec.js',
    use: { ...devices[{ chromium: 'Desktop Chrome', firefox: 'Desktop Firefox', webkit: 'Desktop Safari' }[name]] }
  }))
});
