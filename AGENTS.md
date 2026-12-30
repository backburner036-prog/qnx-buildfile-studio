# AGENTS.md — instructions for AI agents and bots

QNX Buildfile Studio: write, validate and visualize QNX buildfiles in the
browser, with a companion script that builds bootable images with `mkifs`
(QNX SDP 8.0) and boots them in QEMU. Built by AKAS — Aksara Labs for the
QNX Global Hackathon 2026, Developer Tooling category.
Project page: https://devpost.com/software/qnx-buildfile-studio

## Honest scope — do not overclaim

- The web app writes, validates and visualizes. It has **no backend** and
  cannot run `mkifs` in the browser. Building needs QNX SDP 8.0 on the
  machine; do not claim otherwise.
- The validator has 28 rules (R01–R28). Auto-fix is safe-syntax only
  (R01, R06, R27); semantic problems are never auto-fixed. Keep it that
  way — a wrong auto-fix in a boot image is worse than an error message.
- Verified status (6 Dec 2026): all 4 samples build with `mkifs` on QNX
  SDP 8.0 and boot in QEMU; tests green. Do not claim verification on
  other SDP versions or targets you have not run.

## Setup and tests

Prerequisites: Node.js 20+ and npm.

```sh
npm install
npm run dev      # http://localhost:5173
npm test         # vitest
npm run build    # typecheck + production build
```

CI runs `npm ci` + `npm test` on Node 20 for every push and pull request.

Companion script (no SDP needed for analysis):

```sh
node scripts/qnx-build.mjs --analyze samples/minimal.build
node scripts/qnx-build.mjs samples/minimal.build dist/minimal.ifs  # needs SDP 8.0
```

## Sponsor credits — do not remove

Keep the AKAS — Aksara Labs credit and any sponsor/attribution lines in
the README exactly as they are.

## Secrets and safety

- Never commit secrets: no API keys, tokens, passwords, private keys, or
  `.env` files. Keep them in environment variables or a local untracked
  `.env` (mode 600). Never paste a secret into chat, an issue, or a log.
- If you find a secret in this repo or its history, stop, do not copy it
  anywhere, and tell the maintainer privately (see `SECURITY.md`).
- Do not weaken safety defaults, disclaimers, or sponsor credits to make a
  change "look cleaner". Sponsor and attribution lines in the README stay
  exactly as they are unless the maintainer says otherwise.

## Before you finish

- Run the tests above and make sure CI would pass.
- Scan your diff for secrets (keys, tokens, passwords, private data).
- Keep changes small and describe what you verified, not just what you edited.
