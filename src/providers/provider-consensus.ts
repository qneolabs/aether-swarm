import type { HeliusChainSnapshot } from "./helius-asset-client.js";
import type { JupiterResearchSnapshot } from "./jupiter-token-client.js";
import { requireOwnerAgreement, type OwnerConcentrationAgreement } from "../domain/concentration.js";

export interface ProviderConsensus {
  mint: string;
  priceUsd: number;
  liquidityUsd: number;
  marketCapUsd: number;
  buySellRatio: number;
  ownerConcentration: OwnerConcentrationAgreement;
  mintAuthorityRevoked: boolean;
  freezeAuthorityRevoked: boolean;
  sourceSlots: { helius: number; jupiterPrice: number };
}

export function requireProviderConsensus(
  jupiter: JupiterResearchSnapshot,
  helius: HeliusChainSnapshot,
  maxConcentrationDifferencePct = 5,
  now = new Date()
): ProviderConsensus {
  if (jupiter.mint !== helius.mint) throw new Error("Helius and Jupiter snapshots identify different mints");
  if (jupiter.mintAuthorityRevoked === null || jupiter.freezeAuthorityRevoked === null || jupiter.suspicious === null) {
    throw new Error("Jupiter safety attestations are incomplete");
  }
  if (jupiter.mintAuthorityRevoked !== helius.mintAuthorityRevoked) {
    throw new Error("Helius and Jupiter disagree on mint authority state");
  }
  if (jupiter.freezeAuthorityRevoked !== helius.freezeAuthorityRevoked) {
    throw new Error("Helius and Jupiter disagree on freeze authority state");
  }
  if (jupiter.suspicious) throw new Error("Jupiter marked the token as suspicious");
  const ownerConcentration: OwnerConcentrationAgreement = {
    schemaVersion: 1, observations: [jupiter.ownerConcentration, helius.ownerConcentration]
  };
  requireOwnerAgreement(ownerConcentration, jupiter.mint, now, maxConcentrationDifferencePct);
  return {
    mint: jupiter.mint,
    priceUsd: jupiter.priceUsd,
    liquidityUsd: jupiter.liquidityUsd,
    marketCapUsd: jupiter.marketCapUsd,
    buySellRatio: jupiter.buySellRatio,
    ownerConcentration,
    mintAuthorityRevoked: jupiter.mintAuthorityRevoked,
    freezeAuthorityRevoked: jupiter.freezeAuthorityRevoked,
    sourceSlots: { helius: helius.slot, jupiterPrice: jupiter.priceBlockId }
  };
}
