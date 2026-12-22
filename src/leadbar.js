import { axisMoney, signedMoney } from "./format.js";
import { leadFraction } from "./scale.js";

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

    const pct = leadFraction(playerNetProfit, range) * 100;
    knob.style.left = `${pct.toFixed(2)}%`;

    if (playerNetProfit < 0) {
      fill.className = "leadbar-fill is-house";
      fill.style.left = `${pct.toFixed(2)}%`;
      fill.style.width = `${(50 - pct).toFixed(2)}%`;
    } else if (playerNetProfit > 0) {
      fill.className = "leadbar-fill is-player";
      fill.style.left = "50%";
      fill.style.width = `${(pct - 50).toFixed(2)}%`;
    } else {
      fill.className = "leadbar-fill";
      fill.style.left = "50%";
      fill.style.width = "0%";
    }

    scaleMin.textContent = axisMoney(-range);
    scaleMax.textContent = axisMoney(range);
    track.setAttribute(
      "aria-label",
      `Lead bar: you ${signedMoney(playerNetProfit)}, house ${signedMoney(houseNetProfit)}. Scale ${axisMoney(-range)} to ${axisMoney(range)}.`,
    );
  }

  return { update };
}
