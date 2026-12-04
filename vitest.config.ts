import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Worktrees live under .worktrees/ inside the repo root; their tests
    // must never run from the main checkout (wrong cwd breaks relative
    // fixture paths). Each worktree runs its own `npm test` from its cwd.
    exclude: ['**/node_modules/**', '**/.worktrees/**'],
  },
});
