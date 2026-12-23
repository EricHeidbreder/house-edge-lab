import test from "node:test";
import assert from "node:assert/strict";
import { niceCeil, niceStep, computeRange, leadFraction, winFraction, axisTickIndices, netWins, fairNetProfit } from "../src/scale.js";
import { signedMoney, money, wholeMoney, axisMoney, signedWhole } from "../src/format.js";

test("niceCeil rounds up to 1, 2, 2.5, or 5 times a power of ten", () => {
  assert.equal(niceCeil(10), 10);
  assert.equal(niceCeil(10.1), 20);
  assert.equal(niceCeil(20), 20);
  assert.equal(niceCeil(25), 25);
  assert.equal(niceCeil(26), 50);
  assert.equal(niceCeil(50), 50);
  assert.equal(niceCeil(51), 100);
  assert.equal(niceCeil(156), 200);
  assert.equal(niceCeil(201), 250);
  assert.equal(niceCeil(250), 250);
  assert.equal(niceCeil(500), 500);
  assert.equal(niceCeil(501), 1000);
  assert.equal(niceCeil(1600), 2000);
  assert.equal(niceCeil(5000), 5000);
});

test("range starts at five times the stake and expands only when a lead exceeds it", () => {
  assert.deepEqual(computeRange(0, 10), { range: 50, step: 10 });
  assert.deepEqual(computeRange(50, 10), { range: 50, step: 10 });
  assert.deepEqual(computeRange(51, 10), { range: 100, step: 20 });
  assert.deepEqual(computeRange(100, 10), { range: 100, step: 20 });
  assert.deepEqual(computeRange(156, 10), { range: 200, step: 50 });
  assert.deepEqual(computeRange(212, 10), { range: 250, step: 50 });
  assert.deepEqual(computeRange(0, 1000), { range: 5000, step: 1000 });
  assert.deepEqual(computeRange(0, 1), { range: 10, step: 2 });
  assert.equal(niceStep(10), 10);
  assert.equal(niceStep(20), 20);
  assert.equal(niceStep(40), 50);
  assert.equal(niceStep(60), 100);
});

test("axisTickIndices thins ticks symmetrically while always keeping zero", () => {
  assert.deepEqual(axisTickIndices(5, 1), [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]);
  assert.deepEqual(axisTickIndices(5, 2), [-4, -2, 0, 2, 4]);
  assert.deepEqual(axisTickIndices(4, 2), [-4, -2, 0, 2, 4]);
  assert.deepEqual(axisTickIndices(3, 2), [-2, 0, 2]);
  assert.deepEqual(axisTickIndices(4, 1), [-4, -3, -2, -1, 0, 1, 2, 3, 4]);
  assert.deepEqual(axisTickIndices(5, 3), [-3, 0, 3]);
  assert.deepEqual(axisTickIndices(0, 2), [0]);
});

test("leadFraction maps player profit onto a symmetric range and clamps safely", () => {
  assert.equal(leadFraction(0, 50), 0.5);
  assert.equal(leadFraction(-50, 50), 0);
  assert.equal(leadFraction(50, 50), 1);
  assert.equal(leadFraction(-156, 200), 0.11);
  assert.equal(leadFraction(25, 100), 0.625);
  assert.equal(leadFraction(999, 100), 1);
  assert.equal(leadFraction(-999, 100), 0);
  assert.equal(leadFraction(10, 0), 0.5);
});

test("netWins is player wins minus house wins", () => {
  assert.equal(netWins(0, 0), 0);
  assert.equal(netWins(51, 49), 2);
  assert.equal(netWins(47, 53), -6);
  assert.equal(netWins(5, 5), 0);
});

test("fairNetProfit is the net wins times the stake (no house edge)", () => {
  assert.equal(fairNetProfit(0, 0, 10), 0);
  assert.equal(fairNetProfit(51, 49, 10), 20);
  assert.equal(fairNetProfit(47, 53, 10), -60);
  assert.equal(fairNetProfit(100, 0, 1000), 100000);
  assert.equal(fairNetProfit(5, 5, 25), 0);
});

test("signedWhole shows +, true minus, and unsigned zero", () => {
  assert.equal(signedWhole(0), "0");
  assert.equal(signedWhole(-0), "0");
  assert.equal(signedWhole(3), "+3");
  assert.equal(signedWhole(-6), "\u22126");
  assert.equal(signedWhole(1234), "+1,234");
  assert.equal(signedWhole(-1234), "\u22121,234");
  assert.equal(signedWhole(NaN), "0");
});

test("winFraction centers even games and pulls to the far side on a sweep", () => {
  assert.equal(winFraction(0, 0), 0.5);
  assert.equal(winFraction(10, 0), 1);
  assert.equal(winFraction(0, 10), 0);
  assert.equal(winFraction(53, 47), 0.53);
  assert.equal(winFraction(47, 53), 0.47);
  assert.equal(winFraction(5, 5), 0.5);
  assert.equal(winFraction(13, 7), 0.65);
});

test("signedMoney uses true minus signs and leaves zero unsigned", () => {
  assert.equal(signedMoney(9), "+$9.00");
  assert.equal(signedMoney(-156), "−$156.00");
  assert.equal(signedMoney(0), "$0.00");
  assert.equal(signedMoney(-0), "$0.00");
  assert.equal(signedMoney(1234.5), "+$1,234.50");
  assert.equal(signedMoney(-1234.5), "−$1,234.50");
  assert.equal(signedMoney(9, 0), "+$9");
  assert.equal(signedMoney(-9, 0), "−$9");
});

test("money, wholeMoney, and axisMoney stay compact in their own contexts", () => {
  assert.equal(money(0), "$0.00");
  assert.equal(money(1234.5), "$1,234.50");
  assert.equal(money(-12.5), "−$12.50");
  assert.equal(wholeMoney(1600), "$1,600");
  assert.equal(wholeMoney(0), "$0");
  assert.equal(axisMoney(0), "$0");
  assert.equal(axisMoney(50), "+$50");
  assert.equal(axisMoney(-50), "−$50");
  assert.equal(axisMoney(100), "+$100");
});
