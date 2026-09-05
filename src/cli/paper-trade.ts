import { resolve } from "node:path";
import { SwarmPipeline } from "../core/pipeline.js";
import { JsonlJournal } from "../core/journal.js";
import { SAMPLE_CANDIDATES } from "../data/sample-candidates.js";
import type { PortfolioState } from "../domain/types.js";

const portfolio: PortfolioState = {
  balanceUsd: 10_000,
  equityUsd: 10_000,
  dailyPnlUsd: 0,
  openExposureUsd: 0,
  killSwitch: false
};

const pipeline = new SwarmPipeline();
const journal = new JsonlJournal(resolve("runtime", "paper-trades.jsonl"));

console.log("Aether Swarm v0.1 — PAPER MODE ONLY\n");
for (const candidate of SAMPLE_CANDIDATES) {
  const result = pipeline.evaluate(candidate, portfolio);
  await journal.write({ timestamp: new Date().toISOString(), candidate: candidate.symbol, result });
  console.log(`${candidate.symbol}: ${result.idea.decision.toUpperCase()} (${(result.idea.confidence * 100).toFixed(1)}%)`);
  console.log(`  risk: ${result.risk.approved ? `$${result.risk.positionSizeUsd.toFixed(2)} paper position` : result.risk.reasons.join("; ")}`);
  if (result.fill) console.log(`  fill: ${result.fill.quantity.toFixed(4)} tokens @ $${result.fill.fillPriceUsd.toFixed(6)}`);
}

console.log("\nAudit journal: runtime/paper-trades.jsonl");
