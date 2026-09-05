import { SwarmPipeline } from "./pipeline.js";
import { PaperBroker } from "./paper-broker.js";
import type { BacktestReport, BacktestScenario, BacktestTrade, MarketBar, PortfolioState } from "../domain/types.js";

function validateBars(bars: MarketBar[]): void {
  if (bars.length === 0) throw new Error("backtest scenario needs at least one market bar");
  let previous = -Infinity;
  for (const bar of bars) {
    const timestamp = Date.parse(bar.timestamp);
    if (!Number.isFinite(timestamp) || timestamp <= previous) throw new Error("market bars must have valid, increasing timestamps");
    if (bar.lowUsd <= 0 || bar.highUsd < bar.lowUsd || bar.openUsd < bar.lowUsd || bar.openUsd > bar.highUsd || bar.closeUsd < bar.lowUsd || bar.closeUsd > bar.highUsd) {
      throw new Error("market bar contains invalid OHLC values");
    }
    previous = timestamp;
  }
}

export class BacktestEngine {
  constructor(
    private readonly broker = new PaperBroker(),
    private readonly pipelineFactory: (now: Date) => SwarmPipeline = (now) => new SwarmPipeline(undefined, undefined, () => now)
  ) {}

  run(scenarios: BacktestScenario[], startingBalanceUsd = 10_000, generatedAt = new Date()): BacktestReport {
    let equityUsd = startingBalanceUsd;
    let peakEquityUsd = startingBalanceUsd;
    let maxDrawdownUsd = 0;
    const trades: BacktestTrade[] = [];

    for (const scenario of scenarios) {
      validateBars(scenario.bars);
      const now = new Date(scenario.candidate.detectedAt);
      const portfolio: PortfolioState = {
        balanceUsd: startingBalanceUsd,
        equityUsd,
        dailyPnlUsd: equityUsd - startingBalanceUsd,
        openExposureUsd: 0,
        openPositionCount: 0,
        killSwitch: false
      };
      const result = this.pipelineFactory(now).evaluate(scenario.candidate, portfolio);
      if (result.idea.decision === "rejected") {
        trades.push({ scenario: scenario.name, symbol: scenario.candidate.symbol, entered: false, exitReason: "agent_rejection", entryNotionalUsd: 0, grossProceedsUsd: 0, totalFeesUsd: 0, netPnlUsd: 0, returnPct: 0 });
        continue;
      }
      if (!result.risk.approved || !result.fill) {
        trades.push({ scenario: scenario.name, symbol: scenario.candidate.symbol, entered: false, exitReason: "risk_rejection", entryNotionalUsd: 0, grossProceedsUsd: 0, totalFeesUsd: 0, netPnlUsd: 0, returnPct: 0 });
        continue;
      }

      const initialQuantity = result.fill.quantity;
      let remainingQuantity = initialQuantity;
      let grossProceedsUsd = 0;
      let sellFeesUsd = 0;
      let nextLevel = 0;
      let exitReason: BacktestTrade["exitReason"] = "end_of_data";
      const stopPrice = result.fill.fillPriceUsd * (1 - result.risk.stopLossPct);

      for (const bar of scenario.bars) {
        if (bar.lowUsd <= stopPrice && remainingQuantity > 0) {
          const sale = this.broker.sellProceeds(remainingQuantity, stopPrice);
          grossProceedsUsd += sale.netUsd;
          sellFeesUsd += sale.feeUsd;
          remainingQuantity = 0;
          exitReason = "stop_loss";
          break;
        }
        while (nextLevel < result.exits.length && remainingQuantity > 0) {
          const level = result.exits[nextLevel]!;
          const targetPrice = result.fill.fillPriceUsd * (1 + level.gainPct);
          if (bar.highUsd < targetPrice) break;
          const quantity = Math.min(remainingQuantity, initialQuantity * level.sellPct);
          const sale = this.broker.sellProceeds(quantity, targetPrice);
          grossProceedsUsd += sale.netUsd;
          sellFeesUsd += sale.feeUsd;
          remainingQuantity -= quantity;
          nextLevel += 1;
        }
        if (remainingQuantity <= initialQuantity * 1e-9) {
          remainingQuantity = 0;
          exitReason = "exit_ladder";
          break;
        }
      }

      if (remainingQuantity > 0) {
        const finalBar = scenario.bars.at(-1)!;
        const sale = this.broker.sellProceeds(remainingQuantity, finalBar.closeUsd);
        grossProceedsUsd += sale.netUsd;
        sellFeesUsd += sale.feeUsd;
      }
      const netPnlUsd = grossProceedsUsd - result.fill.notionalUsd;
      equityUsd += netPnlUsd;
      peakEquityUsd = Math.max(peakEquityUsd, equityUsd);
      maxDrawdownUsd = Math.max(maxDrawdownUsd, peakEquityUsd - equityUsd);
      trades.push({
        scenario: scenario.name,
        symbol: scenario.candidate.symbol,
        entered: true,
        exitReason,
        entryNotionalUsd: result.fill.notionalUsd,
        grossProceedsUsd,
        totalFeesUsd: result.fill.feeUsd + sellFeesUsd,
        netPnlUsd,
        returnPct: netPnlUsd / result.fill.notionalUsd
      });
    }

    const entered = trades.filter((trade) => trade.entered);
    const winCount = entered.filter((trade) => trade.netPnlUsd > 0).length;
    const lossCount = entered.filter((trade) => trade.netPnlUsd < 0).length;
    return {
      generatedAt: generatedAt.toISOString(),
      trades,
      summary: {
        scenarioCount: scenarios.length,
        enteredCount: entered.length,
        rejectedCount: trades.length - entered.length,
        winCount,
        lossCount,
        winRate: entered.length ? winCount / entered.length : 0,
        totalPnlUsd: entered.reduce((sum, trade) => sum + trade.netPnlUsd, 0),
        maxDrawdownUsd
      }
    };
  }
}
