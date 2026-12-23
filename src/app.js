import {
  LIMITS,
  STRATEGIES,
  HOUSE_EDGES,
  DEFAULT_HOUSE_EDGE_ID,
  validateConfig,
  createRun,
  resolveFlip,
  summarize,
} from "./simulator.js";
import { csvForRun } from "./csv.js";
import { computeRange, fairNetProfit } from "./scale.js";
import { signedMoney, money, wholeMoney } from "./format.js";
import { profitStanding, profitTone, summarizeEdge } from "./summary.js";
import { createRng } from "./rng.js";
import { createChart } from "./chart.js";
import { createLeadBar, createGamesBar, createFairBar } from "./leadbar.js";

const MANUAL_REVEAL_MS = 320;
const AUTO_REVEAL_MS = 90;

const STRATEGY_LABEL = new Map(STRATEGIES.map((strategy) => [strategy.id, strategy.label]));

const $ = (id) => document.getElementById(id);

const els = {
  flipsField: $("flipsField"),
  flipsInput: $("flipsInput"),
  edgeField: $("edgeField"),
  edgeSelect: $("edgeSelect"),
  edgeDisplayPct: $("edgeDisplayPct"),
  edgeDisplayName: $("edgeDisplayName"),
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

  settingsBtn: $("settingsBtn"),
  summaryBtn: $("summaryBtn"),
  downloadBtn: $("downloadBtn"),

  runMeta: $("runMeta"),
  standingActualValue: $("standingActualValue"),
  standingFairValue: $("standingFairValue"),
  manualControls: $("manualControls"),
  chartHost: $("chart"),
  chartSection: $("chartSection"),
  chartToggleBtn: $("chartToggleBtn"),
  position: document.querySelector(".position"),
  statStaked: $("statStaked"),
  statExpected: $("statExpected"),
  metricsToggle: $("metricsToggle"),
  metricsPanel: $("metricsPanel"),

  setupDialog: $("setupDialog"),
  setupForm: $("setupForm"),
  setupTitle: $("setupTitle"),
  setupNote: $("setupNote"),
  setupCloseBtn: $("setupCloseBtn"),
  setupCancelBtn: $("setupCancelBtn"),
  setupSubmitBtn: $("setupSubmitBtn"),
  setupStartOverBtn: $("setupStartOverBtn"),

  summaryDialog: $("summaryDialog"),
  summaryTitle: $("summaryTitle"),
  summaryStartOverBtn: $("summaryStartOverBtn"),
  summaryCloseBtn: $("summaryCloseBtn"),
  summaryIntro: $("summaryIntro"),
  summaryActual: $("summaryActual"),
  summaryActualNote: $("summaryActualNote"),
  summaryFair: $("summaryFair"),
  summaryFairNote: $("summaryFairNote"),
  summaryEdge: $("summaryEdge"),
  summaryEdgeNote: $("summaryEdgeNote"),
  summaryHowText: $("summaryHowText"),
  summaryExpected: $("summaryExpected"),
  donateStatus: $("donateStatus"),

  toast: $("toast"),
};

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const HOUSE_EDGE_BY_ID = new Map(HOUSE_EDGES.map((preset) => [preset.id, preset]));

/** Fill the House edge dropdown with casino bets grouped by game. */
function buildEdgeOptions() {
  const groups = new Map();
  for (const preset of HOUSE_EDGES) {
    if (!groups.has(preset.group)) groups.set(preset.group, []);
    groups.get(preset.group).push(preset);
  }
  const fragment = document.createDocumentFragment();
  for (const [groupName, presets] of groups) {
    const group = document.createElement("optgroup");
    group.label = groupName;
    for (const preset of presets) {
      const option = document.createElement("option");
      option.value = preset.id;
      option.textContent = `${preset.name} — ${preset.edgePct.toFixed(2)}%`;
      group.append(option);
    }
    fragment.append(group);
  }
  els.edgeSelect.replaceChildren(fragment);
  els.edgeSelect.value = DEFAULT_HOUSE_EDGE_ID;
}

