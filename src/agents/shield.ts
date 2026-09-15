import { DEFAULT_AGENT_THRESHOLDS, type AgentThresholds } from "../config/agent-thresholds.js";
import type { AgentFinding, TokenCandidate } from "../domain/types.js";
import { concentrationExceeds, requireOwnerAgreement } from "../domain/concentration.js";

export function runShield(
  candidate: TokenCandidate,
  thresholds: AgentThresholds["shield"] = DEFAULT_AGENT_THRESHOLDS.shield
): AgentFinding {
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
  let concentrationValid = true;
  let aboveThreshold = false;
  try {
    aboveThreshold = concentrationExceeds(requireOwnerAgreement(candidate.ownerConcentration, candidate.mint), thresholds.maxHolderConcentrationPct);
  } catch {
    concentrationValid = false;
    score -= 0.45;
    reasons.push("owner concentration evidence is unknown, invalid or incompatible");
  }
  if (aboveThreshold) {
    score -= 0.45;
    reasons.push(`top-holder concentration exceeds ${thresholds.maxHolderConcentrationPct}%`);
  }
  const liqRatio = candidate.liquidityUsd / Math.max(candidate.marketCapUsd, 1);
  if (liqRatio < thresholds.minLiquidityToMcap) {
    score -= 0.3;
    reasons.push(
      `liquidity-to-market-cap ratio is below ${(thresholds.minLiquidityToMcap * 100).toFixed(0)}%`
    );
  }
  if (reasons.length === 0) reasons.push("basic authority, concentration, and liquidity checks passed");
  score = Math.max(0, score);
  const authoritiesRevoked = candidate.mintAuthorityRevoked === true && candidate.freezeAuthorityRevoked === true;
  return { agent: "SHIELD", passed: authoritiesRevoked && concentrationValid && !aboveThreshold && score >= thresholds.passScore, score, reasons };
}
