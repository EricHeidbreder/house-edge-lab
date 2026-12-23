export const MINUS = "\u2212";

function group(absValue, decimals) {
  return absValue.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** Unsigned dollar amount, e.g. $1,234.50. Negative values get a true minus sign. */
export function money(value, decimals = 2) {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  const digits = Math.max(0, Math.round(decimals));
  const epsilon = 0.5 * 10 ** -digits;
  const sign = safe < -epsilon ? MINUS : "";
  return `${sign}$${group(abs, digits)}`;
}

/** Dollar amount with an explicit + or −, except zero which stays unsigned. */
export function signedMoney(value, decimals = 2) {
  const safe = Number.isFinite(value) ? value : 0;
  const digits = Math.max(0, Math.round(decimals));
  const epsilon = 0.5 * 10 ** -digits;
  if (safe > epsilon) return `+$${group(Math.abs(safe), digits)}`;
  if (safe < -epsilon) return `${MINUS}$${group(Math.abs(safe), digits)}`;
  return `$${group(0, digits)}`;
}

/** Whole-dollar amount for headline totals, e.g. $1,600. */
export function wholeMoney(value) {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe < 0 ? MINUS : "";
  return `${sign}$${group(Math.abs(safe), 0)}`;
}

/** Compact signed tick for chart axes, e.g. +$100, −$50, $0. */
export function axisMoney(value) {
  return signedMoney(value, 0);
}

/** Signed whole number with an explicit + or −, zero stays unsigned, e.g. +3, −6, 0. */
export function signedWhole(value) {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  if (safe > 0) return `+${group(safe, 0)}`;
  if (safe < 0) return `${MINUS}${group(Math.abs(safe), 0)}`;
  return "0";
}
