import {
  LIMITS,
  STRATEGIES,
  STAKE_ERROR,
  validateConfig,
  createRun,
  applyStake,
  resolveFlip,
  summarize,
} from "./simulator.js";
import { csvForRun } from "./csv.js";
import { computeRange } from "./scale.js";
import { signedMoney, money, wholeMoney } from "./format.js";
import { createRng } from "./rng.js";
import { createChart } from "./chart.js";
import { createLeadBar } from "./leadbar.js";

const MANUAL_REVEAL_MS = 320;
const AUTO_REVEAL_MS = 90;

const STRATEGY_LABEL = new Map(STRATEGIES.map((strategy) => [strategy.id, strategy.label]));

const $ = (id) => document.getElementById(id);

const els = {
  flipsField: $("flipsField"),
  flipsInput: $("flipsInput"),
  edgeField: $("edgeField"),
  edgeInput: $("edgeInput"),
  betField: $("betField"),
  betInput: $("betInput"),
  betLabel: $("betLabel"),
  setupError: $("setupError"),

  pickLabel: $("pickLabel"),
  pickGroup: document.querySelector(".side-picker"),
  pickButtons: Array.from(document.querySelectorAll(".side-btn")),
  flipBtn: $("flipBtn"),
  newRunBtn: $("newRunPrimaryBtn"),
  ticker: $("ticker"),

  autoMenuWrap: $("autoMenuWrap"),
  autoMenu: $("autoMenu"),
  autoBtn: $("autoBtn"),
  autoOptions: Array.from(document.querySelectorAll(".auto-option")),
  autoLive: $("autoLive"),
  autoLiveLabel: $("autoLiveLabel"),
  autoCount: $("autoCount"),
  pauseBtn: $("pauseBtn"),
  finishBtn: $("finishBtn"),
  progressBar: $("progressBar"),

  resetHeaderBtn: $("resetHeaderBtn"),
  downloadBtn: $("downloadBtn"),

  chartHost: $("chart"),
  chartSection: $("chartSection"),
  chartToggleBtn: $("chartToggleBtn"),
  position: document.querySelector(".position"),
  statStaked: $("statStaked"),
  statExpected: $("statExpected"),
  statActual: $("statActual"),
  statAhead: $("statAhead"),

  toast: $("toast"),
};

const statOf = els.statAhead.querySelector(".stat-of");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const rng = createRng();
const chart = createChart(els.chartHost);
const leadbar = createLeadBar(els.position);

const state = {
  run: null,
  /** ready → manual ⇄ auto ⇄ paused → complete */
  phase: "ready",
  pick: "heads",
  autoStrategy: "random",
  lastTs: null,
  errorsShown: false,
};

let rafId = 0;
let toastTimer = 0;

/* ------------------------------------------------------------------ */
/* Validation and field errors                                         */
/* ------------------------------------------------------------------ */

const FIELD_REFS = {
  flips: els.flipsField,
  edgePct: els.edgeField,
  startingBet: els.betField,
};

function setFieldInvalid(fieldKey, invalid) {
  const wrap = FIELD_REFS[fieldKey];
  const input = wrap.querySelector("input");
  wrap.classList.toggle("is-invalid", invalid);
  if (invalid) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
}

function clearErrors() {
  for (const key of Object.keys(FIELD_REFS)) setFieldInvalid(key, false);
  els.setupError.textContent = "";
  state.errorsShown = false;
}

function paintErrors(errors) {
  let first = "";
  for (const key of Object.keys(FIELD_REFS)) {
    const message = errors[key] ?? "";
    setFieldInvalid(key, Boolean(message));
    if (message && !first) first = message;
  }
  els.setupError.textContent = first;
  state.errorsShown = Boolean(first);
}

function showBetError() {
  setFieldInvalid("startingBet", true);
  els.setupError.textContent = STAKE_ERROR;
  state.errorsShown = true;
}

function clearBetError() {
  setFieldInvalid("startingBet", false);
  if (state.errorsShown) {
    els.setupError.textContent = "";
    state.errorsShown = false;
  }
}

function numberFrom(input) {
  const raw = input.value.trim();
  if (raw === "") return NaN;
  return Number(raw);
}

function readConfig() {
  return {
    flips: numberFrom(els.flipsInput),
    edgePct: numberFrom(els.edgeInput),
    startingBet: numberFrom(els.betInput),
  };
}

function stakeIsValid(stake) {
  return validateConfig({ flips: 1, edgePct: 0, startingBet: stake }).ok;
}

