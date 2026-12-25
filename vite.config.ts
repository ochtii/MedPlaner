/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/** Basis-Pfad: auf GitHub Pages /<Repo>/, per BASE_PATH überschreibbar. */
const base = process.env.BASE_PATH ?? '/MedPlaner/';

/** Schreibt nach dem Build den Service Worker mit der Liste aller ausgelieferten Dateien. */
function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'medplaner-service-worker',
    apply: 'build',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
    },
    closeBundle() {
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const path = join(dir, name);
          if (statSync(path).isDirectory()) walk(path);
          else if (name !== 'sw.js') files.push(relative(outDir, path).split('\\').join('/'));
        }
      };
      walk(outDir);
      files.sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const template = readFileSync(resolve('scripts/sw-template.js'), 'utf8');
      writeFileSync(
        join(outDir, 'sw.js'),
        template
          .replace('__VERSION__', hash.digest('hex').slice(0, 12))
          .replace('__FILES__', JSON.stringify(files)),
      );
    },
  };
}

export default defineConfig({
  base,
  plugins: [react(), serviceWorker()],
  build: {
    target: ['safari16', 'chrome107', 'firefox115'],
    cssTarget: ['safari16', 'chrome107', 'firefox115'],
    chunkSizeWarningLimit: 2000,
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    // Die Berechnung darf nicht von der Zeitzone des Rechners abhängen.
    env: { TZ: process.env.TZ ?? 'America/Los_Angeles' },
  },
});
