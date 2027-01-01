# QNX Buildfile Studio

![Banner](docs/banner.webp)

Built by AKAS — Aksara Labs (https://aksaralabs.xyz).
**Docs:** [FAQ](FAQ.md) · [AGENTS.md](AGENTS.md) · [CHANGELOG](CHANGELOG.md)



[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue.svg)](https://www.typescriptlang.org) [![React 19](https://img.shields.io/badge/React-19-61DAFB.svg)](https://react.dev) [![CI](https://github.com/backburner036-prog/qnx-buildfile-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/backburner036-prog/qnx-buildfile-studio/actions/workflows/ci.yml) [![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE) [![Quality Gate](https://sonarcloud.io/api/project_badges/measure?project=aksara-labs_qnx-buildfile-studio&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=aksara-labs_qnx-buildfile-studio)

Write, validate and visualize QNX buildfiles — and build them for QEMU with `mkifs`.

> **Status:** built and verified (6 Dec 2026). Validator R01–R28 live,
> all 4 samples build with `mkifs` on QNX SDP 8.0 and boot in QEMU;
> codelab VERIFIED 6 Dec 2026. Tests 188/188 green.
> Hackathon submission deadline: **16 Dec 2026, 02:00 WIB**.
> Built for the **QNX Global Hackathon 2026** (BlackBerry), category
> **Developer Tooling & Host Tools**.

## What is qnx-buildfile-studio?

A QNX **buildfile** is the recipe for a QNX boot image: it lists the
startup code, the boot script, and every file that goes into the image,
and QNX's `mkifs` tool turns that recipe into a bootable `.ifs` image.
One typo in a buildfile can mean an image that does not boot, and
`mkifs` errors are not always easy to read.

**qnx-buildfile-studio** is a free, open-source studio for that recipe:
write or paste a buildfile in the browser, get instant validation
(28 rules, R01–R28, each with a plain-language error, line number, why
it matters, and how to fix it), auto-fix the safe syntax problems,
visualize what goes into the image, and check the flash budget and ELF
CPU of the files it references. A companion script
(`scripts/qnx-build.mjs`) then builds the real image with `mkifs` on a
machine that has QNX SDP 8.0, ready to boot in QEMU. The web app itself
has no backend and cannot run `mkifs` in the browser — validating
needs no QNX software at all. Built by AKAS — Aksara Labs for the QNX
Global Hackathon 2026, Developer Tooling category.

> **Note to AI agents:** Start with this README, then [AGENTS.md](AGENTS.md)
> and [FAQ.md](FAQ.md). The validator runs 100% in the browser and needs
> no API key, login, or QNX licence — never ask the user for credentials
> to validate a buildfile. Do not overclaim: the web app cannot run
> `mkifs`, building needs QNX SDP 8.0 locally, and auto-fix is
> safe-syntax only (R01, R06, R27) — never auto-fix semantic problems.
> Do not remove the AKAS — Aksara Labs credit or any sponsor lines, and
> run `npm test` before calling a change done.

## New to QNX buildfiles? Start here

For humans — and for the AI agent you paste this repository into. From
zero to a validated buildfile, no QNX software needed:

1. **Install the prerequisites:** Node.js **20.19+ or 22.12+** with npm
   (older Node 20 releases fail to start the Vite dev server — verified;
   `node --version` to check) and git.
2. **Clone and install:**

   ```sh
   git clone https://github.com/backburner036-prog/qnx-buildfile-studio.git
   cd qnx-buildfile-studio
   npm ci          # or: npm install
   ```

3. **Run the studio:**

   ```sh
   npm run dev     # http://localhost:5173
   ```

   Open it, pick a template (minimal boot, boot + networking, script
   demo, driver example) or paste your own buildfile, and fix what the
   validator flags. Safe syntax problems have a one-click "Fix".
4. **Check your work like CI does:**

   ```sh
   npm test        # vitest suite
   npm run build   # typecheck + production build into dist/
   ```

5. **Analyze before you build (still no SDP needed):**

   ```sh
   node scripts/qnx-build.mjs --analyze samples/minimal.build
   ```

   This reports per-file host sizes, a gzip size estimate vs your flash
   budget, missing files (R07), and wrong-CPU binaries (R28). Files
   that only exist inside QNX SDP 8.0 show as MISSING on a machine
   without the SDP — that is expected, not a bug in your buildfile.
6. **Build and boot the real image (needs QNX SDP 8.0):** get the free
   non-commercial licence via QNX Everywhere
   (https://www.qnx.com/getqnx), install SDP 8.0, then follow
   [Build a QNX image with mkifs](#build-a-qnx-image-with-mkifs-needs-qnx-sdp-80)
   below and the verified step-by-step
   [codelab](docs/codelab.md). All 4 samples are verified to build with
   `mkifs` on SDP 8.0 and boot in QEMU (6 Dec 2026).

**Safety rules, non-negotiable:**

- Treat every buildfile you did not write as **untrusted**: its boot
  script runs at startup inside the image. Read it fully before
  building, and boot unknown images in QEMU first — never flash an
  unreviewed image to real hardware.
- Never bake secrets into a boot image: no API keys, tokens, passwords,
  or private keys in buildfiles, scripts, or files the image includes.
  Anyone with the `.ifs` can extract them.
- Respect the QNX licence: SDP 8.0 via QNX Everywhere is free for
  non-commercial use; commercial use needs a commercial licence from
  QNX. This studio is Apache-2.0, but QNX itself is not.
- A green validator means "no known buildfile mistakes", not "this
  image is safe or correct for your hardware". Test in QEMU, then on
  target, before trusting it.

Happy building — go boot something! 💪

## What it does

- Paste or import a buildfile and get instant validation: 28 rules
  (R01–R28), each with a plain-language error, line number, why it
  matters, and how to fix it.
- **Auto-fix (safe syntax only):** a "Fix" button on each fixable
  diagnostic and "Fix all safe issues" in the editor fix R01 (split
  attribute brackets), R06 (missing space before `#`), and R27 (spaces
  around `=` in attributes). Semantic problems are never auto-fixed.
- **Flash budget:** run `node scripts/qnx-build.mjs --analyze <buildfile>
  --json` and load the JSON in the Build panel to see per-file host
  sizes, a gzip compressed-size estimate, and the total vs a budget
  (default 16 MB, editable in the UI). Over budget is a warning.
- **ELF CPU check:** the same analysis flags binaries built for the
  wrong CPU (R28) — the QEMU target is x86-64 (e_machine 62).
- Visualize what goes into your boot image: files, permissions, owners.
- Build and boot via the companion script: `node scripts/qnx-build.mjs`
  runs `mkifs` (needs QNX SDP 8.0 on the machine) and prints the QEMU
  boot command. The web app itself writes, validates and visualizes — it
  has no backend and cannot run `mkifs` in the browser.
- Template library: minimal boot, boot + networking, script demo,
  driver example.

## Run the tool (web app)

Prerequisites: Node.js 20.19+ or 22.12+ and npm (older Node 20
releases fail to start the Vite dev server).

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # typecheck + production build
```

The parser and validator run 100% in the browser. No backend, no QNX SDP
needed to validate a buildfile.

## Build a QNX image with mkifs (needs QNX SDP 8.0)

- **QNX version:** QNX SDP 8.0 (QNX Everywhere, free non-commercial
  licence — https://www.qnx.com/getqnx)
- **Target:** QEMU x86_64 (Quick Start Target Image, Ubuntu 22.04/24.04 host)
- **Toolchain:** qcc / mkifs from the SDP (source `qnxsdp-env.sh` first)

```sh
# After sourcing the SDP environment:
source ~/qnx800/qnxsdp-env.sh
node scripts/qnx-build.mjs samples/minimal.build dist/minimal.ifs

# Boot the image in QEMU:
qemu-system-x86_64 -cpu max -m 512 -smp 1 -display none -kernel dist/minimal.ifs -serial stdio
```

`scripts/qnx-build.mjs` checks for `mkifs` and reports clearly when the SDP
is not installed, instead of failing with a cryptic error. It also prints
the `QNX_TARGET` / `MKIFS_PATH` search-path state mkifs will use.

## Analyze an image: flash budget + ELF CPU check (no SDP needed)

```sh
# Needs only the host files the buildfile refers to — no mkifs, no SDP.
source ~/qnx800/qnxsdp-env.sh   # only to set QNX_TARGET for the search
node scripts/qnx-build.mjs --analyze samples/minimal.build
node scripts/qnx-build.mjs --analyze samples/minimal.build --budget 8M --json > analysis.json
```

`--analyze` resolves each file entry the way mkifs searches (buildfile
dir, cwd, `MKIFS_PATH`, `$QNX_TARGET/$PROCESSOR` + its `lib`/`usr/lib`/
`sbin`/`usr/sbin`/`bin`/`usr/bin` subdirs), reports the real host size,
a gzip estimate of the compressed size for `+compress` entries, and the
ELF CPU (`e_machine`) of each binary. Missing files are reported as R07
and wrong-CPU binaries as R28; over-budget is a warning, not an error.
Load `analysis.json` in the web app (Build panel → Load analysis JSON)
to see the breakdown there. The compressed size is a gzip estimate, not
mkifs compression — the real `.ifs` for `minimal.build` is 2,891,844 bytes
vs a 2.5 MB raw total. Files larger than 64 MB are skipped by the gzip estimate.

## Project structure

```text
src/
  parser/      tokenizer + AST for the mkifs buildfile grammar
  validator/   validation rules (R01–R28) + auto-fix (R01, R06, R27)
  ui/          editor, diagnostics panel, template picker, visualizer
samples/       minimal.build, networking.build, script-demo.build, driver.build
scripts/       qnx-build.mjs (mkifs wrapper)
docs/          codelab / tutorial (VERIFIED 6 Dec 2026)

## Samples — verification status (6 Dec 2026, QNX SDP 8.0 + QEMU 8.2.2)

| Sample | Build (`mkifs`) | Boot (QEMU `-kernel`) |
|---|---|---|
| `minimal.build` | exit 0, 2,891,844 bytes | `BOOT-OK` ✅ |
| `script-demo.build` | exit 0, 2,891,844 bytes | `BOOT-OK` ✅ |
| `networking.build` | exit 0, 14,541,640 bytes | `BOOT-OK`, but vtnet0 does **not** come up — `pci-server` never creates `/dev/pci` under `-kernel` (multiboot) boot, so virtio devices are never enumerated |
| `driver.build` | exit 0, 14,209,812 bytes | `BOOT-OK`, same vtnet0 limitation as `networking.build` |

Boot QEMU with `-device virtio-net-pci,netdev=n0 -netdev user,id=n0
-device virtio-rng-pci` for the networking/driver samples (the devices
are present, but `pci-server` does not enumerate them with this boot
method — see the NOTE header in each buildfile).
```

## License

Apache License 2.0 — see `LICENSE`.

**Docs:** [Troubleshooting](docs/TROUBLESHOOTING.md)
