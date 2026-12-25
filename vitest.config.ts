import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: ['tests/unit/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/healing/**', 'src/config/**', 'drift/**', 'benchmark/**'],
      reporter: ['text', 'json-summary'],
    },
  },
});
