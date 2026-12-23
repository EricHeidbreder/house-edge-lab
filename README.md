# House Edge Lab

A small, static coin-flip simulator for seeing how a house edge adds up. One player bets against the house on a fair 50/50 coin; the odds never change, but the payout is shaded by the house edge, and the numbers tell the story over a hundred flips.

No build step, no backend, no third-party libraries or assets. Open the page and flip.

## Run it

**Quickest look:** open [`samples/demo-run.csv`](samples/demo-run.csv) in a spreadsheet to see the kind of data a run produces (100 flips on Single-Zero Roulette, $10 starting bet, 8 manual flips then Random). It is also the teaching case for the games-won bar: the player wins 51 of the 100 flips yet still finishes −$7.54 because wins pay $19.46 while losses cost $10.00.

**Use the app:** ES modules need `http://`, so serve the folder with any static server. A tiny zero-dependency one is included:

```bash
npm run preview
# → http://localhost:4173
```

Any equivalent works (`python -m http.server`, `npx serve`, GitHub Pages, …). Opening `index.html` straight from disk will not load the modules in most browsers.

## How to play

1. On load a **Run setup** dialog introduces the experiment and asks for **Flips** (1–1,000), **House edge** (pick a casino bet from the dropdown; the dialog notes these are real casino bet edges, though their payouts are not 1-to-1 like a coin flip), and **Starting bet** (whole dollars, $1–$1,000). The defaults are 100 flips, Single-Zero Roulette (2.70%), and $10. Press **Enter sim** to close the dialog and start; **Cancel** or closing without confirming restores the last applied values.
2. After setup, the fields leave the page. Before the first flip, a compact preview sits in the **Right now** header (for example `100 flips · 2.70% Single-Zero · $10 bet`); it disappears once the run starts. The **gear** button in the top bar reopens the same dialog at any time — edit and **Enter sim** while ready, or use **Start over** to clear the run and unlock the fields. While a run is in progress or finished, the dialog shows the locked settings and only offers **Start over** and **Close**.
3. Pick **Heads** or **Tails** and press **Flip**. Your pick stays selected for the next flip.
4. Or press **Auto-flip** to open its strategy menu and pick one — auto-flipping starts right away with that strategy:
   - **All Heads**, **All Tails**, **Random**
   - **Same as Previous**, **Opposite of Previous** — these look at the previous pick, including earlier manual picks. With no previous pick, Same starts on Heads and Opposite starts on Tails.

   The menu remembers the last strategy you used (shown with a check), so starting another auto run is just **Auto-flip → that strategy**. Esc, Tab, or tapping elsewhere closes the menu without starting; arrow keys, Home/End, and Enter work inside it.
5. While auto-flipping the bottom dock swaps the manual controls for a live panel with the strategy label, flip count, **Pause** / **Resume**, **Auto-finish** (resolve everything left immediately), and a progress bar. Auto also stops by itself when the run ends.
6. When the last flip resolves, a **run summary** opens on its own. It explains how the house edge works and shows three numbers from your results — **You won / You lost** (your net profit), **Without a house edge, you would have won / lost** (the no-edge net profit), and **The difference is the house edge** — plus the expected-vs-actual comparison box. **Start Over** and **Close** sit in the summary header, well away from where Flip was tapped; **Start Over** clears the run and opens setup unlocked, while **Close** leaves the finished run to inspect. The summary also carries the PayPal donation button.
7. A finished run stays locked. The dock shows a single **New run** button (clears the history and opens setup for fresh settings), and a **Summary** button in the top bar reopens the wrap-up if it was closed.

The flips, house edge, and starting bet lock once the run begins (manual or auto), and **Start over** is the way back to change them. Every flip in a run stakes the same starting bet, so mid-run comparisons stay apples to apples.

### House edge presets

The dropdown lists real casino bets grouped by game, with the published house edge for each (Wizard of Odds, per bet made). There is no custom edge in the UI — the generator script can still take any edge in hundredth steps. The closed field shows the edge percentage and a short bet name; the open list shows the full name and edge.

