import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['./src/index.ts'],
  platform: 'browser',
  minify: true,
  sourcemap: true,
  publint: true,
  attw: {
    profile: 'esm-only',
  },
});
