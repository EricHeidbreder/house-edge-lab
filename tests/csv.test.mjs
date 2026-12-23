import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CSV_COLUMNS, escapeCsvField, csvForRun } from "../src/csv.js";
import { createRun, resolveFlip } from "../src/simulator.js";

const EXPECTED_HEADER = [
  "flip",
  "mode",
  "auto_strategy",
  "player_pick",
  "coin_result",
  "outcome",
  "house_edge_pct",
  "house_edge_bet",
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

test("CSV columns match the approved 17-column order", () => {
  assert.deepEqual(CSV_COLUMNS, EXPECTED_HEADER);
  assert.equal(CSV_COLUMNS.length, 17);
});

test("an empty run produces only the header, with BOM, CRLF, and a trailing newline", () => {
  const run = createRun({ flips: 5, edgePct: 5, startingBet: 10 }, rngFrom([HEADS]));
  const csv = csvForRun(run);

  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.equal(csv, "\uFEFF" + EXPECTED_HEADER.join(",") + "\r\n");
  assert.equal(csvForRun(run, { bom: false }), EXPECTED_HEADER.join(",") + "\r\n");
});

test("manual rows are formatted as plain numbers with the preset edge and bet name", () => {
  const run = createRun(
    { flips: 2, edgePct: 2.7, startingBet: 10, edgeBet: "Single-Zero Roulette" },
    rngFrom([HEADS, TAILS]),
  );
  resolveFlip(run, { mode: "manual", pick: "heads" }); // +$9.46
  resolveFlip(run, { mode: "manual", pick: "heads" }); // -$10.00

  const csvLines = lines(csvForRun(run, { bom: false }));
  assert.equal(csvLines[0], EXPECTED_HEADER.join(","));
  assert.equal(
    csvLines[1],
    "1,Manual,,Heads,Heads,Win,2.70,Single-Zero Roulette,10.00,19.46,9.46,-9.46,10.00,0.27,9.46,-9.46,Player",
  );
  assert.equal(
    csvLines[2],
    "2,Manual,,Heads,Tails,Loss,2.70,Single-Zero Roulette,10.00,0.00,-10.00,10.00,20.00,0.54,-0.54,0.54,House",
  );
  assert.equal(csvLines.length, 3);
});

test("house_edge_pct always has two decimals and an unnamed edge leaves house_edge_bet blank", () => {
  const cases = [
    [2.7, "Single-Zero Roulette", "2.70"],
    [5.26, "Double-Zero Roulette", "5.26"],
    [0.43, "Blackjack (Basic Strategy)", "0.43"],
    [1.06, "Baccarat Banker", "1.06"],
    [0.12, "Craps Don't Pass + 10x Odds", "0.12"],
    [16.67, "Craps Any Seven", "16.67"],
    [5, "", "5.00"],
  ];
  for (const [edgePct, edgeBet, formatted] of cases) {
    const run = createRun(
      { flips: 1, edgePct, startingBet: 10, edgeBet },
      rngFrom([HEADS]),
    );
    resolveFlip(run, { mode: "manual", pick: "heads" });
    const row = parseDataLine(lines(csvForRun(run, { bom: false }))[1]);
    assert.equal(row.house_edge_pct, formatted, edgeBet);
    assert.equal(row.house_edge_bet, edgeBet);
  }
});

test("auto rows carry the strategy label while the stake stays at the starting bet", () => {
  // Flip 1 auto All Heads with coin Heads => win $9 at $10.
  // Flip 2 auto Random picks Heads then coin Tails => loss $10.
  const run = createRun(
    { flips: 2, edgePct: 5, startingBet: 10 },
    rngFrom([HEADS, HEADS, TAILS]),
  );
  resolveFlip(run, { mode: "auto", strategy: "all-heads" });
  resolveFlip(run, { mode: "auto", strategy: "random" });

  const csvLines = lines(csvForRun(run, { bom: false }));
  assert.equal(
    csvLines[1],
    "1,Auto,All Heads,Heads,Heads,Win,5.00,,10.00,19.00,9.00,-9.00,10.00,0.50,9.00,-9.00,Player",
  );
  assert.equal(
    csvLines[2],
    "2,Auto,Random,Heads,Tails,Loss,5.00,,10.00,0.00,-10.00,10.00,20.00,1.00,-1.00,1.00,House",
  );

  const rows = csvLines.slice(1).map(parseDataLine);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].mode, "Auto");
  assert.equal(rows[0].auto_strategy, "All Heads");
  assert.equal(rows[1].auto_strategy, "Random");
  assert.equal(rows[1].player_pick, "Heads");
  assert.equal(rows[1].coin_result, "Tails");
  assert.equal(rows[1].bet, "10.00");
  assert.equal(rows[1].player_profit_delta, "-10.00");
  assert.equal(rows[1].total_staked, "20.00");
  assert.equal(rows[1].expected_house_profit, "1.00");
  assert.equal(rows[1].player_net_profit, "-1.00");
  assert.equal(rows[1].house_net_profit, "1.00");
  assert.equal(rows[1].leader, "House");
});

