# House Edge Lab

A small, static coin-flip simulator for seeing how a house edge adds up. One player bets against the house on a fair 50/50 coin; the odds never change, but the payout is shaded by the house edge, and the numbers tell the story over a hundred flips.

No build step, no backend, no third-party libraries or assets. Open the page and flip.

## Run it

**Quickest look:** open [`samples/demo-run.csv`](samples/demo-run.csv) in a spreadsheet to see the kind of data a run produces (100 flips, 5% edge, $10 starting bet, manual flips then Random, one stake change at flip 41).

**Use the app:** ES modules need `http://`, so serve the folder with any static server. A tiny zero-dependency one is included:

```bash
npm run preview
# → http://localhost:4173
```

Any equivalent works (`python -m http.server`, `npx serve`, GitHub Pages, …). Opening `index.html` straight from disk will not load the modules in most browsers.

## How to play

1. Set **Flips** (1–1,000), **House edge** (0–50% in 0.5-point steps), and **Starting bet** (whole dollars, $1–$1,000). The defaults are 100, 5%, and $10.
2. Pick **Heads** or **Tails** and press **Flip**. Your pick stays selected for the next flip.
3. Or choose an **Auto-flip** strategy and press **Auto-flip**:
   - **All Heads**, **All Tails**, **Random**
   - **Same as Previous**, **Opposite of Previous** — these look at the previous pick, including earlier manual picks. With no previous pick, Same starts on Heads and Opposite starts on Tails.
4. While auto-flipping you can **Pause**, change the bet, then **Resume** (the new stake applies to later flips). **Auto-finish** resolves everything left immediately. Auto also stops by itself when the run ends.
5. A finished run locks. **New run** clears the history, keeps the flip count, edge, and starting bet, resets the current bet to the starting bet, and unlocks the fields.

Flips and the edge lock on the first flip (manual or auto). The bet stays editable between manual flips and while auto is paused — it shows as **Starting bet** until the run begins, then as **Bet per flip**.

## What you are looking at

- **Right now** — who leads, by how much, plus the tug-of-war bar. The bar is symmetric around zero ($0 in the middle) and uses the same dollar range as the chart, so the two always agree. The range starts at five times the starting bet (at least $10), rounds up to a friendly number (…, 50, 100, 200, 250, 500, …), and expands only when the lead outgrows it.
- **Run totals** — total staked, expected house profit, actual house profit, and how many flips the player was ahead. Exact zero-profit flips are ties and count for neither side.
- **Net profit** — player (teal) and house (red) cumulative profit against flip number, with a label on each endpoint. The two lines mirror each other because every dollar one side wins the other loses. On narrow screens the chart sits below the totals at a compact height with fewer y-axis labels; **Larger chart** in its header opens it up (and resets on New run).
- **Download CSV** — available after the first flip, mid-run included. One row per resolved flip; Auto-finish writes each remaining flip individually.

On tablets and phones the layout collapses to one column: Heads/Tails and Flip share a single row, the totals sit directly under the lead bar as a compact 2×2 grid, and the short chart follows — so the flip controls and the running totals stay on screen together. On the smallest phones **Start over** becomes an icon-only button (still labelled for screen readers).

Keyboard: every control is a normal focusable button, input, or select; the skip link jumps straight to the results.

## The math

Everything is settled in whole cents.

| Outcome | Player profit | House profit |
| --- | --- | --- |
| Win | `bet × (1 − 2 × edge/100)` | `−bet × (1 − 2 × edge/100)` |
| Loss | `−bet` | `+bet` |

A win returns `bet × 2 × (1 − edge/100)` in total, stake included. So with a 5% edge and a $10 bet, a win pays back $19 (+$9) and a loss costs $10. Expected house profit per flip is `bet × edge/100` ($0.50 here), which is why the gap between *expected* and *actual* in the totals strip is the variance you are watching.

Changing the bet mid-run changes the stake and the expected profit for later flips only; the starting bet stays the floor for the chart range and the value restored by New run. The coin is a fair 50/50 draw from `crypto.getRandomValues` (with `Math.random` as a fallback) and the pick or strategy never touches it.

## CSV format

`samples/demo-run.csv` and every download share this layout: UTF-8 with BOM, CRLF line endings, a header row, then one row per resolved flip in order. Text fields are plain words (no currency symbols, commas, or percent signs); money has two decimals and `house_edge_pct` one.

