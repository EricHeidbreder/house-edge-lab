import test from "node:test";
import assert from "node:assert/strict";
import {
  LIMITS,
  STRATEGIES,
  HOUSE_EDGES,
  DEFAULT_HOUSE_EDGE_ID,
  validateConfig,
  createRun,
  nextAutoPick,
  resolveFlip,
  summarize,
} from "../src/simulator.js";

function rngFrom(values) {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

const HEADS = 0.25;
const TAILS = 0.75;

test("defaults and limits match the approved design", () => {
  assert.equal(LIMITS.minFlips, 1);
  assert.equal(LIMITS.maxFlips, 1000);
  assert.equal(LIMITS.defaultFlips, 100);
  assert.equal(LIMITS.minEdge, 0);
  assert.equal(LIMITS.maxEdge, 50);
  assert.equal(LIMITS.edgeStep, 0.01);
  assert.equal(LIMITS.defaultEdge, 2.7);
  assert.equal(LIMITS.minStake, 1);
  assert.equal(LIMITS.maxStake, 1000);
  assert.equal(LIMITS.defaultStake, 10);
  assert.deepEqual(
    STRATEGIES.map((s) => s.id),
    ["all-heads", "all-tails", "random", "same-as-previous", "opposite-of-previous"],
  );
});

test("house edge presets are the approved casino bets at their published edges", () => {
  assert.deepEqual(
    HOUSE_EDGES.map((preset) => [preset.id, preset.name, preset.edgePct]),
    [
      ["roulette-single-zero", "Single-Zero Roulette", 2.7],
      ["roulette-double-zero", "Double-Zero Roulette", 5.26],
      ["blackjack", "Blackjack (Basic Strategy)", 0.43],
      ["baccarat-player", "Baccarat Player", 1.24],
      ["baccarat-banker", "Baccarat Banker", 1.06],
      ["craps-pass-line", "Craps Pass Line", 1.41],
      ["craps-dont-pass", "Craps Don't Pass", 1.36],
      ["craps-pass-line-10x", "Craps Pass Line + 10x Odds", 0.18],
      ["craps-dont-pass-10x", "Craps Don't Pass + 10x Odds", 0.12],
      ["craps-any-seven", "Craps Any Seven", 16.67],
    ],
  );
  // Every preset must satisfy the validator, and the default must be one of them.
  for (const preset of HOUSE_EDGES) {
    assert.equal(
      validateConfig({ flips: 1, edgePct: preset.edgePct, startingBet: 1 }).ok,
      true,
      preset.id,
    );
    assert.equal(typeof preset.short, "string");
    assert.ok(preset.short.length > 0);
  }
  const defaultPreset = HOUSE_EDGES.find((preset) => preset.id === DEFAULT_HOUSE_EDGE_ID);
  assert.ok(defaultPreset, "default preset exists");
  assert.equal(defaultPreset.edgePct, LIMITS.defaultEdge);
  assert.equal(new Set(HOUSE_EDGES.map((preset) => preset.id)).size, HOUSE_EDGES.length);
  assert.equal(new Set(HOUSE_EDGES.map((preset) => preset.name)).size, HOUSE_EDGES.length);
});

test("a 5% edge on a $10 win returns $19 total: +$9 player, -$9 house", () => {
  const run = createRun({ flips: 10, edgePct: 5, startingBet: 10 }, rngFrom([HEADS, HEADS]));
  const row = resolveFlip(run, { mode: "manual", pick: "heads" });

  assert.equal(row.outcome, "Win");
  assert.equal(row.amountReturned, 19);
  assert.equal(row.playerProfitDelta, 9);
  assert.equal(row.houseProfitDelta, -9);
  assert.equal(row.playerNetProfit, 9);
  assert.equal(row.houseNetProfit, -9);
  assert.equal(row.totalStaked, 10);
  assert.equal(row.expectedHouseProfit, 0.5);
  assert.equal(row.leader, "Player");
});

test("a loss returns nothing and moves the stake to the house", () => {
  const run = createRun({ flips: 10, edgePct: 5, startingBet: 10 }, rngFrom([TAILS]));
  const row = resolveFlip(run, { mode: "manual", pick: "heads" });

  assert.equal(row.outcome, "Loss");
  assert.equal(row.amountReturned, 0);
  assert.equal(row.playerProfitDelta, -10);
  assert.equal(row.houseProfitDelta, 10);
  assert.equal(row.playerNetProfit, -10);
  assert.equal(row.houseNetProfit, 10);
  assert.equal(row.leader, "House");
});

test("payouts are exact at the boundaries of edge and stake", () => {
  const fair = createRun({ flips: 1, edgePct: 0, startingBet: 1 }, rngFrom([HEADS, HEADS]));
  const fairRow = resolveFlip(fair, { mode: "manual", pick: "heads" });
  assert.equal(fairRow.amountReturned, 2);
  assert.equal(fairRow.playerProfitDelta, 1);

  const halfPercent = createRun({ flips: 1, edgePct: 0.5, startingBet: 1 }, rngFrom([HEADS, HEADS]));
  const halfRow = resolveFlip(halfPercent, { mode: "manual", pick: "heads" });
  assert.equal(halfRow.amountReturned, 1.99);
  assert.equal(halfRow.playerProfitDelta, 0.99);

  const maxEdge = createRun({ flips: 1, edgePct: 50, startingBet: 1000 }, rngFrom([TAILS, TAILS]));
  const maxRow = resolveFlip(maxEdge, { mode: "manual", pick: "tails" });
  assert.equal(maxRow.amountReturned, 1000);
  assert.equal(maxRow.playerProfitDelta, 0);
  assert.equal(maxRow.houseProfitDelta, 0);
  assert.equal(maxRow.playerNetProfit, 0);
  assert.equal(maxRow.leader, "Tie");
});

test("preset edges produce cent-rounded payouts and expected profit", () => {
  const cases = [
    // [id, startingBet, player pick, coin, expected payout, expected profit, expected house profit]
    ["roulette-single-zero", 10, "heads", 0.25, 19.46, 9.46, 0.27],
    ["roulette-double-zero", 100, "heads", 0.25, 189.48, 89.48, 5.26],
    ["blackjack", 10, "heads", 0.25, 19.91, 9.91, 0.043],
    ["baccarat-player", 25, "tails", 0.75, 49.38, 24.38, 0.31],
    ["baccarat-banker", 50, "tails", 0.75, 98.94, 48.94, 0.53],
    ["craps-pass-line", 10, "heads", 0.25, 19.72, 9.72, 0.141],
    ["craps-dont-pass", 10, "heads", 0.25, 19.73, 9.73, 0.136],
    ["craps-pass-line-10x", 100, "heads", 0.25, 199.64, 99.64, 0.18],
    ["craps-dont-pass-10x", 100, "heads", 0.25, 199.76, 99.76, 0.12],
    ["craps-any-seven", 10, "heads", 0.25, 16.67, 6.67, 1.667],
  ];

  for (const [id, bet, pick, coin, payout, profit, expected] of cases) {
    const preset = HOUSE_EDGES.find((entry) => entry.id === id);
    const run = createRun(
      { flips: 1, edgePct: preset.edgePct, startingBet: bet, edgeBet: preset.name },
      rngFrom([coin]),
    );
    const row = resolveFlip(run, { mode: "manual", pick });
    assert.equal(row.outcome, "Win", id);
    assert.equal(row.amountReturned, payout, id);
    assert.equal(row.playerProfitDelta, profit, id);
    assert.equal(row.houseProfitDelta, -profit, id);
    assert.equal(row.expectedHouseProfit, expected, id);
    assert.equal(row.houseEdgePct, preset.edgePct, id);
    assert.equal(row.houseEdgeBet, preset.name, id);
  }
});

test("the starting bet is fixed for the whole run", () => {
  const run = createRun(
    { flips: 3, edgePct: 5, startingBet: 10 },
    rngFrom([HEADS, HEADS, HEADS, TAILS]),
  );
  const first = resolveFlip(run, { mode: "manual", pick: "heads" });
  const second = resolveFlip(run, { mode: "manual", pick: "heads" });
  const third = resolveFlip(run, { mode: "manual", pick: "heads" });

  assert.deepEqual([first.bet, second.bet, third.bet], [10, 10, 10]);
  assert.deepEqual([first.totalStaked, second.totalStaked, third.totalStaked], [10, 20, 30]);
  assert.equal(run.config.startingBet, 10);
  assert.equal("stake" in run, false, "the run has no separate editable stake");
  assert.equal(run.config.edgeBet, "", "an unnamed edge is stored as an empty bet name");
});

test("edgeBet is optional text carried into config and every row", () => {
  assert.equal(validateConfig({ flips: 10, edgePct: 5, startingBet: 10, edgeBet: "Craps Any Seven" }).ok, true);
  assert.equal(validateConfig({ flips: 10, edgePct: 5, startingBet: 10, edgeBet: "" }).ok, true);
  const bad = validateConfig({ flips: 10, edgePct: 5, startingBet: 10, edgeBet: 42 });
  assert.equal(bad.ok, false);
  assert.equal(typeof bad.errors.edgeBet, "string");

  const run = createRun(
    { flips: 2, edgePct: 16.67, startingBet: 10, edgeBet: "Craps Any Seven" },
    rngFrom([HEADS, TAILS]),
  );
  const first = resolveFlip(run, { mode: "manual", pick: "heads" });
  const second = resolveFlip(run, { mode: "manual", pick: "heads" });
  assert.equal(run.config.edgeBet, "Craps Any Seven");
  assert.equal(first.houseEdgeBet, "Craps Any Seven");
  assert.equal(second.houseEdgeBet, "Craps Any Seven");
});

test("running totals mirror, accumulate stake, and count flips ahead", () => {
  // Win +9 (player ahead), loss -10 (-1, house ahead), win +9 (+8, player ahead).
  const run = createRun(
    { flips: 3, edgePct: 5, startingBet: 10 },
    rngFrom([HEADS, TAILS, TAILS]),
  );
  resolveFlip(run, { mode: "manual", pick: "heads" });
  resolveFlip(run, { mode: "manual", pick: "heads" });
  const third = resolveFlip(run, { mode: "manual", pick: "tails" });

  assert.equal(third.playerNetProfit, 8);
  assert.equal(third.houseNetProfit, -8);
  assert.equal(third.totalStaked, 30);
  assert.equal(third.expectedHouseProfit, 1.5);

  const summary = summarize(run);
  assert.equal(summary.flipsDone, 3);
  assert.equal(summary.playerWins, 2);
  assert.equal(summary.playerAheadFlips, 2);
  assert.equal(summary.houseAheadFlips, 1);
  assert.equal(summary.tieFlips, 0);
  assert.equal(summary.playerNetProfit, 8);
  assert.equal(summary.houseNetProfit, -8);
  assert.equal(summary.leader, "Player");
});

test("an exact zero profit is a Tie, not a lead", () => {
  // Edge 10%, $10 stake: +$8 per win, -$10 per loss. Five wins and four losses = $0.
  const coins = [HEADS, HEADS, HEADS, HEADS, HEADS, TAILS, TAILS, TAILS, TAILS];
  const run = createRun({ flips: 9, edgePct: 10, startingBet: 10 }, rngFrom(coins));
  let last;
  for (let i = 0; i < 9; i++) last = resolveFlip(run, { mode: "manual", pick: "heads" });

  assert.equal(last.playerNetProfit, 0);
  assert.equal(last.houseNetProfit, 0);
  assert.equal(last.leader, "Tie");
  const summary = summarize(run);
  assert.equal(summary.leader, "Tie");
  assert.ok(summary.tieFlips >= 1);
});

test("auto strategies choose sides without touching the coin", () => {
  assert.equal(nextAutoPick("all-heads", null), "heads");
  assert.equal(nextAutoPick("all-tails", null), "tails");
  assert.equal(nextAutoPick("random", null, rngFrom([0.2])), "heads");
  assert.equal(nextAutoPick("random", null, rngFrom([0.8])), "tails");

  // With no previous pick, Same starts Heads and Opposite starts Tails.
  assert.equal(nextAutoPick("same-as-previous", null), "heads");
  assert.equal(nextAutoPick("opposite-of-previous", null), "tails");
  assert.equal(nextAutoPick("same-as-previous", "tails"), "tails");
  assert.equal(nextAutoPick("opposite-of-previous", "tails"), "heads");
  assert.equal(nextAutoPick("opposite-of-previous", "heads"), "tails");

  assert.throws(() => nextAutoPick("martingale", "heads"), /Unknown auto strategy/);
});

test("auto flips carry the previous pick across manual and auto flips", () => {
  // Manual Tails (coin Tails => win); Opposite picks Heads (coin Heads => win);
  // Same picks Heads (coin Heads => win); Random picks Heads, then coin Heads.
  const run = createRun(
    { flips: 4, edgePct: 5, startingBet: 10 },
    rngFrom([TAILS, HEADS, HEADS, HEADS, HEADS]),
  );
  const manual = resolveFlip(run, { mode: "manual", pick: "tails" });
  assert.equal(manual.outcome, "Win");

  const auto = resolveFlip(run, { mode: "auto", strategy: "opposite-of-previous" });
  assert.equal(auto.mode, "Auto");
  assert.equal(auto.autoStrategy, "Opposite of Previous");
  assert.equal(auto.playerPick, "Heads");
  assert.equal(auto.outcome, "Win");

  const same = resolveFlip(run, { mode: "auto", strategy: "same-as-previous" });
  assert.equal(same.playerPick, "Heads");

  const random = resolveFlip(run, { mode: "auto", strategy: "random" });
  // First rng value chooses the side (Heads), second is the coin (Heads) => win.
  assert.equal(random.playerPick, "Heads");
  assert.equal(random.outcome, "Win");
});

test("config validation accepts edges in hundredths and rejects anything else", () => {
  assert.deepEqual(validateConfig({ flips: 100, edgePct: 5, startingBet: 10 }), { ok: true, errors: {} });
  assert.equal(validateConfig({ flips: 1, edgePct: 0, startingBet: 1 }).ok, true);
  assert.equal(validateConfig({ flips: 1000, edgePct: 50, startingBet: 1000 }).ok, true);
  assert.equal(validateConfig({ flips: 100, edgePct: 0.5, startingBet: 10 }).ok, true);
  assert.equal(validateConfig({ flips: 100, edgePct: 0.43, startingBet: 10 }).ok, true);
  assert.equal(validateConfig({ flips: 100, edgePct: 1.06, startingBet: 10 }).ok, true);
  assert.equal(validateConfig({ flips: 100, edgePct: 5.26, startingBet: 10 }).ok, true);
  assert.equal(validateConfig({ flips: 100, edgePct: 16.67, startingBet: 10 }).ok, true);
  assert.equal(validateConfig({ flips: 100, edgePct: 49.99, startingBet: 10 }).ok, true);

  const invalid = [
    [{ flips: 0, edgePct: 5, startingBet: 10 }, "flips"],
    [{ flips: 1001, edgePct: 5, startingBet: 10 }, "flips"],
    [{ flips: 2.5, edgePct: 5, startingBet: 10 }, "flips"],
    [{ flips: NaN, edgePct: 5, startingBet: 10 }, "flips"],
    [{ flips: 100, edgePct: -0.5, startingBet: 10 }, "edgePct"],
    [{ flips: 100, edgePct: 50.5, startingBet: 10 }, "edgePct"],
    [{ flips: 100, edgePct: 5.205, startingBet: 10 }, "edgePct"],
    [{ flips: 100, edgePct: 0.001, startingBet: 10 }, "edgePct"],
    [{ flips: 100, edgePct: NaN, startingBet: 10 }, "edgePct"],
    [{ flips: 100, edgePct: "5", startingBet: 10 }, "edgePct"],
    [{ flips: 100, edgePct: 5, startingBet: 0 }, "startingBet"],
    [{ flips: 100, edgePct: 5, startingBet: 10.5 }, "startingBet"],
    [{ flips: 100, edgePct: 5, startingBet: 1001 }, "startingBet"],
  ];
  for (const [config, field] of invalid) {
    const result = validateConfig(config);
    assert.equal(result.ok, false, JSON.stringify(config));
    assert.equal(typeof result.errors[field], "string", JSON.stringify(config));
  }
  assert.match(validateConfig({ flips: 100, edgePct: 5.205, startingBet: 10 }).errors.edgePct, /0% to 50%/);
});

test("createRun refuses invalid config and resolveFlip refuses bad input", () => {
  assert.throws(() => createRun({ flips: 0, edgePct: 5, startingBet: 10 }), RangeError);
  const run = createRun({ flips: 5, edgePct: 5, startingBet: 10 }, rngFrom([HEADS]));
  assert.throws(() => resolveFlip(run, { mode: "manual", pick: "sideways" }), /pick must be heads or tails/i);
  assert.throws(() => resolveFlip(run, { mode: "auto", strategy: "nope" }), /unknown auto strategy/i);
});

test("a run completes at the flip cap and cannot be flipped again", () => {
  const run = createRun({ flips: 1, edgePct: 5, startingBet: 10 }, rngFrom([HEADS, HEADS]));
  resolveFlip(run, { mode: "manual", pick: "heads" });
  assert.equal(run.complete, true);
  assert.throws(() => resolveFlip(run, { mode: "manual", pick: "heads" }), /already complete/i);
  assert.equal(summarize(run).complete, true);
});

test("the 1,000-flip maximum runs cleanly and stays balanced", () => {
  const run = createRun({ flips: 1000, edgePct: 5, startingBet: 1 }, () => HEADS);
  for (let i = 0; i < 1000; i++) resolveFlip(run, { mode: "manual", pick: "heads" });
  const summary = summarize(run);
  assert.equal(run.rows.length, 1000);
  assert.equal(run.complete, true);
  assert.equal(summary.totalStaked, 1000);
  assert.equal(summary.playerWins, 1000);
  assert.equal(summary.playerNetProfit + summary.houseNetProfit, 0);
  assert.equal(summary.playerNetProfit, 900);
  assert.equal(summary.expectedHouseProfit, 50);
});
