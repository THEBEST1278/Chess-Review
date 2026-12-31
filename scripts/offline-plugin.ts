/** Writes sw.js after a build: the service worker, with a list of every file of the site. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';

/** The optional full-strength engine is far too big to save on every device. */
const MAX_BYTES = 20_000_000;

export function offline(): Plugin {
  let out = '';
  return {
    name: 'ply-offline',
    apply: 'build',
    configResolved: (config) => void (out = resolve(config.root, config.build.outDir)),
    closeBundle() {
      const files: Record<string, string> = {};
      for (const entry of readdirSync(out, { recursive: true, withFileTypes: true })) {
        if (!entry.isFile() || entry.name === 'sw.js' || entry.name.startsWith('.')) continue;
        const path = join(entry.parentPath, entry.name);
        const body = readFileSync(path);
        if (body.length <= MAX_BYTES) files[relative(out, path).split(sep).join('/')] = createHash('sha256').update(body).digest('hex');
      }
      const list = JSON.stringify(Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))));
      const code = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8');
      const version = createHash('sha256').update(list + code).digest('hex').slice(0, 12);
      const filled = code.replace('const FILES = {};', () => `const FILES = ${list};`).replace("const VERSION = 'dev';", `const VERSION = '${version}';`);
      if (!filled.includes(version) || filled.includes('FILES = {};')) throw new Error('service-worker.js has no place for the file list');
      writeFileSync(join(out, 'sw.js'), filled);
    },
  };
}
