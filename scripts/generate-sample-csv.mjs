#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  LIMITS,
  STRATEGIES,
  HOUSE_EDGES,
  DEFAULT_HOUSE_EDGE_ID,
  createRun,
  resolveFlip,
  summarize,
  validateConfig,
} from "../src/simulator.js";
import { csvForRun } from "../src/csv.js";

const presetLines = HOUSE_EDGES.map(
  (preset) => `                       ${preset.id} — ${preset.name} (${preset.edgePct.toFixed(2)}%)`,
).join("\n");

const HELP = `Generate a reproducible House Edge Lab CSV.

Usage:
  node scripts/generate-sample-csv.mjs [options]

Options:
  --flips <n>        Total flips, 1-${LIMITS.maxFlips} (default: 100)
  --preset <id>      Casino bet whose house edge to use (default: ${DEFAULT_HOUSE_EDGE_ID}):
${presetLines}
  --edge <pct>       Custom house edge instead of a preset, 0-${LIMITS.maxEdge} in 0.01 steps
  --bet <dollars>    Starting bet, whole dollars $1-$1000 (default: 10)
  --strategy <id>    Auto strategy: ${STRATEGIES.map((s) => s.id).join(", ")}
                     (default: random)
  --manual <n>       Number of manual flips at the start (default: 8)
  --seed <n>         Seed for the sample RNG (default: 16)
  --out <path>       Output file (default: samples/demo-run.csv)
  --help             Show this help

The starting bet is locked for the whole run. Manual picks alternate Heads, Tails
starting with Heads.`;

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
      preset: { type: "string", default: undefined },
      edge: { type: "string", default: undefined },
      bet: { type: "string", default: "10" },
      strategy: { type: "string", default: "random" },
      manual: { type: "string", default: "8" },
      seed: { type: "string", default: "16" },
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
  const startingBet = parseIntStrict(values.bet, "bet");
  const seed = parseIntStrict(values.seed, "seed");
  const manual = parseIntStrict(values.manual, "manual");

  if (values.preset !== undefined && values.edge !== undefined) {
    fail("Use --preset or --edge, not both.");
  }

  let edgePct;
  let edgeBet;
  let edgeLabel;
  if (values.edge !== undefined) {
    edgePct = parseNumberStrict(values.edge, "edge");
    edgeBet = "";
    edgeLabel = `${edgePct}% custom edge`;
  } else {
    const presetId = values.preset ?? DEFAULT_HOUSE_EDGE_ID;
    const preset = HOUSE_EDGES.find((entry) => entry.id === presetId);
    if (!preset) fail(`Unknown preset "${presetId}". Choose one of: ${HOUSE_EDGES.map((p) => p.id).join(", ")}.`);
    edgePct = preset.edgePct;
    edgeBet = preset.name;
    edgeLabel = `${preset.name} (${preset.edgePct.toFixed(2)}%)`;
  }

  const validation = validateConfig({ flips, edgePct, startingBet, edgeBet });
  if (!validation.ok) fail(Object.values(validation.errors).join(" "));
  if (!Number.isInteger(manual) || manual < 0 || manual > flips) {
    fail("manual must be a whole number between 0 and flips.");
  }

  const strategy = STRATEGIES.find((entry) => entry.id === values.strategy);
  if (!strategy) fail(`Unknown strategy "${values.strategy}". Choose one of: ${STRATEGIES.map((s) => s.id).join(", ")}.`);

  const run = createRun({ flips, edgePct, startingBet, edgeBet }, mulberry32(seed));

  for (let i = 1; i <= flips; i++) {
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
    `  ${flips} flips · ${edgeLabel} · $${startingBet} start · ${manual} manual, then ${manual < flips ? strategy.label : "no auto"} · seed ${seed}`,
  );
  console.log(
    `  Player ${summary.playerNetProfit >= 0 ? "+" : ""}$${summary.playerNetProfit.toFixed(2)} · House ${summary.houseNetProfit >= 0 ? "+" : ""}$${summary.houseNetProfit.toFixed(2)} · staked $${summary.totalStaked.toFixed(2)} · won ${summary.playerWins} of ${summary.flipsDone}`,
  );
}

main();
