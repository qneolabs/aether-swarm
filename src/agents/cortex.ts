import type { AgentFinding, TokenCandidate, TradeIdea } from "../domain/types.js";

const WEIGHTS: Record<AgentFinding["agent"], number> = {
  RADAR: 0.15,
  SHIELD: 0.3,
  TRACER: 0.25,
  CURVE: 0.2,
  SIGNAL: 0.1
};

export function runCortex(candidate: TokenCandidate, findings: AgentFinding[], minimum: number): TradeIdea {
  const confidence = findings.reduce((sum, finding) => sum + finding.score * WEIGHTS[finding.agent], 0);
  const safetyFailure = findings.some((finding) =>
    (finding.agent === "SHIELD" || finding.agent === "TRACER") && !finding.passed
  );
  const decision = confidence >= minimum && !safetyFailure ? "approved" : "rejected";
  const reasons = [
    `weighted confidence ${(confidence * 100).toFixed(1)}%`,
    ...(safetyFailure ? ["mandatory safety agent rejected the candidate"] : []),
    ...(confidence < minimum ? [`confidence is below ${(minimum * 100).toFixed(0)}%`] : [])
  ];
  return { candidate, findings, confidence, decision, reasons };
}
