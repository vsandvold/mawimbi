import path from 'path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import svgr from 'vite-plugin-svgr';
import { agentDevServer } from './server/agentDevServer.ts';

/**
 * The shaders are text to the minifier, so their comments and spaces would be downloaded
 * by every user: 2 KB of the 22 KB that the timeline may take.
 */
function shrinkShaders(): Plugin {
  return {
    name: 'shrink-shaders',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('/stringmode/flowRenderer.ts')) return;
      const stripped = code.replace(/`#version[^`]*`/g, (shader) =>
        shader
          .replace(/\/\/.*/g, '')
          .replace(/\n\s+/g, '\n')
          // Not around + and -, because `a - -b` would become `a--b`, and not
          // in lines with #, where a space ends the name of a macro.
          .replace(/^(?!#).*/gm, (line) =>
            line.replace(/ *([=*,;(){}<>?:]) */g, '$1'),
          ),
      );
      return { code: stripped, map: null };
    },
  };
}

export default defineConfig({
  plugins: [tailwindcss(), react(), svgr(), shrinkShaders(), agentDevServer()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    proxy: {
      '/models': {
        target: 'https://essentia.upf.edu',
        changeOrigin: true,
      },
    },
  },
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['onnxruntime-web'],
    // Only workers and dynamic imports reach these, so the dev server's startup
    // scan misses them. Discovering one mid-session reloads the page, which
    // drops the upload that triggered it.
    include: [
      '@spotify/basic-pitch',
      'essentia.js/dist/essentia.js-core.es.js',
      'signalsmith-stretch',
      '@zip.js/zip.js/lib/zip-core-native.js',
    ],
  },
  assetsInclude: ['**/*.wasm', '**/*.onnx'],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
    clearMocks: true,
    exclude: ['**/node_modules/**', 'e2e/**'],
    server: {
      deps: {
        inline: ['tone'],
      },
    },
  },
});