test("every row's running totals agree with the simulator and mirror each other", () => {
  const coins = [HEADS, TAILS, HEADS, TAILS, TAILS, HEADS, HEADS, TAILS, HEADS, TAILS];
  const picks = ["heads", "heads", "tails", "tails", "heads"];
  const run = createRun(
    { flips: 10, edgePct: 2.7, startingBet: 12, edgeBet: "Single-Zero Roulette" },
    rngFrom(coins),
  );
  for (let i = 0; i < 5; i++) resolveFlip(run, { mode: "manual", pick: picks[i % picks.length] });
  for (let i = 0; i < 5; i++) resolveFlip(run, { mode: "auto", strategy: "same-as-previous" });

  const rows = lines(csvForRun(run, { bom: false })).slice(1).map(parseDataLine);
  assert.equal(rows.length, 10);

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const stateRow = run.rows[i];
    assert.equal(row.flip, String(i + 1));
    assert.equal(row.house_edge_pct, "2.70");
    assert.equal(row.house_edge_bet, "Single-Zero Roulette");
    assert.equal(row.bet, "12.00");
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
    createRun(
      { flips: 6, edgePct: 2.7, startingBet: 10, edgeBet: "Single-Zero Roulette" },
      rngFrom([...coins]),
    );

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

test("the checked-in demo CSV is the default Single-Zero preset run with a locked bet", () => {
  const raw = readFileSync(new URL("../samples/demo-run.csv", import.meta.url), "utf8");
  assert.equal(raw.charCodeAt(0), 0xfeff);
  assert.ok(raw.includes("\r\n"));

  const csvLines = lines(raw.slice(1));
  assert.equal(csvLines[0], EXPECTED_HEADER.join(","));
  const rows = csvLines.slice(1).map(parseDataLine);
  assert.equal(rows.length, 100);
  assert.equal(rows[0].flip, "1");
  assert.equal(rows[99].flip, "100");
  assert.equal(rows.filter((row) => row.mode === "Manual").length, 8);
  assert.equal(rows.filter((row) => row.mode === "Auto").length, 92);
  assert.ok(new Set(rows.map((row) => row.auto_strategy).filter(Boolean)).size >= 1);
  assert.ok(new Set(rows.map((row) => row.bet)).size === 1 && rows[0].bet === "10.00");
  assert.ok(rows.every((row) => row.house_edge_pct === "2.70"));
  assert.ok(rows.every((row) => row.house_edge_bet === "Single-Zero Roulette"));
  assert.equal(rows[99].total_staked, "1000.00");
  assert.equal(rows[99].expected_house_profit, "27.00");
  assert.equal(rows[99].player_net_profit, String((-Number(rows[99].house_net_profit)).toFixed(2)));
  // The demo run is the teaching case for the games-won gauge: 51 wins to 49 losses, yet −$7.54.
  assert.equal(rows.filter((row) => row.outcome === "Win").length, 51);
  assert.equal(rows.filter((row) => row.outcome === "Loss").length, 49);
  assert.equal(rows[99].player_net_profit, "-7.54");
  assert.equal(rows[99].house_net_profit, "7.54");
  assert.equal(rows[99].leader, "House");
});
