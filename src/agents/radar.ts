import { DEFAULT_AGENT_THRESHOLDS, type AgentThresholds } from "../config/agent-thresholds.js";
import type { AgentFinding, TokenCandidate } from "../domain/types.js";

export function runRadar(
  candidate: TokenCandidate,
  thresholds: AgentThresholds["radar"] = DEFAULT_AGENT_THRESHOLDS.radar
): AgentFinding {
  const reasons: string[] = [];
  let score = 1;
  if (candidate.ageMinutes > thresholds.maxAgeMinutes) {
    score -= 0.25;
    reasons.push("launch is older than the configured discovery window");
  }
  if (candidate.liquidityUsd < thresholds.minLiquidityUsd) {
    score -= 0.5;
    reasons.push(`liquidity is below $${thresholds.minLiquidityUsd.toLocaleString("en-US")}`);
  }
  if (candidate.buySellRatio < thresholds.minBuySellRatio) {
    score -= 0.25;
    reasons.push("buy/sell ratio lacks positive momentum");
  }
  if (reasons.length === 0) reasons.push("fresh launch with sufficient liquidity and demand");
  score = Math.max(0, score);
  return { agent: "RADAR", passed: score >= thresholds.passScore, score, reasons };
}
