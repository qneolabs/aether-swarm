import type { AgentFinding, TokenCandidate } from "../domain/types.js";

export function runRadar(candidate: TokenCandidate): AgentFinding {
  const reasons: string[] = [];
  let score = 1;
  if (candidate.ageMinutes > 60) {
    score -= 0.25;
    reasons.push("launch is older than the configured discovery window");
  }
  if (candidate.liquidityUsd < 10_000) {
    score -= 0.5;
    reasons.push("liquidity is below $10,000");
  }
  if (candidate.buySellRatio < 1.1) {
    score -= 0.25;
    reasons.push("buy/sell ratio lacks positive momentum");
  }
  if (reasons.length === 0) reasons.push("fresh launch with sufficient liquidity and demand");
  score = Math.max(0, score);
  return { agent: "RADAR", passed: score >= 0.65, score, reasons };
}
