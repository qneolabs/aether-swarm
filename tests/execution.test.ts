import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import type {
  BroadcastReceipt,
  ExecutionApproval,
  ExecutionAuditEvent,
  ExecutionIntent,
  PreparedSimulation,
  SignedTransaction
} from "../src/domain/execution.js";
import type { RiskApproval } from "../src/domain/types.js";
import {
  GuardedExecutor,
  InMemoryReplayGuard,
  type ApprovalVerifier,
  type DetachedSigner,
  type ExecutionAuditSink,
  type TransactionBroadcaster,
  type TransactionSimulator
} from "../src/execution/guarded-executor.js";
import { createBuyIntent } from "../src/execution/intent.js";
import { DEFAULT_EXECUTION_POLICY, executionPolicyFingerprint, type ExecutionPolicy } from "../src/execution/policy.js";
import { SAMPLE_CANDIDATES } from "../src/data/sample-candidates.js";

const now = new Date("2026-09-05T12:01:00.000Z");
const risk: RiskApproval = {
  approved: true,
  positionSizeUsd: 25,
  stopLossPct: 0.15,
  reasons: ["test approval"]
};
const intent = createBuyIntent(SAMPLE_CANDIDATES[0]!, risk, now, "execution-test", 60, 75);
const digest = createHash("sha256").update("test-transaction").digest("hex");

function prepared(overrides: Partial<PreparedSimulation["receipt"]> = {}): PreparedSimulation {
  return {
    receipt: {
      intentId: intent.id,
      simulatedAt: now.toISOString(),
      slot: 123,
      recentBlockhash: "recent-blockhash",
      transactionDigest: digest,
      ok: true,
      errors: [],
      expectedOutputQuantity: 5_000,
      priceImpactBps: 20,
      estimatedFeeLamports: 10_000,
      computeUnits: 180_000,
      ...overrides
    },
    unsignedTransactionBase64: "dW5zaWduZWQ="
  };
}

function approval(policy: ExecutionPolicy, overrides: Partial<ExecutionApproval> = {}): ExecutionApproval {
  return {
    intentId: intent.id,
    transactionDigest: digest,
    policyFingerprint: executionPolicyFingerprint(policy),
    approvedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 30_000).toISOString(),
    approverIds: ["operator-a", "operator-b"],
    ...overrides
  };
}

class Audit implements ExecutionAuditSink {
  readonly events: ExecutionAuditEvent[] = [];
  async write(event: ExecutionAuditEvent): Promise<void> {
    this.events.push(event);
  }
}

function harness(policy: ExecutionPolicy, simulation = prepared(), approvalValid = true, broadcastFails = false) {
  let signCalls = 0;
  let broadcastCalls = 0;
  const simulator: TransactionSimulator = { async simulate() { return simulation; } };
  const verifier: ApprovalVerifier = { async verify() { return approvalValid; } };
  const signer: DetachedSigner = {
    async sign(candidateIntent, candidateSimulation): Promise<SignedTransaction> {
      signCalls += 1;
      return {
        intentId: candidateIntent.id,
        transactionDigest: candidateSimulation.receipt.transactionDigest,
        signerPublicKey: "isolated-signer-public-key",
        signedTransactionBase64: "c2lnbmVk"
      };
    }
  };
  const broadcaster: TransactionBroadcaster = {
    async broadcast(transaction): Promise<BroadcastReceipt> {
      broadcastCalls += 1;
      if (broadcastFails) throw new Error("simulated connection loss");
      return {
        intentId: transaction.intentId,
        transactionDigest: transaction.transactionDigest,
        signature: "solana-signature",
        submittedAt: now.toISOString(),
        rpcEndpointAlias: "primary"
      };
    }
  };
  const audit = new Audit();
  const executor = new GuardedExecutor(policy, simulator, verifier, signer, broadcaster, audit, new InMemoryReplayGuard(), () => now);
  return { executor, audit, calls: () => ({ signCalls, broadcastCalls }) };
}