/** Refresh the closed-field display (edge % plus the short bet name). */
function paintEdgeFace() {
  const preset = HOUSE_EDGE_BY_ID.get(els.edgeSelect.value) ?? HOUSE_EDGES[0];
  els.edgeDisplayPct.textContent = `${preset.edgePct.toFixed(2)}%`;
  els.edgeDisplayName.textContent = preset.short;
  els.edgeDisplayName.title = preset.name;
}

buildEdgeOptions();
paintEdgeFace();

/** Last confirmed setup values, restored if the setup dialog is dismissed with edits. */
const applied = {
  flips: els.flipsInput.value,
  edgeId: els.edgeSelect.value,
  bet: els.betInput.value,
};
let setupConfirmed = false;

const rng = createRng();
const chart = createChart(els.chartHost);
const leadbar = createLeadBar(els.position);
const gamesbar = createGamesBar();
const fairbar = createFairBar();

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
  const input = wrap.querySelector("input, select");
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

function numberFrom(input) {
  const raw = input.value.trim();
  if (raw === "") return NaN;
  return Number(raw);
}

function readConfig() {
  const preset = HOUSE_EDGE_BY_ID.get(els.edgeSelect.value) ?? HOUSE_EDGE_BY_ID.get(DEFAULT_HOUSE_EDGE_ID);
  return {
    flips: numberFrom(els.flipsInput),
    edgePct: preset.edgePct,
    startingBet: numberFrom(els.betInput),
    edgeBet: preset.name,
  };
}

/** Validate the three setup values; paints errors and returns the config, or null. */
function validateSetup() {
  const config = readConfig();
  const { ok, errors } = validateConfig(config);
  paintErrors(errors);
  return ok ? config : null;
}

/* ------------------------------------------------------------------ */
/* Setup dialog                                                        */
/* ------------------------------------------------------------------ */

function saveAppliedInputs() {
  applied.flips = els.flipsInput.value;
  applied.edgeId = els.edgeSelect.value;
  applied.bet = els.betInput.value;
}

function restoreAppliedInputs() {
  els.flipsInput.value = applied.flips;
  els.edgeSelect.value = applied.edgeId;
  els.betInput.value = applied.bet;
  paintEdgeFace();
}

/** Lock the fields during a run; allow edits only while the sim is ready. */
function paintSetupDialog() {
  const phase = state.phase;
  const editable = phase === "ready";
  els.setupNote.hidden = editable;
  if (!editable) {
    els.setupNote.textContent =
      phase === "complete"
        ? "This run is complete. Start over to change settings and begin a fresh run."
        : "Settings are locked while a run is in progress. Start over to change them.";
  }
  els.setupTitle.textContent = editable ? "Set up your run" : "Run settings";
  els.setupSubmitBtn.hidden = !editable;
  els.setupStartOverBtn.hidden = editable;
  els.setupCancelBtn.textContent = editable ? "Cancel" : "Close";
  els.flipsInput.disabled = !editable;
  els.edgeSelect.disabled = !editable;
  els.betInput.disabled = !editable;
}

function openSetupDialog() {
  paintSetupDialog();
  if (!els.setupDialog.open) {
    els.setupDialog.showModal();
    // Land on the heading so opening doesn't immediately pop a phone keyboard or hit Close.
    els.setupTitle.focus({ preventScroll: true });
  }
}

function submitSetup(event) {
  event.preventDefault();
  if (state.phase !== "ready") return;
  const config = validateSetup();
  if (!config) {
    const invalid = els.setupForm.querySelector(".is-invalid input, .is-invalid select");
    invalid?.focus({ preventScroll: true });
    return;
  }
  saveAppliedInputs();
  setupConfirmed = true;
  els.setupDialog.close();
  els.flipBtn.focus({ preventScroll: true });
}

/** Dismissing without confirming restores the last applied values so Flip stays valid. */
function onSetupDialogClose() {
  if (setupConfirmed) {
    setupConfirmed = false;
    return;
  }
  if (state.phase === "ready") {
    restoreAppliedInputs();
    clearErrors();
    render();
  }
}

function startOverFromSetup() {
  newRun();
  clearErrors();
  paintSetupDialog();
  els.flipsInput.focus({ preventScroll: true });
}

