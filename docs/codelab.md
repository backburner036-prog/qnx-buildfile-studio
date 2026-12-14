# Build your first QNX boot image with Buildfile Studio

> **Status: VERIFIED 6 Dec 2026** — steps 1–4 below were run live on QNX
> SDP 8.0 (Ubuntu 24.04.5, QEMU 8.2.2) and the real output is pasted in.
> The parser and validator (steps 1–2) work in the browser with no QNX
> software installed. The myQNX licence page flow (step 0.1) was checked
> live in a browser on 6 Dec 2026 — see the limitation note there (the
> licence request form itself was not observed). The full QEMU `apt` lines
> for Ubuntu 24.04 (step 0.3) were run verbatim and verified 6 Dec 2026 —
> see the note there.
> Everything else in this document was run live; an unverified note is
> not confirmed until someone runs it.
>
> **Time estimate:** about 90 minutes end to end once the SDP is installed.
> Measured in this project: ~3.2 GB of `.qpkg` downloads, ~3.5 GB installed
> (185 packages), and the offline install itself took about 200 seconds.
> The tutorial-community path (WSL2 + Ubuntu 24.04 + SDP + QEMU) was
> re-verified 9 Nov 2026; see the brief for the source.
>
> **What you will end up with:** a minimal QNX boot image (`.ifs`) built from
> a buildfile you wrote yourself, validated in Buildfile Studio, and booted
> in QEMU — the serial console prints your message followed by `BOOT-OK` —
> plus the knowledge to read the error when a buildfile breaks.

---

## Step 0 — Prerequisites

You need four things before you start. Nothing in this step needs Buildfile
Studio itself.

### 0.1 A myQNX account and a free SDP 8.0 licence

The free non-commercial licence comes from QNX Everywhere. The path below
was checked live in a browser on 6 Dec 2026 (sign-in used the project's
existing myQNX account, read-only — nothing was accepted, downloaded,
bought, or submitted).

1. Go to <https://qnx.software/en> and follow the footer link **QNX
   Everywhere** to
   <https://qnx.software/en/developers/get-started/qnx-everywhere>
   ("QNX Everywhere | Empowering Developers"), section **Try QNX Now for
   Free**.
2. **STEP 1 — "Login to your myQNX account".** Sign in, or create an
   account from the **New Member?** form on the login page
   (<https://www.qnx.com/account/login.html>): First Name, Last Name,
   Email Address, Password, Confirm Password, Country, State, Submit.
   The page also has **Register Now** and **Forgotten Password?**.
3. **STEP 2 — "Complete the QNX Everywhere license form".** Fill in the
   licence request to start it.
4. **STEP 3 — "Receive your license".** After the request is processed
   you get a notification email (allow up to 30 minutes). Then click
   **GET STARTED**, which takes you to
   <https://www.qnx.com/products/everywhere/>:
   - Step 2 there, **"Accept and deploy the license in your myQNX
     account"**: open the License Manager at
     <https://www.qnx.com/account/dashboard/> and click **Accept
     License** — in the manager itself, tick the product's checkbox and
     pick **Accept Licenses for Selected Products** from the dropdown
     **Please select an action to perform for selected products**. Then
     deploy it to yourself: click **Users** on the product, click
     **Deploy** (labelled **Deploy Selected Products to Users**), enter
     your own myQNX email, and **Save**. Accept and deploy are separate
     events — the History Log records them separately.
   - Step 3, **"Download QNX Software Center and install QNX SDP
     8.0"**: <https://www.qnx.com/download/group.html?programid=29178>.
   Allow up to 1 hour for the licence to appear in your profile after
   the deploy starts.

There is no separate confirmation screen. The confirmation you look for
is in your myQNX account: a License Manager row with **Status: Deployed**,
a History Log entry **Deployed**, and an entry under Registered Products
in your account profile. For this project the licence (Serial
911285-10501356) shows Status: Deployed, History Log 2026-11-26 10:06:33
"Licence Accepted" and 10:09:55 "Deployed", End of Sale 31 Dec 2031, End
of Life 31 Dec 2033, Key Expiry Date: N/A.

> **Do not confuse the licence status with the plan status.** The account
> profile page shows **Plan Status: Expired** with Plan ID, Plan Type,
> and Plan Expiry Date all N/A — that is not the licence. The licence
> itself is Deployed, perpetual, with no key expiry.

> **Limitation, stated honestly:** the licence request form itself was
> not observed live — this account had already requested the licence, and
> the page says "Our records indicate that you've already requested our
> QNX SDP 8.0 (Non-Commercial Use) license." Step 3 above is written from
> the site's own instruction text ("Complete the QNX Everywhere license
> form"), not from watching the form. The standalone page
> <https://www.qnx.com/account/register.html> renders broken (PHP include
> warnings) but is not the linked flow — account creation goes through
> the **New Member?** form on the login page.

