import test from "node:test";
import assert from "node:assert/strict";
import { profitStanding, profitTone, pastStanding, summarizeEdge } from "../src/summary.js";

test("profitStanding names whichever side is ahead in compact form", () => {
  assert.equal(profitStanding(9.46), "You +$9.46");
  assert.equal(profitStanding(-5.73), "House +$5.73");
  assert.equal(profitStanding(0), "Even");
  assert.equal(profitStanding(-0), "Even");
  assert.equal(profitStanding(20), "You +$20.00");
  assert.equal(profitStanding(-0.01), "House +$0.01");
  assert.equal(profitStanding(1234.5), "You +$1,234.50");
});

test("pastStanding gives the summary's won/lost/broke-even labels", () => {
  assert.equal(pastStanding(9.46), "You won");
  assert.equal(pastStanding(-26.35), "You lost");
  assert.equal(pastStanding(0), "You broke even");
  assert.equal(pastStanding(-0), "You broke even");
  assert.equal(pastStanding(20, { hypothetical: true }), "Without a house edge, you would have won");
  assert.equal(pastStanding(-25, { hypothetical: true }), "Without a house edge, you would have lost");
  assert.equal(pastStanding(0, { hypothetical: true }), "Without a house edge, you would have broken even");
});

test("profitTone maps profit to the player, house, or tie tone", () => {
  assert.equal(profitTone(9.46), "player");
  assert.equal(profitTone(-0.01), "house");
  assert.equal(profitTone(0), "tie");
  assert.equal(profitTone(NaN), "tie");
});

test("summarizeEdge matches the checked-in demo: 51 wins, 49 losses, $10, 2.70%", () => {
  const result = summarizeEdge({
    playerWins: 51,
    playerLosses: 49,
    startingBet: 10,
    edgePct: 2.7,
  });
  assert.equal(result.winReturn, 19.46);
  assert.equal(result.winProfit, 9.46);
  assert.equal(result.winShade, 0.54);
  assert.equal(result.playerNetProfit, -7.54);
  assert.equal(result.fairNetProfit, 20);
  assert.equal(result.edgeCost, 27.54);
  assert.equal(result.expectedHouseProfit, 27);
});

test("summarizeEdge uses the per-flip cent rounding for a 1.24% edge", () => {
  const result = summarizeEdge({
    playerWins: 7,
    playerLosses: 3,
    startingBet: 10,
    edgePct: 1.24,
  });
  assert.equal(result.winReturn, 19.75);
  assert.equal(result.winProfit, 9.75);
  assert.equal(result.winShade, 0.25);
  assert.equal(result.playerNetProfit, 38.25);
  assert.equal(result.fairNetProfit, 40);
  assert.equal(result.edgeCost, 1.75);
  assert.equal(result.expectedHouseProfit, 1.24);
});

test("summarizeEdge charges no edge on a run with no wins", () => {
  const result = summarizeEdge({
    playerWins: 0,
    playerLosses: 5,
    startingBet: 25,
    edgePct: 5.26,
  });
  assert.equal(result.winProfit, 22.37);
  assert.equal(result.winShade, 2.63);
  assert.equal(result.playerNetProfit, -125);
  assert.equal(result.fairNetProfit, -125);
  assert.equal(result.edgeCost, 0);
  assert.equal(result.expectedHouseProfit, 6.58);
});

test("summarizeEdge handles one flip and a zero edge", () => {
  const win = summarizeEdge({ playerWins: 1, playerLosses: 0, startingBet: 10, edgePct: 2.7 });
  assert.equal(win.playerNetProfit, 9.46);
  assert.equal(win.fairNetProfit, 10);
  assert.equal(win.edgeCost, 0.54);
  assert.equal(win.expectedHouseProfit, 0.27);

  const loss = summarizeEdge({ playerWins: 0, playerLosses: 1, startingBet: 10, edgePct: 2.7 });
  assert.equal(loss.playerNetProfit, -10);
  assert.equal(loss.fairNetProfit, -10);
  assert.equal(loss.edgeCost, 0);
  assert.equal(loss.expectedHouseProfit, 0.27);

  const fair = summarizeEdge({ playerWins: 51, playerLosses: 49, startingBet: 10, edgePct: 0 });
  assert.equal(fair.winShade, 0);
  assert.equal(fair.playerNetProfit, 20);
  assert.equal(fair.fairNetProfit, 20);
  assert.equal(fair.edgeCost, 0);
  assert.equal(fair.expectedHouseProfit, 0);
});

test("summarizeEdge handles an odd-cent stake and a high edge", () => {
  const result = summarizeEdge({ playerWins: 3, playerLosses: 2, startingBet: 1, edgePct: 16.67 });
  assert.equal(result.winReturn, 1.67);
  assert.equal(result.winProfit, 0.67);
  assert.equal(result.winShade, 0.33);
  assert.equal(result.playerNetProfit, 0.01);
  assert.equal(result.fairNetProfit, 1);
  assert.equal(result.edgeCost, 0.99);
  assert.equal(result.expectedHouseProfit, 0.83);
});
