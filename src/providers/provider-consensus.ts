import type { HeliusChainSnapshot } from "./helius-asset-client.js";
import type { JupiterResearchSnapshot } from "./jupiter-token-client.js";

export interface ProviderConsensus {
  mint: string;
  priceUsd: number;
  liquidityUsd: number;
  marketCapUsd: number;
  buySellRatio: number;
  holderConcentrationPct: number;
  mintAuthorityRevoked: boolean;
  freezeAuthorityRevoked: boolean;
  sourceSlots: { helius: number; jupiterPrice: number };
}

export function requireProviderConsensus(
  jupiter: JupiterResearchSnapshot,
  helius: HeliusChainSnapshot,
  maxConcentrationDifferencePct = 5
): ProviderConsensus {
  if (jupiter.mint !== helius.mint) throw new Error("Helius and Jupiter snapshots identify different mints");
  if (![jupiter.holderConcentrationPct, helius.holderConcentrationPct].every((value) => Number.isFinite(value) && value >= 0 && value <= 100)) {
    throw new Error("provider holder concentration is outside the valid percentage range");
  }
  if (jupiter.mintAuthorityRevoked !== helius.mintAuthorityRevoked) {
    throw new Error("Helius and Jupiter disagree on mint authority state");
  }
  if (jupiter.freezeAuthorityRevoked !== helius.freezeAuthorityRevoked) {
    throw new Error("Helius and Jupiter disagree on freeze authority state");
  }
  const concentrationDifference = Math.abs(jupiter.holderConcentrationPct - helius.holderConcentrationPct);
  if (!Number.isFinite(maxConcentrationDifferencePct) || maxConcentrationDifferencePct < 0) {
    throw new Error("provider consensus tolerance is invalid");
  }
  if (concentrationDifference > maxConcentrationDifferencePct) {
    throw new Error("Helius and Jupiter holder concentration values exceed the allowed difference");
  }
  if (jupiter.suspicious) throw new Error("Jupiter marked the token as suspicious");
  return {
    mint: jupiter.mint,
    priceUsd: jupiter.priceUsd,
    liquidityUsd: jupiter.liquidityUsd,
    marketCapUsd: jupiter.marketCapUsd,
    buySellRatio: jupiter.buySellRatio,
    holderConcentrationPct: Math.max(jupiter.holderConcentrationPct, helius.holderConcentrationPct),
    mintAuthorityRevoked: jupiter.mintAuthorityRevoked,
    freezeAuthorityRevoked: jupiter.freezeAuthorityRevoked,
    sourceSlots: { helius: helius.slot, jupiterPrice: jupiter.priceBlockId }
  };
}
