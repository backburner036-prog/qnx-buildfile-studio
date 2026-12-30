# Troubleshooting — qnx-buildfile-studio

QNX Buildfile Studio — write, validate, and visualize QNX buildfiles in the browser; companion script builds bootable images with mkifs (QNX SDP 8.0) and boots them in QEMU. QNX Global Hackathon 2026, Developer Tooling.

## First checks

- Confirm you are on the default branch (`main`) and have the latest changes.
- Read the README setup section end to end before changing code; most failures are a skipped setup step.
- Never paste secrets, tokens, private keys, or `.env` contents into an issue, log, or chat. Redact them first.

## Stack notes

- Node.js — check `package.json` scripts and the lockfile before reinstalling dependencies.
- Static HTML — serve the folder over HTTP instead of opening files directly, so relative assets and fetch calls behave as in production.

## Reproduce CI locally

CI in this repository runs:

No workflow run commands were found; run the checks documented in the README.

If a check fails locally and in CI with the same output, fix that first. If it only fails in CI, compare versions (runtime, OS, dependency lockfile) between your machine and the workflow file under `.github/workflows/`.

## Repository layout

- `.github`
- `.gitignore`
- `AGENTS.md`
- `CHANGELOG.md`
- `CODE_OF_CONDUCT.md`
- `CONTRIBUTING.md`
- `FAQ.md`
- `LICENSE`
- `README.md`
- `SECURITY.md`
- `docs`
- `index.html`
- `package-lock.json`
- `package.json`
- `samples`
- `scripts`
- `src`
- `tsconfig.json`
- `tsconfig.node.json`
- `vite.config.ts`
- `vitest.config.ts`

## Still stuck?

Open an issue with: what you ran, what you expected, the exact error output (secrets redacted), and your OS/runtime versions. Small, reproducible reports get fixed fastest.

## Documentation

- [README](../README.md)
- [FAQ](../FAQ.md)
- [Agent guide](../AGENTS.md)
- [Changelog](../CHANGELOG.md)
