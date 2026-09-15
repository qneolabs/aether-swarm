import { DEFAULT_AGENT_THRESHOLDS, type AgentThresholds } from "../config/agent-thresholds.js";
import type { AgentFinding, TokenCandidate } from "../domain/types.js";

export function runCurve(
  candidate: TokenCandidate,
  thresholds: AgentThresholds["curve"] = DEFAULT_AGENT_THRESHOLDS.curve
): AgentFinding {
  const reasons: string[] = [];
  let score = 1;
  if (candidate.curveProgressPct < thresholds.minProgressPct) {
    score -= 0.35;
    reasons.push("bonding curve has too little confirmation");
  }
  if (candidate.curveProgressPct > thresholds.maxProgressPct) {
    score -= 0.45;
    reasons.push("bonding curve is late and vulnerable to exit liquidity");
  }
  if (candidate.marketCapUsd > thresholds.maxEarlyMarketCapUsd) {
    score -= 0.2;
    reasons.push("market cap is above the early-stage target");
  }
  if (reasons.length === 0) reasons.push("bonding curve is inside the configured entry window");
  score = Math.max(0, score);
  return { agent: "CURVE", passed: score >= thresholds.passScore, score, reasons };
}