| Group | Bet | House edge |
| --- | --- | --- |
| Roulette | Single-Zero Roulette (default) | 2.70% |
| Roulette | Double-Zero Roulette | 5.26% |
| Blackjack | Blackjack (Basic Strategy — dealer stands on soft 17, double after split) | 0.43% |
| Baccarat | Baccarat Player | 1.24% |
| Baccarat | Baccarat Banker | 1.06% |
| Craps | Craps Pass Line | 1.41% |
| Craps | Craps Don't Pass | 1.36% |
| Craps | Craps Pass Line + 10x Odds | 0.18% |
| Craps | Craps Don't Pass + 10x Odds | 0.12% |
| Craps | Craps Any Seven | 16.67% |

## What you are looking at

- **Right now** — two single-line comparison rows above the gauges: **With house edge** (`You +$9.46` / `House +$5.73` / `Even`) and **Without house edge** (`You +$20.00` / `House +$5.73` / `Even`), colored teal when the player is up, red when the house is up; the value type shrinks on narrow screens so even large totals stay on one line. Directly below are three tug-of-war gauges:
  1. **Profit With Edge** — the real dollar bar. It is symmetric around zero ($0 in the middle) and uses the same dollar range as the chart, so the two always agree. The range starts at five times the starting bet (at least $10), rounds up to a friendly number (…, 50, 100, 200, 250, 500, …), and expands only when the lead outgrows it.
  2. **Profit Without Edge** — a hypothetical dollar bar centered on $0 showing what you *would have* netted if a win paid the full 2× stake instead of being shaded by the house edge (net wins × starting bet; the demo run would be +$20 instead of −$7.54).
  3. **Total Wins** — counts resolved flips won by the house (red, left) and by you (teal, right); the knob sits at even wins and shows the signed net win margin inside the ball. That is how a player can win more flips than the house and still lose money on net — the checked-in demo run wins 51 of 100 flips but finishes down $7.54.

  Every gauge knob is highlighted with the color of the side it sits on: teal on the right when you're ahead, red on the left when the house is ahead, neutral ink at dead center.
- **Run summary** — auto-opens at the end of a run (manual, auto, or Auto-finish). It explains that a fair win pays 2× the stake while the house edge shades each winning return (and losses still cost the full stake), then shows **You won / You lost** with your net profit, **Without a house edge, you would have won / lost** with the no-edge net profit, and **The difference is the house edge**, followed by the expected-vs-actual edge cost box. Start Over and Close sit in the header at the top of the sheet.
- **Net profit** — player (teal) and house (red) cumulative profit against flip number, with a label on each endpoint. The two lines mirror each other because every dollar one side wins the other loses. On narrow screens the chart sits below the bars at a compact height with fewer y-axis labels; **Larger chart** in its header opens it up (and resets on New run). On desktop the chart height adapts to the viewport so the bars, chart, and KPIs fit above the bottom dock.
- **Additional Metrics** — the two KPIs, **Total staked** and **Expected house profit** (what the house would clear if every flip landed exactly on expectation), sit below the chart. On narrow screens they are tucked behind a closed **Additional Metrics** disclosure so the bars and the short chart still fit on one screen without scrolling; on desktop the KPIs are always visible at the bottom. Actual profit stays visible in the headline and on the dollar bar's labels.
- **Download CSV** — available after the first flip, mid-run included. One row per resolved flip; Auto-finish writes each remaining flip individually.

All play controls live in a fixed bottom action dock: the ticker sits just above the manual row (**Heads/Tails**, **Flip**, **Auto-flip**), and when auto-flip runs or pauses the manual row is replaced by the live auto panel. On narrow screens the dock spans the width of the screen with safe-area padding so thumbs stay off the chart and bars. The gear button in the top bar opens run settings or starts over.

Keyboard: every control is a normal focusable button, input, or select; the skip link jumps straight to the results. The setup dialog and run summary each open with focus on their heading so a phone keyboard does not pop up and a stray Enter never triggers Start Over; dismissing setup without confirming restores the last applied values. The Auto-flip menu behaves like a menu of radio options, returns focus to its button on Esc, and hands focus to **Pause** once a run starts. **New run** clears the run and returns focus to the setup dialog; closing the summary returns focus to the top-bar Summary button.

