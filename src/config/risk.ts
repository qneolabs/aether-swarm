export interface RiskLimits {
  maxDailyLossPct: number;
  maxPositionPct: number;
  maxPortfolioExposurePct: number;
  maxOpenPositions: number;
  riskPerTradePct: number;
  defaultStopLossPct: number;
  minConfidence: number;
  maxCandidateAgeMinutes: number;
  maxDataStalenessMinutes: number;
}

export const DEFAULT_RISK_LIMITS: RiskLimits = Object.freeze({
  maxDailyLossPct: 0.05,
  maxPositionPct: 0.02,
  maxPortfolioExposurePct: 0.1,
  maxOpenPositions: 5,
  riskPerTradePct: 0.005,
  defaultStopLossPct: 0.15,
  minConfidence: 0.72,
  maxCandidateAgeMinutes: 60,
  maxDataStalenessMinutes: 10
});