/* ------------------------------------------------------------------ */
/* Run summary                                                         */
/* ------------------------------------------------------------------ */

const PAYPAL_CLIENT_ID =
  "BAAB1EXQzVUu948vIKHyNpUMfqtxfzZe-HdwyUDH5ZBNabrpH2UbRiEL1RfNlNXZEdhrmjcLAJdF72jVqk";
let paypalRequested = false;

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** Show the PayPal hosted button on first use so the normal sim makes no external requests. */
function mountDonation() {
  if (paypalRequested) return;
  paypalRequested = true;
  const fail = () => {
    els.donateStatus.textContent = "Donation button couldn’t load right now.";
    els.donateStatus.hidden = false;
  };
  const script = document.createElement("script");
  script.src = `https://www.paypal.com/sdk/js?client-id=${PAYPAL_CLIENT_ID}&components=hosted-buttons&enable-funding=venmo&currency=USD`;
  script.async = true;
  script.onload = () => {
    if (!window.paypal?.HostedButtons) {
      fail();
      return;
    }
    try {
      window.paypal.HostedButtons({ hostedButtonId: "6KB3XVW7PRYGL" }).render("#paypal-container-6KB3XVW7PRYGL");
    } catch {
      fail();
    }
  };
  script.onerror = fail;
  document.head.append(script);
}

function paintSummary() {
  const run = state.run;
  if (!run) return;
  const summary = summarize(run);
  const { playerWins, playerLosses } = summary;
  const { flips, startingBet, edgePct, edgeBet } = run.config;
  const math = summarizeEdge({ playerWins, playerLosses, startingBet, edgePct });
  const edgeName = edgeBet || "house edge";

  els.summaryIntro.textContent = `Over ${plural(flips, "flip")} at ${money(startingBet)} a flip, here’s how the ${edgePct.toFixed(2)}% edge (${edgeName}) added up.`;

  els.summaryActual.textContent = signedMoney(math.playerNetProfit);
  els.summaryActual.dataset.tone = profitTone(math.playerNetProfit);
  els.summaryActualNote.textContent = `${plural(playerWins, "win")} × ${signedMoney(math.winProfit)} and ${plural(playerLosses, "loss")} × ${signedMoney(-startingBet)} = ${signedMoney(math.playerNetProfit)}.`;

  els.summaryFair.textContent = signedMoney(math.fairNetProfit);
  els.summaryFair.dataset.tone = profitTone(math.fairNetProfit);
  els.summaryFairNote.textContent = `A fair win pays 2× your stake, so every win is ${signedMoney(startingBet)}: (${playerWins} − ${playerLosses}) × ${money(startingBet)} = ${signedMoney(math.fairNetProfit)}.`;

  els.summaryEdge.textContent = money(math.edgeCost);
  els.summaryEdgeNote.textContent =
    playerWins === 0
      ? `You didn’t win a flip this run, so the edge never got its cut — a loss costs the full ${money(startingBet)} either way.`
      : `Each win was shaded by ${money(math.winShade)}: ${plural(playerWins, "winning flip")} × ${money(math.winShade)} = ${money(math.edgeCost)}.`;

  els.summaryHowText.textContent = `On a fair coin flip, a ${money(startingBet)} bet pays 2× back: ${money(startingBet * 2)} on a win, for a ${signedMoney(startingBet)} profit. With the ${edgePct.toFixed(2)}% ${edgeName} edge, a win only returns ${money(math.winReturn)} — a ${signedMoney(math.winProfit)} profit, ${money(math.winShade)} less. A loss still costs the full ${money(startingBet)}. The house doesn’t need to win more flips; it just takes that shade on every win, and across a run it becomes the difference above.`;

  els.summaryExpected.textContent = `Over ${plural(flips, "flip")}, the edge was expected to take ${money(math.expectedHouseProfit)} (${flips} × ${money(startingBet)} × ${edgePct.toFixed(2)}%). This run it took ${money(math.edgeCost)}.`;
}

