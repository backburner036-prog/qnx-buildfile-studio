import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Worktrees live under .worktrees/ inside the repo root; their tests
    // must never run from the main checkout (wrong cwd breaks relative
    // fixture paths). Each worktree runs its own `npm test` from its cwd.
    exclude: ['**/node_modules/**', '**/.worktrees/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.ts', 'src/**/*.tsx'],
      exclude: ['**/__tests__/**', 'src/main.tsx'],
    },
  },
});
