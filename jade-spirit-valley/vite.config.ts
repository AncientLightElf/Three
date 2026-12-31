import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import tailwind from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

/** content hash of every file, read by public/sw.js */
function fileList(): Plugin {
  let dir = '';
  return {
    name: 'file-list',
    apply: 'build',
    configResolved(c) { dir = join(c.root, c.build.outDir); },
    closeBundle() {
      const names = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name).slice(dir.length + 1).replaceAll('\\', '/'));
      const list = names.filter((n) => !/^(index\.html|sw\.js|files\.json)$/.test(n)).sort().map((n) => [n, createHash('sha256').update(readFileSync(join(dir, n))).digest('hex').slice(0, 12)]);
      writeFileSync(join(dir, 'files.json'), JSON.stringify(Object.fromEntries(list)));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [tailwind(), fileList()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, assetsInlineLimit: 0 },
});
