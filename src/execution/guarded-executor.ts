import type {
  BroadcastReceipt,
  ExecutionApproval,
  ExecutionAuditEvent,
  ExecutionIntent,
  ExecutionResult,
  PreparedSimulation,
  SignedTransaction,
  SimulationReceipt
} from "../domain/execution.js";
import type { RiskApproval } from "../domain/types.js";
import { executionPolicyFingerprint, validateExecutionPolicy, type ExecutionPolicy } from "./policy.js";

export interface TransactionSimulator {
  simulate(intent: ExecutionIntent): Promise<PreparedSimulation>;
}

export interface ApprovalVerifier {
  verify(approval: ExecutionApproval): Promise<boolean>;
}

export interface DetachedSigner {
  sign(intent: ExecutionIntent, prepared: PreparedSimulation): Promise<SignedTransaction>;
}

export interface TransactionBroadcaster {
  broadcast(transaction: SignedTransaction): Promise<BroadcastReceipt>;
}

export interface ExecutionAuditSink {
  write(event: ExecutionAuditEvent): Promise<void>;
}

export interface ReplayGuard {
  claim(key: string): Promise<boolean>;
}

export class InMemoryReplayGuard implements ReplayGuard {
  private readonly claimed = new Set<string>();

  async claim(key: string): Promise<boolean> {
    if (this.claimed.has(key)) return false;
    this.claimed.add(key);
    return true;
  }
}

function intentReasons(intent: ExecutionIntent, risk: RiskApproval, policy: ExecutionPolicy, now: Date): string[] {
  const reasons: string[] = [];
  const createdAt = Date.parse(intent.createdAt);
  const expiresAt = Date.parse(intent.expiresAt);
  if (!risk.approved) reasons.push("risk manager did not approve this order");
  if (Math.abs(risk.positionSizeUsd - intent.notionalUsd) > 0.01) reasons.push("intent notional does not match the risk-approved size");
  if (!Number.isFinite(intent.notionalUsd) || intent.notionalUsd <= 0) reasons.push("intent notional must be positive");
  if (intent.notionalUsd > policy.maxOrderNotionalUsd) reasons.push("intent exceeds the independent execution notional cap");
  if (!Number.isFinite(intent.referencePriceUsd) || intent.referencePriceUsd <= 0) reasons.push("intent reference price must be positive");
  if (!Number.isFinite(intent.maxSlippageBps) || intent.maxSlippageBps <= 0 || intent.maxSlippageBps > policy.maxSlippageBps) {
    reasons.push("intent slippage exceeds the execution policy");
  }
  if (!intent.id || !intent.mint || !intent.symbol) reasons.push("intent identity is incomplete");
  if (!Number.isFinite(createdAt) || !Number.isFinite(expiresAt)) reasons.push("intent timestamps are invalid");
  else {
    if (createdAt > now.getTime() + 1_000) reasons.push("intent was created in the future");
    if (expiresAt <= now.getTime()) reasons.push("intent has expired");
    if (expiresAt <= createdAt) reasons.push("intent expiration must follow creation");
  }
  return reasons;
}

