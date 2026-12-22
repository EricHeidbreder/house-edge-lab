import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CSV_COLUMNS, escapeCsvField, csvForRun } from "../src/csv.js";
import { createRun, applyStake, resolveFlip } from "../src/simulator.js";

const EXPECTED_HEADER = [
  "flip",
  "mode",
  "auto_strategy",
  "player_pick",
  "coin_result",
  "outcome",
  "house_edge_pct",
  "bet",
  "amount_returned",
  "player_profit_delta",
  "house_profit_delta",
  "total_staked",
  "expected_house_profit",
  "player_net_profit",
  "house_net_profit",
  "leader",
];

const HEADS = 0.25;
const TAILS = 0.75;

function rngFrom(values) {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

function lines(csv) {
  return csv.split("\r\n").filter((line) => line.length > 0);
}

function parseDataLine(line) {
  const values = line.split(",");
  return Object.fromEntries(EXPECTED_HEADER.map((header, index) => [header, values[index]]));
}

test("CSV columns match the approved 16-column order", () => {
  assert.deepEqual(CSV_COLUMNS, EXPECTED_HEADER);
});

test("an empty run produces only the header, with BOM, CRLF, and a trailing newline", () => {
  const run = createRun({ flips: 5, edgePct: 5, startingBet: 10 }, rngFrom([HEADS]));
  const csv = csvForRun(run);

  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.equal(csv, "\uFEFF" + EXPECTED_HEADER.join(",") + "\r\n");
  assert.equal(csvForRun(run, { bom: false }), EXPECTED_HEADER.join(",") + "\r\n");
});

test("manual rows are formatted as plain numbers and blank auto strategy", () => {
  const run = createRun({ flips: 2, edgePct: 5, startingBet: 10 }, rngFrom([HEADS, TAILS]));
  resolveFlip(run, { mode: "manual", pick: "heads" }); // +$9.00
  resolveFlip(run, { mode: "manual", pick: "heads" }); // -$10.00

  const csvLines = lines(csvForRun(run, { bom: false }));
  assert.equal(csvLines[0], EXPECTED_HEADER.join(","));
  assert.equal(
    csvLines[1],
    "1,Manual,,Heads,Heads,Win,5.0,10.00,19.00,9.00,-9.00,10.00,0.50,9.00,-9.00,Player",
  );
  assert.equal(
    csvLines[2],
    "2,Manual,,Heads,Tails,Loss,5.0,10.00,0.00,-10.00,10.00,20.00,1.00,-1.00,1.00,House",
  );
  assert.equal(csvLines.length, 3);
});

test("auto rows carry the strategy label and stake changes flow through totals", () => {
  // Flip 1 auto All Heads with coin Heads => win $9 at $10.
  // Stake changes to $25; flip 2 auto Random picks Heads then coin Tails => loss $25.
  const run = createRun(
    { flips: 2, edgePct: 5, startingBet: 10 },
    rngFrom([HEADS, HEADS, TAILS]),
  );
  resolveFlip(run, { mode: "auto", strategy: "all-heads" });
  applyStake(run, 25);
  resolveFlip(run, { mode: "auto", strategy: "random" });

  const rows = lines(csvForRun(run, { bom: false })).slice(1).map(parseDataLine);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].mode, "Auto");
  assert.equal(rows[0].auto_strategy, "All Heads");

  assert.equal(rows[1].auto_strategy, "Random");
  assert.equal(rows[1].player_pick, "Heads");
  assert.equal(rows[1].coin_result, "Tails");
  assert.equal(rows[1].bet, "25.00");
  assert.equal(rows[1].player_profit_delta, "-25.00");
  assert.equal(rows[1].total_staked, "35.00");
  assert.equal(rows[1].expected_house_profit, "1.75");
  assert.equal(rows[1].player_net_profit, "-16.00");
  assert.equal(rows[1].house_net_profit, "16.00");
  assert.equal(rows[1].leader, "House");
});

