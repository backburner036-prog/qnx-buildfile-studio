# QNX Buildfile Studio

Write, validate and visualize QNX buildfiles — and build them for QEMU with `mkifs`.

> **Status:** scaffolding (26 Nov 2026). Full build starts 4 Dec 2026.
> Hackathon submission deadline: **16 Dec 2026, 02:00 WIB**.
> Built for the **QNX Global Hackathon 2026** (BlackBerry), category
> **Developer Tooling & Host Tools**.

## What it does

- Paste or import a buildfile and get instant validation: 10 rules now,
  25+ by 7 Dec, each with a plain-language error, line number, why it
  matters, and how to fix it.
- Visualize what goes into your boot image: files, permissions, owners
  (size estimates land 8–9 Dec).
- One-click build with `mkifs` (needs QNX SDP 8.0 on the machine) and boot
  the image in QEMU.
- Template library: minimal boot, boot + networking, script demo.

## Run the tool (web app)

Prerequisites: Node.js 20+ and npm.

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
qemu-system-x86_64 -cpu max -smp 1 -display none -kernel dist/minimal.ifs -serial stdio
```

`scripts/qnx-build.mjs` checks for `mkifs` and reports clearly when the SDP
is not installed, instead of failing with a cryptic error. It also prints
the `QNX_TARGET` / `MKIFS_PATH` search-path state mkifs will use.

## Project structure

```text
src/
  parser/      tokenizer + AST for the mkifs buildfile grammar
  validator/   validation rules (R01–R10 now, 25+ by 7 Dec)
  ui/          editor, diagnostics panel, template picker, visualizer
samples/       minimal.build, networking.build, script-demo.build
scripts/       qnx-build.mjs (mkifs wrapper)
docs/          codelab / tutorial (lands 12–13 Dec)
```

## License

Apache License 2.0 — see `LICENSE`.