The licence must show as deployed before `mkifs` will run — `mkifs`
checks for a valid QNX licence before it does anything.

### 0.2 QNX Software Center + SDP 8.0

1. Install the QNX Software Center (~100 MB download; 207 MB installed
   on this machine, measured 6 Dec 2026).
2. From it, install **QNX SDP 8.0**. In this project the install landed in
   `~/qnx800`, ~3.5 GB, 185 packages (QNX Software Center 2.0.4,
   baseline `com.qnx.qnx800`, installed offline from 204 `.qpkg` files).
3. Also install the **Quick Start Target Image (QSTI) for QEMU** package
   (`com.qnx.qnx800.quickstart.qemu`). The package exists and its unpacked
   image boots in QEMU (verified 5 Dec 2026).

> Note, from this project's install: the offline QSC install of the
> quickstart package failed on this machine because the overlay `/` ran
> out of space while staging (~3.1 GB free, three artefacts ~2.5 GB).
> The baseline SDP install itself was unaffected, and the QEMU image was
> unpacked from the downloaded package files instead. If you install
> through the QSC GUI with enough free disk, this should not apply to you.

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

> Verified: QEMU 8.2.2 (`QEMU emulator version 8.2.2 (Debian
> 1:8.2.2+ds-0ubuntu1.20)`) on Ubuntu 24.04.5. The full Ubuntu 24.04 `apt`
> line above was run verbatim on this machine 6 Dec 2026 and succeeded
> (250 `.deb` packages installed). The first attempt failed with `E:
> Unmet dependencies` because the VM image was half-updated
> (phased-update skew) — fixed with `sudo apt-get install -y
> --fix-broken`, then the full line succeeded. If you hit the same
> error, run the fix-broken command first. The Ubuntu 22.04 line was
> not run (different OS), so treat it as the QNX-docs install path.
> (Optional, recommended by the QNX docs: upgrade to QEMU 10 by building
> from source.)

### 0.4 This repo

```sh
git clone https://github.com/backburner036-prog/qnx-buildfile-studio
cd qnx-buildfile-studio
npm install
```

**Expected result:** `npm install` completes with no errors (135 packages,
6 Dec 2026 — non-root entries in `package-lock.json`). The web app itself needs no QNX software: the parser and
validator run 100% client-side in the browser. The repo URL above is live
— verified with `git ls-remote` on 6 Dec 2026 (HEAD `74e3508`).

![QNX SDP 8.0 installed at ~/qnx800: sourcing qnxsdp-env.sh puts mkifs on the PATH](images/step0-sdp-installed.png)

---

## Step 1 — Write a minimal buildfile

A **buildfile** is the recipe `mkifs` follows to assemble a boot image. Each
line is `[attributes] file_specification` — both parts optional — and `#`
starts a comment (with a space before the `#`). There is no backslash line
continuation.

We will use the sample that ships with the repo,
`samples/minimal.build`. Read it first — here it is (header note lines 2–7 omitted):

```text
# QNX Buildfile Studio — sample: minimal boot (x86_64, QEMU)
[virtual=x86_64,multiboot] boot = {
    startup-x86 -D 8250
    procnto-smp-instr
}

[+script] init = {
    display_msg "QNX Buildfile Studio — minimal boot"
    procmgr_symlink ../../proc/boot/ldqnx-64.so.2 /usr/lib/ldqnx-64.so.2
    /proc/boot/devc-con -n4
    /proc/boot/devc-ser8250
    waitfor /dev/con1
    reopen /dev/con1
    display_msg "Boot complete."
    /proc/boot/sh -c "echo BOOT-OK > /dev/ser1"
}

libc.so.6
libm.so.3
ldqnx-64.so.2
devc-con
sh
libsecpol.so.1
libgcc_s.so.1
devc-ser8250
```

