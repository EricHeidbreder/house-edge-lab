export const LIMITS = Object.freeze({
  minFlips: 1,
  maxFlips: 1000,
  defaultFlips: 100,
  minEdge: 0,
  maxEdge: 50,
  edgeStep: 0.5,
  defaultEdge: 5,
  minStake: 1,
  maxStake: 1000,
  defaultStake: 10,
});

export const STRATEGIES = Object.freeze([
  { id: "all-heads", label: "All Heads" },
  { id: "all-tails", label: "All Tails" },
  { id: "random", label: "Random" },
  { id: "same-as-previous", label: "Same as Previous" },
  { id: "opposite-of-previous", label: "Opposite of Previous" },
]);

const STRATEGY_BY_ID = new Map(STRATEGIES.map((strategy) => [strategy.id, strategy]));

export const STAKE_ERROR = "Use whole dollars from $1 to $1,000.";

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round((value + Math.sign(value) * Number.EPSILON) * factor) / factor;
}

function money(value) {
  return roundTo(value, 2);
}

function isWholeNumberInRange(value, min, max) {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function isOnStep(value) {
  return Math.abs(value / LIMITS.edgeStep - Math.round(value / LIMITS.edgeStep)) < 1e-9;
}

function opposite(pick) {
  return pick === "heads" ? "tails" : "heads";
}

function titleCase(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function requireRun(run) {
  if (!run || typeof run !== "object" || !Array.isArray(run.rows) || !run.config) {
    throw new TypeError("Expected a run created by createRun().");
  }
}

/**
 * Validate the three locked run settings.
 * Returns { ok, errors }, where errors is keyed by config field.
 */
export function validateConfig(config) {
  const errors = {};
  const { flips, edgePct, startingBet } = config ?? {};

  if (!isWholeNumberInRange(flips, LIMITS.minFlips, LIMITS.maxFlips)) {
    errors.flips = "Enter a whole number of flips from 1 to 1,000.";
  }

  if (
    typeof edgePct !== "number" ||
    !Number.isFinite(edgePct) ||
    edgePct < LIMITS.minEdge ||
    edgePct > LIMITS.maxEdge ||
    !isOnStep(edgePct)
  ) {
    errors.edgePct = "Use a house edge from 0% to 50% in 0.5% steps.";
  }

  if (!isWholeNumberInRange(startingBet, LIMITS.minStake, LIMITS.maxStake)) {
    errors.startingBet = STAKE_ERROR;
  }

  const ok = Object.keys(errors).length === 0;
  return { ok, errors };
}

/**
 * Create a new run. The RNG is injectable so tests and sample generation can be deterministic.
 * The RNG contract is one number in [0, 1) per call.
 */
export function createRun(config, rng = Math.random) {
  if (typeof rng !== "function") throw new TypeError("RNG must be a function.");

  const { ok, errors } = validateConfig(config);
  if (!ok) {
    const error = new RangeError(Object.values(errors).join(" "));
    error.errors = errors;
    throw error;
  }

  const { flips, edgePct, startingBet } = config;
  return {
    config: Object.freeze({ flips, edgePct, startingBet }),
    stake: startingBet,
    previousPick: null,
    rows: [],
    complete: false,
    rng,
  };
}

/** Change the stake for subsequent flips. Only allowed before the run is complete. */
export function applyStake(run, stake) {
  requireRun(run);
  if (run.complete) throw new RangeError("This run is already complete.");
  if (!isWholeNumberInRange(stake, LIMITS.minStake, LIMITS.maxStake)) {
    throw new RangeError(`Stake must be ${STAKE_ERROR.charAt(0).toLowerCase()}${STAKE_ERROR.slice(1)}`);
  }
  run.stake = stake;
  return run;
}

/** Pick the player's side for an auto flip. This never touches the coin. */
export function nextAutoPick(strategyId, previousPick, rng = Math.random) {
  const strategy = STRATEGY_BY_ID.get(strategyId);
  if (!strategy) throw new RangeError(`Unknown auto strategy: ${String(strategyId)}`);
  if (previousPick !== null && previousPick !== undefined && previousPick !== "heads" && previousPick !== "tails") {
    throw new RangeError("previousPick must be heads, tails, or null.");
  }

  switch (strategyId) {
    case "all-heads":
      return "heads";
    case "all-tails":
      return "tails";
    case "random":
      return rng() < 0.5 ? "heads" : "tails";
    case "same-as-previous":
      return previousPick ?? "heads";
    case "opposite-of-previous":
      return previousPick ? opposite(previousPick) : "tails";
    default:
      throw new RangeError(`Unknown auto strategy: ${String(strategyId)}`);
  }
}

/**
 * Resolve exactly one flip and append its row to the run.
 * Manual flips need { mode: "manual", pick }. Auto flips need { mode: "auto", strategy }.
 */
export function resolveFlip(run, options = {}) {
  requireRun(run);
  if (run.complete) throw new RangeError("This run is already complete. Start a new run to keep flipping.");

  const { mode } = options;
  let playerPick;
  let autoStrategy = "";

  if (mode === "manual") {
    if (options.pick !== "heads" && options.pick !== "tails") {
      throw new RangeError("Manual pick must be heads or tails.");
    }
    playerPick = options.pick;
  } else if (mode === "auto") {
    const strategy = STRATEGY_BY_ID.get(options.strategy);
    if (!strategy) throw new RangeError(`Unknown auto strategy: ${String(options.strategy)}`);
    playerPick = nextAutoPick(options.strategy, run.previousPick, run.rng);
    autoStrategy = strategy.label;
  } else {
    throw new RangeError("mode must be manual or auto.");
  }

  const coinResult = run.rng() < 0.5 ? "heads" : "tails";
  const win = playerPick === coinResult;

  const { flips, edgePct } = run.config;
  const bet = run.stake;
  const payout = money(bet * 2 * (1 - edgePct / 100));
  const amountReturned = win ? payout : 0;
  const playerProfitDelta = money(amountReturned - bet);
  const houseProfitDelta = playerProfitDelta === 0 ? 0 : money(-playerProfitDelta);

  const previous = run.rows[run.rows.length - 1];
  const prevStaked = previous ? previous.totalStaked : 0;
  const prevExpected = previous ? previous.expectedHouseProfit : 0;
  const prevPlayerNet = previous ? previous.playerNetProfit : 0;

  const totalStaked = money(prevStaked + bet);
  const expectedHouseProfit = roundTo(prevExpected + (bet * edgePct) / 100, 6);
  const playerNetProfit = money(prevPlayerNet + playerProfitDelta);
  const houseNetProfit = playerNetProfit === 0 ? 0 : money(-playerNetProfit);

  const row = {
    flip: run.rows.length + 1,
    mode: mode === "auto" ? "Auto" : "Manual",
    autoStrategy,
    playerPick: titleCase(playerPick),
    coinResult: titleCase(coinResult),
    outcome: win ? "Win" : "Loss",
    houseEdgePct: edgePct,
    bet,
    amountReturned,
    playerProfitDelta,
    houseProfitDelta,
    totalStaked,
    expectedHouseProfit,
    playerNetProfit,
    houseNetProfit,
    leader: playerNetProfit > 0 ? "Player" : playerNetProfit < 0 ? "House" : "Tie",
  };

  run.rows.push(row);
  run.previousPick = playerPick;
  run.complete = run.rows.length >= flips;
  return row;
}

/** Aggregate a run for the result strip, CSV, and UI. */
export function summarize(run) {
  requireRun(run);
  const { rows, config } = run;
  const last = rows[rows.length - 1];

  let playerWins = 0;
  let playerAheadFlips = 0;
  let houseAheadFlips = 0;
  let tieFlips = 0;

  for (const row of rows) {
    if (row.outcome === "Win") playerWins++;
    if (row.leader === "Player") playerAheadFlips++;
    else if (row.leader === "House") houseAheadFlips++;
    else tieFlips++;
  }

  const playerNetProfit = last ? last.playerNetProfit : 0;
  const houseNetProfit = last ? last.houseNetProfit : 0;

  return {
    flipsDone: rows.length,
    totalFlips: config.flips,
    complete: run.complete,
    playerWins,
    playerLosses: rows.length - playerWins,
    playerAheadFlips,
    houseAheadFlips,
    tieFlips,
    totalStaked: last ? last.totalStaked : 0,
    expectedHouseProfit: last ? last.expectedHouseProfit : 0,
    playerNetProfit,
    houseNetProfit,
    leader: playerNetProfit > 0 ? "Player" : playerNetProfit < 0 ? "House" : "Tie",
  };
}
