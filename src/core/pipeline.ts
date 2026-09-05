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

export class SwarmPipeline {
  constructor(
    private readonly broker = new PaperBroker(),
    private readonly limits: RiskLimits = DEFAULT_RISK_LIMITS
  ) {}

  evaluate(candidate: TokenCandidate, portfolio: PortfolioState): PipelineResult {
    const findings = [
      runRadar(candidate),
      runShield(candidate),
      runTracer(candidate),
      runCurve(candidate),
      runSignal(candidate)
    ];
    const idea = runCortex(candidate, findings, this.limits.minConfidence);
    const risk = runRiskManager(idea, portfolio, this.limits);
    const fill = risk.approved ? this.broker.buy(candidate, risk.positionSizeUsd) : undefined;
    return {
      idea,
      risk,
      ...(fill ? { fill } : {}),
      exits: DEFAULT_EXIT_LADDER.map((level) => ({ ...level }))
    };
  }
}
