import type { AgentFinding, TokenCandidate } from "../domain/types.js";

export function runSignal(candidate: TokenCandidate): AgentFinding {
  const normalized = Math.min(candidate.socialMentions24h / 500, 1);
  const passed = normalized >= 0.2;
  return {
    agent: "SIGNAL",
    passed,
    score: normalized,
    reasons: [passed ? "social activity clears the minimum threshold" : "social activity is sparse"]
  };
}
