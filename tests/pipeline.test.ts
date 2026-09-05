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
  openPositionCount: 0,
  killSwitch: false
};

function pipeline(): SwarmPipeline {
  return new SwarmPipeline(undefined, undefined, () => new Date("2026-09-05T12:01:00.000Z"));
}

test("safe sample clears the agent and risk pipeline", () => {
  const result = pipeline().evaluate(SAMPLE_CANDIDATES[0]!, healthyPortfolio);
  assert.equal(result.idea.decision, "approved");
  assert.equal(result.risk.approved, true);
  assert.equal(result.risk.positionSizeUsd, 200);
  assert.equal(result.fill?.mode, "paper");
});

test("unsafe sample is rejected by mandatory safety agents", () => {
  const result = pipeline().evaluate(SAMPLE_CANDIDATES[1]!, healthyPortfolio);
  assert.equal(result.idea.decision, "rejected");
  assert.equal(result.risk.approved, false);
  assert.equal(result.fill, undefined);
});

test("kill switch prevents paper execution", () => {
  const result = pipeline().evaluate(SAMPLE_CANDIDATES[0]!, {
    ...healthyPortfolio,
    killSwitch: true
  });
  assert.equal(result.risk.approved, false);
  assert.match(result.risk.reasons.join(" "), /kill switch/i);
});

test("stale and duplicate candidates fail closed", () => {
  const duplicatePipeline = pipeline();
  const first = duplicatePipeline.evaluate(SAMPLE_CANDIDATES[0]!, healthyPortfolio);
  const duplicate = duplicatePipeline.evaluate(SAMPLE_CANDIDATES[0]!, healthyPortfolio);
  assert.equal(first.preflight.passed, true);
  assert.equal(duplicate.preflight.passed, false);
  assert.match(duplicate.preflight.reasons.join(" "), /already been evaluated/i);

  const stale = new SwarmPipeline(undefined, undefined, () => new Date("2026-09-05T14:00:00.000Z"))
    .evaluate(SAMPLE_CANDIDATES[0]!, healthyPortfolio);
  assert.equal(stale.preflight.passed, false);
  assert.match(stale.preflight.reasons.join(" "), /stale/i);
});

test("open-position cap prevents additional exposure", () => {
  const result = pipeline().evaluate(SAMPLE_CANDIDATES[0]!, {
    ...healthyPortfolio,
    openPositionCount: 5
  });
  assert.equal(result.risk.approved, false);
  assert.match(result.risk.reasons.join(" "), /open-position count/i);
});

test("priority fee conversion uses micro-lamports correctly", () => {
  const estimate = estimatePriorityFee(200_000, 50_000);
  assert.equal(estimate.totalLamports, 10_000);
  assert.equal(estimate.totalSol, 0.00001);
});
