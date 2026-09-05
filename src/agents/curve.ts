import type { AgentFinding, TokenCandidate } from "../domain/types.js";

export function runCurve(candidate: TokenCandidate): AgentFinding {
  const reasons: string[] = [];
  let score = 1;
  if (candidate.curveProgressPct < 8) {
    score -= 0.35;
    reasons.push("bonding curve has too little confirmation");
  }
  if (candidate.curveProgressPct > 85) {
    score -= 0.45;
    reasons.push("bonding curve is late and vulnerable to exit liquidity");
  }
  if (candidate.marketCapUsd > 2_000_000) {
    score -= 0.2;
    reasons.push("market cap is above the early-stage target");
  }
  if (reasons.length === 0) reasons.push("bonding curve is inside the configured entry window");
  score = Math.max(0, score);
  return { agent: "CURVE", passed: score >= 0.65, score, reasons };
}
