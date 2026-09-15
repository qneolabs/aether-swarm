import type { HttpFetchLike } from "./read-only-json-client.js";
import { ReadOnlyJsonClient } from "./read-only-json-client.js";
import { JUPITER_METRIC, type ConcentrationEvidence } from "../domain/concentration.js";
import { loadProviderAuth } from "../config/provider-auth.js";

interface JupiterStats {
  buyVolume?: unknown;
  sellVolume?: unknown;
}

interface JupiterTokenPayload {
  id?: unknown;
  symbol?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
  firstPool?: { createdAt?: unknown } | null;
  usdPrice?: unknown;
  mcap?: unknown;
  liquidity?: unknown;
  holderCount?: unknown;
  organicScore?: unknown;
  organicScoreLabel?: unknown;
  isVerified?: unknown;
  audit?: {
    isSus?: unknown;
    mintAuthorityDisabled?: unknown;
    freezeAuthorityDisabled?: unknown;
    topHoldersPercentage?: unknown;
  } | null;
  stats5m?: JupiterStats | null;
}

interface JupiterPricePayload {
  createdAt?: unknown;
  liquidity?: unknown;
  usdPrice?: unknown;
  blockId?: unknown;
  decimals?: unknown;
  priceChange24h?: unknown;
}

export interface JupiterResearchSnapshot {
  mint: string;
  symbol: string;
  detectedAt: string;
  providerUpdatedAt: string;
  priceUsd: number;
  liquidityUsd: number;
  marketCapUsd: number;
  holderCount: number;
  providerReportedConcentrationPct: number;
  ownerConcentration: ConcentrationEvidence;
  mintAuthorityRevoked: boolean | null;
  freezeAuthorityRevoked: boolean | null;
  suspicious: boolean | null;
  buySellRatio: number;
  organicScore: number;
  organicScoreLabel: "high" | "medium" | "low";
  verified: boolean;
  priceBlockId: number;
  priceChange24h: number;
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`Jupiter response is missing ${field}`);
  return value;
}

function requiredNumber(value: unknown, field: string, minimum = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum) throw new Error(`Jupiter response has invalid ${field}`);
  return value;
}

function requiredFiniteNumber(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`Jupiter response has invalid ${field}`);
  return value;
}

function optionalSafetyBoolean(value: unknown, field: string): boolean | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "boolean") throw new Error(`Jupiter response has invalid ${field}`);
  return value;
}

function requiredBoolean(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") throw new Error(`Jupiter response is missing ${field}`);
  return value;
}

export class JupiterTokenClient {
  private readonly http: ReadOnlyJsonClient;

  constructor(apiKey?: string, fetcher: HttpFetchLike = fetch, private readonly now: () => Date = () => new Date()) {
    const key = loadProviderAuth({ JUPITER_API_KEY: apiKey }).jupiterApiKey;
    if (!key) throw new Error("JUPITER_API_KEY is required by AS-001 provider policy");
    this.http = new ReadOnlyJsonClient("https://api.jup.ag", key, fetcher);
  }

  async getResearchSnapshot(mint: string): Promise<JupiterResearchSnapshot> {
    if (!mint.trim()) throw new Error("Jupiter token mint is required");
    const [tokensPayload, pricesPayload] = await Promise.all([
      this.http.getJson("/tokens/v2/search", { query: mint }),
      this.http.getJson("/price/v3", { ids: mint })
    ]);
    if (!Array.isArray(tokensPayload)) throw new Error("Jupiter token response must be an array");
    const token = tokensPayload.find((entry) => (entry as JupiterTokenPayload)?.id === mint) as JupiterTokenPayload | undefined;
    if (!token) throw new Error("Jupiter did not return the requested token");
    if (!pricesPayload || typeof pricesPayload !== "object" || Array.isArray(pricesPayload)) {
      throw new Error("Jupiter price response must be an object");
    }
    const price = (pricesPayload as Record<string, JupiterPricePayload>)[mint];
    if (!price) throw new Error("Jupiter did not return a price for the requested token");
    if (!token.audit) throw new Error("Jupiter response is missing token audit data");
    if (!token.stats5m) throw new Error("Jupiter response is missing five-minute trading statistics");

    const tokenPrice = requiredNumber(token.usdPrice, "token price", Number.MIN_VALUE);
    const priceV3 = requiredNumber(price.usdPrice, "Price V3 price", Number.MIN_VALUE);
    const relativeDifference = Math.abs(tokenPrice - priceV3) / Math.max(tokenPrice, priceV3);
    if (relativeDifference > 0.02) throw new Error("Jupiter token and Price V3 values differ by more than 2%");
    const buyVolume = requiredNumber(token.stats5m.buyVolume, "five-minute buy volume");
    const sellVolume = requiredNumber(token.stats5m.sellVolume, "five-minute sell volume", Number.MIN_VALUE);
    const label = requiredString(token.organicScoreLabel, "organic score label");
    if (label !== "high" && label !== "medium" && label !== "low") throw new Error("Jupiter response has an invalid organic score label");
    const firstPool = token.firstPool?.createdAt ?? token.createdAt;
    const reportedPct = requiredNumber(token.audit.topHoldersPercentage, "top-holder concentration");
    if (reportedPct > 100) throw new Error("Jupiter response has invalid top-holder concentration");

    return {
      mint: requiredString(token.id, "token mint"),
      symbol: requiredString(token.symbol, "token symbol"),
      detectedAt: requiredString(firstPool, "first-pool timestamp"),
      providerUpdatedAt: requiredString(token.updatedAt, "update timestamp"),
      priceUsd: priceV3,
      liquidityUsd: requiredNumber(price.liquidity ?? token.liquidity, "liquidity"),
      marketCapUsd: requiredNumber(token.mcap, "market cap", Number.MIN_VALUE),
      holderCount: requiredNumber(token.holderCount, "holder count"),
      providerReportedConcentrationPct: reportedPct,
      ownerConcentration: {
        status: "unknown", reason: "Jupiter holder metric definition and observation state are unverified",
        context: {
          schemaVersion: 1, metric: JUPITER_METRIC, topN: null, denominatorSemantics: "unknown", exclusions: "unknown",
          cluster: "mainnet-beta", mint, tokenProgram: null, source: "jupiter", method: "tokens/v2/search:audit.topHoldersPercentage",
          collectedAt: this.now().toISOString(), observedAt: null, slot: null, commitment: null,
          evidenceRef: `jupiter:${mint}:audit.topHoldersPercentage`,
          coverage: { status: "unknown", paginationExhausted: false, evidenceRef: null }
        }
      },
      mintAuthorityRevoked: optionalSafetyBoolean(token.audit.mintAuthorityDisabled, "mint-authority audit"),
      freezeAuthorityRevoked: optionalSafetyBoolean(token.audit.freezeAuthorityDisabled, "freeze-authority audit"),
      // Jupiter documents omission as not flagged, not an explicit safety attestation.
      // Preserve omission as unknown; provider consensus rejects unknown safety attestations.
      suspicious: optionalSafetyBoolean(token.audit.isSus, "audit.isSus"),
      buySellRatio: buyVolume / sellVolume,
      organicScore: requiredNumber(token.organicScore, "organic score"),
      organicScoreLabel: label,
      verified: requiredBoolean(token.isVerified, "verification status"),
      priceBlockId: requiredNumber(price.blockId, "price block", 1),
      priceChange24h: requiredFiniteNumber(price.priceChange24h, "24-hour price change")
    };
  }
}
