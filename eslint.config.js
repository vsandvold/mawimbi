import { readdirSync } from 'node:fs';
import js from '@eslint/js';
import globals from 'globals';
import reactPlugin from 'eslint-plugin-react';
import reactHooksPlugin from 'eslint-plugin-react-hooks';
import tsEslint from 'typescript-eslint';

// Lowest first. A feature may import from its own layer and from those below it.
// Why, and what to do when it does not fit: CLAUDE.md, "Design Principles".
const FEATURE_LAYERS = [
  [
    'audio',
    'playback',
    'recording',
    'tracks',
    'analysis',
    'classification',
    'transcription',
    'rhythm',
    'storage',
  ],
  ['notes', 'arrange', 'selection'],
  ['project', 'export'],
  ['timeline', 'stringmode', 'agent'],
  ['workstation', 'home', 'settings'],
];

export default tsEslint.config(
  { ignores: ['dist', 'node_modules'] },
  js.configs.recommended,
  ...tsEslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      globals: { ...globals.browser },
    },
    plugins: {
      react: reactPlugin,
      'react-hooks': reactHooksPlugin,
    },
    rules: {
      'react/react-in-jsx-scope': 'off',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
    },
    settings: {
      react: { version: 'detect' },
    },
  },
  ...directionRules(),
);

function directionRules() {
  const features = FEATURE_LAYERS.flat();
  const unlisted = readdirSync('src/features').filter(
    (name) => !features.includes(name),
  );
  if (unlisted.length > 0) {
    throw new Error(`Add to FEATURE_LAYERS: ${unlisted.join(', ')}`);
  }

  const layers = FEATURE_LAYERS.slice(0, -1).map((layer, index) =>
    forbidImports(
      layer.map((name) => `src/features/${name}/**`),
      FEATURE_LAYERS.slice(index + 1).flat(),
      'This feature belongs to a higher layer (FEATURE_LAYERS in eslint.config.js). Move what both need down instead.',
    ),
  );
  const shared = forbidImports(
    ['src/shared/**'],
    ['features'],
    'Shared code may not depend on a feature.',
  );
  return [...layers, shared];
}

// Tests may put features of any layer together.
function forbidImports(files, folders, message) {
  const regex = `^(\\.|@/).*/(${folders.join('|')})/`;
  return {
    files,
    ignores: ['**/__tests__/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ regex, message }] }],
    },
  };
}
