# Railway Programming provenance

Source: [InExSu/Code-based-visual-program-design at 6278bbd0](https://github.com/InExSu/Code-based-visual-program-design/tree/6278bbd0efbf0d4cb532601d0db2ab9fc8bba6d1), MIT, Copyright (c) 2026 InExSu. Original LICENSE retained in this directory and VSIX.

The sole executor is now `media/railway-programming-engine.js` (CommonJS/browser wrapper, indexed outgoing tracks, strict text parser). CLI and VS Code both invoke it; the original script-free SVG and HTML replay renderer remain repository-only in `src/`. The original 16 tests are in `tests/railway-programming-import.test.mjs`, adapted only for paths/module imports. No old legacy DAG implementation or dependencies are imported.

The shared portable scene module `media/railway-programming-diagram.js` is copied byte-for-byte from `src/railway-diagram.cjs` in [upstream commit 1c0123a](https://github.com/InExSu/RailWay-Code-based-visual-program-design/tree/1c0123a5c6f93cfe9aec19bf983e9876ab384790), SHA-256 `3a01a0758b85e3444f43a392eff09a7be3fc3a6b1dfcffa85b79e42a0a165939`. It owns presentation geometry and SVG glyphs, not execution semantics.
