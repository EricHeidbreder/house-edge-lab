const COLUMN_DEFS = [
  { header: "flip", key: "flip", type: "integer" },
  { header: "mode", key: "mode", type: "text" },
  { header: "auto_strategy", key: "autoStrategy", type: "text" },
  { header: "player_pick", key: "playerPick", type: "text" },
  { header: "coin_result", key: "coinResult", type: "text" },
  { header: "outcome", key: "outcome", type: "text" },
  { header: "house_edge_pct", key: "houseEdgePct", type: "edge" },
  { header: "house_edge_bet", key: "houseEdgeBet", type: "text" },
  { header: "bet", key: "bet", type: "money" },
  { header: "amount_returned", key: "amountReturned", type: "money" },
  { header: "player_profit_delta", key: "playerProfitDelta", type: "money" },
  { header: "house_profit_delta", key: "houseProfitDelta", type: "money" },
  { header: "total_staked", key: "totalStaked", type: "money" },
  { header: "expected_house_profit", key: "expectedHouseProfit", type: "money" },
  { header: "player_net_profit", key: "playerNetProfit", type: "money" },
  { header: "house_net_profit", key: "houseNetProfit", type: "money" },
  { header: "leader", key: "leader", type: "text" },
];

export const CSV_COLUMNS = Object.freeze(COLUMN_DEFS.map((column) => column.header));

/**
 * Quote a single CSV field per RFC 4180 when it contains a comma, quote, or line break.
 * Plain numbers and words pass through untouched so spreadsheets import them as numbers.
 */
export function escapeCsvField(value) {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (/[",\r\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

function fixed(value, decimals) {
  return (Object.is(value, -0) ? 0 : value).toFixed(decimals);
}

function formatField(type, value) {
  switch (type) {
    case "integer":
      return String(value);
    case "edge":
      return fixed(value, 2);
    case "money":
      return fixed(value, 2);
    case "text":
    default:
      return value === null || value === undefined ? "" : String(value);
  }
}

/**
 * Serialize a run as CSV: header plus one row per resolved flip.
 * UTF-8 BOM, CRLF line endings, and a trailing newline are included by default for Excel.
 */
export function csvForRun(run, { bom = true } = {}) {
  if (!run || typeof run !== "object" || !Array.isArray(run.rows)) {
    throw new TypeError("Expected a run created by createRun().");
  }

  const lines = [CSV_COLUMNS.map(escapeCsvField).join(",")];

  for (const row of run.rows) {
    lines.push(
      COLUMN_DEFS.map((column) => escapeCsvField(formatField(column.type, row[column.key]))).join(","),
    );
  }

  return `${bom ? "\uFEFF" : ""}${lines.join("\r\n")}\r\n`;
}
