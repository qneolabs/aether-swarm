import type { PortfolioState, RiskApproval, TradeIdea } from "../domain/types.js";
import type { RiskLimits } from "../config/risk.js";

export function runRiskManager(idea: TradeIdea, portfolio: PortfolioState, limits: RiskLimits): RiskApproval {
  const reasons: string[] = [];
  if (portfolio.balanceUsd <= 0 || portfolio.equityUsd <= 0) reasons.push("portfolio balance and equity must be positive");
  if (portfolio.openExposureUsd < 0 || portfolio.openPositionCount < 0) reasons.push("portfolio exposure and position count cannot be negative");
  if (idea.decision !== "approved") reasons.push("CORTEX rejected the trade idea");
  if (portfolio.killSwitch) reasons.push("portfolio kill switch is active");

  const dailyLossLimitUsd = portfolio.balanceUsd * limits.maxDailyLossPct;
  if (portfolio.dailyPnlUsd <= -dailyLossLimitUsd) reasons.push("hard daily loss limit reached");

  const maxExposureUsd = portfolio.equityUsd * limits.maxPortfolioExposurePct;
  if (portfolio.openExposureUsd >= maxExposureUsd) reasons.push("maximum portfolio exposure reached");
  if (portfolio.openPositionCount >= limits.maxOpenPositions) reasons.push("maximum open-position count reached");

  const maxPositionUsd = portfolio.equityUsd * limits.maxPositionPct;
  const stopBasedSizeUsd = (portfolio.equityUsd * limits.riskPerTradePct) / limits.defaultStopLossPct;
  const remainingExposureUsd = Math.max(0, maxExposureUsd - portfolio.openExposureUsd);
  const positionSizeUsd = Math.max(0, Math.min(maxPositionUsd, stopBasedSizeUsd, remainingExposureUsd));
  if (positionSizeUsd <= 0) reasons.push("calculated position size is zero");

  return {
    approved: reasons.length === 0,
    positionSizeUsd: reasons.length === 0 ? Number(positionSizeUsd.toFixed(2)) : 0,
    stopLossPct: limits.defaultStopLossPct,
    reasons: reasons.length ? reasons : ["hard limits and position sizing checks passed"]
  };
}
