import test from "node:test";
import assert from "node:assert/strict";
import { SwarmPipeline } from "../src/core/pipeline.js";
import { estimatePriorityFee } from "../src/core/priority-fee.js";
import { SAMPLE_CANDIDATES } from "../src/data/sample-candidates.js";
import type { PortfolioState } from "../src/domain/types.js";

const healthyPortfolio: PortfolioState = {
  balanceUsd: 10_000,
  equityUsd: 10_000,
  dailyPnlUsd: 0,
  openExposureUsd: 0,
  killSwitch: false
};

test("safe sample clears the agent and risk pipeline", () => {
  const result = new SwarmPipeline().evaluate(SAMPLE_CANDIDATES[0]!, healthyPortfolio);
  assert.equal(result.idea.decision, "approved");
  assert.equal(result.risk.approved, true);
  assert.equal(result.risk.positionSizeUsd, 200);
  assert.equal(result.fill?.mode, "paper");
});

test("unsafe sample is rejected by mandatory safety agents", () => {
  const result = new SwarmPipeline().evaluate(SAMPLE_CANDIDATES[1]!, healthyPortfolio);
  assert.equal(result.idea.decision, "rejected");
  assert.equal(result.risk.approved, false);
  assert.equal(result.fill, undefined);
});

test("kill switch prevents paper execution", () => {
  const result = new SwarmPipeline().evaluate(SAMPLE_CANDIDATES[0]!, {
    ...healthyPortfolio,
    killSwitch: true
  });
  assert.equal(result.risk.approved, false);
  assert.match(result.risk.reasons.join(" "), /kill switch/i);
});

test("priority fee conversion uses micro-lamports correctly", () => {
  const estimate = estimatePriorityFee(200_000, 50_000);
  assert.equal(estimate.totalLamports, 10_000);
  assert.equal(estimate.totalSol, 0.00001);
});
