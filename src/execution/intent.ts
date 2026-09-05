import { createHash } from "node:crypto";
import type { ExecutionIntent } from "../domain/execution.js";
import type { RiskApproval, TokenCandidate } from "../domain/types.js";

export function createBuyIntent(
  candidate: TokenCandidate,
  risk: RiskApproval,
  now = new Date(),
  nonce = "default",
  lifetimeSeconds = 60,
  maxSlippageBps = 100
): ExecutionIntent {
  if (!risk.approved || risk.positionSizeUsd <= 0) throw new Error("risk approval is required before creating an execution intent");
  if (!Number.isFinite(lifetimeSeconds) || lifetimeSeconds <= 0 || lifetimeSeconds > 300) {
    throw new Error("execution intent lifetime must be between 1 and 300 seconds");
  }
  if (!Number.isFinite(maxSlippageBps) || maxSlippageBps <= 0) throw new Error("maximum slippage must be positive");
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + lifetimeSeconds * 1_000).toISOString();
  const id = createHash("sha256").update(JSON.stringify({
    mint: candidate.mint,
    symbol: candidate.symbol,
    side: "buy",
    notionalUsd: risk.positionSizeUsd,
    referencePriceUsd: candidate.priceUsd,
    maxSlippageBps,
    createdAt,
    expiresAt,
    nonce
  })).digest("hex");
  return {
    id,
    mint: candidate.mint,
    symbol: candidate.symbol,
    side: "buy",
    notionalUsd: risk.positionSizeUsd,
    referencePriceUsd: candidate.priceUsd,
    maxSlippageBps,
    createdAt,
    expiresAt
  };
}