function simulationReasons(intent: ExecutionIntent, simulation: SimulationReceipt, policy: ExecutionPolicy, now: Date): string[] {
  const reasons: string[] = [];
  const simulatedAt = Date.parse(simulation.simulatedAt);
  if (simulation.intentId !== intent.id) reasons.push("simulation does not belong to the execution intent");
  if (!simulation.ok || simulation.errors.length > 0) reasons.push("transaction simulation failed");
  if (!Number.isFinite(simulatedAt)) reasons.push("simulation timestamp is invalid");
  else {
    const ageMs = now.getTime() - simulatedAt;
    if (ageMs < -1_000) reasons.push("simulation timestamp is in the future");
    if (ageMs > policy.maxSimulationAgeSeconds * 1_000) reasons.push("transaction simulation is stale");
  }
  if (!Number.isInteger(simulation.slot) || simulation.slot <= 0) reasons.push("simulation slot is invalid");
  if (!simulation.recentBlockhash) reasons.push("simulation is missing a recent blockhash");
  if (!/^[a-f0-9]{64}$/i.test(simulation.transactionDigest)) reasons.push("transaction digest is invalid");
  if (!Number.isFinite(simulation.expectedOutputQuantity) || simulation.expectedOutputQuantity <= 0) reasons.push("simulation output must be positive");
  if (!Number.isFinite(simulation.priceImpactBps) || simulation.priceImpactBps < 0 || simulation.priceImpactBps > policy.maxPriceImpactBps) {
    reasons.push("simulated price impact exceeds the execution policy");
  }
  if (!Number.isInteger(simulation.estimatedFeeLamports) || simulation.estimatedFeeLamports < 0 || simulation.estimatedFeeLamports > policy.maxPriorityFeeLamports) {
    reasons.push("simulated fee exceeds the execution policy");
  }
  if (!Number.isInteger(simulation.computeUnits) || simulation.computeUnits <= 0 || simulation.computeUnits > policy.maxComputeUnits) {
    reasons.push("simulated compute usage exceeds the execution policy");
  }
  return reasons;
}

function approvalReasons(
  approval: ExecutionApproval,
  intent: ExecutionIntent,
  simulation: SimulationReceipt,
  policy: ExecutionPolicy,
  now: Date
): string[] {
  const reasons: string[] = [];
  if (approval.intentId !== intent.id) reasons.push("approval does not belong to the execution intent");
  if (approval.transactionDigest !== simulation.transactionDigest) reasons.push("approval is not bound to the simulated transaction");
  if (approval.policyFingerprint !== executionPolicyFingerprint(policy)) reasons.push("approval was issued for a different execution policy");
  const approvedAt = Date.parse(approval.approvedAt);
  const expiresAt = Date.parse(approval.expiresAt);
  if (!Number.isFinite(approvedAt) || !Number.isFinite(expiresAt)) reasons.push("approval timestamps are invalid");
  else {
    if (approvedAt > now.getTime() + 1_000) reasons.push("approval timestamp is in the future");
    if (expiresAt <= now.getTime()) reasons.push("execution approval has expired");
    if (expiresAt <= approvedAt) reasons.push("approval expiration must follow approval time");
  }
  const uniqueApprovers = new Set(approval.approverIds.map((id) => id.trim().toLowerCase()).filter(Boolean));
  if (uniqueApprovers.size < policy.minApprovers) reasons.push("execution approval does not satisfy quorum");
  return reasons;
}

export class GuardedExecutor {
  constructor(
    private readonly policy: ExecutionPolicy,
    private readonly simulator: TransactionSimulator,
    private readonly approvalVerifier: ApprovalVerifier,
    private readonly signer: DetachedSigner,
    private readonly broadcaster: TransactionBroadcaster,
    private readonly audit: ExecutionAuditSink,
    private readonly replayGuard: ReplayGuard = new InMemoryReplayGuard(),
    private readonly now: () => Date = () => new Date()
  ) {
    validateExecutionPolicy(policy);
  }

