# VSCode-DRAKON

[![GitHub repository](https://img.shields.io/badge/GitHub-repository-181717?logo=github)](https://github.com/InExSu/VSCode-DRAKON)
[![Checks and VSIX](https://github.com/InExSu/VSCode-DRAKON/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/InExSu/VSCode-DRAKON/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/version-0.1.1-blue)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

[Русский](README.md) · **English**

**[GitHub Releases](https://github.com/InExSu/VSCode-DRAKON/releases)** · **[Download DRAKON Preview 0.1.1 (.vsix)](https://github.com/InExSu/VSCode-DRAKON/releases/download/v0.1.1/vscode-drakon-0.1.1.vsix)**


<img src="assets/drakon-hero.png" alt="Dragon and mermaid above the ocean" width="420">

The image was supplied by the project owner; authorship and a separate license are not asserted. See [image provenance](assets/NOTICE.md).

DRAKON Preview is a VS Code extension for viewing DRAKON diagrams without sending files to a server.

<img src="https://raw.githubusercontent.com/InExSu/VSCode-DRAKON/main/assets/vscode-preview.png" alt="DRAKON diagram preview in VS Code" width="900">

## Features

- `*.drakon` and `*.drakon.json`: native DrakonHub JSON with `type: "drakon"` and an `items` dictionary. Compatible DrakonWidget JSON with `name` and `items` but no `type` is also recognized by its structure, not merely the file extension.
- Native DrakonWidget 1.5.7 layout, including silhouettes, questions, loops, parallel branches and Russian text.
- Preview updates when an agent modifies the source file; the ordinary text editor remains available (**Reopen Editor With… → Text Editor**).
- Zoom, scrolling, drag to pan, go to diagram start, and readable JSON/graph errors.

## Installation in VS Code

The extension uses standard VS Code APIs and requires no Windows-, Linux- or macOS-specific components.

1. Download the VSIX (if supplied in a ZIP, extract the archive).
2. In VS Code open Extensions → the “…” menu → **Install from VSIX…**, and select the `.vsix` file.
3. Open a `.drakon` or `.drakon.json` file. If it opens as text, right-click its tab → **Reopen Editor With… → DRAKON Preview**. **Text Editor** remains available in the same menu, and **Configure default editor** can change the default association.

No terminal is needed to install or view the diagrams. Internet access is not required after installation. The preview refreshes when an external editor or agent saves the file; an unsaved text buffer takes precedence over disk contents. A broken or deleted file produces an error, and preview resumes when the diagram is restored. The source file is never written by this extension.

## Scope

This is a **viewer**, not a diagram editor or a code generator. The extension does not rewrite diagrams or execute their text/code. Source styles, links and embedded images are not applied. Legacy SQLite `.drn`, Mermaid and arbitrary JSON are unsupported. Full compatibility with all third-party formats using the same extension is not claimed.

Keep the canonical DSL → validated `.drakon` build → preview. Preview checking does not replace the skills' algorithm validation (see useful resources below).

## Useful resources

- [The DRAKON visual language](https://drakon.su/) — language resources, a textbook and books by V. Parondzhanov, and diagramming tools.
- [DrakonHub](https://drakonhub.com/) — a cross-platform diagram and map editor for desktop, mobile and web browsers.

- [drakonhub](https://github.com/InExSu/claude-skills/tree/master/drakonhub) — turns natural-language descriptions or DSL into valid native DRAKON diagrams; supports independent path and model checks.
- [drakon-4-code](https://github.com/InExSu/claude-skills/tree/master/drakon-4-code) — a workflow for generating code with the diagram as the source of truth, checking execution, detecting diagram/code drift and mutation testing.

DRAKON Preview is an independent extension for viewing native diagrams locally. It is not an official DrakonHub extension and does not replace the editor.

## Publishing a new version

1. Bump the version in `package.json` and `package-lock.json`, update the documentation, test and merge a regular PR.
2. In a separate commit on `main`, add only a new file named `.github/release-requests/vX.Y.Z.json` containing `{"version":"X.Y.Z"}`. This is an explicit release request; ordinary project updates do not publish releases.
3. Actions builds the VSIX from the exact request SHA and runs tests and package verification. After success, a separate least-privilege job creates the tag and draft release, compares the downloaded files, and publishes it. Existing tags or releases are never overwritten. If a partial failure leaves a tag or draft, inspect it first; do not automatically delete it.

Publication runs on GitHub without personal tokens or Marketplace. Update the version-specific VSIX link when releasing a new version.

## Development and packaging

From a clean checkout, with Node.js 24 (the packager requires ≥ 22):

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm test
npx --no-install playwright install chromium
npm run test:browser
npm run package
npm run test:package
```

The verified `dist/vscode-drakon-0.1.1.vsix` and its `.sha256` checksum are created locally. The packager, Playwright and ZIP checker are pinned in `package-lock.json`. Packaging publishes nothing and requires no Marketplace token. Internet access is required to install dependencies and test Chromium. `npm run package` uses the installed dependencies and checks the package file list, runtime bytes, manifest, licenses and the widget's SHA-256. To verify an existing build separately: `npm run verify:vsix`. The dependencies and package contents are reproducible; byte-identical ZIP archives (timestamps and compression) are not promised.

[CI](https://github.com/InExSu/VSCode-DRAKON/actions/workflows/ci.yml) runs Node tests, Chromium tests and packaging on a clean checkout. A successful run stores the VSIX and its SHA-256 as a temporary artifact (7 days) which can be downloaded from that run. The badge reports the real workflow result; status may be unavailable until the first run on main. CI does not publish to Marketplace or create a GitHub Release.

DrakonWidget is vendored locally under its original Unlicense; see [NOTICE](media/vendor/NOTICE.md). The extension code uses MIT (see LICENSE). README badges are GitHub/badge links; the diagram viewer makes no network requests.

### Verification of version 0.1.1

This version changes only branding and package validation; the viewer code is unchanged.

Seven native test diagrams are pinned to `claude-skills` commit 0d97da0d754fa21be79702fad89ea134d70bc7f5. Tests include an order-processing algorithm with nested loops, a silhouette, parallel branches, and the new Dispatch diagram with nested parallel checks and a retry. They also check compatible JSON with `name` instead of `header`, recovery after invalid input, external file replacement (through the host adapter), and an unsaved text buffer.

- 32/32 Node tests: format validation and a VS Code host adapter.
- 6/6 packaging tests: the clean VSIX is accepted; unexpected files, a missing license, changed runtime, a misleading manifest version and a changed icon are rejected.
- 20/20 browser scenarios: actual DrakonWidget and Webview HTML/CSP, with only the VS Code host simulated. Zero external requests, zero page errors.
- On 26 December 2026 the owner confirmed that installed version 0.1.0 works in their VS Code/macOS. This is user confirmation, not a complete automated desktop E2E test. Desktop VS Code on Windows and Linux has not been tested separately. To check manually, install the VSIX in a test environment, open a diagram from `tests/fixtures` and save a change with an external text editor. The preview should refresh.

For an alternative Chromium installation, set `PLAYWRIGHT_MODULE` (path to Playwright when not installed in the current Node environment) and `CHROME_BIN` (external Chromium). The browser test intercepts every request and returns just four local resources; all other requests are blocked and treated as errors.