What the three parts do:

1. **The `boot` block** (`[virtual=x86_64,multiboot] boot = { ... }`) is the
   bootstrap: `startup-x86` starts the hardware, `procnto-smp-instr` is the
   QNX microkernel.
2. **The `init` script** (`[+script] init = { ... }`) runs at boot: it prints
   a message, links the C library loader (`ldqnx-64.so.2`), starts the
   console driver (`/proc/boot/devc-con -n4`) and the serial driver
   (`/proc/boot/devc-ser8250`), waits for the console, reopens it, prints
   "Boot complete." on the console, and writes `BOOT-OK` to the serial
   port — that last line is the proof, on the serial console, that the
   script ran to the end.
3. **The file list** (`libc.so.6`, `libm.so.3`, `ldqnx-64.so.2`,
   `devc-con`, `sh`, `libsecpol.so.1`, `libgcc_s.so.1`, `devc-ser8250`) is
   what gets copied into the image. Note the sonames: SDP 8.0 uses
   `libc.so.6` / `libm.so.3` — the QNX 6/7 sonames `libc.so.1` /
   `libm.so.2` do not exist in the SDP 8.0 target tree, and `mkifs` fails
   with `Host file 'libc.so.1' not available` if you use them. `ls` is
   not in the SDP 8.0 target tree either, so it is not in the list.

Two grammar rules that trip up every beginner — keep them in mind, because
the validator in step 2 checks them:

- **One bracket group per line.** `[uid=5 gid=5]` is correct;
  `[uid=5] [gid=5]` is not.
- **Attributes have two kinds.** Boolean attributes take a `+`/`-` prefix
  (`+script`, `+compress`); value attributes take `=` (`uid=`, `perms=`,
  `type=`). Never mix the two forms.

Three gotchas in the `init` script, all found the hard way while
boot-testing this sample (6 Dec 2026):

- **Use absolute paths for boot commands.** The boot script's `PATH` does
  not include `/proc/boot`, so a bare `devc-con -n4` fails to spawn.
  Write `/proc/boot/devc-con -n4`.
