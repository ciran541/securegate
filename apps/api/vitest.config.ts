import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    // Once per run: create the test database if needed and apply migrations to it.
    globalSetup: ['test/global-setup.ts'],
    // Before each test file: point the app at the test database with test settings.
    setupFiles: ['test/setup-env.ts'],
    // All files share ONE real test database, so run files one at a time.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