/** Validate the three setup values; paints errors and returns the config, or null. */
function validateSetup() {
  const config = readConfig();
  const { ok, errors } = validateConfig(config);
  paintErrors(errors);
  return ok ? config : null;
}

/** Push the stake field into the live run. Returns false (with an error shown) if invalid. */
function syncStakeFromInput() {
  if (!state.run) return true;
  const stake = numberFrom(els.betInput);
  if (!stakeIsValid(stake)) {
    showBetError();
    return false;
  }
  try {
    applyStake(state.run, stake);
  } catch {
    showBetError();
    return false;
  }
  clearBetError();
  return true;
}

/* ------------------------------------------------------------------ */
/* Ticker and toast                                                    */
/* ------------------------------------------------------------------ */

function showTicker(text, tone = "", { live = true } = {}) {
  els.ticker.textContent = text;
  els.ticker.dataset.tone = tone;
  els.ticker.setAttribute("aria-live", live ? "polite" : "off");
  if (!els.ticker.classList.contains("is-visible")) els.ticker.classList.add("is-visible");
}

function hideTicker() {
  els.ticker.textContent = "";
  els.ticker.dataset.tone = "";
  els.ticker.setAttribute("aria-live", "polite");
  els.ticker.classList.remove("is-visible");
}

function rowMessage(row) {
  if (row.outcome === "Win") {
    return `${row.coinResult} — you win ${signedMoney(row.playerProfitDelta)}`;
  }
  return `${row.coinResult} — house wins ${money(-row.playerProfitDelta)}`;
}

function toneFor(row) {
  if (row.playerProfitDelta > 0) return "player";
  if (row.playerProfitDelta < 0) return "house";
  return "";
}

function showToast(text) {
  window.clearTimeout(toastTimer);
  els.toast.textContent = text;
  els.toast.classList.add("is-visible");
  toastTimer = window.setTimeout(() => els.toast.classList.remove("is-visible"), 2400);
}

/* ------------------------------------------------------------------ */
/* Derived view state                                                  */
/* ------------------------------------------------------------------ */

/** Flips shown on the empty chart before a run starts (valid input, else the default). */
function previewFlips() {
  const flips = numberFrom(els.flipsInput);
  return validateConfig({ flips, edgePct: 0, startingBet: 1 }).ok ? flips : LIMITS.defaultFlips;
}

/** Stake that sets the shared range floor before the run locks its starting bet. */
function previewBet() {
  const bet = numberFrom(els.betInput);
  return validateConfig({ flips: 1, edgePct: 0, startingBet: bet }).ok ? bet : LIMITS.defaultStake;
}