- **Don't drop the `waitfor`.** `devc-con` starts asynchronously; `waitfor
  /dev/con1` is what synchronises on it before `reopen`.
- **`/dev/ser1` only exists after `devc-ser8250` starts.** Anything that
  writes to the serial port must come after that line.

**Try it:** copy `samples/minimal.build` to `my-first.build` and change the
first `display_msg` string to your own name. That is your buildfile now.

> VERIFIED 6 Dec 2026: the `init` commands above are boot-tested — the
> image built from this exact sample boots in QEMU and prints `BOOT-OK`
> on the serial console (see step 4).

![samples/minimal.build open in the Buildfile Studio editor, with zero diagnostics](images/step1-minimal-editor.png)

---

## Step 2 — Validate it in Buildfile Studio

Start the Studio and paste your buildfile in:

```sh
npm run dev
```

**Expected result:** the dev server starts and the app opens at
<http://localhost:5173> (verified: HTTP 200, 6 Dec 2026). Paste the
contents of `my-first.build` into the editor.

The parser and validator run entirely in your browser — no SDP, no server.
Every problem is reported with a line number, what is wrong, why it is
wrong, and how to fix it. All 28 rules are live today (R01–R10 from the
first wave, R11–R26 added 4–6 Dec, R27–R28 added 6 Dec, validator track T2-A):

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
| R11 | `uid=` is not `*` and not a number in the 0–4294967295 range | error |
| R12 | `gid=` is not `*` and not a number in the 0–4294967295 range | error |
| R13 | `perms=` is not a valid octal mode | error |
| R14 | `type=` is not one of `link`, `fifo`, `file`, `dir` | error |
| R15 | `{ ... }` inline block never closed by a `}` | error |
| R16 | The buildfile contains no files at all | error |
| R17 | `+script` on a line of its own (attribute with no file after it) | warning |
| R18 | The same target path listed twice | error |
| R19 | A `+script` inline block with no commands in it | error |
| R20 | Mapped spec with an empty host path (`target=`) | error |
| R21 | Mapped spec with an empty target path (`= host`) | error |
| R22 | `type=link` without a `target=host` mapping | error |
| R23 | `virtual=` names an unknown CPU type or bootfile | error |
| R24 | No boot image block anywhere in the buildfile | warning |
| R25 | More than one boot image block | error |
| R26 | Attributes on a line of their own with no file after them | warning |
| R27 | Spaces around `=` in an attribute group, e.g. `[uid = 5]` | error |
| R28 | Binary built for the wrong CPU (ELF `e_machine` ≠ 62/x86-64; needs a file resolver, skipped in the browser) | error |

### Worked example — break it, then fix it

Paste this broken version into the editor:

```text
[uid=5] [gid=5] libc.so.1
[+script=x] init = {
    display_msg "broken"
}
[type=] sh
```

**Expected result:** four diagnostics — three errors and one warning:

1. **Line 1, R01** — "Multiple attribute groups on one line".
   **Fix:** merge into one group: `[uid=5 gid=5] libc.so.1`.
2. **Line 1, R24** — "No boot image block found" (warning). The broken
   snippet has no `boot` block at all.
   **Fix:** add a `boot` block like the one in step 1.
3. **Line 2, R03** — "Boolean attribute "script" must not have a value".
   **Fix:** `[+script] init = { ... }` with no `=x`.
4. **Line 5, R04** — "Attribute "type=" has no value".
   **Fix:** give it a value *and* a mapping: `[type=link] sh=/bin/sh`.
   `[type=link] sh` on its own would just trade R04 for R22 — a link
   needs a `target=host` mapping, and `sh=/bin/sh` is that mapping.
   (Dropping the attribute group and writing plain `sh=/bin/sh` works
   too.)

(Note: `type= sh` without brackets would *not* trigger R04 — the parser
reads it as a `target=host` file mapping, not an attribute. Attributes only
exist inside `[...]`.)

Fix the three errors and the diagnostic list goes down to just the R24
warning; add a `boot` block and it goes empty. That is the whole loop:
edit, read the plain-language fix, edit again — instead of guessing why
`mkifs` failed. (The four-diagnostic result above was run against the
validator on 6 Dec 2026 — an earlier draft of this codelab said three
errors, before R24 existed.)

> Note: the rule IDs, messages and fixes above are copied from
> `src/validator/rules.ts` as implemented (verified in source, 6 Dec 2026).
> The editor UI that presents them (track T3) is built and merged; the
> exact rendered wording in the browser was not screenshot-verified for
> this document.

![The broken worked example in the editor: three errors (R01, R03, R04) and one warning (R24), each with a plain-language fix](images/step2-broken-errors.png)

![The same buildfile after fixing: the diagnostics list is empty](images/step2-fixed-clean.png)

---

## Step 3 — Build with `mkifs` (companion script)

The Studio ships a companion script, `scripts/qnx-build.mjs`, that calls
the real `mkifs`. Before building, source the SDP environment so the
licence and target paths are set:

```sh
source ~/qnx800/qnxsdp-env.sh
node scripts/qnx-build.mjs --check
```

**Expected result** (real output, 6 Dec 2026 — exit 0):

```text
mkifs: /home/hatch/qnx800/host/linux/x86_64/usr/bin/mkifs
QNX_TARGET: /home/hatch/qnx800/target/qnx
PROCESSOR: (not set)
MKIFS_PATH: (not set)
Environment OK: mkifs is available.
```

`PROCESSOR` and `MKIFS_PATH` show `(not set)` after sourcing
`qnxsdp-env.sh` on this machine — that is normal; `mkifs` still works.
If the SDP is not installed the script instead prints setup instructions
and exits non-zero — that is the script working as designed, not a crash.

Then build your image:

```sh
node scripts/qnx-build.mjs my-first.build my-first.ifs
```

**Expected result** (real output, 6 Dec 2026 — exit 0):

```text
Building my-first.build -> my-first.ifs ...
Done: my-first.ifs
Boot it in QEMU: qemu-system-x86_64 -cpu max -m 512 -smp 1 -display none -kernel my-first.ifs -serial stdio
```

The image was 2,891,844 bytes. Note that the build runs through the
companion script, not in the browser: the Studio web app writes,
validates and visualizes buildfiles, and its Build panel shows the
flash-budget/ELF analysis from `--analyze` — but it has no backend, so
it cannot run `mkifs` itself.

> VERIFIED 6 Dec 2026: the whole of step 3 was run live — `--check`, the
> `QNX_TARGET`/`PROCESSOR`/`MKIFS_PATH` values, the `mkifs` output, and
> the `Done: my-first.ifs` line above are real output from a real run.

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
`echo $QNX_TARGET` after sourcing; do not assume it. (Verified value on
this machine: `/home/hatch/qnx800/target/qnx`.)

![Terminal: the companion script checks the SDP environment and builds my-first.ifs with the real mkifs](images/step3-companion-build.png)

---

## Step 4 — Boot it in QEMU

Boot the image you just built:

```sh
qemu-system-x86_64 -cpu max -m 512 -smp 1 -display none -kernel my-first.ifs -serial stdio
```

**Expected result** (real serial log, 6 Dec 2026 — the `my-first.build`
here had its first `display_msg` changed to `"Codelab reader — my first
boot"`, exactly as step 1 suggests):

