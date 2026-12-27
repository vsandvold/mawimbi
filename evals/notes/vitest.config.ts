import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Apart from the unit tests, because the note model takes minutes.
export default defineConfig({
  root: path.resolve(import.meta.dirname, '../..'),
  test: {
    include: ['evals/notes/notes.eval.ts'],
    // Shows at once how far it is.
    disableConsoleIntercept: true,
    testTimeout: 60 * 60 * 1000,
  },
});
