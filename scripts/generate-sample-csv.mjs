#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  LIMITS,
  STRATEGIES,
  createRun,
  applyStake,
  resolveFlip,
  summarize,
  validateConfig,
} from "../src/simulator.js";
import { csvForRun } from "../src/csv.js";

const HELP = `Generate a reproducible House Edge Lab CSV.

Usage:
  node scripts/generate-sample-csv.mjs [options]

Options:
  --flips <n>        Total flips, 1-${LIMITS.maxFlips} (default: 100)
  --edge <pct>       House edge in 0.5 steps, 0-${LIMITS.maxEdge} (default: 5)
  --bet <dollars>    Starting bet, whole dollars $1-$1000 (default: 10)
  --strategy <id>    Auto strategy: ${STRATEGIES.map((s) => s.id).join(", ")}
                     (default: random)
  --manual <n>       Number of manual flips at the start (default: 8)
  --seed <n>         Seed for the sample RNG (default: 1)
  --change <n:bet>   After flip n, change the stake to <bet> (default: 40:20)
                     Pass an empty string to disable.
  --out <path>       Output file (default: samples/demo-run.csv)
  --help             Show this help

Manual picks alternate Heads, Tails starting with Heads.`;

function fail(message) {
  console.error(`Error: ${message}`);
  console.error("Run with --help for usage.");
  process.exit(1);
}

function parseIntStrict(raw, name) {
  if (!/^-?\d+$/.test(raw.trim())) fail(`${name} must be a whole number.`);
  return Number(raw);
}

function parseNumberStrict(raw, name) {
  const value = Number(raw);
  if (raw.trim() === "" || !Number.isFinite(value)) fail(`${name} must be a number.`);
  return value;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function main() {
  const { values } = parseArgs({
    options: {
      flips: { type: "string", default: "100" },
      edge: { type: "string", default: "5" },
      bet: { type: "string", default: "10" },
      strategy: { type: "string", default: "random" },
      manual: { type: "string", default: "8" },
      seed: { type: "string", default: "1" },
      change: { type: "string", default: "40:20" },
      out: { type: "string", default: "samples/demo-run.csv" },
      help: { type: "boolean", default: false },
    },
    allowPositionals: false,
  });

  if (values.help) {
    console.log(HELP);
    return;
  }

  const flips = parseIntStrict(values.flips, "flips");
  const edgePct = parseNumberStrict(values.edge, "edge");
  const startingBet = parseIntStrict(values.bet, "bet");
  const seed = parseIntStrict(values.seed, "seed");
  const manual = parseIntStrict(values.manual, "manual");

  const validation = validateConfig({ flips, edgePct, startingBet });
  if (!validation.ok) fail(Object.values(validation.errors).join(" "));
  if (!Number.isInteger(manual) || manual < 0 || manual > flips) {
    fail("manual must be a whole number between 0 and flips.");
  }

  const strategy = STRATEGIES.find((entry) => entry.id === values.strategy);
  if (!strategy) fail(`Unknown strategy "${values.strategy}". Choose one of: ${STRATEGIES.map((s) => s.id).join(", ")}.`);

  let change = null;
  if (values.change.trim() !== "") {
    const parts = values.change.split(":");
    if (parts.length !== 2) fail("change must look like 40:20 (after flip 40, stake becomes $20).");
    const after = parseIntStrict(parts[0], "change flip number");
    const stake = parseIntStrict(parts[1], "change stake");
    if (after < 0 || after >= flips) fail("change flip number must be at least 0 and less than flips.");
    if (stake < LIMITS.minStake || stake > LIMITS.maxStake) fail("change stake must be whole dollars from $1 to $1,000.");
    change = { after, stake };
  }

  const run = createRun({ flips, edgePct, startingBet }, mulberry32(seed));
  let stakeChanged = false;

  for (let i = 1; i <= flips; i++) {
    if (change && !stakeChanged && i === change.after + 1) {
      applyStake(run, change.stake);
      stakeChanged = true;
    }
    if (i <= manual) {
      resolveFlip(run, { mode: "manual", pick: i % 2 === 1 ? "heads" : "tails" });
    } else {
      resolveFlip(run, { mode: "auto", strategy: strategy.id });
    }
  }

  const outPath = resolve(process.cwd(), values.out);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, csvForRun(run), "utf8");

  const summary = summarize(run);
  console.log(`Wrote ${outPath}`);
  console.log(
    `  ${flips} flips · ${edgePct}% edge · $${startingBet} start · ${manual} manual, then ${manual < flips ? strategy.label : "no auto"} · seed ${seed}`,
  );
  if (change) console.log(`  Stake changes to $${change.stake} after flip ${change.after}`);
  console.log(
    `  Player ${summary.playerNetProfit >= 0 ? "+" : ""}$${summary.playerNetProfit.toFixed(2)} · House ${summary.houseNetProfit >= 0 ? "+" : ""}$${summary.houseNetProfit.toFixed(2)} · staked $${summary.totalStaked.toFixed(2)}`,
  );
}

try {
  main();
} catch (error) {
  fail(error.message);
}
