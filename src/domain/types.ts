import type { OwnerConcentrationAgreement } from "./concentration.js";
export type Decision = "approved" | "rejected";

export interface TokenCandidate {
  mint: string;
  symbol: string;
  detectedAt: string;
  observedAt: string;
  ageMinutes: number;
  priceUsd: number;
  liquidityUsd: number;
  marketCapUsd: number;
  ownerConcentration: OwnerConcentrationAgreement;
  mintAuthorityRevoked: boolean;
  freezeAuthorityRevoked: boolean;
  deployerRugCount: number;
  deployerSuccessfulLaunches: number;
  curveProgressPct: number;
  buySellRatio: number;
  socialMentions24h: number;
}

export interface AgentFinding {
  agent: "RADAR" | "SHIELD" | "TRACER" | "CURVE" | "SIGNAL";
  passed: boolean;
  score: number;
  reasons: string[];
}

export interface TradeIdea {
  candidate: TokenCandidate;
  findings: AgentFinding[];
  confidence: number;
  decision: Decision;
  reasons: string[];
}

export interface PortfolioState {
  balanceUsd: number;
  equityUsd: number;
  dailyPnlUsd: number;
  openExposureUsd: number;
  openPositionCount: number;
  killSwitch: boolean;
}

export interface PreflightCheck {
  passed: boolean;
  reasons: string[];
}

export interface RiskApproval {
  approved: boolean;
  positionSizeUsd: number;
  stopLossPct: number;
  reasons: string[];
}

export interface PaperFill {
  id: string;
  mint: string;
  symbol: string;
  side: "buy";
  quantity: number;
  requestedPriceUsd: number;
  fillPriceUsd: number;
  notionalUsd: number;
  feeUsd: number;
  slippageBps: number;
  filledAt: string;
  mode: "paper";
}

export interface ExitLevel {
  gainPct: number;
  sellPct: number;
}

export interface PipelineResult {
  preflight: PreflightCheck;
  idea: TradeIdea;
  risk: RiskApproval;
  fill?: PaperFill;
  exits: ExitLevel[];
}

export interface MarketBar {
  timestamp: string;
  openUsd: number;
  highUsd: number;
  lowUsd: number;
  closeUsd: number;
}

export interface BacktestScenario {
  name: string;
  candidate: TokenCandidate;
  bars: MarketBar[];
}

export type BacktestExitReason = "agent_rejection" | "risk_rejection" | "stop_loss" | "exit_ladder" | "end_of_data";

export interface BacktestTrade {
  scenario: string;
  symbol: string;
  entered: boolean;
  exitReason: BacktestExitReason;
  entryNotionalUsd: number;
  grossProceedsUsd: number;
  totalFeesUsd: number;
  netPnlUsd: number;
  returnPct: number;
}

export interface BacktestSummary {
  scenarioCount: number;
  enteredCount: number;
  rejectedCount: number;
  winCount: number;
  lossCount: number;
  winRate: number;
  totalPnlUsd: number;
  maxDrawdownUsd: number;
}

export interface BacktestReport {
  generatedAt: string;
  trades: BacktestTrade[];
  summary: BacktestSummary;
}
