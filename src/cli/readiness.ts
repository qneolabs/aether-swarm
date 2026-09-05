import { createHash } from "node:crypto";
import { SwarmPipeline } from "../core/pipeline.js";
import { DenyAllApprovalVerifier, DisabledBroadcaster, DisabledSigner } from "../execution/disabled-adapters.js";
import { GuardedExecutor, type ExecutionAuditSink, type TransactionSimulator } from "../execution/guarded-executor.js";
import { createBuyIntent } from "../execution/intent.js";
import { DEFAULT_EXECUTION_POLICY, executionPolicyFingerprint } from "../execution/policy.js";
import { SAMPLE_CANDIDATES } from "../data/sample-candidates.js";
import type { ExecutionApproval } from "../domain/execution.js";
import type { PortfolioState } from "../domain/types.js";

const now = new Date("2026-09-05T12:01:00.000Z");
const portfolio: PortfolioState = {
  balanceUsd: 10_000,
  equityUsd: 10_000,
  dailyPnlUsd: 0,
  openExposureUsd: 0,
  openPositionCount: 0,
  killSwitch: false
};
const result = new SwarmPipeline(undefined, undefined, () => now).evaluate(SAMPLE_CANDIDATES[0]!, portfolio);
const executionRisk = {
  ...result.risk,
  positionSizeUsd: Math.min(result.risk.positionSizeUsd, DEFAULT_EXECUTION_POLICY.maxOrderNotionalUsd)
};
const intent = createBuyIntent(SAMPLE_CANDIDATES[0]!, executionRisk, now, "readiness", 60, 100);
const digest = createHash("sha256").update("readiness-transaction").digest("hex");
const simulator: TransactionSimulator = {
  async simulate(candidateIntent) {
    return {
      receipt: {
        intentId: candidateIntent.id,
        simulatedAt: now.toISOString(),
        slot: 1,
        recentBlockhash: "readiness-blockhash",
        transactionDigest: digest,
        ok: true,
        errors: [],
        expectedOutputQuantity: 1,
        priceImpactBps: 25,
        estimatedFeeLamports: 10_000,
        computeUnits: 200_000
      },
      unsignedTransactionBase64: "cmVhZGluZXNz"
    };
  }
};
const events: string[] = [];
const audit: ExecutionAuditSink = {
  async write(event) {
    events.push(event.type);
  }
};
const approval: ExecutionApproval = {
  intentId: intent.id,
  transactionDigest: digest,
  policyFingerprint: executionPolicyFingerprint(DEFAULT_EXECUTION_POLICY),
  approvedAt: now.toISOString(),
  expiresAt: new Date(now.getTime() + 30_000).toISOString(),
  approverIds: ["operator-a", "operator-b"]
};
const executor = new GuardedExecutor(
  DEFAULT_EXECUTION_POLICY,
  simulator,
  new DenyAllApprovalVerifier(),
  new DisabledSigner(),
  new DisabledBroadcaster(),
  audit,
  undefined,
  () => now
);
const execution = await executor.execute(intent, executionRisk, approval);

console.log(JSON.stringify({
  version: "0.3.0",
  decisionPipelineApproved: result.risk.approved,
  simulationAccepted: execution.simulation?.ok ?? false,
  liveExecutionEnabled: DEFAULT_EXECUTION_POLICY.liveExecutionEnabled,
  executionStatus: execution.status,
  reasons: execution.reasons,
  signerConfigured: false,
  broadcasterConfigured: false,
  auditEvents: events
}, null, 2));
