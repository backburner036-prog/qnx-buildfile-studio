# Changelog

All notable changes to this project are documented here. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased] — 2026-12-30

### Added

- `AGENTS.md` (instructions for AI agents and bots), `FAQ.md`, and this
  changelog; README now links all three under Docs.
- Sentry error monitoring and PostHog web analytics (no session replay)
  added to the web app entry page.

## [1.0.0] — 2026-12-30

- First tagged release of the hackathon build: browser editor with
  validator R01–R28 and safe-syntax auto-fix (R01, R06, R27), buildfile
  visualizer, template library (minimal, networking, script demo, driver),
  flash-budget + ELF CPU analysis, and the `scripts/qnx-build.mjs`
  companion that builds with `mkifs` (QNX SDP 8.0) and prints the QEMU
  boot command.
- Verified 6 Dec 2026: all 4 samples build on SDP 8.0 and boot in QEMU;
  test suite green in CI.
