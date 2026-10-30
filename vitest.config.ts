import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/**/src/**/*.test.ts',
      'services/**/src/**/*.test.ts',
      'apps/**/src/**/*.test.ts',
    ],
    passWithNoTests: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      // The policy package carries the safety argument, so it is held to full
      // branch coverage (WP4 acceptance test). Other packages are reported but
      // not gated yet.
      include: ['packages/*/src/**/*.ts'],
      exclude: [
        '**/*.test.ts',
        '**/test-helpers.ts',
        'packages/*/src/index.ts',
      ],
      thresholds: {
        'packages/policy/src/**': {
          branches: 100,
          functions: 100,
          lines: 100,
          statements: 100,
        },
      },
    },
  },
});