```text
non UEFI or UEFI+CSM boot
ACPI table not found (0x4746434d)
System behaves poorly without PCID support.
Warning: LAPIC timer in one-shot mode
overriding mask for controller 2, vector_base 0
CPU 0 lapic timer does not support deadline
Codelab reader — my first boot
BOOT-OK
```

Your first `display_msg` appears on the serial console, followed by
`BOOT-OK` — the marker the init script writes to `/dev/ser1` after
`reopen`, proving the script ran to the end. Note that "Boot complete."
does **not** appear on the serial console: it is printed to `/dev/con1`
(the virtual console) after `reopen`, so `BOOT-OK` on serial is the proof
you look for, not "Boot complete."

To stop: press `Ctrl+A` then `x` in the serial console.

> VERIFIED 6 Dec 2026: the command, the boot log and the `BOOT-OK` line
> above are from a real run (`/tmp/my-first.ifs`, 2,891,844 bytes, QEMU
> 8.2.2). The `-m 512` flag matters — the image was built and booted with
> it.

(For reference: the stock QSTI image boots differently — `source
qnxsdp-env.sh` in `~/qnx800`, then `mkqnximage --run` from the unpacked
`~/workspace/qemu-qpkg/images/qemu/qemu` folder, after running `unpack_qemu_image.sh`.
Use that path if you want to sanity-check QEMU itself before booting your
own image. The stock QEMU image was unpacked and verified booting in this
project on 5 Dec 2026.)

![QEMU serial console: the image boots and prints BOOT-OK](images/step4-qemu-boot-ok.png)

---

## Step 5 — Troubleshooting

| Symptom | Likely cause | What to do |
|---------|--------------|-----------|
| `mkifs` not found / "SDP was not found on this machine" | SDP not installed, or the environment not sourced | Install SDP 8.0 (step 0.2), then `source ~/qnx800/qnxsdp-env.sh` before building |
| Build fails: `Host file 'libc.so.1' not available` | QNX 6/7 sonames do not exist in SDP 8.0 | Use `libc.so.6` / `libm.so.3` (step 1) |
| Build fails: file not found | `mkifs` cannot see a file in your buildfile | Check spelling/path; set `MKIFS_PATH`, use `mkifs -r <rootdir>`, or add `[search=...]` (see step 3). `ls` is not in the SDP 8.0 target tree — remove it from the file list |
| `mkifs` fails with a licence error (exit 129) | `mkifs` looks for the licence in `$HOME/.qnx/license/`, not where it was activated | Copy the activated licence file into `$HOME/.qnx/license/` |
| Init commands fail to spawn | The boot script's `PATH` does not include `/proc/boot` | Use absolute paths: `/proc/boot/devc-con -n4` (step 1) |
| Nothing appears on `/dev/ser1` | `/dev/ser1` only exists after `devc-ser8250` starts | Start `/proc/boot/devc-ser8250` before anything writes to `/dev/ser1` |
| Validator flags R01/R03/R04/R06 | Bracket or attribute syntax mistake | Apply the fix the diagnostic suggests (step 2) — these are the four most common beginner errors |
| Validator flags R07 | Host file missing | The file really is not where the buildfile says it is; fix the path or the search path |
| Validator flags R24 | No `boot` block in the buildfile | Add a `[virtual=...] boot = { ... }` block (step 1) |
| QEMU exits immediately / no output | Wrong image, wrong CPU flags, or QEMU not installed | Re-check the step 4 command; boot the stock QSTI image first to prove QEMU works (not observed live in this project — generic advice) |
| Image boots but no console output | Console driver not started in the init script | Check the `[+script] init` block starts `devc-con` and waits for `/dev/con1` (see step 1) |