function strategyLabel(strategyId) {
  return STRATEGY_LABEL.get(strategyId) ?? "Auto";
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function render({ revealMs = 0 } = {}) {
  const run = state.run;
  const rows = run ? run.rows : [];
  const last = rows[rows.length - 1];
  const summary = run
    ? summarize(run)
    : {
        flipsDone: 0,
        totalFlips: previewFlips(),
        complete: false,
        playerAheadFlips: 0,
        totalStaked: 0,
        expectedHouseProfit: 0,
        playerNetProfit: 0,
        houseNetProfit: 0,
        leader: "Tie",
      };

  const totalFlips = run ? run.config.flips : previewFlips();
  const rangeFloorBet = run ? run.config.startingBet : previewBet();

  let maxAbsProfit = 0;
  for (const row of rows) {
    const magnitude = Math.abs(row.playerNetProfit);
    if (magnitude > maxAbsProfit) maxAbsProfit = magnitude;
  }
  const { range, step } = computeRange(maxAbsProfit, rangeFloorBet);

  const playerNet = last ? last.playerNetProfit : 0;
  const houseNet = last ? last.houseNetProfit : 0;
  const leader = last ? last.leader : "Tie";

  chart.update({ rows, totalFlips, range, step, revealMs });

  els.chartHost.setAttribute(
    "aria-label",
    rows.length === 0
      ? `Net profit chart for ${totalFlips} flips. No flips yet.`
      : `Net profit chart after ${rows.length} of ${totalFlips} flips. You ${signedMoney(playerNet)}, house ${signedMoney(houseNet)}.`,
  );

  leadbar.update({
    playerNetProfit: playerNet,
    houseNetProfit: houseNet,
    leader,
    range,
  });

  els.statStaked.textContent = wholeMoney(summary.totalStaked);
  els.statExpected.textContent = signedMoney(summary.expectedHouseProfit);
  els.statActual.textContent = signedMoney(summary.houseNetProfit);
  els.statActual.classList.toggle("stat-house", summary.houseNetProfit > 0);
  els.statActual.classList.toggle("stat-player", summary.houseNetProfit < 0);
  statOf.textContent = ` / ${totalFlips}`;
  els.statAhead.replaceChildren(String(summary.playerAheadFlips), statOf);

  renderControls(summary, totalFlips);
}

function renderControls(summary, totalFlips) {
  const phase = state.phase;
  const ready = phase === "ready";
  const auto = phase === "auto";
  const paused = phase === "paused";
  const complete = phase === "complete";
  const canPick = ready || phase === "manual";
  const canEditStake = ready || phase === "manual" || paused;

  els.flipsInput.disabled = !ready;
  els.edgeInput.disabled = !ready;
  els.betInput.disabled = !canEditStake;
  els.betLabel.textContent = ready ? "Starting bet" : "Bet per flip";

  for (const button of els.pickButtons) button.disabled = !canPick;

  // Once the run is complete, clear away the locked controls and leave one obvious next step.
  els.pickLabel.hidden = complete;
  els.pickGroup.hidden = complete;
  els.flipBtn.hidden = complete;
  els.flipBtn.disabled = !canPick;
  els.newRunBtn.hidden = !complete;

  // Auto-flip can only be started while picking or flipping manually; once it runs, the live controls take over.
  if (!canPick) closeAutoMenu();
  els.autoMenuWrap.hidden = !canPick;
  els.autoLive.hidden = !(auto || paused);

  els.pauseBtn.textContent = paused ? "Resume" : "Pause";
  els.autoCount.textContent = `${summary.flipsDone} / ${totalFlips}`;
  els.progressBar.style.width = `${totalFlips > 0 ? (summary.flipsDone / totalFlips) * 100 : 0}%`;
  els.autoLiveLabel.textContent = paused
    ? `Paused · ${strategyLabel(state.autoStrategy)}`
    : `Auto-flip · ${strategyLabel(state.autoStrategy)}`;

  els.downloadBtn.disabled = summary.flipsDone === 0;
  els.resetHeaderBtn.hidden = !state.run || complete;
}

/** Phones start with a short chart; this opens it up for a closer look. */
function setChartExpanded(expanded) {
  els.chartSection.classList.toggle("is-expanded", expanded);
  els.chartToggleBtn.setAttribute("aria-expanded", String(expanded));
  els.chartToggleBtn.textContent = expanded ? "Smaller chart" : "Larger chart";
}

function paintPick() {
  for (const button of els.pickButtons) {
    const selected = button.dataset.pick === state.pick;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  }
}

/* ------------------------------------------------------------------ */
/* Run lifecycle                                                       */
/* ------------------------------------------------------------------ */

/** Lock the setup values and create the run on the first manual or auto flip. */
function beginRun() {
  const config = validateSetup();
  if (!config) return false;
  state.run = createRun(config, rng);
  state.phase = "manual";
  return true;
}

function cancelAutoLoop() {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
}

function selectPick(pick) {
  if (state.phase !== "ready" && state.phase !== "manual") return;
  state.pick = pick;
  paintPick();
}

function flipManual() {
  if (state.phase !== "ready" && state.phase !== "manual") return;
  if (state.phase === "manual" && !syncStakeFromInput()) return;
  if (!state.run && !beginRun()) return;

  const row = resolveFlip(state.run, { mode: "manual", pick: state.pick });

  if (state.run.complete) {
    finishRun(row);
    return;
  }

  state.phase = "manual";
  showTicker(rowMessage(row), toneFor(row));
  render({ revealMs: reduceMotion.matches ? 0 : MANUAL_REVEAL_MS });
}

/** Auto flips start quick and ease into a steady, watchable rhythm on long runs. */
function autoInterval(nextFlip) {
  return Math.max(30, 165 - nextFlip * 2.2);
}

function startAutoLoop() {
  cancelAutoLoop();
  state.lastTs = null;
  rafId = requestAnimationFrame(autoFrame);
}

function autoFrame(ts) {
  rafId = 0;
  if (state.phase !== "auto" || !state.run) return;

  if (state.lastTs === null) {
    state.lastTs = ts;
    rafId = requestAnimationFrame(autoFrame);
    return;
  }

  const interval = autoInterval(state.run.rows.length + 1);
  if (ts - state.lastTs >= interval) {
    state.lastTs = ts;
    stepAuto();
    if (state.phase !== "auto") return;
  }
  rafId = requestAnimationFrame(autoFrame);
}

function stepAuto() {
  const row = resolveFlip(state.run, { mode: "auto", strategy: state.autoStrategy });
  if (state.run.complete) {
    finishRun(row);
    return;
  }
  showTicker(rowMessage(row), toneFor(row), { live: false });
  render({ revealMs: reduceMotion.matches ? 0 : AUTO_REVEAL_MS });
}

/* ------------------------------------------------------------------ */
/* Auto-flip strategy popup                                            */
/* ------------------------------------------------------------------ */

function setAutoStrategy(strategyId) {
  if (!STRATEGY_LABEL.has(strategyId)) return;
  state.autoStrategy = strategyId;
  for (const option of els.autoOptions) {
    const selected = option.dataset.strategy === strategyId;
    option.setAttribute("aria-checked", String(selected));
    option.tabIndex = selected ? 0 : -1;
  }
}

function closeAutoMenu({ restoreFocus = false } = {}) {
  if (els.autoMenu.hidden) return;
  els.autoMenu.hidden = true;
  els.autoBtn.setAttribute("aria-expanded", "false");
  if (restoreFocus) els.autoBtn.focus({ preventScroll: true });
}

function openAutoMenu() {
  if (els.autoMenuWrap.hidden || !els.autoMenu.hidden) return;
  els.autoMenu.hidden = false;
  els.autoBtn.setAttribute("aria-expanded", "true");
  const selected = els.autoOptions.find((option) => option.getAttribute("aria-checked") === "true");
  (selected ?? els.autoOptions[0]).focus({ preventScroll: true });
}

function focusAutoOption(offset) {
  const count = els.autoOptions.length;
  const index = els.autoOptions.indexOf(document.activeElement);
  els.autoOptions[(index + offset + count) % count].focus();
}

function onAutoMenuKeydown(event) {
  if (els.autoMenu.hidden) return;
  switch (event.key) {
    case "ArrowDown":
      event.preventDefault();
      focusAutoOption(1);
      break;
    case "ArrowUp":
      event.preventDefault();
      focusAutoOption(-1);
      break;
    case "Home":
      event.preventDefault();
      els.autoOptions[0].focus();
      break;
    case "End":
      event.preventDefault();
      els.autoOptions[els.autoOptions.length - 1].focus();
      break;
    case "Escape":
      event.preventDefault();
      closeAutoMenu({ restoreFocus: true });
      break;
    case "Tab":
      closeAutoMenu();
      break;
    default:
      break;
  }
}

function startAuto(strategyId) {
  if (state.phase !== "ready" && state.phase !== "manual") return;
  if (strategyId) setAutoStrategy(strategyId);
  closeAutoMenu();
  if (state.phase === "manual" && !syncStakeFromInput()) return;
  if (!state.run && !beginRun()) return;

  state.phase = "auto";
  showTicker(`Auto-flip · ${strategyLabel(state.autoStrategy)}`, "");
  render();
  // The trigger is hidden while auto runs, so hand keyboard focus to the live controls.
  els.pauseBtn.focus({ preventScroll: true });
  startAutoLoop();
}

function finishRun(lastRow) {
  cancelAutoLoop();
  state.phase = "complete";
  state.lastTs = null;

  // A completed run uses the stake that was actually applied.
  els.betInput.value = String(state.run.stake);
  clearErrors();

  showTicker(`${rowMessage(lastRow)} · Run complete`, toneFor(lastRow));
  render();

  // Keep keyboard focus in the flow when the button that had it just disappeared.
  const active = document.activeElement;
  if (!active || active === document.body || active === els.flipBtn || active === els.pauseBtn || active === els.finishBtn) {
    els.newRunBtn.focus({ preventScroll: true });
  }
}

function pauseAuto() {
  if (state.phase !== "auto") return;
  cancelAutoLoop();
  state.phase = "paused";
  state.lastTs = null;
  showTicker("Paused. Change your bet, then resume.");
  render();
}

function resumeAuto() {
  if (state.phase !== "paused") return;
  if (!syncStakeFromInput()) return;
  state.phase = "auto";
  showTicker(`Resumed — ${money(state.run.stake)} per flip`, "");
  render();
  startAutoLoop();
}

function autoFinish() {
  if (state.phase !== "auto" && state.phase !== "paused") return;
  cancelAutoLoop();

  // Finish at the currently applied stake; an unfinished edit in the bet field is discarded.
  if (state.phase === "paused") syncStakeFromInput();

  let last = null;
  while (!state.run.complete) {
    last = resolveFlip(state.run, { mode: "auto", strategy: state.autoStrategy });
  }
  finishRun(last);
}

function newRun() {
  if (!state.run) return;
  cancelAutoLoop();

  const { startingBet } = state.run.config;
  state.run = null;
  state.phase = "ready";
  state.lastTs = null;

  els.betInput.value = String(startingBet);
  clearErrors();
  hideTicker();
  closeAutoMenu();
  setChartExpanded(false);
  render();

  els.flipsInput.focus({ preventScroll: true });
}

/* ------------------------------------------------------------------ */
/* CSV download                                                        */
/* ------------------------------------------------------------------ */

function downloadCsv() {
  const run = state.run;
  if (!run || run.rows.length === 0) return;

  const csv = csvForRun(run);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const { flips, edgePct } = run.config;
  link.href = url;
  link.download = `house-edge-lab-${flips}-flips-${edgePct}-pct-edge.csv`;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);

  const count = run.rows.length;
  showToast(`CSV downloaded · ${count} flip${count === 1 ? "" : "s"}`);
}

