import type { TokenCandidate } from "../domain/types.js";
import { syntheticOwnerAgreement, SYNTHETIC_MINT, SYNTHETIC_RISK_MINT } from "./synthetic-concentration.js";

export const SAMPLE_CANDIDATES: TokenCandidate[] = [
  {
    mint: SYNTHETIC_MINT,
    symbol: "AETH",
    detectedAt: "2026-09-05T11:47:00.000Z",
    observedAt: "2026-09-05T12:00:50.000Z",
    ageMinutes: 14,
    priceUsd: 0.0042,
    liquidityUsd: 48_000,
    marketCapUsd: 310_000,
    ownerConcentration: syntheticOwnerAgreement(SYNTHETIC_MINT, "2026-09-05T12:00:50.000Z", 21),
    mintAuthorityRevoked: true,
    freezeAuthorityRevoked: true,
    deployerRugCount: 0,
    deployerSuccessfulLaunches: 2,
    curveProgressPct: 43,
    buySellRatio: 1.8,
    socialMentions24h: 240
  },
  {
    mint: SYNTHETIC_RISK_MINT,
    symbol: "RUGX",
    detectedAt: "2026-09-05T11:57:00.000Z",
    observedAt: "2026-09-05T12:01:00.000Z",
    ageMinutes: 4,
    priceUsd: 0.0008,
    liquidityUsd: 6_000,
    marketCapUsd: 900_000,
    ownerConcentration: syntheticOwnerAgreement(SYNTHETIC_RISK_MINT, "2026-09-05T12:01:00.000Z", 62),
    mintAuthorityRevoked: false,
    freezeAuthorityRevoked: false,
    deployerRugCount: 3,
    deployerSuccessfulLaunches: 0,
    curveProgressPct: 94,
    buySellRatio: 0.7,
    socialMentions24h: 1_200
  }
];
