import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// QNX Buildfile Studio — Vite + React + TypeScript.
// The parser and validator run 100% client-side; no backend required.
// Only the optional `mkifs` build step (scripts/qnx-build.mjs) needs QNX SDP 8.0.
export default defineConfig({
  plugins: [react()],
});