/* ------------------------------------------------------------------ */
/* Input handlers                                                      */
/* ------------------------------------------------------------------ */

function onSetupInput() {
  if (state.phase !== "ready") return;
  if (state.errorsShown) {
    const { ok, errors } = validateConfig(readConfig());
    paintErrors(errors);
    state.errorsShown = !ok;
  }
  render();
}

function onBetInput() {
  const phase = state.phase;

  if (phase === "ready") {
    if (state.errorsShown) {
      const { ok, errors } = validateConfig(readConfig());
      paintErrors(errors);
      state.errorsShown = !ok;
    }
    render();
    return;
  }

  if (phase !== "manual" && phase !== "paused") return;

  const stake = numberFrom(els.betInput);
  if (stakeIsValid(stake)) {
    try {
      applyStake(state.run, stake);
    } catch {
      return;
    }
    if (state.errorsShown && els.setupError.textContent === STAKE_ERROR) clearBetError();
  } else if (state.errorsShown) {
    showBetError();
  }
}

function onBetCommit() {
  const phase = state.phase;

  if (phase === "ready") {
    if (state.errorsShown) {
      paintErrors(validateConfig(readConfig()).errors);
    } else if (!stakeIsValid(numberFrom(els.betInput))) {
      paintErrors({ startingBet: STAKE_ERROR });
    }
    render();
    return;
  }

  if (phase !== "manual" && phase !== "paused") return;
  syncStakeFromInput();
}

