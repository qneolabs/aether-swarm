import type { TokenCandidate } from "../domain/types.js";
import { requireOwnerAgreement, type OwnerConcentrationAgreement } from "../domain/concentration.js";

interface TimedObservation {
  mint: string;
  observedAt: string;
}

export interface DiscoveryObservation extends TimedObservation {
  symbol: string;
  detectedAt: string;
}

export interface ChainSafetyObservation extends TimedObservation {
  ownerConcentration: OwnerConcentrationAgreement;
  mintAuthorityRevoked: boolean;
  freezeAuthorityRevoked: boolean;
  deployerRugCount: number;
  deployerSuccessfulLaunches: number;
}

export interface MarketObservation extends TimedObservation {
  priceUsd: number;
  liquidityUsd: number;
  marketCapUsd: number;
  curveProgressPct: number;
  buySellRatio: number;
}

export interface SocialObservation extends TimedObservation {
  socialMentions24h: number;
}

export interface CandidateObservationBundle {
  discovery: DiscoveryObservation;
  chain: ChainSafetyObservation;
  market: MarketObservation;
  social: SocialObservation;
}

export interface DiscoveryProvider {
  observe(mint: string): Promise<DiscoveryObservation>;
}

export interface ChainSafetyProvider {
  observe(mint: string): Promise<ChainSafetyObservation>;
}

export interface MarketProvider {
  observe(mint: string): Promise<MarketObservation>;
}

export interface SocialProvider {
  observe(mint: string): Promise<SocialObservation>;
}

export interface CandidateAssemblyPolicy {
  maxObservationAgeSeconds: number;
  maxObservationSkewSeconds: number;
  maxFutureSkewSeconds: number;
}

export const DEFAULT_ASSEMBLY_POLICY: CandidateAssemblyPolicy = Object.freeze({
  maxObservationAgeSeconds: 30,
  maxObservationSkewSeconds: 10,
  maxFutureSkewSeconds: 2
});

export function assembleCandidate(
  bundle: CandidateObservationBundle,
  now = new Date(),
  policy: CandidateAssemblyPolicy = DEFAULT_ASSEMBLY_POLICY
): TokenCandidate {
  const policyValues = [policy.maxObservationAgeSeconds, policy.maxObservationSkewSeconds, policy.maxFutureSkewSeconds];
  if (policyValues.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new Error("candidate assembly policy limits must be finite and non-negative");
  }
  const observations = [bundle.discovery, bundle.chain, bundle.market, bundle.social];
  const mints = new Set(observations.map((observation) => observation.mint));
  if (mints.size !== 1 || !bundle.discovery.mint.trim()) throw new Error("provider observations do not identify the same mint");
  if (!bundle.discovery.symbol.trim()) throw new Error("discovery observation is missing a symbol");

  const timestamps = observations.map((observation) => Date.parse(observation.observedAt));
  if (timestamps.some((timestamp) => !Number.isFinite(timestamp))) throw new Error("provider observation timestamp is invalid");
  const oldest = Math.min(...timestamps);
  const newest = Math.max(...timestamps);
  if (now.getTime() - oldest > policy.maxObservationAgeSeconds * 1_000) throw new Error("provider observations are stale");
  if (newest - oldest > policy.maxObservationSkewSeconds * 1_000) throw new Error("provider observations are not time-aligned");
  if (newest - now.getTime() > policy.maxFutureSkewSeconds * 1_000) throw new Error("provider observation is unexpectedly in the future");

  const detectedAt = Date.parse(bundle.discovery.detectedAt);
  if (!Number.isFinite(detectedAt)) throw new Error("token detection timestamp is invalid");
  if (detectedAt > now.getTime() + policy.maxFutureSkewSeconds * 1_000) throw new Error("token detection timestamp is unexpectedly in the future");
  const ageMinutes = Math.max(0, (now.getTime() - detectedAt) / 60_000);
  requireOwnerAgreement(bundle.chain.ownerConcentration, bundle.discovery.mint, now);

  return {
    mint: bundle.discovery.mint,
    symbol: bundle.discovery.symbol.trim(),
    detectedAt: bundle.discovery.detectedAt,
    observedAt: new Date(oldest).toISOString(),
    ageMinutes,
    priceUsd: bundle.market.priceUsd,
    liquidityUsd: bundle.market.liquidityUsd,
    marketCapUsd: bundle.market.marketCapUsd,
    ownerConcentration: bundle.chain.ownerConcentration,
    mintAuthorityRevoked: bundle.chain.mintAuthorityRevoked,
    freezeAuthorityRevoked: bundle.chain.freezeAuthorityRevoked,
    deployerRugCount: bundle.chain.deployerRugCount,
    deployerSuccessfulLaunches: bundle.chain.deployerSuccessfulLaunches,
    curveProgressPct: bundle.market.curveProgressPct,
    buySellRatio: bundle.market.buySellRatio,
    socialMentions24h: bundle.social.socialMentions24h
  };
}

export class CompositeCandidateProvider {
  constructor(
    private readonly discovery: DiscoveryProvider,
    private readonly chain: ChainSafetyProvider,
    private readonly market: MarketProvider,
    private readonly social: SocialProvider,
    private readonly policy: CandidateAssemblyPolicy = DEFAULT_ASSEMBLY_POLICY,
    private readonly now: () => Date = () => new Date()
  ) {}

  async observe(mint: string): Promise<TokenCandidate> {
    if (!mint.trim()) throw new Error("candidate mint is required");
    const [discovery, chain, market, social] = await Promise.all([
      this.discovery.observe(mint),
      this.chain.observe(mint),
      this.market.observe(mint),
      this.social.observe(mint)
    ]);
    const candidate = assembleCandidate({ discovery, chain, market, social }, this.now(), this.policy);
    if (candidate.mint !== mint) throw new Error("providers returned a different mint than requested");
    return candidate;
  }
}