## The math

Everything is settled in whole cents.

| Outcome | Player profit | House profit |
| --- | --- | --- |
| Win | `bet × (1 − 2 × edge/100)` | `−bet × (1 − 2 × edge/100)` |
| Loss | `−bet` | `+bet` |

A win returns `bet × 2 × (1 − edge/100)` in total, stake included. So with a 5% edge and a $10 bet, a win pays back $19 (+$9) and a loss costs $10. With the default Single-Zero Roulette edge (2.70%) and a $10 bet, a win returns $19.46 (+$9.46) and a loss costs $10.00. Expected house profit per flip is `bet × edge/100` (27¢ here), which is why the gap between *expected* and *actual* is the variance you are watching. Payouts are rounded to the nearest cent per flip.

**Why the edge comes off the 2× return, not just the 1× winnings.** Published house edges are the casino's expected profit per dollar *wagered*. On an even-money coin flip, you win only half the time, so shading just the $10 profit by 2.70% would leave a win at $9.73 and an expected loss of only 13.5¢ per $10 bet — an effective edge of 1.35%, half the listed number. To make the expected loss equal 2.70% of the $10 wager (27¢), the winning flip must lose 54¢: 2.70% of the $20 total return ($19.46 back, +$9.46 profit). That is why each win's profit is shaded by `2 × edge`, while the expected house profit is still `bet × edge/100`.

The starting bet is fixed for the whole run, so every row has the same `bet` and `total_staked` is simply `flips × startingBet`. The coin is a fair 50/50 draw from `crypto.getRandomValues` (with `Math.random` as a fallback) and the pick or strategy never touches it.

## CSV format

`samples/demo-run.csv` and every download share this 17-column layout: UTF-8 with BOM, CRLF line endings, a header row, then one row per resolved flip in order. Text fields are plain words (no currency symbols, commas, or percent signs); money has two decimals and `house_edge_pct` always has two.

| Column | Meaning |
| --- | --- |
| `flip` | Flip number within the run, starting at 1 |
| `mode` | `Manual` or `Auto` |
| `auto_strategy` | `All Heads`, `All Tails`, `Random`, `Same as Previous`, `Opposite of Previous`; blank for manual flips |
| `player_pick` | `Heads` or `Tails` |
| `coin_result` | `Heads` or `Tails` |
| `outcome` | `Win` or `Loss` |
| `house_edge_pct` | Locked house edge in percent, e.g. `2.70` or `16.67` |
| `house_edge_bet` | Name of the selected casino bet, e.g. `Single-Zero Roulette`; blank if a custom edge was generated without a name |
| `bet` | Stake on this flip (the locked starting bet) |
| `amount_returned` | Total returned on a win (stake included); `0.00` on a loss |
| `player_profit_delta` | `amount_returned − bet` |
| `house_profit_delta` | Always the opposite of the player's delta |
| `total_staked` | Running sum of `bet` |
| `expected_house_profit` | Running sum of `bet × edge / 100` |
| `player_net_profit` | Running player profit |
| `house_net_profit` | Running house profit (the mirror of `player_net_profit`) |
| `leader` | `Player`, `House`, or `Tie` when net profit is exactly zero |

The filename includes the run settings, e.g. `house-edge-lab-100-flips-2.70-pct-edge.csv`.

### Regenerate or vary the sample

```bash
npm run sample
```

With no flags this rewrites `samples/demo-run.csv` with seed 16: 100 flips on the default Single-Zero Roulette preset (2.70%), $10 starting bet (locked for the run), 8 manual flips alternating Heads/Tails, then Random. The player wins 51 of the 100 flips but finishes at −$7.54 against a house profit of +$7.54 (expected house profit $27.00 on $1,000 staked).

