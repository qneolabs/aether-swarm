export interface RiskLimits {
  maxDailyLossPct: number;
  maxPositionPct: number;
  maxPortfolioExposurePct: number;
  riskPerTradePct: number;
  defaultStopLossPct: number;
  minConfidence: number;
}

export const DEFAULT_RISK_LIMITS: RiskLimits = Object.freeze({
  maxDailyLossPct: 0.05,
  maxPositionPct: 0.02,
  maxPortfolioExposurePct: 0.1,
  riskPerTradePct: 0.005,
  defaultStopLossPct: 0.15,
  minConfidence: 0.72
});
