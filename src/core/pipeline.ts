import { runRadar } from "../agents/radar.js";
import { runShield } from "../agents/shield.js";
import { runTracer } from "../agents/tracer.js";
import { runCurve } from "../agents/curve.js";
import { runSignal } from "../agents/signal.js";
import { runCortex } from "../agents/cortex.js";
import { runRiskManager } from "../agents/risk.js";
import { DEFAULT_EXIT_LADDER } from "../agents/ladder.js";
import { DEFAULT_RISK_LIMITS, type RiskLimits } from "../config/risk.js";
import type { PipelineResult, PortfolioState, TokenCandidate } from "../domain/types.js";
import { PaperBroker } from "./paper-broker.js";
import { requireOwnerAgreement } from "../domain/concentration.js";

export class SwarmPipeline {
  private readonly seenObservations = new Set<string>();

  constructor(
    private readonly broker = new PaperBroker(),
    private readonly limits: RiskLimits = DEFAULT_RISK_LIMITS,
    private readonly now: () => Date = () => new Date()
  ) {}

  evaluate(candidate: TokenCandidate, portfolio: PortfolioState): PipelineResult {
    const preflightReasons: string[] = [];
    const numericValues = [
      candidate.ageMinutes,
      candidate.priceUsd,
      candidate.liquidityUsd,
      candidate.marketCapUsd,
      candidate.curveProgressPct,
      candidate.buySellRatio,
      candidate.socialMentions24h
    ];
    if (numericValues.some((value) => !Number.isFinite(value) || value < 0)) {
      preflightReasons.push("candidate contains invalid numeric market data");
    }
    if (candidate.curveProgressPct > 100) {
      preflightReasons.push("candidate percentage fields exceed 100%");
    }
    if (candidate.priceUsd === 0 || candidate.marketCapUsd === 0) preflightReasons.push("candidate price and market cap must be positive");
    if (!candidate.mint.trim() || !candidate.symbol.trim()) preflightReasons.push("candidate identity is incomplete");
    if (candidate.ageMinutes > this.limits.maxCandidateAgeMinutes) preflightReasons.push("candidate exceeds the maximum launch age");
    const nowMs = this.now().getTime();
    try { requireOwnerAgreement(candidate.ownerConcentration, candidate.mint, new Date(nowMs)); }
    catch { preflightReasons.push("owner concentration evidence is missing, invalid, incompatible or stale"); }
    const detectedAtMs = Date.parse(candidate.detectedAt);
    const observedAtMs = Date.parse(candidate.observedAt);
    const stalenessMs = nowMs - observedAtMs;
    if (!Number.isFinite(detectedAtMs)) preflightReasons.push("detectedAt is not a valid timestamp");
    else if (detectedAtMs > nowMs + 60_000) preflightReasons.push("detectedAt is unexpectedly in the future");
    if (!Number.isFinite(observedAtMs)) preflightReasons.push("observedAt is not a valid timestamp");
    else if (stalenessMs < -60_000) preflightReasons.push("observedAt is unexpectedly in the future");
    else if (stalenessMs > this.limits.maxDataStalenessMinutes * 60_000) preflightReasons.push("candidate data is stale");
    const observationId = `${candidate.mint}:${candidate.observedAt}`;
    if (this.seenObservations.has(observationId)) preflightReasons.push("candidate observation has already been evaluated");
    const preflight = {
      passed: preflightReasons.length === 0,
      reasons: preflightReasons.length ? preflightReasons : ["candidate data is fresh, valid, and not duplicated"]
    };
    if (preflight.passed) this.seenObservations.add(observationId);

    const findings = [
      runRadar(candidate),
      runShield(candidate),
      runTracer(candidate),
      runCurve(candidate),
      runSignal(candidate)
    ];
    const cortexIdea = runCortex(candidate, findings, this.limits.minConfidence);
    const idea = preflight.passed ? cortexIdea : {
      ...cortexIdea,
      decision: "rejected" as const,
      reasons: [...preflight.reasons, ...cortexIdea.reasons]
    };
    const risk = runRiskManager(idea, portfolio, this.limits);
    const fill = risk.approved ? this.broker.buy(candidate, risk.positionSizeUsd, new Date(nowMs)) : undefined;
    return {
      preflight,
      idea,
      risk,
      ...(fill ? { fill } : {}),
      exits: DEFAULT_EXIT_LADDER.map((level) => ({ ...level }))
    };
  }
}
