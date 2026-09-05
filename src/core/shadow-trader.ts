import type { ReplayGuard } from "../execution/guarded-executor.js";
import type { PipelineResult, PortfolioState, TokenCandidate } from "../domain/types.js";
import { SwarmPipeline } from "./pipeline.js";

export interface ShadowCandidateProvider {
  observe(mint: string): Promise<TokenCandidate>;
}

export interface ShadowAuditSink {
  write(payload: unknown, now?: Date): Promise<unknown>;
}

export interface ShadowEvaluation {
  status: "evaluated" | "duplicate";
  mint: string;
  result?: PipelineResult;
}

export class ShadowTrader {
  constructor(
    private readonly provider: ShadowCandidateProvider,
    private readonly pipeline: SwarmPipeline,
    private readonly replayGuard: ReplayGuard,
    private readonly audit: ShadowAuditSink,
    private readonly now: () => Date = () => new Date()
  ) {}

  async evaluate(mint: string, portfolio: PortfolioState): Promise<ShadowEvaluation> {
    if (!mint.trim()) throw new Error("shadow candidate mint is required");
    const candidate = await this.provider.observe(mint);
    if (candidate.mint !== mint) throw new Error("shadow provider returned a different mint than requested");
    const replayKey = `shadow:${candidate.mint}:${candidate.observedAt}`;
    if (!await this.replayGuard.claim(replayKey)) {
      await this.audit.write({ mode: "shadow", status: "duplicate", mint }, this.now());
      return { status: "duplicate", mint };
    }
    const result = this.pipeline.evaluate(candidate, portfolio);
    await this.audit.write({ mode: "shadow", status: "evaluated", mint, result }, this.now());
    return { status: "evaluated", mint, result };
  }
}
