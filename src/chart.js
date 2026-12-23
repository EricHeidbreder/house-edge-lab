import { axisMoney, signedMoney } from "./format.js";
import { axisTickIndices, niceStep } from "./scale.js";

const SVG_NS = "http://www.w3.org/2000/svg";
let uid = 0;

function svgEl(name, attrs = {}) {
  const el = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  return el;
}

/**
 * Animated net-profit line chart (inline SVG).
 * The house line mirrors the player line across zero; both share a symmetric
 * dollar range with the lead bar so the two visuals read on the same scale.
 */
export function createChart(host) {
  const clipId = `chart-clip-${++uid}`;
  let W = 0;
  let H = 0;
  let g = null;
  let refs = null;
  let snapshot = { rows: [], totalFlips: 100, range: 50, step: 10 };
  let lastCount = 0;

  function geometry() {
    const { range } = snapshot;
    const tickChars = Math.max(axisMoney(-range).length, axisMoney(range).length);
    const minLeft = W < 430 ? 42 : 54;
    const left = Math.max(minLeft, Math.ceil(tickChars * 6.6 + 14));
    const right = W < 430 ? 10 : 18;
    const top = 30;
    const bottom = 34;
    return {
      L: left,
      R: right,
      T: top,
      B: bottom,
      pw: Math.max(10, W - left - right),
      ph: Math.max(10, H - top - bottom),
    };
  }

  function xOf(flip, geom) {
    return geom.L + (flip / Math.max(1, snapshot.totalFlips)) * geom.pw;
  }

  function yOf(value, geom) {
    const range = snapshot.range > 0 ? snapshot.range : 1;
    return geom.T + ((range - value) / (2 * range)) * geom.ph;
  }

  function build() {
    host.replaceChildren();

    const svg = svgEl("svg", {
      viewBox: `0 0 ${W} ${H}`,
      width: W,
      height: H,
      "aria-hidden": "true",
      focusable: "false",
    });

    const defs = svgEl("defs");
    const clip = svgEl("clipPath", { id: clipId });
    const clipRect = svgEl("rect", { x: 0, y: 0, width: 0, height: 0, class: "chart-clip-rect" });
    clip.append(clipRect);
    defs.append(clip);

    const grid = svgEl("g", { class: "chart-grid" });
    const lines = svgEl("g", { "clip-path": `url(#${clipId})` });
    const houseLine = svgEl("path", { class: "chart-line chart-line--house" });
    const playerLine = svgEl("path", { class: "chart-line chart-line--player" });
    lines.append(houseLine, playerLine);

    const houseDot = svgEl("circle", { class: "chart-dot chart-dot--house", r: 4.5, cx: 0, cy: 0 });
    const playerDot = svgEl("circle", { class: "chart-dot chart-dot--player", r: 4.5, cx: 0, cy: 0 });

    function makePill(kind) {
      const pill = svgEl("g", { class: `chart-tip-${kind}` });
      const rect = svgEl("rect", { rx: 2, height: 23, width: 0, x: 0, y: 0 });
      const text = svgEl("text", { "text-anchor": "middle" });
      pill.append(rect, text);
      return { pill, rect, text };
    }

    const housePill = makePill("house");
    const playerPill = makePill("player");

    svg.append(defs, grid, lines, houseDot, playerDot, housePill.pill, playerPill.pill);

    host.append(svg);
    refs = {
      svg,
      grid,
      clipRect,
      houseLine,
      playerLine,
      houseDot,
      playerDot,
      housePill,
      playerPill,
    };
  }

  function layoutGrid() {
    const geom = g;
    const { range, step, totalFlips } = snapshot;
    const count = Math.max(1, Math.round(range / step));

    refs.clipRect.setAttribute("x", geom.L - 3);
    refs.clipRect.setAttribute("y", geom.T - 8);
    refs.clipRect.setAttribute("height", geom.ph + 16);

    const bottom = geom.T + geom.ph;
    const right = W - geom.R;
    let html = "";

    // Short charts label every other gridline so the dollar ticks stay legible.
    const stride = geom.ph < 140 ? 2 : 1;
    for (const k of axisTickIndices(count, stride)) {
      const value = k * step;
      const y = yOf(value, geom).toFixed(2);
      html +=
        k === 0
          ? `<line class="chart-zero" x1="${geom.L}" y1="${y}" x2="${right}" y2="${y}"/>`
          : `<line class="chart-grid-line" x1="${geom.L}" y1="${y}" x2="${right}" y2="${y}"/>`;
      html += `<text class="chart-tick" x="${geom.L - 10}" y="${(Number(y) + 3.6).toFixed(2)}" text-anchor="end">${axisMoney(value)}</text>`;
    }

    const xStep = Math.max(1, niceStep(totalFlips / 5));
    for (let f = 0; f <= totalFlips + 1e-9; f += xStep) {
      const x = xOf(f, geom).toFixed(2);
      html += `<line class="chart-axis" x1="${x}" y1="${bottom}" x2="${x}" y2="${bottom + 4}"/>`;
      html += `<text class="chart-tick" x="${x}" y="${bottom + 19}" text-anchor="middle">${Math.round(f)}</text>`;
    }

    refs.grid.innerHTML = html;
  }

  function placePill(pillRef, text, endX, dotY, above) {
    const geom = g;
    const { rect, text: textEl } = pillRef;
    const height = 23;
    textEl.textContent = text;

    let width = 0;
    try {
      width = textEl.getComputedTextLength();
    } catch {
      width = 0;
    }
    if (!width) width = text.length * 6.7;
    width = Math.ceil(width) + 18;

    let x = endX - 8 - width;
    if (x < geom.L + 2) x = geom.L + 2;

    // Keep pills inside the plot so they never cover the axis tick labels.
    // If the preferred side has no room, flip to the other side of the dot.
    const plotBottom = geom.T + geom.ph;
    const roomAbove = dotY - 12 - height >= 2;
    const roomBelow = dotY + 12 + height <= plotBottom + 2;
    let placeAbove = above;
    if (above && !roomAbove) placeAbove = false;
    else if (!above && !roomBelow) placeAbove = true;
    let y = placeAbove ? dotY - 12 - height : dotY + 12;
    y = Math.max(2, Math.min(H - height - 2, y));

    rect.setAttribute("x", x.toFixed(2));
    rect.setAttribute("y", y.toFixed(2));
    rect.setAttribute("width", width);
    textEl.setAttribute("x", (x + width / 2).toFixed(2));
    textEl.setAttribute("y", (y + 15.9).toFixed(2));
  }

  function applyData({ instant, revealMs }) {
    const geom = g;
    const { rows } = snapshot;
    const count = rows.length;

    refs.svg.setAttribute("viewBox", `0 0 ${W} ${H}`);

    if (count === 0) {
      refs.houseLine.setAttribute("d", "");
      refs.playerLine.setAttribute("d", "");
      refs.houseDot.setAttribute("visibility", "hidden");
      refs.playerDot.setAttribute("visibility", "hidden");
      refs.housePill.pill.setAttribute("visibility", "hidden");
      refs.playerPill.pill.setAttribute("visibility", "hidden");
      setClipWidth(0, { instant: true, revealMs: 0 });
      lastCount = 0;
      return;
    }

    // Start every path at the origin (0 flips, $0) so the first point draws in from zero.
    const origin = `${geom.L.toFixed(2)} ${yOf(0, geom).toFixed(2)}`;
    const build = (key) => {
      let d = `M${origin}`;
      for (let i = 0; i < count; i++) {
        d += `L${xOf(i + 1, geom).toFixed(2)} ${yOf(rows[i][key], geom).toFixed(2)}`;
      }
      return d;
    };

    refs.houseLine.setAttribute("d", build("houseNetProfit"));
    refs.playerLine.setAttribute("d", build("playerNetProfit"));

    const endX = xOf(count, geom);
    const last = rows[count - 1];
    const p = last.playerNetProfit;
    const h = last.houseNetProfit;
    const playerY = yOf(p, geom);
    const houseY = yOf(h, geom);

    refs.houseDot.setAttribute("visibility", "visible");
    refs.playerDot.setAttribute("visibility", "visible");
    refs.houseDot.setAttribute("cx", endX.toFixed(2));
    refs.houseDot.setAttribute("cy", houseY.toFixed(2));
    refs.playerDot.setAttribute("cx", endX.toFixed(2));
    refs.playerDot.setAttribute("cy", playerY.toFixed(2));

    // An exact tie stacks both dots at zero: draw the house dot as a ring behind the player dot.
    refs.houseDot.setAttribute("r", p === h ? 7 : 4.5);

    const decimals = Number.isInteger(p) && Number.isInteger(h) ? 0 : 2;
    const playerAbove = p > h;
    refs.housePill.pill.setAttribute("visibility", "visible");
    refs.playerPill.pill.setAttribute("visibility", "visible");
    placePill(refs.housePill, `House ${signedMoney(h, decimals)}`, endX, houseY, !playerAbove);
    placePill(refs.playerPill, `You ${signedMoney(p, decimals)}`, endX, playerY, playerAbove);

    setClipWidth(endX - (geom.L - 3) + 2, {
      instant,
      revealMs,
    });
    lastCount = count;
  }

  function setClipWidth(target, { instant, revealMs }) {
    const rect = refs.clipRect;
    const width = Math.max(0, target);
    rect.setAttribute("width", width.toFixed(2));

    if (instant || !(revealMs > 0)) {
      rect.style.transition = "none";
      rect.style.width = `${width.toFixed(2)}px`;
      rect.getBoundingClientRect();
      rect.style.transition = "";
      rect.style.transitionDuration = "";
      return;
    }

    rect.style.transitionDuration = `${revealMs}ms`;
    rect.style.width = `${width.toFixed(2)}px`;
  }

  function update(next = {}) {
    const previous = snapshot;
    snapshot = { ...snapshot, ...next };

    const bounds = host.getBoundingClientRect();
    const w = Math.round(bounds.width);
    const h = Math.round(bounds.height);
    if (w < 40 || h < 40) return;

    const sizeChanged = w !== W || h !== H;
    const structural =
      previous.range !== snapshot.range ||
      previous.step !== snapshot.step ||
      previous.totalFlips !== snapshot.totalFlips;

    const revealMs = next.revealMs ?? 0;
    const count = snapshot.rows.length;

    if (!refs || sizeChanged) {
      W = w;
      H = h;
      g = geometry();
      build();
      layoutGrid();
      applyData({ instant: true, revealMs: 0 });
      return;
    }

    if (structural) {
      g = geometry();
      layoutGrid();
      applyData({ instant: true, revealMs: 0 });
      return;
    }

    const animate = revealMs > 0 && count > lastCount;
    applyData({ instant: !animate, revealMs });
  }

  const observer =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(() => update({}))
      : null;
  observer?.observe(host);

  return {
    update,
    destroy() {
      observer?.disconnect();
      host.replaceChildren();
      refs = null;
    },
  };
}
