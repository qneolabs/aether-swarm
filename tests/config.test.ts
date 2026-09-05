import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config/load-config.js";
import { parseLocalEnv } from "../src/config/local-env.js";

test("configuration uses conservative defaults", () => {
  const config = loadConfig({});
  assert.equal(config.risk.maxPositionPct, 0.02);
  assert.equal(config.risk.maxOpenPositions, 5);
  assert.equal(config.paperSlippageBps, 80);
  assert.equal(config.liveTradingEnabled, false);
});

test("local env parser accepts only known non-duplicated keys", () => {
  const parsed = parseLocalEnv("# local only\nHELIUS_API_KEY='helius-test-key'\nJUPITER_API_KEY=jup_test_key\n");
  assert.equal(parsed.HELIUS_API_KEY, "helius-test-key");
  assert.equal(parsed.JUPITER_API_KEY, "jup_test_key");
  assert.throws(() => parseLocalEnv("UNKNOWN_SECRET=value"), /unsupported/i);
  assert.throws(() => parseLocalEnv("HELIUS_API_KEY=a\nHELIUS_API_KEY=b"), /duplicate/i);
});

test("configuration rejects unsafe or malformed values", () => {
  assert.throws(() => loadConfig({ MAX_POSITION_PCT: "0.8" }), /MAX_POSITION_PCT/);
  assert.throws(() => loadConfig({ MIN_CONFIDENCE: "not-a-number" }), /MIN_CONFIDENCE/);
  assert.throws(() => loadConfig({ MAX_OPEN_POSITIONS: "2.5" }), /integer/);
  assert.throws(() => loadConfig({ MAX_POSITION_PCT: "0.08", MAX_PORTFOLIO_EXPOSURE_PCT: "0.05" }), /cannot exceed/);
  assert.throws(() => loadConfig({ LIVE_TRADING_ENABLED: "true" }), /cannot be enabled/);
});
