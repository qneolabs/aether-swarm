import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { SwarmPipeline } from "../core/pipeline.js";
import { HashChainedJournal, verifyJournal } from "../core/journal.js";
import { ShadowTrader } from "../core/shadow-trader.js";
import { FileReplayGuard } from "../execution/file-replay-guard.js";
import { assembleCandidate, type CandidateObservationBundle } from "../providers/candidate-assembler.js";
import type { PortfolioState } from "../domain/types.js";

interface RecordedCandidateFixture {
  referenceTime: string;
  bundle: CandidateObservationBundle;
}

const fixture = JSON.parse(await readFile(resolve("fixtures", "providers", "candidate-observations-owner-v1.json"), "utf8")) as RecordedCandidateFixture;
const referenceTime = new Date(fixture.referenceTime);
if (!Number.isFinite(referenceTime.getTime())) throw new Error("recorded candidate fixture has an invalid reference time");
const candidate = assembleCandidate(fixture.bundle, referenceTime);
const portfolio: PortfolioState = {
  balanceUsd: 10_000,
  equityUsd: 10_000,
  dailyPnlUsd: 0,
  openExposureUsd: 0,
  openPositionCount: 0,
  killSwitch: false
};
const journalPath = resolve("runtime", "shadow-trades-v1.jsonl");
const journal = await HashChainedJournal.open(journalPath);
const trader = new ShadowTrader(
  { async observe() { return candidate; } },
  new SwarmPipeline(undefined, undefined, () => referenceTime),
  new FileReplayGuard(resolve("runtime", "shadow-claims"), () => referenceTime),
  journal,
  () => referenceTime
);
const evaluation = await trader.evaluate(candidate.mint, portfolio);
const verification = await verifyJournal(journalPath);

console.log(JSON.stringify({
  version: "0.3.0",
  mode: "shadow",
  provider: "synthetic-complete-owner-replay-v1",
  status: evaluation.status,
  decision: evaluation.result?.idea.decision ?? null,
  riskApproved: evaluation.result?.risk.approved ?? false,
  paperFillCreated: Boolean(evaluation.result?.fill),
  liveSigningEnabled: false,
  journal: { path: "runtime/shadow-trades-v1.jsonl", records: verification.records, valid: verification.valid }
}, null, 2));
