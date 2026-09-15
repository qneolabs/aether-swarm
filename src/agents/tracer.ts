import { DEFAULT_AGENT_THRESHOLDS, type AgentThresholds } from "../config/agent-thresholds.js";
import type { AgentFinding, TokenCandidate } from "../domain/types.js";

export function runTracer(
  candidate: TokenCandidate,
  thresholds: AgentThresholds["tracer"] = DEFAULT_AGENT_THRESHOLDS.tracer
): AgentFinding {
  const reasons: string[] = [];
  let score = 1;
  if (candidate.deployerRugCount > 0) {
    score = 0;
    reasons.push(`deployer is linked to ${candidate.deployerRugCount} prior rug event(s)`);
  } else if (candidate.deployerSuccessfulLaunches === 0) {
    score = thresholds.noHistoryScore;
    reasons.push("deployer has no established successful-launch history");
  } else {
    reasons.push("deployer history contains successful launches and no known rugs");
  }
  return { agent: "TRACER", passed: candidate.deployerRugCount === 0 && score >= thresholds.passScore, score, reasons };
}
