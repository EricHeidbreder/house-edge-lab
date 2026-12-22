# House Edge Lab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Build a static, GitHub Pages-ready coin-flip house-edge simulator with manual and auto play, animated SVG results, and detailed CSV export.

**Architecture:** Pure ES modules for simulation and CSV serialization (usable in Node and the browser), plus thin DOM modules for the chart, lead bar, and page controller. No build step, no dependencies, no backend.

**Tech Stack:** Vanilla HTML/CSS/JavaScript ES modules, inline SVG, Node built-in test runner.

**Spec:** Approved design in the 2026-12-22 conversation (no separate spec file).

## Global Constraints

- Flips: integer 1–1000, default 100; locked at first flip.
- House edge: 0–50% in 0.5-point steps, default 5%; locked at first flip.
- Stakes: whole dollars, $1–$1000, default $10. Starting bet locks at first flip; current bet editable between manual flips or while paused.
- Fair independent 50/50 coin. Win returns `bet × 2 × (1 − edge/100)` total.
- Auto strategies: All Heads, All Tails, Random, Same as Previous, Opposite of Previous. Auto plays remaining flips at a watchable pace, with Pause/Resume and Auto-finish; Pause is required to change the bet.
- CSV: one row per resolved flip, 16 columns, plain numeric formatting, UTF-8 BOM.
- Visual direction from the approved mockup: warm off-white, deep green ink, house red, player teal, gold coin accent, serif headings. Avoid boxy outlined cards everywhere and explanatory copy piles. Use proximity, alignment, grouping, color-as-signal, and a fast path into the simulation.
- Hosted on GitHub Pages with no build step or external assets.

## Review Focus

- Invalid or out-of-range control values must not start a run or corrupt totals.
- Exact ties (profit 0) must display as all square/Tie, not as a player or house lead.
- Stake changes while paused must apply only to subsequent flips and keep cumulative totals consistent.
- Auto-finish at any point must produce the same complete, internally consistent rows as stepped playback would.
- The 1000-flip maximum and very large stakes must keep the chart, lead bar, and totals readable and responsive.

---

### Task 1: Simulator core

**Files:** Create `src/simulator.js`, `tests/simulator.test.mjs`.

**Interfaces:** Produces `LIMITS`, `STRATEGIES`, `validateConfig`, `createRun`, `applyStake`, `resolveFlip`, `nextAutoPick`, `summarize`; run objects hold `config`, `rows`, `stake`, `previousPick`, `complete`.

- [x] Write failing tests for payout math at 0%, 5%, 50%, $1/$1000 stakes, pick strategies, defaults, stake changes, totals mirror, ties, validation, and the 1000-flip cap.
- [x] Run `node --test tests/simulator.test.mjs`; confirm failure is missing module.
- [x] Implement the pure simulator with injectable RNG.
- [x] Run the tests again; all pass.

### Task 2: CSV and reproducible sample

**Files:** Create `src/csv.js`, `scripts/generate-sample-csv.mjs`, `samples/demo-run.csv`, `tests/csv.test.mjs`, `package.json`.

**Interfaces:** Consumes simulator exports. Produces `CSV_COLUMNS`, `csvForRun(run)`; generator accepts CLI flags for flips, edge, bet, strategy, manual flips, and seed.

- [x] Write failing tests for exact header, numeric formatting, row count, running-total consistency, escaping, and Auto-finish output matching stepped output.
- [x] Run tests; confirm failure is missing module.
- [x] Implement serializer and generator; generate `samples/demo-run.csv` (100 flips, 5% edge, $10 start, manual flips, auto strategy, one stake change).
- [x] Run `npm test`; all pass.

### Task 3: Page shell and interaction controller

**Files:** Create `index.html`, `styles.css`, `src/app.js`, `src/rng.js`, `tests/helpers.test.mjs`.

**Interfaces:** Consumes simulator and CSV exports. Produces the complete static control surface and run-state machine (ready, manual, auto-playing, paused, complete).

- [x] Write failing tests for range/nice-step helpers and strategy default picks.
- [x] Implement helpers and tests pass.
- [x] Build the semantic HTML, design system, responsive layout, control wiring, pause/resume, auto-finish, New run, and CSV download.
- [x] Verify no console errors in headless Chrome.

### Task 4: Animated SVG chart and lead bar

**Files:** Create `src/chart.js`, `src/leadbar.js`; integrate in `src/app.js`.

- [x] Implement symmetric nice-range scaling shared by chart and lead bar.
- [x] Animate new chart points on manual/auto steps; render final state cleanly on Auto-finish.
- [x] Share range between chart and bar; animate marker/fill; handle ties and range expansion.

### Task 5: Polish, accessibility, docs, verification

**Files:** Create `README.md`, `.gitignore`; refine all UI files.

- [x] Keyboard/focus states, labels, reduced motion, mobile layout, compact copy that gets users flipping immediately.
- [x] Headless visual checks at desktop and mobile widths; interaction smoke test; verify CSV download content.
- [x] Full test suite green; final self-review; commit.
