# FAQ

**What is this?**
A browser tool to write, validate and visualize QNX buildfiles, plus a
companion script that builds bootable images with `mkifs` (QNX SDP 8.0)
and boots them in QEMU. Built for the QNX Global Hackathon 2026.
Project page: https://devpost.com/software/qnx-buildfile-studio

**What does the validator check?**
28 rules (R01–R28), each with a plain-language error, line number, why it
matters, and how to fix it. Safe syntax problems (R01, R06, R27) can be
auto-fixed; semantic problems are never auto-fixed.

**Can it build the image in the browser?**
No. The web app has no backend and cannot run `mkifs`. Building needs
QNX SDP 8.0 installed locally:
`node scripts/qnx-build.mjs samples/minimal.build dist/minimal.ifs`.

**What can I do without the SDP?**
Run the web app (`npm install && npm run dev`), use the templates, and
analyze a buildfile's flash budget + ELF CPU check:
`node scripts/qnx-build.mjs --analyze samples/minimal.build`.

**Is it verified?**
As of 6 Dec 2026: all 4 samples build with `mkifs` on QNX SDP 8.0 and
boot in QEMU, and the test suite is green. Other SDP versions/targets
are not claimed.

**What licence?**
Apache-2.0.

**Does the web app track visitors?**
The app shell loads Sentry (error reporting) and PostHog (page-view
analytics, session recording disabled, autocapture off). There is no
public deployment yet, so the snippets only activate when the app is
served; no project files or form data leave the browser.
