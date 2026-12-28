# Railway Programming provenance

Source: [InExSu/Code-based-visual-program-design at 6278bbd0](https://github.com/InExSu/Code-based-visual-program-design/tree/6278bbd0efbf0d4cb532601d0db2ab9fc8bba6d1), MIT, Copyright (c) 2026 InExSu. Original LICENSE retained in this directory and VSIX.

The sole executor is now `media/railway-programming-engine.js` (CommonJS/browser wrapper, indexed outgoing tracks, strict text parser). CLI and VS Code both invoke it; the original script-free SVG and HTML replay renderer remain repository-only in `src/`. The original 16 tests are in `tests/railway-programming-import.test.mjs`, adapted only for paths/module imports. No old legacy DAG implementation or dependencies are imported.

The shared portable scene module `media/railway-programming-diagram.js` is copied byte-for-byte from `src/railway-diagram.cjs` in [upstream commit e139820](https://github.com/InExSu/RailWay-Code-based-visual-program-design/tree/e1398202239ff72848ce30f38fd0104df80f6fe6), SHA-256 `2ff831bc5f99dcc369bb488359fe2585085181fb467c9594332fa5ce9fa309b5`. It owns presentation geometry and SVG glyphs, not execution semantics.
