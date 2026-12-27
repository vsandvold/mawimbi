import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Apart from the unit tests, because an evaluation of a real model costs money
// and needs a key. The setup file is theirs: `checkEdit` imports Tone, which
// it replaces.
export default defineConfig({
  root: path.resolve(import.meta.dirname, '../..'),
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
    include: ['evals/agent/agent.eval.ts'],
    testTimeout: 60 * 60 * 1000,
  },
});
