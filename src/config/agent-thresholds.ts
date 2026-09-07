/** Tunable scoring thresholds for research agents (not execution policy). */

export interface AgentThresholds {
  radar: {
    maxAgeMinutes: number;
    minLiquidityUsd: number;
    minBuySellRatio: number;
    passScore: number;
  };
  shield: {
    maxHolderConcentrationPct: number;
    minLiquidityToMcap: number;
    passScore: number;
  };
  tracer: {
    passScore: number;
    noHistoryScore: number;
  };
  curve: {
    minProgressPct: number;
    maxProgressPct: number;
    maxEarlyMarketCapUsd: number;
    passScore: number;
  };
  signal: {
    mentionScale: number;
    passNormalized: number;
  };
}

export const DEFAULT_AGENT_THRESHOLDS: AgentThresholds = Object.freeze({
  radar: Object.freeze({
    maxAgeMinutes: 60,
    minLiquidityUsd: 10_000,
    minBuySellRatio: 1.1,
    passScore: 0.65
  }),
  shield: Object.freeze({
    maxHolderConcentrationPct: 35,
    minLiquidityToMcap: 0.08,
    passScore: 0.75
  }),
  tracer: Object.freeze({
    passScore: 0.7,
    noHistoryScore: 0.7
  }),
  curve: Object.freeze({
    minProgressPct: 8,
    maxProgressPct: 85,
    maxEarlyMarketCapUsd: 2_000_000,
    passScore: 0.65
  }),
  signal: Object.freeze({
    mentionScale: 500,
    passNormalized: 0.2
  })
});
