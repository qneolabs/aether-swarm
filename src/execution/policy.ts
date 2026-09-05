import { createHash } from "node:crypto";
import type { SolanaCluster } from "../domain/execution.js";

export interface ExecutionPolicy {
  liveExecutionEnabled: boolean;
  cluster: SolanaCluster;
  maxOrderNotionalUsd: number;
  maxSlippageBps: number;
  maxPriceImpactBps: number;
  maxPriorityFeeLamports: number;
  maxComputeUnits: number;
  maxSimulationAgeSeconds: number;
  minApprovers: number;
}

export const DEFAULT_EXECUTION_POLICY: ExecutionPolicy = Object.freeze({
  liveExecutionEnabled: false,
  cluster: "mainnet-beta",
  maxOrderNotionalUsd: 50,
  maxSlippageBps: 100,
  maxPriceImpactBps: 100,
  maxPriorityFeeLamports: 50_000,
  maxComputeUnits: 500_000,
  maxSimulationAgeSeconds: 30,
  minApprovers: 2
});

export function validateExecutionPolicy(policy: ExecutionPolicy): void {
  const positiveValues = [
    policy.maxOrderNotionalUsd,
    policy.maxSlippageBps,
    policy.maxPriceImpactBps,
    policy.maxPriorityFeeLamports,
    policy.maxComputeUnits,
    policy.maxSimulationAgeSeconds,
    policy.minApprovers
  ];
  if (positiveValues.some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new Error("execution policy limits must be positive finite numbers");
  }
  if (!Number.isInteger(policy.maxPriorityFeeLamports) || !Number.isInteger(policy.maxComputeUnits)) {
    throw new Error("execution compute and fee limits must be integers");
  }
  if (!Number.isInteger(policy.minApprovers)) throw new Error("minimum approvers must be an integer");
  if (policy.maxSlippageBps > 1_000 || policy.maxPriceImpactBps > 1_000) {
    throw new Error("execution price protections cannot exceed 10%");
  }
}

export function executionPolicyFingerprint(policy: ExecutionPolicy): string {
  validateExecutionPolicy(policy);
  return createHash("sha256").update(JSON.stringify({
    liveExecutionEnabled: policy.liveExecutionEnabled,
    cluster: policy.cluster,
    maxOrderNotionalUsd: policy.maxOrderNotionalUsd,
    maxSlippageBps: policy.maxSlippageBps,
    maxPriceImpactBps: policy.maxPriceImpactBps,
    maxPriorityFeeLamports: policy.maxPriorityFeeLamports,
    maxComputeUnits: policy.maxComputeUnits,
    maxSimulationAgeSeconds: policy.maxSimulationAgeSeconds,
    minApprovers: policy.minApprovers
  })).digest("hex");
}
