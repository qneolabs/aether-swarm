import type { TokenCandidate } from "../domain/types.js";

export const SAMPLE_CANDIDATES: TokenCandidate[] = [
  {
    mint: "DemoMintSafe1111111111111111111111111111111",
    symbol: "AETH",
    detectedAt: "2026-09-05T11:47:00.000Z",
    observedAt: "2026-09-05T12:00:50.000Z",
    ageMinutes: 14,
    priceUsd: 0.0042,
    liquidityUsd: 48_000,
    marketCapUsd: 310_000,
    holderConcentrationPct: 21,
    mintAuthorityRevoked: true,
    freezeAuthorityRevoked: true,
    deployerRugCount: 0,
    deployerSuccessfulLaunches: 2,
    curveProgressPct: 43,
    buySellRatio: 1.8,
    socialMentions24h: 240
  },
  {
    mint: "DemoMintRisk1111111111111111111111111111111",
    symbol: "RUGX",
    detectedAt: "2026-09-05T11:57:00.000Z",
    observedAt: "2026-09-05T12:01:00.000Z",
    ageMinutes: 4,
    priceUsd: 0.0008,
    liquidityUsd: 6_000,
    marketCapUsd: 900_000,
    holderConcentrationPct: 62,
    mintAuthorityRevoked: false,
    freezeAuthorityRevoked: false,
    deployerRugCount: 3,
    deployerSuccessfulLaunches: 0,
    curveProgressPct: 94,
    buySellRatio: 0.7,
    socialMentions24h: 1_200
  }
];