/* ------------------------------------------------------------------ */
/* Wiring                                                              */
/* ------------------------------------------------------------------ */

for (const button of els.pickButtons) {
  button.addEventListener("click", () => selectPick(button.dataset.pick));
}

els.flipBtn.addEventListener("click", flipManual);
els.autoBtn.addEventListener("click", () => {
  if (els.autoMenu.hidden) openAutoMenu();
  else closeAutoMenu({ restoreFocus: true });
});
for (const option of els.autoOptions) {
  option.addEventListener("click", () => startAuto(option.dataset.strategy));
}
els.autoMenu.addEventListener("keydown", onAutoMenuKeydown);
document.addEventListener("pointerdown", (event) => {
  if (!els.autoMenu.hidden && !els.autoMenuWrap.contains(event.target)) closeAutoMenu();
});
els.pauseBtn.addEventListener("click", () => {
  if (state.phase === "auto") pauseAuto();
  else if (state.phase === "paused") resumeAuto();
});
els.finishBtn.addEventListener("click", autoFinish);
els.newRunBtn.addEventListener("click", newRun);
els.resetHeaderBtn.addEventListener("click", newRun);
els.downloadBtn.addEventListener("click", downloadCsv);
els.chartToggleBtn.addEventListener("click", () => {
  setChartExpanded(!els.chartSection.classList.contains("is-expanded"));
});

els.flipsInput.addEventListener("input", onSetupInput);
els.edgeInput.addEventListener("input", onSetupInput);
els.betInput.addEventListener("input", onBetInput);
els.betInput.addEventListener("change", onBetCommit);

// Keep focus rings and the chart crisp when the reduced-motion setting changes mid-session.
chart.update({});
paintPick();
render();
