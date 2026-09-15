import { randomUUID } from "node:crypto";
import type { PaperFill, TokenCandidate } from "../domain/types.js";
import { requireOwnerAgreement } from "../domain/concentration.js";

export class PaperBroker {
  constructor(
    private readonly slippageBps = 80,
    private readonly feeBps = 35
  ) {}

  buy(candidate: TokenCandidate, notionalUsd: number, now = new Date()): PaperFill {
    requireOwnerAgreement(candidate.ownerConcentration, candidate.mint, now);
    if (notionalUsd <= 0) throw new Error("paper order notional must be positive");
    const fillPriceUsd = candidate.priceUsd * (1 + this.slippageBps / 10_000);
    const feeUsd = notionalUsd * this.feeBps / 10_000;
    const quantity = (notionalUsd - feeUsd) / fillPriceUsd;
    return {
      id: randomUUID(),
      mint: candidate.mint,
      symbol: candidate.symbol,
      side: "buy",
      quantity,
      requestedPriceUsd: candidate.priceUsd,
      fillPriceUsd,
      notionalUsd,
      feeUsd,
      slippageBps: this.slippageBps,
      filledAt: now.toISOString(),
      mode: "paper"
    };
  }

  sellProceeds(quantity: number, marketPriceUsd: number): { grossUsd: number; feeUsd: number; netUsd: number } {
    if (quantity < 0 || marketPriceUsd <= 0) throw new Error("paper sell inputs must be positive");
    const fillPriceUsd = marketPriceUsd * (1 - this.slippageBps / 10_000);
    const grossUsd = quantity * fillPriceUsd;
    const feeUsd = grossUsd * this.feeBps / 10_000;
    return { grossUsd, feeUsd, netUsd: grossUsd - feeUsd };
  }
}
