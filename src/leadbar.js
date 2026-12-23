import { axisMoney, signedMoney, signedWhole } from "./format.js";
import { leadFraction, netWins, winFraction } from "./scale.js";

/**
 * Paint the filled side and the knob for a center-anchored tug-of-war bar.
 * `fraction` is the knob position from 0 (far left, house) to 1 (far right, player).
 */
function paintBar({ fill, knob, fraction, side }) {
  const pct = fraction * 100;
  knob.style.left = `${pct.toFixed(2)}%`;

  if (side === "house") {
    fill.className = "leadbar-fill is-house";
    fill.style.left = `${pct.toFixed(2)}%`;
    fill.style.width = `${(50 - pct).toFixed(2)}%`;
  } else if (side === "player") {
    fill.className = "leadbar-fill is-player";
    fill.style.left = "50%";
    fill.style.width = `${(pct - 50).toFixed(2)}%`;
  } else {
    fill.className = "leadbar-fill";
    fill.style.left = "50%";
    fill.style.width = "0%";
  }
}

/**
 * Tug-of-war lead bar plus the "right now" headline.
 * The bar is symmetric around zero: the house pulls left, the player pulls right,
 * using the same dollar range as the line chart.
 */
export function createLeadBar(root) {
  const title = root.querySelector("#positionTitle");
  const leaderName = root.querySelector("#leaderName");
  const leaderAmount = root.querySelector("#leaderAmount");
  const houseLabel = root.querySelector("#housePosition");
  const playerLabel = root.querySelector("#playerPosition");
  const track = root.querySelector("#leadTrack");
  const fill = root.querySelector("#leadFill");
  const knob = root.querySelector("#leadKnob");
  const scaleMin = root.querySelector("#scaleMin");
  const scaleMax = root.querySelector("#scaleMax");

  track.setAttribute("role", "img");

  function update({ playerNetProfit, houseNetProfit, leader, range }) {
    if (leader === "Player") {
      leaderName.textContent = "You’re ahead";
      // Leading space keeps the accessible text readable; flex gap controls the visual spacing.
      leaderAmount.textContent = ` ${signedMoney(playerNetProfit)}`;
      title.dataset.leader = "player";
    } else if (leader === "House") {
      leaderName.textContent = "House is ahead";
      leaderAmount.textContent = ` ${signedMoney(houseNetProfit)}`;
      title.dataset.leader = "house";
    } else {
      leaderName.textContent = "All square";
      leaderAmount.textContent = "";
      title.dataset.leader = "tie";
    }

    houseLabel.textContent = `House ${signedMoney(houseNetProfit)}`;
    playerLabel.textContent = `You ${signedMoney(playerNetProfit)}`;

    paintBar({
      fill,
      knob,
      fraction: leadFraction(playerNetProfit, range),
      side: playerNetProfit > 0 ? "player" : playerNetProfit < 0 ? "house" : "tie",
    });

    scaleMin.textContent = axisMoney(-range);
    scaleMax.textContent = axisMoney(range);
    track.setAttribute(
      "aria-label",
      `Lead bar: you ${signedMoney(playerNetProfit)}, house ${signedMoney(houseNetProfit)}. Scale ${axisMoney(-range)} to ${axisMoney(range)}.`,
    );
  }

  return { update };
}

/**
 * Second tug-of-war under the dollar bar: games won (flips won) by the player vs the house.
 * Knob sits at even wins and is pulled toward whoever has more, so a player can be ahead
 * on games while the dollar bar still points to the house.
 */
export function createGamesBar() {
  const houseLabel = document.getElementById("houseWins");
  const playerLabel = document.getElementById("playerWins");
  const track = document.getElementById("gamesTrack");
  const fill = document.getElementById("gamesFill");
  const knob = document.getElementById("gamesKnob");
  const knobValue = document.getElementById("gamesKnobValue");

  track.setAttribute("role", "img");

  function update({ playerWins, houseWins }) {
    houseLabel.textContent = `House ${houseWins}`;
    playerLabel.textContent = `You ${playerWins}`;

    const fraction = winFraction(playerWins, houseWins);
    const side = fraction > 0.5 ? "player" : fraction < 0.5 ? "house" : "tie";
    paintBar({ fill, knob, fraction, side });

    const margin = netWins(playerWins, houseWins);
    const text = signedWhole(margin);
    knob.dataset.tone = margin > 0 ? "player" : margin < 0 ? "house" : "tie";
    knobValue.textContent = text;
    knobValue.classList.toggle("is-compact", text.length >= 4);

    const total = playerWins + houseWins;
    const standing =
      margin > 0
        ? `you lead by ${margin} win${margin === 1 ? "" : "s"}`
        : margin < 0
          ? `house leads by ${Math.abs(margin)} win${Math.abs(margin) === 1 ? "" : "s"}`
          : "wins are level";
    track.setAttribute(
      "aria-label",
      total === 0
        ? "Games won bar: no flips yet."
        : `Games won bar: you won ${playerWins} of ${total}, house won ${houseWins}; ${standing}.`,
    );
  }

  return { update };
}

/**
 * Hypothetical dollar bar: net profit if every win paid the full 2× stake (no house edge).
 * Centered on $0 and symmetric around its own dollar range, mirroring the real dollar bar.
 */
export function createFairBar() {
  const houseLabel = document.getElementById("fairHouse");
  const playerLabel = document.getElementById("fairPlayer");
  const track = document.getElementById("fairTrack");
  const fill = document.getElementById("fairFill");
  const knob = document.getElementById("fairKnob");

  track.setAttribute("role", "img");

  function update({ fairNetProfit, range }) {
    houseLabel.textContent = `House ${signedMoney(-fairNetProfit)}`;
    playerLabel.textContent = `You ${signedMoney(fairNetProfit)}`;

    paintBar({
      fill,
      knob,
      fraction: leadFraction(fairNetProfit, range),
      side: fairNetProfit > 0 ? "player" : fairNetProfit < 0 ? "house" : "tie",
    });

    track.setAttribute(
      "aria-label",
      fairNetProfit === 0
        ? `Fair win rate bar: without the house edge you would break even. Scale ${axisMoney(-range)} to ${axisMoney(range)}.`
        : `Fair win rate bar: without the house edge you would ${fairNetProfit > 0 ? "win" : "lose"} ${signedMoney(Math.abs(fairNetProfit))}. Scale ${axisMoney(-range)} to ${axisMoney(range)}.`,
    );
  }

  return { update };
}
