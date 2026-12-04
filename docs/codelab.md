# Build your first QNX boot image with Buildfile Studio

> **Status: DRAFT** — written 4 Dec 2026, wave W1 of the QNX Buildfile Studio
> hackathon build. The parser and validator (steps 1–2) work today in the
> browser with no QNX software installed. Every step that needs the QNX SDP
> or QEMU is marked **TODO-verify**: the SDP is not installed on this machine
> yet, so no `mkifs` or QEMU output in this document has been run live. Do not
> treat a `TODO-verify` step as confirmed until someone runs it on a machine
> with SDP 8.0 + QEMU installed and pastes the real output here.
>
> **Time estimate:** about 90 minutes end to end once the SDP is installed
> (the SDP download itself is ~6.4 GB — start it first and do the rest while
> it downloads). The tutorial-community path (WSL2 + Ubuntu 24.04 + SDP +
> QEMU) was re-verified 9 Nov 2026; see the brief for the source.
>
> **What you will end up with:** a minimal QNX boot image (`.ifs`) built from
> a buildfile you wrote yourself, validated in Buildfile Studio, and booted
> in QEMU — plus the knowledge to read the error when a buildfile breaks.

---

## Step 0 — Prerequisites

You need four things before you start. Nothing in this step needs Buildfile
Studio itself.

### 0.1 A myQNX account and a free SDP 8.0 licence

1. Go to <https://www.qnx.com/getqnx> and sign in (or create a myQNX
   account).
2. Request the free non-commercial licence, then **accept and deploy** it.
   The licence must show as deployed before `mkifs` will run — `mkifs`
   checks for a valid QNX licence before it does anything.

> TODO-verify: the exact licence page flow and the deployed-licence
> confirmation screen. A licence (Serial 911285-10501356, Status: Deployed)
> already exists for this project — the steps above are the generic path for
> a new reader.

### 0.2 QNX Software Center + SDP 8.0

1. Install the QNX Software Center (~100 MB).
2. From it, install **QNX SDP 8.0** (~6.4 GB installed).
3. Also install the **Quick Start Target Image (QSTI) for QEMU** package
   (`com.qnx.qnx800.quickstart.qemu`).

> TODO-verify: exact QSC package names as shown in the Software Center UI,
> and the installed paths. Per the QNX docs, the QSTI contents land in
> `~/qnx800/images/qemu`.

### 0.3 QEMU

Install QEMU on Ubuntu 22.04 **or** 24.04 (the QSTI package only supports
those two):

- Ubuntu 22.04:

  ```sh
  sudo apt install qemu qemu-system-x86 qemu-kvm libvirt-daemon-system libvirt-clients bridge-utils
  ```

- Ubuntu 24.04:

  ```sh
  sudo apt install qemu-system qemu-utils qemu-user qemu-user-binfmt qemu-block-extra libvirt-daemon-system libvirt-clients libguestfs-tools bridge-utils
  ```

> TODO-verify: run both install commands on a clean Ubuntu 22.04 and 24.04
> machine and confirm they complete. (Optional, recommended by the QNX
> docs: upgrade to QEMU 10 by building from source.)

### 0.4 This repo

```sh
git clone <repo-url> qnx-buildfile-studio
cd qnx-buildfile-studio
npm install
```

**Expected result:** `npm install` completes with no errors. The web app
itself needs no QNX software: the parser and validator run 100% client-side
in the browser.

> TODO-verify: the public repo URL (the repo is created during the
> submission period). Do not use a placeholder URL as if it were live.

[screenshot: QNX Software Center showing SDP 8.0 installed]

---

## Step 1 — Write a minimal buildfile

A **buildfile** is the recipe `mkifs` follows to assemble a boot image. Each
line is `[attributes] file_specification` — both parts optional — and `#`
starts a comment (with a space before the `#`). There is no backslash line
continuation.

We will use the sample that ships with the repo,
`samples/minimal.build`. Read it first — here it is (header comment omitted):

```text
# QNX Buildfile Studio — sample: minimal boot (x86_64, QEMU)
[virtual=x86_64,multiboot] boot = {
    startup-x86 -D 8250
    procnto-smp-instr
}

[+script] init = {
    display_msg "QNX Buildfile Studio — minimal boot"
    procmgr_symlink ../../proc/boot/libc.so.1 /usr/lib/ldqnx.so.2
    devc-con -n4
    waitfor /dev/con1
    reopen /dev/con1
    display_msg "Boot complete."
}

libc.so.1
libm.so.2
devc-con
sh
ls
```

What the three parts do:

1. **The `boot` block** (`[virtual=x86_64,multiboot] boot = { ... }`) is the
   bootstrap: `startup-x86` starts the hardware, `procnto-smp-instr` is the
   QNX microkernel.
2. **The `init` script** (`[+script] init = { ... }`) runs at boot: it prints
   a message, links the C library loader, starts the console driver
   (`devc-con -n4`), waits for the console, and prints "Boot complete."
