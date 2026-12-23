function clean(value) {
  return Number(value.toPrecision(12));
}

/** Smallest "nice" number (1, 2, 2.5, or 5 times a power of ten) at or above value. */
export function niceCeil(value) {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const exponent = Math.floor(Math.log10(value));
  const base = 10 ** exponent;
  const fraction = value / base;
  for (const multiple of [1, 2, 2.5, 5, 10]) {
    if (fraction <= multiple + 1e-9) return clean(multiple * base);
  }
  return clean(10 * base);
}

/** Nice axis interval for a given raw step size. */
export function niceStep(value) {
  return niceCeil(value);
}

/**
 * Symmetric dollar range shared by the line chart and lead bar.
 * Starts at five times the stake (at least $10) and expands only when the lead exceeds it.
 */
export function computeRange(maxAbsProfit, startingBet) {
  const floor = Math.max(10, (Number.isFinite(startingBet) ? startingBet : 0) * 5);
  const range = niceCeil(Math.max(Math.abs(maxAbsProfit) || 0, floor));
  const step = niceStep(range / 5);
  return { range, step };
}

/**
 * Tick multipliers from -count to count, always including zero. `every` thins
 * them for short charts; the sequence stays symmetric by trimming the outermost
 * step when count is not a multiple of `every`.
 */
export function axisTickIndices(count, every = 1) {
  const n = Math.max(0, Math.round(count));
  const stride = Math.max(1, Math.round(every));
  const reach = n - (n % stride);
  const ticks = [];
  for (let k = -reach; k <= reach; k += stride) ticks.push(k === 0 ? 0 : k);
  return ticks;
}

/** Position of the player's net profit on a symmetric [-range, +range] bar, as 0..1. */
export function leadFraction(playerNetProfit, range) {
  if (!(range > 0)) return 0.5;
  const raw = (playerNetProfit + range) / (2 * range);
  return Math.min(1, Math.max(0, raw));
}

/**
 * Position of the player's share on the games-won tug-of-war, as 0..1.
 * Level wins sit at 0.5; sweeping every flip puts the knob at 1 (player) or 0 (house).
 */
export function winFraction(playerWins, houseWins) {
  const total = playerWins + houseWins;
  if (!(total > 0)) return 0.5;
  const raw = 0.5 + (playerWins - houseWins) / (2 * total);
  return Math.min(1, Math.max(0, raw));
}

/** Signed win differential: positive when the player won more flips than the house. */
export function netWins(playerWins, houseWins) {
  return (playerWins || 0) - (houseWins || 0);
}

/**
 * What the player would have netted if wins paid the full 2× stake (no house edge):
 * each net win is worth one starting bet. Settled to whole cents.
 */
export function fairNetProfit(playerWins, houseWins, startingBet) {
  const bet = Number.isFinite(startingBet) ? startingBet : 0;
  return Math.round(netWins(playerWins, houseWins) * bet * 100) / 100;
}
