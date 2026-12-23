import { signedMoney } from "./format.js";

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round((value + Math.sign(value) * Number.EPSILON) * factor) / factor;
}

function money(value) {
  return roundTo(value, 2);
}

/**
 * One-line standing for a profit figure: positive is the player up, negative is the house up.
 * The hypothetical form is used for the no-house-edge comparison row.
 */
export function profitStanding(playerNetProfit, { hypothetical = false } = {}) {
  const profit = Number.isFinite(playerNetProfit) ? playerNetProfit : 0;
  if (profit > 0) return `${hypothetical ? "You\u2019d be" : "You\u2019re"} up ${signedMoney(profit)}`;
  if (profit < 0) return `${hypothetical ? "House would be" : "House is"} up ${signedMoney(-profit)}`;
  return "Even";
}

/** Which side of zero a profit sits on, for coloring. */
export function profitTone(playerNetProfit) {
  const profit = Number.isFinite(playerNetProfit) ? playerNetProfit : 0;
  if (profit > 0) return "player";
  if (profit < 0) return "house";
  return "tie";
}

/**
 * The math behind the wrap-up: actual profit, the no-edge profit, and the gap between them
 * (the realized cost of the house edge). Every figure is settled in whole cents the same way
 * the simulator settles each flip.
 */
export function summarizeEdge({ playerWins = 0, playerLosses = 0, startingBet = 0, edgePct = 0 } = {}) {
  const bet = Number.isFinite(startingBet) ? startingBet : 0;
  const edge = Number.isFinite(edgePct) ? edgePct : 0;
  const wins = Math.max(0, Math.round(playerWins) || 0);
  const losses = Math.max(0, Math.round(playerLosses) || 0);

  const winReturn = money(bet * 2 * (1 - edge / 100));
  const winProfit = money(winReturn - bet);
  const winShade = money(bet - winProfit);
  const playerNetProfit = money(wins * winProfit - losses * bet);
  const fairNetProfit = money((wins - losses) * bet);
  const edgeCost = money(fairNetProfit - playerNetProfit);
  const expectedHouseProfit = money(((wins + losses) * bet * edge) / 100);

  return {
    winReturn,
    winProfit,
    winShade,
    playerNetProfit,
    fairNetProfit,
    edgeCost,
    expectedHouseProfit,
  };
}