```text
node scripts/generate-sample-csv.mjs [options]
  --flips <n>        Total flips, 1-1000 (default: 100)
  --preset <id>      Casino bet whose house edge to use (default: roulette-single-zero):
                       roulette-single-zero — Single-Zero Roulette (2.70%)
                       roulette-double-zero — Double-Zero Roulette (5.26%)
                       blackjack — Blackjack (Basic Strategy) (0.43%)
                       baccarat-player — Baccarat Player (1.24%)
                       baccarat-banker — Baccarat Banker (1.06%)
                       craps-pass-line — Craps Pass Line (1.41%)
                       craps-dont-pass — Craps Don't Pass (1.36%)
                       craps-pass-line-10x — Craps Pass Line + 10x Odds (0.18%)
                       craps-dont-pass-10x — Craps Don't Pass + 10x Odds (0.12%)
                       craps-any-seven — Craps Any Seven (16.67%)
  --edge <pct>       Custom house edge instead of a preset, 0-50 in 0.01 steps
  --bet <dollars>    Starting bet, whole dollars $1-$1000 (default: 10)
  --strategy <id>    all-heads | all-tails | random | same-as-previous | opposite-of-previous
                     (default: random)
  --manual <n>       Number of manual flips at the start (default: 8)
  --seed <n>         Seed for the sample RNG (default: 16)
  --out <path>       Output file (default: samples/demo-run.csv)
  --help             Show help
```

`--preset` and `--edge` are mutually exclusive. `--edge` is for experiments outside the dropdown; the CSV then leaves `house_edge_bet` blank. `--change` was removed along with mid-run stake edits — the starting bet is fixed for the run.

## Project layout

```text
index.html                      Page shell and controls
styles.css                      Design system and responsive layout
.nojekyll                       Tells GitHub Pages to serve files untouched
src/
  simulator.js                  Pure run logic: validation, payouts, strategies, totals
  csv.js                        CSV serializer (shared by the page and the Node generator)
  scale.js                      Nice-number ranges shared by the chart and lead bar
  summary.js                    Standing labels, tones, and house-edge summary math
  format.js                     Money formatting
  rng.js                        Random source for the page
  chart.js                      Animated inline-SVG line chart
  leadbar.js                    Headline, dollar bar, games-won bar, and fair win rate bar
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

Uses Node's built-in test runner (Node 20+; no install step). Coverage includes payout math at every house-edge preset (including cent rounding at 2.70%, 0.43%, and 16.67%), the locked starting bet, the preset list and default, edge validation in hundredth steps (0–50%), stake boundaries, all auto strategies and their default picks, previous-pick carry-over, mirroring totals, exact ties, the games-won fraction, net wins, fair net profit, the summary standing/tone helpers and house-edge math (including per-win rounding, all-loss runs, and zero edge), signed number formatting, the 1,000-flip cap, CSV column order and formatting, BOM/CRLF output, RFC 4180 escaping, mid-run CSV export, equality of stepped and Auto-finished runs for the same random stream, and the checked-in sample (including its 51-wins-but-down-$7.54 finish).

## Deploy to GitHub Pages

The repo is ready to publish as-is:

1. Push the repository to GitHub (the default branch is `main`).
2. In **Settings → Pages**, choose **Deploy from a branch**, pick `main` and the `/ (root)` folder, then save — or from the command line: `gh api -X POST repos/<owner>/<repo>/pages -f "source[branch]=main" -f "source[path]=/"`.
3. Open `https://<user>.github.io/<repo>/`.

All asset paths are relative (`./styles.css`, `./src/app.js`), so the page works from a project subpath. There is no build step and no server-side code; `.nojekyll` turns off Jekyll processing so the files are served exactly as committed, and `.superpowers/` notes and tests are ignored by the page. To route it to a custom domain later, add the domain under **Settings → Pages → Custom domain** (this writes a `CNAME` file), then point a `CNAME` DNS record for the subdomain — or the apex `A`/`AAAA` records — at GitHub Pages and enable **Enforce HTTPS** once the certificate is issued. Links inside the app are all relative, so no code changes are needed for the domain move.

## Notes

- Built for current evergreen browsers (ES modules, `ResizeObserver`, CSS `:has()`).
- Buttons and links use `touch-action: manipulation`, so rapid taps on Flip or other controls never trigger mobile double-tap zoom while pinch zoom still works.
- Reduced-motion preferences disable line-reveal animation and transition effects.
- Nothing leaves the page until the run summary opens: the PayPal hosted-button SDK loads lazily on first summary view so the donation button works; there are no analytics, storage, or other network calls.