test("default policy simulates but blocks all signing and broadcasting", async () => {
  const testHarness = harness(DEFAULT_EXECUTION_POLICY);
  const result = await testHarness.executor.execute(intent, risk, approval(DEFAULT_EXECUTION_POLICY));
  assert.equal(result.status, "blocked");
  assert.equal(result.simulation?.ok, true);
  assert.match(result.reasons.join(" "), /live execution gate is disabled/i);
  assert.deepEqual(testHarness.calls(), { signCalls: 0, broadcastCalls: 0 });
  assert.deepEqual(testHarness.audit.events.map((event) => event.type), ["execution_requested", "execution_blocked"]);
});

test("simulation safety limits block execution before approval or signing", async () => {
  const policy = { ...DEFAULT_EXECUTION_POLICY, liveExecutionEnabled: true };
  const testHarness = harness(policy, prepared({ priceImpactBps: 250 }));
  const result = await testHarness.executor.execute(intent, risk, approval(policy));
  assert.equal(result.status, "blocked");
  assert.match(result.reasons.join(" "), /price impact/i);
  assert.deepEqual(testHarness.calls(), { signCalls: 0, broadcastCalls: 0 });
});

test("approval must bind the exact intent, transaction, policy, and quorum", async () => {
  const policy = { ...DEFAULT_EXECUTION_POLICY, liveExecutionEnabled: true };
  const testHarness = harness(policy);
  const result = await testHarness.executor.execute(intent, risk, approval(policy, {
    transactionDigest: "0".repeat(64),
    approverIds: ["operator-a", "operator-a"]
  }));
  assert.equal(result.status, "blocked");
  assert.match(result.reasons.join(" "), /simulated transaction/i);
  assert.match(result.reasons.join(" "), /quorum/i);
  assert.deepEqual(testHarness.calls(), { signCalls: 0, broadcastCalls: 0 });
});

test("all independent gates can submit exactly one detached-signer transaction", async () => {
  const policy = { ...DEFAULT_EXECUTION_POLICY, liveExecutionEnabled: true };
  const testHarness = harness(policy);
  const executionApproval = approval(policy);
  const first = await testHarness.executor.execute(intent, risk, executionApproval);
  const replay = await testHarness.executor.execute(intent, risk, executionApproval);
  assert.equal(first.status, "submitted");
  assert.equal(first.receipt?.signature, "solana-signature");
  assert.equal(replay.status, "blocked");
  assert.match(replay.reasons.join(" "), /already been claimed/i);
  assert.deepEqual(testHarness.calls(), { signCalls: 1, broadcastCalls: 1 });
});

test("risk-approved amount must match the immutable execution intent", async () => {
  const policy = { ...DEFAULT_EXECUTION_POLICY, liveExecutionEnabled: true };
  const testHarness = harness(policy);
  const differentRisk = { ...risk, positionSizeUsd: 20 };
  const result = await testHarness.executor.execute(intent, differentRisk, approval(policy));
  assert.equal(result.status, "blocked");
  assert.match(result.reasons.join(" "), /does not match/i);
  assert.deepEqual(testHarness.calls(), { signCalls: 0, broadcastCalls: 0 });
});

test("ambiguous broadcast outcome requires reconciliation and cannot be replayed", async () => {
  const policy = { ...DEFAULT_EXECUTION_POLICY, liveExecutionEnabled: true };
  const testHarness = harness(policy, prepared(), true, true);
  const executionApproval = approval(policy);
  const first = await testHarness.executor.execute(intent, risk, executionApproval);
  const replay = await testHarness.executor.execute(intent, risk, executionApproval);
  assert.equal(first.status, "unknown");
  assert.match(first.reasons.join(" "), /reconciliation/i);
  assert.equal(replay.status, "blocked");
  assert.match(replay.reasons.join(" "), /already been claimed/i);
  assert.deepEqual(testHarness.calls(), { signCalls: 1, broadcastCalls: 1 });
  assert.ok(testHarness.audit.events.some((event) => event.type === "submission_unknown"));
});