function openSummary() {
  if (state.phase !== "complete" || !state.run) return;
  paintSummary();
  mountDonation();
  if (!els.summaryDialog.open) {
    els.summaryDialog.showModal();
    // Land on the heading rather than Start Over, so a stray tap/Enter never wipes the run.
    els.summaryTitle.focus({ preventScroll: true });
  }
}

function startOverFromSummary() {
  if (els.summaryDialog.open) els.summaryDialog.close();
  newRun();
  openSetupDialog();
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
        totalStaked: 0,
        expectedHouseProfit: 0,
        playerNetProfit: 0,
        houseNetProfit: 0,
        playerWins: 0,
        playerLosses: 0,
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
  const fairProfit = fairNetProfit(summary.playerWins, summary.playerLosses, rangeFloorBet);
  const fairRange = computeRange(Math.abs(fairProfit), rangeFloorBet).range;

  const playerNet = last ? last.playerNetProfit : 0;
  const houseNet = last ? last.houseNetProfit : 0;

  chart.update({ rows, totalFlips, range, step, revealMs });

  els.chartHost.setAttribute(
    "aria-label",
    rows.length === 0
      ? `Net profit chart for ${totalFlips} flips. No flips yet.`
      : `Net profit chart after ${rows.length} of ${totalFlips} flips. You ${signedMoney(playerNet)}, house ${signedMoney(houseNet)}.`,
  );

  els.standingActualValue.textContent = profitStanding(playerNet);
  els.standingActualValue.dataset.tone = profitTone(playerNet);
  els.standingFairValue.textContent = profitStanding(fairProfit, { hypothetical: true });
  els.standingFairValue.dataset.tone = profitTone(fairProfit);

  leadbar.update({
    playerNetProfit: playerNet,
    houseNetProfit: houseNet,
    range,
  });

  fairbar.update({
    fairNetProfit: fairProfit,
    range: fairRange,
  });

  gamesbar.update({
    playerWins: summary.playerWins,
    houseWins: summary.playerLosses,
  });

  els.statStaked.textContent = wholeMoney(summary.totalStaked);
  els.statExpected.textContent = signedMoney(summary.expectedHouseProfit);
  paintRunMeta();

  renderControls(summary, totalFlips);
}

/** Compact reminder of the active (or previewed) setup settings. */
function paintRunMeta() {
  const preset = HOUSE_EDGE_BY_ID.get(els.edgeSelect.value) ?? HOUSE_EDGES[0];
  const run = state.run;
  const flips = run ? run.config.flips : previewFlips();
  const edgePct = run ? run.config.edgePct : preset.edgePct;
  const bet = run ? run.config.startingBet : previewBet();
  const runPreset = run ? HOUSE_EDGES.find((entry) => entry.name === run.config.edgeBet) : null;
  const short = runPreset?.short ?? (run ? run.config.edgeBet || preset.short : preset.short);
  const name = runPreset?.name ?? preset.name;
  els.runMeta.textContent = `${flips} flips · ${edgePct.toFixed(2)}% ${short} · $${bet} bet`;
  els.runMeta.title = `${flips} flips · ${name} (${edgePct.toFixed(2)}%) · $${bet} starting bet`;
}

function renderControls(summary, totalFlips) {
  const phase = state.phase;
  const ready = phase === "ready";
  const auto = phase === "auto";
  const paused = phase === "paused";
  const complete = phase === "complete";
  const canPick = ready || phase === "manual";

  // Setup values — including the starting bet — lock as soon as the first flip starts the run.
  els.flipsInput.disabled = !ready;
  els.edgeSelect.disabled = !ready;
  els.betInput.disabled = !ready;
  els.betLabel.textContent = "Starting bet";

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
  els.manualControls.hidden = auto || paused;
  els.autoLive.hidden = !(auto || paused);

  els.pauseBtn.textContent = paused ? "Resume" : "Pause";
  els.autoCount.textContent = `${summary.flipsDone} / ${totalFlips}`;
  els.progressBar.style.width = `${totalFlips > 0 ? (summary.flipsDone / totalFlips) * 100 : 0}%`;
  els.autoLiveLabel.textContent = paused
    ? `Paused · ${strategyLabel(state.autoStrategy)}`
    : `Auto-flip · ${strategyLabel(state.autoStrategy)}`;

  els.downloadBtn.disabled = summary.flipsDone === 0;
  els.summaryBtn.hidden = !complete;
  if (els.setupDialog.open) paintSetupDialog();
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
  clearErrors();

  showTicker(`${rowMessage(lastRow)} · Run complete`, toneFor(lastRow));
  render();

  // Keep keyboard focus in the flow when the button that had it just disappeared.
  const active = document.activeElement;
  if (!active || active === document.body || active === els.flipBtn || active === els.pauseBtn || active === els.finishBtn) {
    els.newRunBtn.focus({ preventScroll: true });
  }
  openSummary();
}

