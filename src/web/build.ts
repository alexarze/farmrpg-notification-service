import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, context } from 'esbuild';
import { pageDefinitions } from './pages/registry.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(__dirname);
const outDir = path.resolve(__dirname, '../../dist/public/assets');
const watch = process.argv.includes('--watch');

const entryPoints = Object.fromEntries(
  Object.values(pageDefinitions).map((page) => [
    page.scriptName,
    path.join(srcDir, page.entryFile),
  ]),
);

const sharedOptions = {
  entryPoints,
  outdir: outDir,
  bundle: true,
  format: 'esm' as const,
  splitting: true,
  sourcemap: true,
  target: ['es2022'],
  platform: 'browser' as const,
  jsx: 'automatic' as const,
  legalComments: 'none' as const,
};

await mkdir(outDir, { recursive: true });

if (watch) {
  const ctx = await context(sharedOptions);
  await ctx.watch();
  console.log('Watching React page bundles...');
} else {
  await build(sharedOptions);
}
