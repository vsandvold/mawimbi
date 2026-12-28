import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

/**
 * The tests that are tagged `@webkit`, in Safari's engine. A config of its own,
 * so that the other tests run where only Chromium is installed. What this
 * cannot show: kb/verification.md, "Safari's engine".
 */
export default defineConfig({
  ...base,
  grep: /@webkit/,
  // The base has flags for Chromium, and WebKit does not start with them.
  use: { ...base.use, launchOptions: {} },
  projects: [{ name: 'webkit', use: { ...devices['Desktop Safari'] } }],
});