function pauseAuto() {
  if (state.phase !== "auto") return;
  cancelAutoLoop();
  state.phase = "paused";
  state.lastTs = null;
  showTicker("Paused. Resume when you’re ready.");
  render();
}

function resumeAuto() {
  if (state.phase !== "paused") return;
  state.phase = "auto";
  showTicker(`Resumed — ${money(state.run.config.startingBet)} per flip`, "");
  render();
  startAutoLoop();
}

function autoFinish() {
  if (state.phase !== "auto" && state.phase !== "paused") return;
  cancelAutoLoop();

  let last = null;
  while (!state.run.complete) {
    last = resolveFlip(state.run, { mode: "auto", strategy: state.autoStrategy });
  }
  finishRun(last);
}

function newRun() {
  if (!state.run) return;
  cancelAutoLoop();
  if (els.summaryDialog.open) els.summaryDialog.close();

  state.run = null;
  state.phase = "ready";
  state.lastTs = null;

  clearErrors();
  hideTicker();
  closeAutoMenu();
  setChartExpanded(false);
  render();
}

/** From a completed run, clear it first so the setup dialog can collect fresh settings. */
function newRunFromDock() {
  if (state.phase !== "complete") return;
  newRun();
  openSetupDialog();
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
  link.download = `house-edge-lab-${flips}-flips-${edgePct.toFixed(2)}-pct-edge.csv`;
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
  paintEdgeFace();
  if (state.errorsShown) {
    const { ok, errors } = validateConfig(readConfig());
    paintErrors(errors);
    state.errorsShown = !ok;
  }
  render();
}

function onBetCommit() {
  if (state.phase !== "ready") return;
  if (state.errorsShown) {
    paintErrors(validateConfig(readConfig()).errors);
  }
  render();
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
els.newRunBtn.addEventListener("click", newRunFromDock);
els.settingsBtn.addEventListener("click", openSetupDialog);
els.summaryBtn.addEventListener("click", openSummary);
els.summaryCloseBtn.addEventListener("click", () => els.summaryDialog.close());
els.summaryStartOverBtn.addEventListener("click", startOverFromSummary);
els.summaryDialog.addEventListener("close", () => {
  if (state.phase === "complete") els.summaryBtn.focus({ preventScroll: true });
});
els.downloadBtn.addEventListener("click", downloadCsv);

els.setupForm.addEventListener("submit", submitSetup);
els.setupDialog.addEventListener("close", onSetupDialogClose);
els.setupCancelBtn.addEventListener("click", () => els.setupDialog.close());
els.setupCloseBtn.addEventListener("click", () => els.setupDialog.close());
els.setupStartOverBtn.addEventListener("click", startOverFromSetup);
els.chartToggleBtn.addEventListener("click", () => {
  setChartExpanded(!els.chartSection.classList.contains("is-expanded"));
});

els.metricsToggle.addEventListener("click", () => {
  const expanded = els.metricsToggle.getAttribute("aria-expanded") === "true";
  els.metricsToggle.setAttribute("aria-expanded", String(!expanded));
  els.metricsPanel.classList.toggle("is-open", !expanded);
});

els.flipsInput.addEventListener("input", onSetupInput);
els.edgeSelect.addEventListener("change", onSetupInput);
els.betInput.addEventListener("input", onSetupInput);
els.betInput.addEventListener("change", onBetCommit);

// Keep focus rings and the chart crisp when the reduced-motion setting changes mid-session.
chart.update({});
paintPick();
render();
openSetupDialog();
