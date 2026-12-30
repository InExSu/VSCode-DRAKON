# VSCode-DRAKON-Railway-Petri-Model-Checker

[![GitHub repository](https://img.shields.io/badge/GitHub-repository-181717?logo=github)](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker)
[![Checks and VSIX](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/version-0.15.0-blue)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

[Русский](README.md) · **English**

**[GitHub Releases](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/releases)** · **[Download DRAKON Railway, Petri & Model Checker 0.15.0 (.vsix)](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/releases/download/v0.15.0/vscode-drakon-railway-petri-model-checker-0.15.0.vsix)**


<img src="assets/drakon-hero.png" alt="Dragon and mermaid above the ocean" width="420">

The image was supplied by the project owner; authorship and a separate license are not asserted. See [image provenance](assets/NOTICE.md).

**DRAKON Railway, Petri & Model Checker** is a VS Code extension for viewing DRAKON diagrams, railway maps, colored Petri nets and checking finite models without sending files to a server.

<img src="https://raw.githubusercontent.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/main/assets/vscode-preview.png" alt="DRAKON diagram preview in VS Code" width="900">

Compact silhouette: a state and its incoming addresses share the same color (top and bottom). Screenshots are captured from the actual extension webview using demo data.

<img src="https://raw.githubusercontent.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/main/assets/drakon-state-colors-dark.png" alt="The same silhouette in dark theme" width="900">

## Railway Programming — executable railway — 0.15.0

<img src="https://raw.githubusercontent.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/main/assets/railway-dispatch.png" alt="Executable railway and dispatcher after stock reservation" width="900">

The dispatcher shows the actual state after an event, enabled transitions and data.

The preferred suffix for new models is [`*.railway`](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/examples/order.railway), with the same JSON v1 contract. In 0.11.0 it opens directly in **DRAKON Preview — Railway Programming**; select **Reopen Editor With… → Text Editor** for the source or **Configure Default Editor** to assign the editor for `*.railway`. For 0.10.0 and backwards compatibility, open [examples/order.railway.json](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/examples/order.railway.json) with **Reopen Editor With… → DRAKON Preview — Railway Programming**. Unlike the structural DRAKON map, this profile defines one train (station and finite data), events and explicit tracks. The canonical language, agent skill, scenarios and JS generation are developed in [RailWay-Code-based-visual-program-design](https://github.com/InExSu/RailWay-Code-based-visual-program-design). The extension uses a pinned snapshot of that executor. Text editing remains the default for `*.railway.json` and ordinary `*.json`. Select an event, click Send (Отправить), then use Previous/Next (Назад/Вперёд) to replay the actual steps. Green signals mean a unique permitted track for the event; red means blocked or ambiguous. Both rejection cases preserve data and return no effects. Logic Analysis (Анализ логики) checks reachable configurations; Show counterexample highlights actual track IDs and replays the witness.

**Unified compact view since 0.14.0:** both DRAKON Actions on tracks and executable `*.railway` use houses for stations and locomotives on rails for actions. In `*.railway`, a locomotive represents only an explicitly declared effect or assignment; a plain event remains a track label. Shared geometry and optimization are used where readability is preserved; cycles and parallel transitions retain distinct tracks, IDs and their proven routing lanes. Signals, dispatcher, trace, counterexamples, SVG/PNG and source JSON retain their semantics. When there is insufficient room, the action caption and exact tooltip data remain.

Effects are symbolic intent labels only. No user code, network operation or source write runs; document refresh resets the trace. Limits: 262144 characters, 128 stations, 512 tracks, 32 data fields of up to 32 values, 256 configurations in the interactive check (incomplete is not proof), 512 attempted events in history. The deterministic connected-DAG layout (up to 64 stations, 96 tracks and 128 virtual routing slots) tries ranking and branch reordering: it accepts only measured improvements without increasing crossing pairs, overlaps or incursions into unrelated cards. Cycles, larger models and candidates without improvements retain the previous layout; no global optimum is promised. Dense parallel routes may intersect; exact direction and IDs appear in signals/history. This is a separate finite model, not an automatic conversion of arbitrary DRAKON/Petri models and not a liveness proof. **PNG** and **SVG** save the same complete executable map frame to a chosen file, including current theme, signals, train, visited tracks and counterexample, independent of scrolling. The screen, SVG and CLI share a renderer; vector depot, station, question-mark junction, terminal and condition glyphs are independent of emoji fonts. A question mark means more than one outgoing track, independent of signal state; terminal flags and ordinary station bells remain (the single-exit start retains its depot). Floating lightning is removed; actions and effects remain in the trace and track title. Guard glyphs appear only when declared, and v1 has no calls. PNG rasterizes that frame (large images may be scaled); SVG is locally reconstructed from the source model and verified trace, never arbitrary markup. Compare CLI output at the same theme and step; dense routes may intersect. Track labels, signals and glyphs clear station cards; a thin dotted leader is an annotation connector, never a transition. Cancel writes nothing; replacing an existing file requires confirmation. Snake and the structural map optimizer are not yet available in this executor view. Zoom and pan follow the DRAKON viewer: −/+ (×1.25), the percentage button resets to 100%, Fit uses the available window; ordinary wheel or Ctrl+wheel changes zoom levels around the cursor, Shift+wheel pans horizontally, and dragging pans. The mouse-control hint is below the zoom toolbar, outside the dispatcher. Range 25–400%; very large models can still require scrolling at minimum zoom. Theme changes, trace steps and counterexample selection preserve the viewport; PNG/SVG export the full frame independent of zoom.

**Код исходный** (Source code) opens the same `*.railway` or `*.railway.json` in VS Code’s actual Text Editor beside the diagram. JSON highlighting, formatting, completions, diagnostics, Undo and Save are native VS Code features. A local JSON Schema assists with v1 structure; the executor, not JSON Schema alone, checks references, domains, guards and reachability. **Схема ЖД** (Railway diagram) in the text editor title returns to the graph. Switching without edits retains state/trace; a buffer edit causes a new revision and resets history/witness.

A station is a state; an event is an input selecting a transition. The dispatcher shows the existing `stations[].label` and its exact station ID. To label events, add optional authored top-level `"eventLabels": {"reserve": "Reserve stock", "paid": "Receive payment"}`. Keys must match declared `tracks[].on`; non-blank labels up to 128 characters are shown with their original IDs in the event list, signals, trace and counterexamples. Missing labels fall back to exact IDs, without guessing a translation. “Точные данные и ID (JSON)” retains machine values. Examples: [Russian](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/examples/order-labeled.ru.railway), [English](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/examples/order-labeled.en.railway). Labels are presentation metadata only and do not change execution/checking. Old models remain valid in the new version; only add eventLabels after installing 0.12.0 or later, because the older strict 0.11.0 parser rejects this new field.

[Canonical contract](https://github.com/InExSu/RailWay-Code-based-visual-program-design/blob/main/docs/contract.md) · [Agent skill](https://github.com/InExSu/RailWay-Code-based-visual-program-design/blob/main/skills/railway-programming/SKILL.md) · [Provenance](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/railway-programming/NOTICE.md). The local CLI of the pinned snapshot uses the same executor and accepts both suffixes: `node railway-programming/src/cli.mjs check examples/order.railway`; `node railway-programming/src/cli.mjs run examples/order.railway reserve paid finish`.

## Foldable blocks (next version)

In DRAKON view, **Свернуть всё / Развернуть всё** toggles the compact overview. Click a block's ⊕/⊖ marker or its accessible button under «Блоки схемы». Nested blocks unfold independently; a closed parent hides its descendants. The viewer conservatively discovers action sequences and decisions with one entry and one common exit; it does not automatically fold regions with external entrances, bypasses, calls, overlapping boundaries, loops or parallelism. This is a presentation projection, not an algorithm rewrite or proof of equivalence. Source JSON, railway, logic analysis and finite model remain complete; PNG preserves the current view. A new revision starts expanded. Read-only local collection audit: `node scripts/check-folding-collection.cjs DIRECTORY` (no file names or contents in the report). Of 854 files, 738 parsed strictly; 629 had 1760 foldable blocks, with 2389 individual/all-folded projections passing structural reparse. The 116 diagnostic graphs are not folded.

## Conformance tests · W-method (0.15.0)

This checks the observable behavior of an independently implemented program, not just properties of its diagram. Supported: a strict finite native DRAKON mode dispatcher with a sibling `*.model.json`, or its corresponding DSL. Each reset has fixed finite declared inputs. This initial adapter has one input symbol, `step`; mode, data, terminal status and the reset snapshot must be observable through an independent test interface. A terminal repeats its observation on later steps. Arbitrary code and external effects are not modeled.

1. Open the [order example](examples/w-order/order.drakon), then **Анализ логики** (logic analysis). The finite check must pass.
2. Enter a justified upper bound on the **implementation's** states, e.g. 4 for this example. Select **Сохранить W-тесты** and choose a new `order.w-tests.json`.
3. In an isolated test environment (no real payments, email or other effects), run separately: `node scripts/run-conformance.cjs order.w-tests.json examples/w-order/adapter.cjs order.w-results.json`. The [adapter](examples/w-order/adapter.cjs) implements `reset(input)` and `step("step")`, returning `{mode, data, terminal}`. For a real program adapt its actual public test interface, not the reference interpreter. Tests do not pass expected outputs to the adapter. Run trusted adapters only; the extension never executes adapter code.
4. Enter the same bound, select **Сравнить наблюдения**, and import `order.w-results.json`. Matching observations are conditional evidence; a mismatch highlights the expected route on the railway. Incomplete, malformed or stale results cannot pass.

The generator minimizes observable Mealy behavior, constructs state/transition covers, distinguishing suffixes, and intermediate words bounded by the difference between the assumed implementation bound and the minimal specification size. This is the classical W-method for deterministic complete Mealy machines ([Complete Test Suites for Automata in Monoidal Closed Categories](https://arxiv.org/abs/2411.13412)). Its guarantee requires a true upper bound, a complete observable interface, determinism, repeatable reset and trustworthy adapter. The number of diagram icons is not that bound. The extension neither establishes these assumptions for arbitrary software nor proves genuine execution from an imported file. Concurrent behavior, timing, external effects and inputs changed mid-run are outside this first implementation. No complete suite is claimed if its budget is exceeded.

## New in 0.14.4

- Untitled legacy exports, empty optional links, and duration annotations.
- Diagnostic teaching graphs for nonstandard and invalid examples, with formal checks disabled and sources unchanged.
- Local corpus audit of 854 files: 738 strict parses and 116 diagnostic graphs; straight and Snake layouts computed for all. This is not a proof of correctness.

## New in 0.14.3

- Compact icon widths based on each skewer’s content instead of a fixed 400 px.
- Automatic state and matching address colors with contrasting text.
- Fresh screenshots of DRAKON, structural and executable railways, hierarchy, counterexample and Petri net.

## New in 0.14.2

- Removed the redundant read-only Source button for native diagrams; the real JSON editor remains available.
- No wasted hierarchy space: hide the panel without insertions and let collapsed disclosures reserve just their actual height.

- Legacy `.drakon` exports with root `id`, named branch 0 and HTML labels now open in DRAKON and Railway views without modifying the source.

- Shared compact houses and locomotives for structural and executable railways, with common primitives, optimization, and distinct actual transitions.
- Dispatcher and logic analysis retain exact IDs, events, data, signals and counterexamples. SVG and PNG match the visible diagrams.
- [PR #39 exact-head checks](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/actions/runs/52336808428): 207 Node tests, Chromium, VSIX, VS Code Desktop stable and 1.85.0 (Linux).

## New in 0.13.0
- Structural railway: connected DAG layout search places joins after predecessors, with separate channels and ports. Neutral test: 40 → 0 crossings and 2519 → 0 px overlap.
- Actions on tracks / Detailed view: reversible folding of linear actions, with all exact source IDs and their order available on selection.
- Only two compact pictograms: station houses (including decisions and endpoints) and function locomotives (including calls). Houses rest on the rail, tracks meet their outlines directly, and locomotive wheels touch the actual route. Tighter spacing, clear Yes/No labels, both themes and full PNG. Source, detailed view, execution and model checker remain unchanged.

## New in 0.12.0

- Clearer executable railway layout: fewer crossings for the supported DAG profile, without changing model states or tracks.
- Ordinary mouse wheel zooms the map; controls hint moved below the zoom toolbar, outside the dispatcher.
- Authored `eventLabels` and existing station labels in the dispatcher; exact IDs remain intact.
- Question-mark junctions replace bells at branches, without floating lightning; prior actions/effects remain intact.
- Petri button enabled only after successful canonical validation of the selected machine.

## New in 0.11.0

- Dedicated `*.railway` suffix; compatible legacy `*.railway.json` and ordinary JSON remain supported.
- Native JSON Text Editor for Railway and DRAKON (Undo, Save, diagnostics, formatting; local JSON Schema for Railway).
- Shared Railway preview, CLI SVG and PNG rendering: station/depot icons, terminal flags, guard/action glyphs and complete selected counterexample path.
- Native-style zoom, scrolling, drag pan and Fit for executable Railway. Full exports are independent of zoom.

## Features in version 0.15.0

### Migrating from 0.8.0

Version 0.9.0 changes the repository name and Marketplace ID to **`InExSu.vscode-drakon-railway-petri-model-checker`**. This is a new listing, not an automatic update of the old identifier. Disable or uninstall legacy [InExSu.vscode-drakon](https://marketplace.visualstudio.com/items?itemName=InExSu.vscode-drakon) before installing the new extension: both declare the same file patterns. The old [0.8.0 (.vsix)](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/releases/download/v0.8.0/vscode-drakon-0.8.0.vsix) remains available. No migration of scheme/model sources is needed; editor menu labels **DRAKON Preview** and **DRAKON Preview — Сеть Петри** are unchanged. New unique viewType IDs avoid registry collisions; if VS Code remembers the legacy default editor, select the new editor via Configure default editor. Simultaneous installation of both versions has not been tested.

Install via [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=InExSu.vscode-drakon-railway-petri-model-checker) or use the version-specific VSIX above.

- `*.drakon` and `*.drakon.json`: native DrakonHub JSON with `type: "drakon"` and an `items` dictionary. Compatible DrakonWidget JSON with `name` and `items` but no `type` is also recognized by its structure, not merely the file extension. Legacy exports with `type: "drakon"`, `id`, `items` and a named `branchId: 0` instead of a separate header are supported. When a title is absent, the file ID is used for display. Empty optional legacy links are not edges; duration annotations on supported DrakonWidget icons are recognized. Paragraphs, breaks, lists and basic emphasis become safe plain text. When a legacy teaching example fails strict structural validation, a **diagnostic teaching graph** shows literal one/two/side references, source icons and missing targets. It is not native DRAKON geometry or an execution model; logic analysis and Petri projection are disabled for that graph. Source JSON is unchanged. Audit a local collection with `node scripts/check-legacy-collection.cjs /path/to/diagrams` (no writes or external calls).
- `*.railway`: preferred suffix, opens in the Railway Programming editor by default.
- `*.railway.json`: backwards-compatible separate optional **DRAKON Preview — Railway Programming** editor for finite executable v1 models (events, signals, trace, counterexamples).
- **Код исходный** opens the selected native `*.drakon` / `*.drakon.json` in VS Code’s JSON Text Editor; **ДРАКОН** in its title returns to the diagram. The redundant Source button is hidden for native diagrams; optional DSL previews retain the read-only Source view. DSL is not marked as JSON; native Undo/Save and graph refresh work.
- Native DrakonWidget 1.5.7 layout, including silhouettes, questions, loops, parallel branches and Russian text.
- Preview updates when an agent modifies the source file; the ordinary text editor remains available (**Reopen Editor With… → Text Editor**).
- Zoom, scrolling, drag to pan, Fit in both views (native minimum 25%; oversized diagrams require panning), go to diagram start, and readable JSON/graph errors.
- **DRAKON / Railway / Petri** switch views; **Код исходный** opens the actual JSON Text Editor, including invalid JSON. Only DSL previews retain a separate read-only Source view.
- Semantic colors distinguish decisions, loops, calls and waits; light, dark and automatic themes follow the selected VS Code theme. Connecting lines are light on dark backgrounds and dark on light backgrounds, including high-contrast themes.
- Description and hints (`description`, `hint`) are displayed as plain text. A reachable, named nonterminating branch with a pause in every cycle is displayed with a warning rather than a preview error.

## Structural Railway — 0.13.0

<img src="https://raw.githubusercontent.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/main/assets/red-dragon-railway-buran-right.png" alt="Dragon with a gamepad on a railway, Buran in the sky" width="650">

Modes in one tab: **ДРАКОН** (DRAKON) · **Железная дорога** (Railway) · **Сеть Петри** (formal automaton projection). Only DSL has an additional read-only Source view. The native DrakonWidget view keeps icons aligned along each vertical lane. Its width follows the widest measured label in that lane, within the original 100–400 px bounds instead of forcing 400 px everywhere. Fonts and source diagrams are unchanged; long labels still wrap at word boundaries, and PNG keeps the same compact geometry. State colors are assigned automatically: a lane heading and its addresses (including generated addresses), or recognized formal dispatcher cases and exact target transitions `Переход: NAME`, share the target state’s color. Black or white text is selected automatically with contrast at least 4.5:1. Ordinary questions and actions retain the semantic palette. Color is a reading aid, not a success/failure status; source names and code remain unchanged. The railway integrates [DRAKON Railway 0.1.3](https://github.com/InExSu/VS-Code_DRAKON-2-RailWay/tree/ef06be20fe53dec3b6ad97be4fce3e78bb15cec8): stations and actual transitions, single tracks with selective direction chevrons, exact guard/direction/actions in details, Snake / Straighten and Optimize / Original view. Optimization scores SVG path crossings and only accepts reductions without increased obstructions (up to 100 nodes, 120 edges, 24 candidates; not a global optimum). Actual `fulfillment` fixture: 2 → 0. Straight connected acyclic structural flows (up to 64 nodes, 96 edges, 128 virtual slots) also try a layered arrangement: joins follow all predecessors, longer tracks get separate geometric channels, and parallel tracks have separate ports. Neutral `converging-flow`: crossings 40 → 0, overlaps 2519 → 0 px. Virtual slots are drawing aids, not states. Snake, cyclic machines and larger graphs retain the existing search.

The same order-intake example in compact Railway view: houses and locomotives.

<img src="https://raw.githubusercontent.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/main/assets/unified-railway.png" alt="Compact railway view" width="900">

Hierarchy: an expanded child machine with colored states and transitions.

<img src="https://raw.githubusercontent.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/main/assets/unified-scheme.png" alt="DRAKON hierarchy" width="900">

Open native or canonical `.dsl` via **Reopen Editor With… → DRAKON Preview** (optional for DSL, leaving the ordinary text editor intact). DSL supports Railway, finite Petri projection when a complete formal contract is present, and exact Source. DRAKON explains native geometry is unavailable; it does not substitute a different file. Hierarchy v1 reads only same-folder files of the corresponding format and model contracts, without symlinks. Insertions navigate to the same child; repeated native labels offer explicit real insertion IDs rather than guessing the instance. Parent returns one level; switching views preserves the selected machine and path. Source is never modified. No code or DSL is executed. Concurrent composition is not supported as a hierarchy bundle. The native validator is unchanged; independently supported Railway structural projection may be available even when native canvas validation rejects a file.


## Railway controls and logic analysis

| Control (Russian UI) | What changes |
| --- | --- |
| **Змейка / Выпрямить** (Snake / Straighten) | Wraps the map into alternating rows at the available width or restores a single long railway. |
| **В строке: − N + Авто** (Columns per row) | Snake only: − and + manually select the column/rank capacity, from 1 to the graph’s actual rank count; Auto restores width-based capacity. |
| **Оптимизировать / Исходный вид** (Optimize / Original view) | In either layout, changes only station placement and track routing. The bounded search reduces measured intersections without increasing overlap. Original view undoes optimization, not Snake. |
| **Действия на рельсах / Подробный вид** (Actions on tracks / Detailed view) | In structural flow, collapses only linear ordinary action icons with one incoming and outgoing edge into a route. The track caption shows the action (or chain count and first action); selection shows all ordered actions with IDs and original edges. Stations, decisions, calls, merges, entry/terminal nodes and loop markers remain; source and code are unchanged. The compact view uses only two pictogram roles: a house resting on the rail for a station (including entry, decision, merge and endpoint), and a locomotive with wheels on the actual rail for a function, action or call. Yes/No remain labels on distinct tracks that meet the house outline directly, without internal perpendicular stubs. Compact spacing shortens distances while preserving source topology and measured crossing reduction. The caption remains even when there is not enough clear space for a locomotive (e.g. crowded Snake or large graphs). This is a visual metaphor, not an identification of formal events with states. The locomotive is a static function symbol, not a simulated train. Compact pictograms are available even in structural diagrams with no foldable action. Detailed view restores the original icons. Model-checker state machines retain exact edges without folding. |
| **Анализ логики** (Logic analysis) | Opens structural analysis and, where a supported model is present, finite model checking for the selected machine, independent of visual optimization, zoom, station placement or tracks. |

For example, pressing + at 2 columns produces 3, then 4. Each change fits the whole row width including the outer tracks by scaling the view, not by shrinking the world-space station dimensions or the 18px lane spacing. Multiple branches at the same rank may stack vertically, so the count means columns, not total stations. Resizing the window preserves manual capacity; Auto resumes width-responsive layout. Straighten hides the control, and switching back restores the chosen mode. Optimization and PNG use the chosen capacity; if a long row makes labels small, use normal view zoom to read them.

Neither optimization nor analysis changes states, transitions, source or code. Open native or canonical DSL in DRAKON Preview, select a machine (including a child), and click Logic analysis. The panel follows the current document revision and selected machine, and closes via its button or Escape. It can also report on a source that fails native preview if the analyzer can parse its structure.

**Structural analysis:** structural unreachability via explicit one/two links from the first branch, or from a declared initialMode for a state machine; nonterminal nodes without outgoing transitions; exact repeated literal cases with the same target, or identical action-free transition declarations with supported Boolean guards; provably incompatible Boolean segments; cycle observations and warnings. Sources are native icon/port IDs (e.g. `#12.one`) and edge IDs (e1 with its source transition icon); DSL includes generated IDs and original line numbers. Reachability considers only declared edges without pruning guards or modeling implicit loop/concurrency steps: a single impossible path does not prove the entire state unreachable.

**Example:** a question with literal `true` makes the “no” branch incompatible in the supported Boolean model. In an existing hierarchy v1 model.json, `{"test":"$x"}` followed by `{"test":["not","$x"]}` for declared `"inputs":{"x":"bool"}` cannot both be true along an uninterrupted guard-only segment. Arbitrary conditions such as `calculate(x) > limit` remain “Not checked”. If initialMode is not declared, the analyzer does not infer unreachable control states.

A normal cycle with an exit or a closed polling loop with an explicit pause on every cycle is an observation, not a defect. A closed cycle without a declared exit is a warning to check intent, not proof of a hang. Only literal true/false and the strict declarative Boolean rule subset (`not/and/or/eq/ne` over declared bool inputs and literals) are supported. Limits: 1 million characters, 600 icons, 12,000 edges/path-work steps, 8 Boolean variables per check, bounded 250,000 valuation checks, and 120 findings. Incompleteness, unsupported syntax/conditions and limits are explicit. The structural analysis does not interpret actions/calls, check data, concurrency or termination. There are no network calls or source execution. **No findings is not proof of program correctness.**

## DRAKON and Railway: the mathematical distinction

A **normalized** automaton is a directed labeled multigraph: vertices are states, edges are individual transitions carrying guards and actions. Representations of that automaton are isomorphic only under a bijection of states and individual transitions preserving endpoints and labels, including guards/actions. A DRAKON silhouette may repeat a state name in addresses; Railway represents the same state by one station with multiple incoming or outgoing tracks. DRAKON makes a handler convenient to read sequentially; Railway favors an overview of state connections, back edges and cycles. An arbitrary DRAKON algorithm with nested loops, concurrency or computation is not necessarily isomorphic to such a graph: semantics must first be made explicit. Moving stations or bending tracks does not change logic.

### Model checking and counterexamples

This is a separate check, not another name for static graph traversal. For a supported standalone automaton with canonical `$ Управляющее состояние` dispatcher and sibling `<name>.model.json`, the extension explores **reachable configurations** (mode, immutable inputs, local data), checks properties, and records predecessors. A step follows the actual question ports and atomic declarative `set` actions; rules do not duplicate the transitions. An invariant violation (on entry, after set or mode transition) or a declared postcondition failure at outcome yields a shortest trace in handler steps, replayed afresh by a pure interpreter. The trace records inputs, values, modes, exact port/action IDs and the failure; a failed partial handler is marked at its current station, without falsely highlighting an untraversed track.

1. Open a native scheme or DSL and its local model.json. Example: [finite-order.dsl](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/examples/finite/finite-order.dsl) and [finite-order.model.json](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/examples/finite/finite-order.model.json).
2. Click Logic analysis. In the example, input `available=true` takes NEW → RESERVE → DONE but reserved remains false, violating the independent invariant. Changing set to `"reserved": true` produces a complete finite exploration without that violation.
3. Click **Показать контрпример на железной дороге** (Show counterexample on Railway). Green border: initial state; purple tracks: actual traversed transitions; red border: failure (dashed when it is also initial). Highlighting survives zoom, optimization and Snake, and clears on machine/revision change or **Снять подсветку** (Clear highlight). Step values remain in the report; PNG reflects active highlighting.

<img src="https://raw.githubusercontent.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/main/assets/model-check-witness.png" alt="Replayed counterexample NEW — RESERVE — DONE in a neutral order model" width="900">

**Contract and limits.** Strict subset of [DrakonHub hierarchy v1](https://github.com/InExSu/claude-skills/blob/master/drakonhub/reference/hierarchy.md): `initialMode`, `inputs` (bool/int/str), `data`, explicit finite `domains` for every input (or the root manifest's domains), `dataDomains` for each mutable field, `rules` (test for a question and set for an action), nonempty `invariants`, optional `post`. Inputs stay fixed throughout a scenario; int is a JS safe integer, str up to 256 characters. Expressions are literals, variables `$mode`, inputs/data and typed not/and/or/eq/ne/lt/le/gt/ge/add/sub. The example is intentionally faulty. Calls, emit, events, outputs, arbitrary conditions, external effects, timers and nested/concurrent composition are unsupported. Unknown semantics, missing domains or properties produce “not checked”; domain escape or budget exhaustion produces “incomplete.” Limits: 256 input combinations, 4096 configurations, 50,000 operations, trace depth 128, 64 values per domain and 16 input/local variables each. Complete exploration only checks the declared properties of this finite model; it is not proof of program correctness. Every nonterminal handler in the supported full binary dispatcher has a transition: lack of an enabled transition is not separately modeled as a deadlock, and incomplete structure remains unknown. Repeated configurations, intentional waiting and normal failure outcomes are not inherently violations; termination is not proved.

## Save PNG

A direction chevron appears near the receiving end of a track only when the transition goes to the same or an earlier rank (shortest edge distance from a declared entry node), including self-loops. Ordinary rank progression, Snake row reversal and row-end turns remain unmarked. Unknown ranks are not guessed. Selecting a track always shows its exact from/to direction; optimization and PNG preserve these marks without changing the graph.

In **DRAKON** or **Railway**, click **Сохранить PNG** (Save PNG) and choose a file in the VS Code Save dialog. The entire selected machine is exported, not just the visible viewport: pan and zoom do not affect the PNG. Railway preserves Snake / Straighten, optimization and the current theme. Very large diagrams are scaled down to at most 8192 pixels per side and 24 million pixels total, without cropping. Source files are not changed and no network requests are made; export is unavailable in Source and for invalid diagrams.

In Snake mode, adjacent stations in the same column use a short direct vertical track unless parallel edges connect them. Overlapping vertical runs in an outer gutter are 18 world pixels apart (15 pixels of clearance for nominal 3px strokes); a shared source port remains shared. Graph topology is unchanged. Five symbols (🔔 station, 🏹 switch/condition, ⚡ action, 🧩 call, 🏁 terminal) use embedded SVG outlines, identical in the viewer and PNG without relying on emoji fonts. A control-mode station with a call keeps its station symbol and gets a secondary CALL label.

## Automatic DRAKON → Petri conversion

The **Сеть Петри** button is enabled only after the canonical finite projection of the selected machine succeeds. It stays disabled during checking or when unsupported; hover for the reason. Selection/revision changes trigger a new check; a successful projection is reused for the same revision. If an active projection becomes unsupported after editing, the prior view is restored. Click **Сеть Петри** (Petri net) next to Railway in a selected native diagram or DSL. With a full supported finite sibling model.json, select a declared input and execute steps. The converter follows actual one/two/flag1 ports and declarative test/set, enumerates reachable configurations for that input and checks each resulting marking and enabled firing with the independent Petri engine. A place corresponds to a mode; a **single** Configuration token C0, C1… denotes an entire configuration (mode, inputs, local data). A transition consumes the token representing its source configuration and produces its actual successor. “Соответствие исходной схеме” (Source correspondence) lists values and real source case/port/transition IDs. This is a finite automaton unfolding, not a resource or schedule inference from arbitrary DRAKON code. Guards and transitions are not hand-duplicated; invariants and postconditions remain observed properties rather than transition guards (use Logic analysis for violations).

Limits: at most 16 input combinations and 16 reachable complete configurations **per input**, one autonomous deterministic machine with explicit bool/int/str domains and local set; existing finite model limits also apply. Calls, events, timers, concurrency, absent contracts, domain escape, initially terminal machines and exceeded budgets report unsupported. Success means a checked bijection between reachable configurations of the supported automaton (at handler boundaries) and one-token markings of the net; it does not assert equivalence of arbitrary diagrams, intermediate instructions or production code. New source/model revisions and selected machine changes discard the old simulation. No source write; the generated net is temporary.

### Who defines synchronization and resources?

The product owner states independent business constraints (e.g. “ship only after payment and reservation of **the same order ID**”, “do not reserve more than stock”). The designing AI agent turns them into an explicit authoritative contract before generation: typed ID domain, places/slots and initial resource quantities, ownership, required bindings/guards and atomic consume/produce, expected waiting and final conditions. For parallel DRAKON machines, [concurrent group v1](https://github.com/InExSu/claude-skills/blob/master/drakonhub/reference/control-data-contract.md) already defines owner/slot, bindings, resultReads, waitModes and invariants/post; that describes shared data and scheduling, not an arbitrary colored Petri net. Automatic conversion needs a verified correspondence of all configurations and schedules and is not yet supported.

In the separate explicit [examples/order.petri.json](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/examples/order.petri.json) model, the same ID is declared by one binding `order: Order` on the input arcs `pending`, `reserved`, `paid` with value `$order`, and the output arc `done` uses that same value. Stock is a Unit place with explicit capacity and initial multiplicity 2; reserve consumes one token. Thus payment B cannot enable delivery A. This is an explicit independent teaching model, not a second hand-authored truth for an existing diagram. In automatic conversion such constraints must be expressed in the project's authoritative contract, not guessed from drawn lines.

## Learning examples

Open the [examples directory](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/tree/main/examples): [simple diagram](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/examples/minimal.drakon), [nested hierarchy](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/examples/hierarchy/order.drakon), [finite automaton with a counterexample and conversion](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/examples/finite/finite-order.drakon), [its DSL](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/examples/finite/finite-order.dsl), [colored two-order net](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/examples/order.petri.json), [executable railway](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/examples/order.railway), [compatible .railway.json](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/examples/order.railway.json). Download the full bundle to preserve sibling models and hierarchy. The [example guide](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/examples/README.md) describes what to click, observe and expect.

## Colored Petri net

Parallel processes and resources have a **separate optional `*.petri.json` model**. Open it via **Reopen Editor With… → DRAKON Preview — Сеть Петри**. Ordinary JSON editing remains the default; the DRAKON and Railway modes are unchanged. This is an independent explicitly declared format, not an automatically derived second source of truth for an existing diagram. Translating DrakonHub concurrent/composition manifests requires a proven correspondence of configurations and atomic transitions and is not yet supported. No general isomorphism between arbitrary DRAKON and colored Petri nets is asserted.

Mathematically the net is a directed bipartite graph of **places** (circles) and **transitions** (rectangles). A token's color is its type and concrete value, not decoration; a place's marking is a multiset of values with multiplicities. A transition is enabled for a specific variable binding when its guard is true, every input token is available and place capacity will not be exceeded after firing. It **atomically** consumes all input tokens and produces all output tokens, with no partial update. Independent transitions can be selected in different orders; waiting for a missing token is visible in the dispatcher. Animation depicts an already committed atomic step, not actual operation duration.

**Example:** [order.petri.json](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/blob/main/examples/order.petri.json). Orders A and B are distinct Order values; two stock units are Unit value 1 with count 2. Reservation and payment execute independently: pay B first, reserve A first, or select another enabled order. Preparing an order requires reservation and payment of that same Order value. Select an enabled binding and click **Шаг** (Step). Green border means enabled, dashed means selected, purple means last firing; colored tokens move along the actual used arcs. The dispatcher shows guards, waiting reasons, precise marking, colors and history. **Пуск** (Play) fires the selected binding then the first enabled binding in file order; **Пауза** (Pause) stops the next firing (the current atomic firing is already committed). Play can also be pressed during token movement: the next firing starts after the current animation, without repeating the committed firing. **Сначала** (Reset) restores the initial marking. Two completed orders reach the same final marking after six firings in different orders.

<img src="https://raw.githubusercontent.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/main/assets/petri-order-step.png" alt="Colored Petri net showing paid token B, independent stock and waiting" width="900">

**Format v1:** `type: "colored-petri"`, `version: 1`, name; finite `colors` (bool/int/str type and values); `places` with unique id, label, color, capacity, initial (value/count); `transitions` with id, label, bindings (variable→color), optional guard, consume/produce (place, value or `$variable`, positive count). Guard expressions support literals, declared variables and typed not/and/or/eq/ne/lt/le/gt/ge. No arbitrary code, real effects, timing, inhibitor/reset arcs or automatic composition. Optional `final` declares an **exact** final marking (place/value/count; other places are empty): completion means that marking is reached and no binding is enabled. No enabled bindings at a different marking is blocked, not success; without final, stopping is unclassified.

Limits: 300k characters, 32 places, 32 transitions, 128 arcs, 16 colors of up to 16 values, place capacity ≤64, at most 4 variables per transition, 512 bindings per net and 128 animation steps. Unknown formats, operators or colors fail closed. Hue is a reading aid; token identity is always the declared type and value shown in labels/marking. This is local interactive simulation of the selected schedule, not exhaustive verification of arbitrary nets; the example test independently explores 25 reachable markings and one terminal marking. No source changes or network calls occur. New revisions reset to the initial marking.

## Hierarchy preview

Open a `.drakon` file from a native DrakonHub bundle containing
`hierarchy.json` format 1, `<machine>.drakon` and `<machine>.model.json`
siblings. Insertions resolve through the actual model's `calls`, without
a hand-maintained tree or evaluating expressions. Click an insertion icon
or its disclosure button below the diagram to expand the child inside
the same editor; child insertions expand recursively. Multiple branches
can remain open, and collapsing removes their descendants. With no insertions, the insertion panel is hidden; collapsed disclosures occupy only their content height, giving spare space to the diagram. Changes to
child files refresh the view; Source code opens the selected native file in the JSON Text Editor, while DSL retains its read-only Source view.

The first profile supports local hierarchy v1 bundles in one directory
only: no symlinks, remote files or arbitrary paths; at most 64 machines,
4 MiB of read data, 16 levels and 32 expanded diagrams. Missing or cyclic
links display a message. If safe no-follow opening is unavailable on the
OS, disclosure is disabled. Concurrent `group.json` and composition
manifests are not yet expanded as a hierarchy. Hierarchy disclosure is unsupported on Windows (no `O_NOFOLLOW`). Single-diagram preview remains available.


**Try it:** download the complete [four-diagram DrakonHub bundle](https://github.com/InExSu/claude-skills/tree/dee2e1fd3cc3f010e88ee568b0fc6db345a6bda9/drakonhub/examples/hierarchy) (keep its sibling JSON contracts). Open `order.drakon` in DRAKON Preview, click the fulfillment insertion, then stock and payment. Child diagrams appear on distinct canvases in cards below the owning diagram, in one editor tab.

## Installation in VS Code

The extension uses standard VS Code APIs and requires no Windows-, Linux- or macOS-specific components.

1. Download the VSIX (if supplied in a ZIP, extract the archive).
2. In VS Code open Extensions → the “…” menu → **Install from VSIX…**, and select the `.vsix` file.
3. Open a `.drakon` or `.drakon.json` file. If it opens as text, right-click its tab → **Reopen Editor With… → DRAKON Preview**. **Text Editor** remains available in the same menu, and **Configure default editor** can change the default association.

No terminal is needed to install or view the diagrams. Internet access is not required after installation. The preview refreshes when an external editor or agent saves the file; an unsaved text buffer takes precedence over disk contents. A broken or deleted file produces an error, and preview resumes when the diagram is restored. The source file is never written by this extension.

## Scope

This is a **viewer**, not a diagram editor or a code generator. The extension does not rewrite diagrams or execute their text/code. Source styles, links, HTML markup and embedded images are not applied. A warning on a nonterminating branch is not proof that the algorithm is correct. Preview limits: 1000 icons, 2 million file characters and 8000 characters per label or hint. Legacy SQLite `.drn`, Mermaid and arbitrary JSON are unsupported. Full compatibility with all third-party formats using the same extension is not claimed.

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

Releases are published on GitHub without personal tokens. A request containing only the version remains GitHub-only. Update the version-specific VSIX link when releasing a new version.

### Optional publishing to VS Code Marketplace

Trusted Publishing is a separate, explicitly authorized release step. The policy must be active for the renamed repository (GitHub repository ID 1512238106, owner ID 36605404); verify it before publishing the new ID. Keep the old listing. In the `InExSu` publisher management page, create a policy following the [official VS Code instructions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#_publish-with-github-actions-and-trusted-publishing): Repository owner — `InExSu`; Repository — `VSCode-DRAKON-Railway-Petri-Model-Checker`; Workflow — `release.yml`; Environment — empty (the workflow does not use a GitHub Environment). Choose a descriptive policy name.

Only when the owner explicitly wants a new version published to Marketplace as well, add the single request file containing `{"version":"X.Y.Z","marketplace":true}`. Omit the flag or use `false` to retain GitHub-only behavior. The workflow checks main, the triggering owner, the manifest version, SHA and exact request structure. After both desktop checks and a successful GitHub Release, a separate job obtains a Marketplace OIDC credential valid for 15 minutes, checks the tag, published release, SHA-256 and contents of the downloaded VSIX and publishes that exact file with pinned vsce 4.1.1. No rebuild or PAT is used.

If the Marketplace step fails, **do not rerun all jobs or delete the tag or release**. After correcting the policy, the owner can select **Re-run failed jobs** in Actions for the same run. The job downloads the already-verified GitHub Release without creating another tag. If Marketplace reports an existing version, first verify the listing; there is no automatic overwrite. If the retry is unavailable or the original release was GitHub-only, the owner can separately authorize manual upload of the same verified VSIX in the publisher management page; no new GitHub Release is required.

## Development and packaging

From a clean checkout, with Node.js 24 (the packager requires ≥ 22):

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm test
npx --no-install playwright install chromium
npm run test:browser
npm run package
npm run test:package
npm run test:desktop
```

The verified `dist/vscode-drakon-railway-petri-model-checker-0.15.0.vsix` and its `.sha256` checksum are created locally. The packager, Playwright, official @vscode/test-electron and ZIP checker are pinned in `package-lock.json`. Packaging publishes nothing and requires no Marketplace token. Internet access is required to install dependencies and download the test Chromium and desktop VS Code. On headless Linux run `xvfb-run -a npm run test:desktop`; the test uses a disposable isolated profile, never the user’s settings or extensions. `npm run package` uses the installed dependencies and checks the package file list, runtime bytes, manifest, licenses and the widget's SHA-256. To verify an existing build separately: `npm run verify:vsix`. The dependencies and package contents are reproducible; byte-identical ZIP archives (timestamps and compression) are not promised.

[CI](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/actions/workflows/ci.yml) runs Node tests, Chromium tests, actual desktop VS Code checks and packaging on a clean checkout. A successful run stores the VSIX and its SHA-256 as a temporary artifact (7 days) which can be downloaded from that run. The badge reports the real workflow result; status may be unavailable until the first run on main. CI does not publish to Marketplace or create a GitHub Release.

DrakonWidget is vendored locally under its original Unlicense; see [NOTICE](media/vendor/NOTICE.md). The extension code uses MIT (see LICENSE). README badges are GitHub/badge links; the diagram viewer makes no network requests.

### Verification of version 0.13.0

[Feature PR #37 CI](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/actions/runs/52306573457) confirms 205 Node tests, 55 Chromium scenarios, 7 VSIX checks and actual VS Code Desktop stable and 1.85.0 on Linux: zero crossings/overlap for the neutral convergent flow, direct house ports, wheel contact geometry, exact source IDs, call navigation and both-theme PNG. This is feature PR evidence, not proof of the published package; see exact 0.13.0 release CI separately. macOS/Windows desktop remain separately unverified.

### Verification of version 0.12.0

[Feature PR #33 CI](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/actions/runs/52292263932) confirms 200 Node tests, 52 Chromium scenarios, 7 VSIX checks and actual VS Code Desktop stable and 1.85.0 on Linux: layout, wheel zoom, authored labels and junctions, and revision-aware Petri capability. See the exact 0.12.0 build CI separately; the feature PR is not proof of the published package. macOS/Windows desktop remain separately unverified.

### Verification of version 0.11.0

[Feature PR #29 CI](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/actions/runs/52272547614) confirms 198 Node tests, 51 Chromium scenarios, 7 VSIX checks and actual VS Code Desktop stable and 1.85.0 on Linux: suffixes, native JSON editing, full PNG/SVG, counterexample, shared rendering and zoom/pan. See the exact CI of the 0.11.0 build separately; the feature PR is not evidence of the published package. macOS/Windows desktop remain separately unverified.

### Verification of version 0.10.0

Railway Programming is included in Node tests, Chromium and the actual desktop VS Code scenario: event selection, blocked event, three permitted moves, exact replay, model check, unchanged source and state reset after external edits. See the actual CI results for the exact build/release SHA; historical checks below do not establish the new version. Windows/macOS desktop have not been checked separately.

### Verification of version 0.9.1

[PR #22 CI](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/actions/runs/52146426451) confirms 174 Node tests, 47 Chromium scenarios, VSIX verification and both real VS Code Desktop versions (stable and 1.85.0 on Linux). Selective chevrons, unchanged natural Snake routing, light/dark themes, and preserved marks in PNG after optimization were checked. Windows/macOS desktop for 0.9.1 was not tested separately.

### Verification of version 0.9.0

[Conversion and examples CI](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/actions/runs/52140453057) confirmed 161 Node tests, 47 Chromium scenarios, 6 package checks and actual VS Code stable/1.85.0 on Linux before the ID migration. Migration uses the same CI, verifying the new Marketplace identity, unique viewType IDs and filename. See the CI badge for the current build status. macOS/Windows desktop remain separately unverified.

### Verification of version 0.8.0

[PR #18 CI](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/actions/runs/52125130941) confirms 156 Node tests, 46 Chromium scenarios, 6 package checks and actual VS Code stable/1.85.0 on Linux. Covers typed tokens, atomic transitions, automatic play with decorative rendering suspended, reset on source revision, and unchanged source. The order example has 25 reachable markings; this does not verify arbitrary nets. Windows/macOS desktop are not separately verified.

### Verification of version 0.7.0

[PR #17 CI](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/actions/runs/52122985761) confirms 150 Node tests, 45 Chromium scenarios, 6 package checks and actual VS Code stable/1.85.0 on Linux. Covers finite model exploration, counterexample replay, exact tracks through optimization/Snake, and clearing the trace on model updates. Windows/macOS desktop are not separately verified; termination and arbitrary code correctness are not proved.

### Verification of version 0.6.0

[PR #16 CI](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/actions/runs/52120283341) confirms 141 Node tests, 44 Chromium scenarios, 6 package checks and both actual VS Code desktop versions (stable and 1.85.0 on Linux). Covers selected-machine analysis, revision changes, manual Snake width, resize, optimization and PNG. Sources remain unchanged; Windows/macOS desktop not separately tested. Analysis is not proof of program correctness.

### Verification of version 0.5.0

[PR #13 CI](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/actions/runs/52103817215) confirms 126 Node tests, 41 Chromium scenarios and 6 packaging checks, including saving a full diagram and railway PNG, canceling the dialog, and preserving the source file in actual VS Code stable and 1.85.0 on Linux. Windows and macOS desktop were not separately tested.

### Verification of version 0.4.0

Locally: 121 Node tests, 38 actual Chromium scenarios and 6 VSIX package checks. Native/DSL parity, exact guards, 2 → 0 crossings, Snake, restoring original layout, selected child and exact source after atomic refresh, preserved zoom, repeated insertion IDs, invalid references and zero network/writes are checked. CI runs these checks and actual VS Code stable + 1.85.0; see the exact commit's CI result. Desktop Windows/macOS have not been separately tested.

### Historical verification of version 0.3.0

Four unchanged RU/EN diagrams from [drakon-flowcharts](https://github.com/240974a/drakon-flowcharts/tree/89bfda05a150af94e317b75a7e44e8f04b83b519/samples) are included as test data (MIT, see `tests/fixtures/upstream/NOTICE.md`). Compatibility improved from 0/4 to 4/4, while malformed references, unmatched loops, orphan branches and pause bypasses are still rejected.

Seven native test diagrams are pinned to `claude-skills` commit 0d97da0d754fa21be79702fad89ea134d70bc7f5. Tests include an order-processing algorithm with nested loops, a silhouette, parallel branches, and the new Dispatch diagram with nested parallel checks and a retry. They also check compatible JSON with `name` instead of `header`, recovery after invalid input, external file replacement (through the host adapter), and an unsaved text buffer.

- 103/103 Node tests: format, host adapter, compatibility, release-request protection and offline Marketplace checks.
- 6/6 packaging tests: the clean VSIX is accepted; unexpected files, a missing license, changed runtime, a misleading manifest version and a changed icon are rejected.
- 31/31 browser scenarios: actual DrakonWidget and Webview HTML/CSP, with only the VS Code host simulated. Zero external requests, zero page errors.
- Actual desktop VS Code on Linux: both file associations, the real canvas, DRAKON ↔ native JSON Editor, an external atomic file replacement, dirty-buffer priority, revert, and no writes by the viewer. CI and the release workflow test stable and the minimum version 1.85.0. In [CI 51961361215](https://github.com/InExSu/VSCode-DRAKON-Railway-Petri-Model-Checker/actions/runs/51961361215), all six desktop scenarios (including the native insertion click, three expanded child canvases, external child refresh and collapse without writes) passed in both 1.151.1 and 1.85.0 on Linux x64. Use `VSCODE_VERSION` to select a local test version (stable by default).
- On 26 December 2026 the owner confirmed version 0.1.0 in VS Code/macOS. Desktop Windows and macOS have not been tested separately for 0.3.0; the new hierarchy is verified on Linux.

For an alternative Chromium installation, set `PLAYWRIGHT_MODULE` (path to Playwright when not installed in the current Node environment) and `CHROME_BIN` (external Chromium). The browser test intercepts every request and returns just four local resources; all other requests are blocked and treated as errors.