test("every row's running totals agree with the simulator and mirror each other", () => {
  const coins = [HEADS, TAILS, HEADS, TAILS, TAILS, HEADS, HEADS, TAILS, HEADS, TAILS];
  const picks = ["heads", "heads", "tails", "tails", "heads"];
  const run = createRun({ flips: 10, edgePct: 2.5, startingBet: 4 }, rngFrom(coins));
  for (let i = 0; i < 5; i++) resolveFlip(run, { mode: "manual", pick: picks[i % picks.length] });
  applyStake(run, 12);
  for (let i = 0; i < 5; i++) resolveFlip(run, { mode: "auto", strategy: "same-as-previous" });

  const rows = lines(csvForRun(run, { bom: false })).slice(1).map(parseDataLine);
  assert.equal(rows.length, 10);

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const stateRow = run.rows[i];
    assert.equal(row.flip, String(i + 1));
    assert.equal(Number(row.player_net_profit), stateRow.playerNetProfit);
    assert.equal(Number(row.house_net_profit), stateRow.houseNetProfit);
    assert.equal(
      Math.round((Number(row.player_net_profit) + Number(row.house_net_profit)) * 100),
      0,
    );
    assert.equal(Number(row.total_staked), stateRow.totalStaked);
    assert.equal(Number(row.expected_house_profit).toFixed(2), stateRow.expectedHouseProfit.toFixed(2));
    assert.equal(row.leader, stateRow.leader);
    assert.match(row.amount_returned, /^\d+\.\d{2}$/);
    assert.match(row.player_profit_delta, /^-?\d+\.\d{2}$/);
    assert.doesNotMatch(row.bet, /[$,%]/);
  }
});

test("fields containing commas, quotes, or newlines are escaped per RFC 4180", () => {
  assert.equal(escapeCsvField("plain"), "plain");
  assert.equal(escapeCsvField("a,b"), '"a,b"');
  assert.equal(escapeCsvField('He said "hi"'), '"He said ""hi"""');
  assert.equal(escapeCsvField("line1\nline2"), '"line1\nline2"');
  assert.equal(escapeCsvField(12.5), "12.5");
  assert.equal(escapeCsvField(null), "");
  assert.equal(escapeCsvField(undefined), "");
});

test("Auto-finish and stepped playback produce identical CSV for the same random stream", () => {
  const coins = [0.11, 0.91, 0.31, 0.61, 0.41, 0.21, 0.79, 0.09];
  const makeRun = () =>
    createRun({ flips: 6, edgePct: 5, startingBet: 10 }, rngFrom([...coins]));

  const stepped = makeRun();
  for (let i = 0; i < 6; i++) {
    resolveFlip(stepped, i === 0 ? { mode: "manual", pick: "heads" } : { mode: "auto", strategy: "random" });
  }

  const finished = makeRun();
  resolveFlip(finished, { mode: "manual", pick: "heads" });
  while (!finished.complete) resolveFlip(finished, { mode: "auto", strategy: "random" });

  assert.equal(csvForRun(finished), csvForRun(stepped));
  assert.equal(lines(csvForRun(finished, { bom: false })).length, 7);
});

test("the checked-in demo CSV is present, readable, and internally consistent", () => {
  const raw = readFileSync(new URL("../samples/demo-run.csv", import.meta.url), "utf8");
  assert.equal(raw.charCodeAt(0), 0xfeff);
  assert.ok(raw.includes("\r\n"));

  const csvLines = lines(raw.slice(1));
  assert.equal(csvLines[0], EXPECTED_HEADER.join(","));
  const rows = csvLines.slice(1).map(parseDataLine);
  assert.equal(rows.length, 100);
  assert.equal(rows[0].flip, "1");
  assert.equal(rows[99].flip, "100");
  assert.ok(rows.some((row) => row.mode === "Manual"));
  assert.ok(rows.some((row) => row.mode === "Auto"));
  assert.ok(new Set(rows.map((row) => row.bet)).size > 1);
  assert.ok(new Set(rows.map((row) => row.auto_strategy).filter(Boolean)).size >= 1);
  assert.equal(rows[99].player_net_profit, String((-Number(rows[99].house_net_profit)).toFixed(2)));
  assert.equal(Number(rows[99].total_staked), 8 * 10 + 32 * 10 + 60 * 20);
});
