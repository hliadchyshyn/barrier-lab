import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: false,
  // workspace package ships raw .ts, so it must be bundled, not imported at runtime
  noExternal: ['@barrier-lab/types'],
});
