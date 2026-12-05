# QNX Buildfile Studio

Write, validate and visualize QNX buildfiles — and build them for QEMU with `mkifs`.

> **Status:** built and verified (6 Dec 2026). Validator R01–R26 live,
> all 4 samples build with `mkifs` on QNX SDP 8.0 and boot in QEMU;
> codelab VERIFIED 6 Dec 2026. Tests 132/132 green.
> Hackathon submission deadline: **16 Dec 2026, 02:00 WIB**.
> Built for the **QNX Global Hackathon 2026** (BlackBerry), category
> **Developer Tooling & Host Tools**.

## What it does

- Paste or import a buildfile and get instant validation: 26 rules
  (R01–R26), each with a plain-language error, line number, why it
  matters, and how to fix it.
- Visualize what goes into your boot image: files, permissions, owners.
- One-click build with `mkifs` (needs QNX SDP 8.0 on the machine) and boot
  the image in QEMU.
- Template library: minimal boot, boot + networking, script demo,
  driver example.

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
qemu-system-x86_64 -cpu max -m 512 -smp 1 -display none -kernel dist/minimal.ifs -serial stdio
```

`scripts/qnx-build.mjs` checks for `mkifs` and reports clearly when the SDP
is not installed, instead of failing with a cryptic error. It also prints
the `QNX_TARGET` / `MKIFS_PATH` search-path state mkifs will use.

## Project structure

```text
src/
  parser/      tokenizer + AST for the mkifs buildfile grammar
  validator/   validation rules (R01–R26)
  ui/          editor, diagnostics panel, template picker, visualizer
samples/       minimal.build, networking.build, script-demo.build, driver.build
scripts/       qnx-build.mjs (mkifs wrapper)
docs/          codelab / tutorial (VERIFIED 6 Dec 2026)

## Samples — verification status (6 Dec 2026, QNX SDP 8.0 + QEMU 8.2.2)

| Sample | Build (`mkifs`) | Boot (QEMU `-kernel`) |
|---|---|---|
| `minimal.build` | exit 0, 2.891.844 byte | `BOOT-OK` ✅ |
| `script-demo.build` | exit 0, 2.891.844 byte | `BOOT-OK` ✅ |
| `networking.build` | exit 0, 14.541.640 byte | `BOOT-OK`, but vtnet0 does **not** come up — `pci-server` never creates `/dev/pci` under `-kernel` (multiboot) boot, so virtio devices are never enumerated |
| `driver.build` | exit 0, 14.209.812 byte | `BOOT-OK`, same vtnet0 limitation as `networking.build` |

Boot QEMU with `-device virtio-net-pci,netdev=n0 -netdev user,id=n0
-device virtio-rng-pci` for the networking/driver samples (the devices
are present, but `pci-server` does not enumerate them with this boot
method — see the NOTE header in each buildfile).
```

## License

Apache License 2.0 — see `LICENSE`.
