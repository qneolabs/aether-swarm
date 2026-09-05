import { DEFAULT_RISK_LIMITS, type RiskLimits } from "./risk.js";

export interface AppConfig {
  risk: RiskLimits;
  paperSlippageBps: number;
  paperFeeBps: number;
  liveTradingEnabled: false;
}

function numberFromEnv(env: NodeJS.ProcessEnv, key: string, fallback: number, minimum: number, maximum: number): number {
  const raw = env[key];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < minimum || value > maximum) {
    throw new Error(`${key} must be a number between ${minimum} and ${maximum}`);
  }
  return value;
}

function integerFromEnv(env: NodeJS.ProcessEnv, key: string, fallback: number, minimum: number, maximum: number): number {
  const value = numberFromEnv(env, key, fallback, minimum, maximum);
  if (!Number.isInteger(value)) throw new Error(`${key} must be an integer`);
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const requestedLiveMode = env.LIVE_TRADING_ENABLED?.trim().toLowerCase();
  if (requestedLiveMode && requestedLiveMode !== "false" && requestedLiveMode !== "0") {
    throw new Error("LIVE_TRADING_ENABLED cannot be enabled in the supported v0.2 runtime");
  }
  const config: AppConfig = {
    risk: {
      maxDailyLossPct: numberFromEnv(env, "MAX_DAILY_LOSS_PCT", DEFAULT_RISK_LIMITS.maxDailyLossPct, 0.001, 0.25),
      maxPositionPct: numberFromEnv(env, "MAX_POSITION_PCT", DEFAULT_RISK_LIMITS.maxPositionPct, 0.001, 0.1),
      maxPortfolioExposurePct: numberFromEnv(env, "MAX_PORTFOLIO_EXPOSURE_PCT", DEFAULT_RISK_LIMITS.maxPortfolioExposurePct, 0.01, 0.5),
      maxOpenPositions: integerFromEnv(env, "MAX_OPEN_POSITIONS", DEFAULT_RISK_LIMITS.maxOpenPositions, 1, 50),
      riskPerTradePct: numberFromEnv(env, "RISK_PER_TRADE_PCT", DEFAULT_RISK_LIMITS.riskPerTradePct, 0.0001, 0.05),
      defaultStopLossPct: numberFromEnv(env, "DEFAULT_STOP_LOSS_PCT", DEFAULT_RISK_LIMITS.defaultStopLossPct, 0.01, 0.9),
      minConfidence: numberFromEnv(env, "MIN_CONFIDENCE", DEFAULT_RISK_LIMITS.minConfidence, 0.5, 1),
      maxCandidateAgeMinutes: numberFromEnv(env, "MAX_CANDIDATE_AGE_MINUTES", DEFAULT_RISK_LIMITS.maxCandidateAgeMinutes, 1, 1_440),
      maxDataStalenessMinutes: numberFromEnv(env, "MAX_DATA_STALENESS_MINUTES", DEFAULT_RISK_LIMITS.maxDataStalenessMinutes, 1, 120)
    },
    paperSlippageBps: numberFromEnv(env, "PAPER_SLIPPAGE_BPS", 80, 0, 5_000),
    paperFeeBps: numberFromEnv(env, "PAPER_FEE_BPS", 35, 0, 1_000),
    liveTradingEnabled: false
  };
  if (config.risk.maxPositionPct > config.risk.maxPortfolioExposurePct) {
    throw new Error("MAX_POSITION_PCT cannot exceed MAX_PORTFOLIO_EXPOSURE_PCT");
  }
  if (config.risk.riskPerTradePct > config.risk.maxPositionPct) {
    throw new Error("RISK_PER_TRADE_PCT cannot exceed MAX_POSITION_PCT");
  }
  return config;
}
