# Railway Programming provenance

Source: [InExSu/Code-based-visual-program-design at 6278bbd0](https://github.com/InExSu/Code-based-visual-program-design/tree/6278bbd0efbf0d4cb532601d0db2ab9fc8bba6d1), MIT, Copyright (c) 2026 InExSu. Original LICENSE retained in this directory and VSIX.

The sole executor is now `media/railway-programming-engine.js` (CommonJS/browser wrapper, indexed outgoing tracks, strict text parser). CLI and VS Code both invoke it; the original script-free SVG and HTML replay renderer remain repository-only in `src/`. The original 16 tests are in `tests/railway-programming-import.test.mjs`, adapted only for paths/module imports. No old legacy DAG implementation or dependencies are imported.

The shared portable scene module `media/railway-programming-diagram.js` was originally copied byte-for-byte from `src/railway-diagram.cjs` in [upstream commit 5357ec7](https://github.com/InExSu/RailWay-Code-based-visual-program-design/tree/5357ec7d503faedb7b9118c43d43a5673c2e34c4), SHA-256 `bb65bf6c529922dd97a605c08d89f6dc15a4b1d2f91b4dc434e4001ea9639be7`. It owns presentation geometry and SVG glyphs, not execution semantics.

The engine now includes optional presentation-only eventLabels, copied byte-for-byte from the same upstream commit 5357ec7d503faedb7b9118c43d43a5673c2e34c4, SHA-256 8198f09227933a4708e8e36b326acdf2e924a7fd0ce7c49093511f267b9d443d. Existing execution IDs, guards and effects are unchanged.

The extension scene is now adapted locally for unified compact presentation with shared primitives from `media/railway-layout.js`; the historical upstream hash describes the imported version, not the current file. The executable engine and imported standalone CLI renderer are unchanged.
