import type { AgentFinding, TokenCandidate } from "../domain/types.js";

export function runShield(candidate: TokenCandidate): AgentFinding {
  const reasons: string[] = [];
  let score = 1;
  if (!candidate.mintAuthorityRevoked) {
    score -= 0.55;
    reasons.push("mint authority remains active");
  }
  if (!candidate.freezeAuthorityRevoked) {
    score -= 0.35;
    reasons.push("freeze authority remains active");
  }
  if (candidate.holderConcentrationPct > 35) {
    score -= 0.45;
    reasons.push("top-holder concentration exceeds 35%");
  }
  if (candidate.liquidityUsd / Math.max(candidate.marketCapUsd, 1) < 0.08) {
    score -= 0.3;
    reasons.push("liquidity-to-market-cap ratio is below 8%");
  }
  if (reasons.length === 0) reasons.push("basic authority, concentration, and liquidity checks passed");
  score = Math.max(0, score);
  return { agent: "SHIELD", passed: score >= 0.75, score, reasons };
}
