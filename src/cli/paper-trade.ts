import { resolve } from "node:path";
import { SwarmPipeline } from "../core/pipeline.js";
import { HashChainedJournal, verifyJournal } from "../core/journal.js";
import { PaperBroker } from "../core/paper-broker.js";
import { loadConfig } from "../config/load-config.js";
import { loadLocalEnvironment } from "../config/local-env.js";
import { SAMPLE_CANDIDATES } from "../data/sample-candidates.js";
import type { PortfolioState } from "../domain/types.js";

const portfolio: PortfolioState = {
  balanceUsd: 10_000,
  equityUsd: 10_000,
  dailyPnlUsd: 0,
  openExposureUsd: 0,
  openPositionCount: 0,
  killSwitch: false
};

const config = loadConfig(await loadLocalEnvironment());
const broker = new PaperBroker(config.paperSlippageBps, config.paperFeeBps);
const referenceTime = new Date(Math.max(...SAMPLE_CANDIDATES.map((candidate) => Date.parse(candidate.observedAt))));
const pipeline = new SwarmPipeline(broker, config.risk, () => referenceTime);
const journalPath = resolve("runtime", "paper-trades-v2.jsonl");
const journal = await HashChainedJournal.open(journalPath);

console.log("Aether Swarm v0.3 — PAPER MODE ONLY\n");
for (const candidate of SAMPLE_CANDIDATES) {
  const result = pipeline.evaluate(candidate, portfolio);
  await journal.write({ candidate: candidate.symbol, result });
  console.log(`${candidate.symbol}: ${result.idea.decision.toUpperCase()} (${(result.idea.confidence * 100).toFixed(1)}%)`);
  console.log(`  risk: ${result.risk.approved ? `$${result.risk.positionSizeUsd.toFixed(2)} paper position` : result.risk.reasons.join("; ")}`);
  if (result.fill) console.log(`  fill: ${result.fill.quantity.toFixed(4)} tokens @ $${result.fill.fillPriceUsd.toFixed(6)}`);
}

const verification = await verifyJournal(journalPath);
console.log(`\nAudit journal: runtime/paper-trades-v2.jsonl (${verification.records} records, chain ${verification.valid ? "valid" : "INVALID"})`);
