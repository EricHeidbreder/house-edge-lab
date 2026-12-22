import test from "node:test";
import assert from "node:assert/strict";
import {
  LIMITS,
  STRATEGIES,
  validateConfig,
  createRun,
  applyStake,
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
  assert.equal(LIMITS.edgeStep, 0.5);
  assert.equal(LIMITS.defaultEdge, 5);
  assert.equal(LIMITS.minStake, 1);
  assert.equal(LIMITS.maxStake, 1000);
  assert.equal(LIMITS.defaultStake, 10);
  assert.deepEqual(
    STRATEGIES.map((s) => s.id),
    ["all-heads", "all-tails", "random", "same-as-previous", "opposite-of-previous"],
  );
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

test("changing the stake applies to later flips and is validated", () => {
  const run = createRun(
    { flips: 3, edgePct: 5, startingBet: 10 },
    rngFrom([HEADS, HEADS, HEADS, TAILS]),
  );
  resolveFlip(run, { mode: "manual", pick: "heads" });
  applyStake(run, 25);
  const second = resolveFlip(run, { mode: "manual", pick: "heads" });

  assert.equal(second.bet, 25);
  assert.equal(second.amountReturned, 47.5);
  assert.equal(second.playerProfitDelta, 22.5);
  assert.equal(second.totalStaked, 35);
  assert.equal(second.playerNetProfit, 31.5);

  assert.throws(() => applyStake(run, 0), /whole dollars from \$1 to \$1,000/i);
  assert.throws(() => applyStake(run, 1.5), /whole dollars from \$1 to \$1,000/i);
  assert.throws(() => applyStake(run, 1001), /whole dollars from \$1 to \$1,000/i);
  assert.throws(() => applyStake(run, NaN), /whole dollars from \$1 to \$1,000/i);

  resolveFlip(run, { mode: "manual", pick: "heads" });
  assert.throws(() => applyStake(run, 20), /already complete/i);
});

test("config validation rejects out-of-range and off-step values", () => {
  assert.deepEqual(validateConfig({ flips: 100, edgePct: 5, startingBet: 10 }), { ok: true, errors: {} });
  assert.equal(validateConfig({ flips: 1, edgePct: 0, startingBet: 1 }).ok, true);
  assert.equal(validateConfig({ flips: 1000, edgePct: 50, startingBet: 1000 }).ok, true);
  assert.equal(validateConfig({ flips: 100, edgePct: 0.5, startingBet: 10 }).ok, true);

  const invalid = [
    [{ flips: 0, edgePct: 5, startingBet: 10 }, "flips"],
    [{ flips: 1001, edgePct: 5, startingBet: 10 }, "flips"],
    [{ flips: 2.5, edgePct: 5, startingBet: 10 }, "flips"],
    [{ flips: NaN, edgePct: 5, startingBet: 10 }, "flips"],
    [{ flips: 100, edgePct: -0.5, startingBet: 10 }, "edgePct"],
    [{ flips: 100, edgePct: 5.2, startingBet: 10 }, "edgePct"],
    [{ flips: 100, edgePct: 50.5, startingBet: 10 }, "edgePct"],
    [{ flips: 100, edgePct: 5, startingBet: 0 }, "startingBet"],
    [{ flips: 100, edgePct: 5, startingBet: 10.5 }, "startingBet"],
    [{ flips: 100, edgePct: 5, startingBet: 1001 }, "startingBet"],
  ];
  for (const [config, field] of invalid) {
    const result = validateConfig(config);
    assert.equal(result.ok, false, JSON.stringify(config));
    assert.equal(typeof result.errors[field], "string", JSON.stringify(config));
  }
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
