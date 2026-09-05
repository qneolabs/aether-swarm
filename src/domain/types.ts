export type Decision = "approved" | "rejected";

export interface TokenCandidate {
  mint: string;
  symbol: string;
  detectedAt: string;
  ageMinutes: number;
  priceUsd: number;
  liquidityUsd: number;
  marketCapUsd: number;
  holderConcentrationPct: number;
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
  killSwitch: boolean;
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
  idea: TradeIdea;
  risk: RiskApproval;
  fill?: PaperFill;
  exits: ExitLevel[];
}