3. **The file list** (`libc.so.1`, `libm.so.2`, `devc-con`, `sh`, `ls`) is
   what gets copied into the image.

Two grammar rules that trip up every beginner — keep them in mind, because
the validator in step 2 checks them:

- **One bracket group per line.** `[uid=5 gid=5]` is correct;
  `[uid=5] [gid=5]` is not.
- **Attributes have two kinds.** Boolean attributes take a `+`/`-` prefix
  (`+script`, `+compress`); value attributes take `=` (`uid=`, `perms=`,
  `type=`). Never mix the two forms.

**Try it:** copy `samples/minimal.build` to `my-first.build` and change the
first `display_msg` string to your own name. That is your buildfile now.

> TODO-verify: the commands inside the `init` script block follow the
> canonical QNX sample buildfile form, but re-check them against the QNX
> docs during setup — the *structure* is verified, the exact init commands
> are not yet boot-tested.

[screenshot: samples/minimal.build open in the Studio editor]

---

## Step 2 — Validate it in Buildfile Studio

Start the Studio and paste your buildfile in:

```sh
npm run dev
```

**Expected result:** the dev server starts and the app opens at
<http://localhost:5173>. Paste the contents of `my-first.build` into the
editor.

The parser and validator run entirely in your browser — no SDP, no server.
Every problem is reported with a line number, what is wrong, why it is
wrong, and how to fix it. The first ten rules are live today (rules 11–25+
land 6–7 Dec):

| Rule | What it catches | Severity |
|------|----------------|----------|
| R01 | Two attribute groups on one line, e.g. `[uid=5] [gid=5]` | error |
| R02 | Unknown attribute name (not one of the 26 `mkifs` attributes) | error |
| R03 | Boolean attribute with a value (`[+script=x]`) or value attribute bare (`[perms]`) | error |
| R04 | Empty value (`type=`, `uid=`, `perms=`) | error |
| R05 | `+script` on something that looks like a binary (`.so`, `.o`) | warning |
| R06 | `#` comment without a space before it | error |
| R07 | Referenced host file not found (needs a file resolver; skipped in the browser) | error |
| R08 | Backslash line continuation | error |
| R09 | Empty brackets `[]` | error |
| R10 | Same attribute twice in one group with different values | error |

### Worked example — break it, then fix it

Paste this broken version into the editor:

```text
[uid=5] [gid=5] libc.so.1
[+script=x] init = {
    display_msg "broken"
}
[type=] sh
```

**Expected result:** three errors, one per line:

1. **Line 1, R01** — "Multiple attribute groups on one line".
   **Fix:** merge into one group: `[uid=5 gid=5] libc.so.1`.
2. **Line 2, R03** — "Boolean attribute "script" must not have a value".
   **Fix:** `[+script] init = { ... }` with no `=x`.
3. **Line 5, R04** — "Attribute "type=" has no value".
   **Fix:** give it a value (`[type=link] sh`) or remove the attribute.

(Note: `type= sh` without brackets would *not* trigger R04 — the parser
reads it as a `target=host` file mapping, not an attribute. Attributes only
exist inside `[...]`.)

Fix all three and the diagnostic list goes empty. That is the whole loop:
edit, read the plain-language fix, edit again — instead of guessing why
`mkifs` failed.

> TODO-verify: the exact diagnostic wording shown in the UI once the editor
> UI (track T3) is built. The rule IDs, messages and fixes above are copied
> from `src/validator/rules.ts` as implemented — the *UI presentation* of
> them is not yet built.

[screenshot: editor showing the three R01/R03/R04 errors with fixes]
[screenshot: same buildfile after fixing, diagnostics list empty]

---

## Step 3 — One-click build with `mkifs`

The Studio ships a companion script, `scripts/qnx-build.mjs`, that calls
the real `mkifs`. Before building, source the SDP environment so the
licence and target paths are set:

```sh
source ~/qnx800/qnxsdp-env.sh
node scripts/qnx-build.mjs --check
```

**Expected result:** the script prints the `mkifs` path it found plus the
values of `QNX_TARGET`, `PROCESSOR`, and `MKIFS_PATH`, and ends with
`Environment OK: mkifs is available.` If the SDP is not installed it instead
prints setup instructions and exits non-zero — that is the script working
as designed, not a crash.

Then build your image:

```sh
node scripts/qnx-build.mjs my-first.build my-first.ifs
```

**Expected result:** `mkifs` runs and the script ends with
`Done: my-first.ifs`. In the Studio UI this same step is the one-click
Build button, which shows the `mkifs` log live and offers the finished
`.ifs` for download.

> TODO-verify: the whole of step 3. The SDP is not installed on this
> machine, so `--check`, the `QNX_TARGET`/`PROCESSOR`/`MKIFS_PATH` values,
> the `mkifs` output, and the `Done: my-first.ifs` line have **not** been
> run live. Do not paste real-looking `mkifs` output here until it has been
> captured from a real run.