> VERIFIED 6 Dec 2026: every row except the QEMU-exits-immediately row
> comes from a failure actually seen during this project's setup
> (rounds 9–15) or from the validator as implemented (R01–R28). The
> table was corrected against those real failures for the final pass.

---

## Step 6 — Auto-fix, flash budget, and the ELF CPU check

> Added 6 Dec 2026, after the codelab verification pass. The commands
> below were run live (see the outputs quoted); the UI wiring and the
> rules were verified by the project's test suite (188/188 green).
> The codelab as a whole was re-verified end-to-end 6 Dec 2026
> (11:17–11:44 WIB) and the findings fixed (M1–M5, commit `2bd0cfd`).

The Studio now has three more tools, all verified 6 Dec 2026:

**1. Auto-fix — safe syntax only.** When the validator flags R01 (split
attribute brackets), R06 (no space before `#`), or R27 (spaces around
`=` in attributes), the diagnostic has a **Fix** button, and the panel
has **Fix all safe issues**. Example — paste `[uid = 5] [gid = 6] x#note`
and fix-all turns it into `[uid=5 gid=6] x #note` in one pass. Semantic
problems (wrong values, missing files, boot order, sonames) are never
auto-fixed. The fix never touches `{ ... }` block contents.

**2. Flash budget.** The browser cannot see host files, so the companion
script measures them:

```sh
source ~/qnx800/qnxsdp-env.sh
node scripts/qnx-build.mjs --analyze samples/minimal.build
```

Real output (6 Dec 2026): 10 files, 0 missing, raw total 2.5 MB,
budget 16.0 MB — "OK: estimated image size fits the flash budget."
Load the JSON in the Studio (Build panel → Load analysis JSON) to see
the per-file breakdown and change the budget; over budget is a warning,
not an error. The compressed size is a **gzip estimate**, not mkifs
compression — it only applies to `+compress` entries. Files larger than
64 MB are skipped by the gzip estimate.

**3. ELF CPU check (R28).** The same analysis reads each binary's ELF
header (`e_machine`) and flags anything not built for x86-64 — the QEMU
target. All 8 binaries of `minimal.build` report `x86-64` (verified live
6 Dec 2026). In the Studio, a wrong-CPU binary also appears as an R28
error in the diagnostics list, and a missing host file as R07.

---

## What next?

- Try the other samples in `samples/`: `networking.build`,
  `script-demo.build` and `driver.build` — validate each one, then
  build and boot it. `script-demo.build` is fully boot-verified
  (builds + boots to `BOOT-OK`). `networking.build` and `driver.build`
  build and boot to `BOOT-OK`, but their network interface does not
  come up under QEMU `-kernel` (multiboot) boot — `pci-server` never
  creates `/dev/pci`, so the virtio devices are never enumerated.
  (Verified 6 Dec 2026.)
- Break a buildfile on purpose (add a second bracket group, a typo'd
  attribute, a `#` with no space) and watch the validator catch it.
- When you are comfortable, write a buildfile from scratch for your own
  project — the validator's 28 rules (R01–R28) are there to catch the
  mistakes before `mkifs` does.

---

## Sources

- QNX buildfile / `mkifs` reference (QNX SDP 8.0 docs) — grammar, the 26
  `mkifs` attributes, `MKIFS_PATH` and the default search order.
- QNX Everywhere, QSTI QEMU getting-started guide — install steps, QEMU
  packages for Ubuntu 22.04/24.04, `unpack_qemu_image.sh`,
  `mkqnximage --run`, and the `qemu-system-x86_64 ... -kernel image.ifs`
  command for self-built images.
- This repo: `samples/minimal.build`, `src/validator/rules.ts` (R01–R28),
  `scripts/qnx-build.mjs`, and the project brief
  (`qnx-buildfile-studio-brief.md` §11b–§11c).
- Verified outputs in this document were captured 6 Dec 2026 from live
  runs on QNX SDP 8.0 + QEMU 8.2.2 (Ubuntu 24.04.5).