  async execute(intent: ExecutionIntent, risk: RiskApproval, approval: ExecutionApproval): Promise<ExecutionResult> {
    const requestedAt = this.now();
    await this.audit.write({ type: "execution_requested", timestamp: requestedAt.toISOString(), intentId: intent.id });
    const initialReasons = intentReasons(intent, risk, this.policy, requestedAt);
    if (initialReasons.length > 0) return this.block(intent.id, initialReasons, requestedAt);

    let prepared: PreparedSimulation;
    try {
      prepared = await this.simulator.simulate(intent);
    } catch {
      return this.block(intent.id, ["transaction simulator was unavailable"], this.now());
    }
    const simulatedAt = this.now();
    const simulation = prepared.receipt;
    const simulatedReasons = [
      ...intentReasons(intent, risk, this.policy, simulatedAt),
      ...simulationReasons(intent, simulation, this.policy, simulatedAt)
    ];
    if (!prepared.unsignedTransactionBase64) simulatedReasons.push("simulator did not return an unsigned transaction");
    if (!this.policy.liveExecutionEnabled) simulatedReasons.push("live execution gate is disabled");
    if (simulatedReasons.length > 0) return this.block(intent.id, [...new Set(simulatedReasons)], simulatedAt, simulation);

    let verified = false;
    let verifierUnavailable = false;
    try {
      verified = await this.approvalVerifier.verify(approval);
    } catch {
      verifierUnavailable = true;
    }
    const authorizedAt = this.now();
    const approvalChecks = approvalReasons(approval, intent, simulation, this.policy, authorizedAt);
    if (verifierUnavailable) approvalChecks.push("approval verifier was unavailable");
    else if (!verified) approvalChecks.push("execution approval signature is invalid");
    if (approvalChecks.length > 0) return this.block(intent.id, approvalChecks, authorizedAt, simulation);

    const replayKey = `${intent.id}:${simulation.transactionDigest}`;
    if (!await this.replayGuard.claim(replayKey)) return this.block(intent.id, ["execution intent has already been claimed"], authorizedAt, simulation);

    await this.audit.write({
      type: "signing_authorized",
      timestamp: authorizedAt.toISOString(),
      intentId: intent.id,
      transactionDigest: simulation.transactionDigest
    });

    let signed: SignedTransaction;
    try {
      signed = await this.signer.sign(intent, prepared);
    } catch {
      return this.block(intent.id, ["detached signing failed"], this.now(), simulation);
    }
    if (signed.intentId !== intent.id || signed.transactionDigest !== simulation.transactionDigest || !signed.signerPublicKey || !signed.signedTransactionBase64) {
      return this.block(intent.id, ["detached signer returned an invalid transaction envelope"], this.now(), simulation);
    }

    const preBroadcastAt = this.now();
    const preBroadcastReasons = [
      ...intentReasons(intent, risk, this.policy, preBroadcastAt),
      ...approvalReasons(approval, intent, simulation, this.policy, preBroadcastAt)
    ];
    if (preBroadcastReasons.length > 0) {
      return this.block(intent.id, [...new Set(preBroadcastReasons)], preBroadcastAt, simulation);
    }

    let receipt: BroadcastReceipt;
    try {
      receipt = await this.broadcaster.broadcast(signed);
    } catch {
      return this.unknown(intent.id, simulation, this.now(), "broadcaster response was ambiguous; reconciliation is required");
    }
    if (receipt.intentId !== intent.id || receipt.transactionDigest !== simulation.transactionDigest || !receipt.signature) {
      return this.unknown(intent.id, simulation, this.now(), "broadcaster returned an invalid receipt; reconciliation is required");
    }
    await this.audit.write({
      type: "transaction_submitted",
      timestamp: this.now().toISOString(),
      intentId: intent.id,
      transactionDigest: simulation.transactionDigest,
      signature: receipt.signature
    });
    return { status: "submitted", reasons: ["all execution gates passed"], simulation, receipt };
  }

  private async block(intentId: string, reasons: string[], now: Date, simulation?: SimulationReceipt): Promise<ExecutionResult> {
    await this.audit.write({
      type: "execution_blocked",
      timestamp: now.toISOString(),
      intentId,
      ...(simulation ? { transactionDigest: simulation.transactionDigest } : {}),
      reasons
    });
    return { status: "blocked", reasons, ...(simulation ? { simulation } : {}) };
  }

  private async unknown(intentId: string, simulation: SimulationReceipt, now: Date, reason: string): Promise<ExecutionResult> {
    await this.audit.write({
      type: "submission_unknown",
      timestamp: now.toISOString(),
      intentId,
      transactionDigest: simulation.transactionDigest,
      reasons: [reason]
    });
    return { status: "unknown", reasons: [reason], simulation };
  }
}
