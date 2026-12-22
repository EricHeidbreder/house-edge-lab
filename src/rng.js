/**
 * Random float in [0, 1) for the page's coin flips and Random strategy.
 * Uses the browser's cryptographic source when present so every bit is unbiased;
 * falls back to Math.random in constrained environments.
 */
export function createRng() {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    const buffer = new Uint32Array(1);
    return function cryptoRng() {
      cryptoObj.getRandomValues(buffer);
      return buffer[0] / 4294967296;
    };
  }
  return Math.random;
}
