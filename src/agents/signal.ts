import { DEFAULT_AGENT_THRESHOLDS, type AgentThresholds } from "../config/agent-thresholds.js";
import type { AgentFinding, TokenCandidate } from "../domain/types.js";

export function runSignal(
  candidate: TokenCandidate,
  thresholds: AgentThresholds["signal"] = DEFAULT_AGENT_THRESHOLDS.signal
): AgentFinding {
  const normalized = Math.min(candidate.socialMentions24h / thresholds.mentionScale, 1);
  const passed = normalized >= thresholds.passNormalized;
  return {
    agent: "SIGNAL",
    passed,
    score: normalized,
    reasons: [passed ? "social activity clears the minimum threshold" : "social activity is sparse"]
  };
}