| Column | Meaning |
| --- | --- |
| `flip` | Flip number within the run, starting at 1 |
| `mode` | `Manual` or `Auto` |
| `auto_strategy` | `All Heads`, `All Tails`, `Random`, `Same as Previous`, `Opposite of Previous`; blank for manual flips |
| `player_pick` | `Heads` or `Tails` |
| `coin_result` | `Heads` or `Tails` |
| `outcome` | `Win` or `Loss` |
| `house_edge_pct` | Locked edge, e.g. `5.0` |
| `bet` | Stake on this flip |
| `amount_returned` | Total returned on a win (stake included); `0.00` on a loss |
| `player_profit_delta` | `amount_returned − bet` |
| `house_profit_delta` | Always the opposite of the player's delta |
| `total_staked` | Running sum of `bet` |
| `expected_house_profit` | Running sum of `bet × edge / 100` |
| `player_net_profit` | Running player profit |
| `house_net_profit` | Running house profit (the mirror of `player_net_profit`) |
| `leader` | `Player`, `House`, or `Tie` when net profit is exactly zero |

The filename includes the run settings, e.g. `house-edge-lab-100-flips-5-pct-edge.csv`.

### Regenerate or vary the sample

```bash
npm run sample
```

With no flags this rewrites `samples/demo-run.csv` with seed 1: 100 flips, 5% edge, $10 starting bet, 8 manual flips alternating Heads/Tails, then Random, with the stake raised to $20 after flip 40 (so from flip 41). That run peaks at +$100 for the player and finishes at −$156.

```text
node scripts/generate-sample-csv.mjs [options]
  --flips <n>        Total flips, 1-1000 (default: 100)
  --edge <pct>       House edge in 0.5 steps, 0-50 (default: 5)
  --bet <dollars>    Starting bet, whole dollars $1-$1000 (default: 10)
  --strategy <id>    all-heads | all-tails | random | same-as-previous | opposite-of-previous
                     (default: random)
  --manual <n>       Number of manual flips at the start (default: 8)
  --seed <n>         Seed for the sample RNG (default: 1)
  --change <n:bet>   After flip n, change the stake to <bet> (default: 40:20)
                     Pass an empty string to disable.
  --out <path>       Output file (default: samples/demo-run.csv)
  --help             Show help
```

## Project layout

```text
index.html                      Page shell and controls
styles.css                      Design system and responsive layout
src/
  simulator.js                  Pure run logic: validation, payouts, strategies, totals
  csv.js                        CSV serializer (shared by the page and the Node generator)
  scale.js                      Nice-number ranges shared by the chart and lead bar
  format.js                     Money formatting
  rng.js                        Random source for the page
  chart.js                      Animated inline-SVG line chart
  leadbar.js                    Headline and tug-of-war bar
  app.js                        State machine and DOM wiring
scripts/
  generate-sample-csv.mjs       Reproducible sample generator
  serve.mjs                     Static preview server
samples/demo-run.csv            Ready-to-open example export
tests/                          Node test runner suites
```

The simulator, CSV, scale, and format modules are plain ES modules with no DOM access, so the same code runs in the browser and in Node.

## Tests

```bash
npm test
```

Uses Node's built-in test runner (Node 20+; no install step). Coverage includes payout math at the 0%, 5%, 50% and 0.5% edges, stake boundaries, all auto strategies and their default picks, previous-pick carry-over, mirroring totals, exact ties, config validation, the 1,000-flip cap, CSV column order and formatting, BOM/CRLF output, RFC 4180 escaping, mid-run CSV export, equality of stepped and Auto-finished runs for the same random stream, and the checked-in sample.

## Deploy to GitHub Pages

1. Push this repository to GitHub.
2. In **Settings → Pages**, choose **Deploy from a branch**, pick your default branch and the `/ (root)` folder, then save.
3. Open `https://<user>.github.io/<repo>/`.

All asset paths are relative, there is no build step, and the `.superpowers/` notes folder and tests are ignored by the page. To use a custom domain, add it under Pages settings as usual.

## Notes

- Built for current evergreen browsers (ES modules, `ResizeObserver`, CSS `:has()`).
- Reduced-motion preferences disable line-reveal animation and transition effects.
- Nothing leaves the page: no analytics, storage, or network calls.