### How `mkifs` finds your files

If a build fails with a file-not-found error, the cause is almost always
the search path, not your buildfile. `mkifs` looks for files in this order
when `MKIFS_PATH` is not set:

1. the current directory (if the filename contains `/` but does not start
   with `/`),
2. `${QNX_TARGET}/${PROCESSOR}/sbin`,
3. `/usr/sbin`, `/boot/sys`, `/bin`, `/usr/bin`, `/lib`, `/lib/dll`,
   `/usr/lib`, `/usr/photon/bin`.

You can override the search with `MKIFS_PATH` (a `:`-separated list of host
directories, e.g.
`export MKIFS_PATH=/usr/nto/x86_64/bin:/usr/nto/x86_64/sys:/usr/nto/x86_64/dll:/usr/nto/x86_64/lib:/project/bin`),
with `mkifs -r <rootdir>`, or per group with the `[search=...]` attribute.
`QNX_TARGET` itself is the target root tree inside the SDP install and is
normally set by sourcing `qnxsdp-env.sh` — check its real value with
`echo $QNX_TARGET` after sourcing; do not assume it.

[screenshot: Studio Build panel showing the mkifs log and a successful build]

---

## Step 4 — Boot it in QEMU

Boot the image you just built:

```sh
qemu-system-x86_64 -cpu max -smp 1 -display none -kernel my-first.ifs -serial stdio
```

**Expected result:** QEMU starts, the serial console shows the boot
messages, and you see your `display_msg` text followed by
`Boot complete.`

To stop: press `Ctrl+A` then `x` in the serial console.

> TODO-verify: the whole of step 4 — the exact QEMU command line, the boot
> log, and the `Boot complete.` line have not been run live yet. The command
> above is the one from the QNX docs for booting a self-built image, and the
> same command is printed by `scripts/qnx-build.mjs` after a successful
> build.

(For reference: the stock QSTI image boots differently — `source
qnxsdp-env.sh` in `~/qnx800`, then `mkqnximage --run` from the unpacked
`~/qnx800/images/qemu/qemu` folder, after running `unpack_qemu_image.sh`.
Use that path if you want to sanity-check QEMU itself before booting your
own image.)

[screenshot: QEMU serial console showing "Boot complete."]

---

## Step 5 — Troubleshooting

| Symptom | Likely cause | What to do |
|---------|--------------|-----------|
| `mkifs` not found / "SDP was not found on this machine" | SDP not installed, or the environment not sourced | Install SDP 8.0 (step 0.2), then `source ~/qnx800/qnxsdp-env.sh` before building |
| Build fails: file not found | `mkifs` cannot see a file in your buildfile | Check spelling/path; set `MKIFS_PATH`, use `mkifs -r <rootdir>`, or add `[search=...]` (see step 3) |
| Validator flags R01/R03/R04/R06 | Bracket or attribute syntax mistake | Apply the fix the diagnostic suggests (step 2) — these are the four most common beginner errors |
| Validator flags R07 | Host file missing | The file really is not where the buildfile says it is; fix the path or the search path |
| QEMU exits immediately / no output | Wrong image, wrong CPU flags, or QEMU not installed | Re-check the step 4 command; boot the stock QSTI image first to prove QEMU works |
| Image boots but no console output | Console driver not started in the init script | Check the `[+script] init` block starts `devc-con` and waits for `/dev/con1` (see step 1) |

> TODO-verify: every row above that depends on a live `mkifs`/QEMU run
> (all except the validator rows, which follow directly from the implemented
> rules R01–R10). The table is a starting point for the final pass in W4,
> to be corrected against real failures seen during the 10 Dec end-to-end
> test.

---

## What next?

- Try the other samples in `samples/`: `networking.build` and
  `script-demo.build` — validate each one, then build and boot it.
- Break a buildfile on purpose (add a second bracket group, a typo'd
  attribute, a `#` with no space) and watch the validator catch it.
- When you are comfortable, write a buildfile from scratch for your own
  project — the validator's 25+ rules are there to catch the mistakes
  before `mkifs` does.

---

## Sources

- QNX buildfile / `mkifs` reference (QNX SDP 8.0 docs) — grammar, the 26
  `mkifs` attributes, `MKIFS_PATH` and the default search order.
- QNX Everywhere, QSTI QEMU getting-started guide — install steps, QEMU
  packages for Ubuntu 22.04/24.04, `unpack_qemu_image.sh`,
  `mkqnximage --run`, and the `qemu-system-x86_64 ... -kernel image.ifs`
  command for self-built images.
- This repo: `samples/minimal.build`, `src/validator/rules.ts` (R01–R10),
  `scripts/qnx-build.mjs`, and the project brief
  (`qnx-buildfile-studio-brief.md` §11b–§11c).
