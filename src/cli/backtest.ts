import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { BacktestEngine } from "../core/backtest.js";
import { SAMPLE_SCENARIOS } from "../data/sample-scenarios.js";

const engine = new BacktestEngine();
const report = engine.run(SAMPLE_SCENARIOS, 10_000, new Date("2026-09-05T13:00:00.000Z"));
const outputPath = resolve("runtime", "backtest-report.json");
await mkdir(resolve("runtime"), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

console.log("Aether Swarm deterministic backtest\n");
for (const trade of report.trades) {
  const result = trade.entered ? `$${trade.netPnlUsd.toFixed(2)} (${(trade.returnPct * 100).toFixed(1)}%)` : "rejected";
  console.log(`${trade.symbol.padEnd(5)} ${trade.exitReason.padEnd(16)} ${result}`);
}
console.log("\nSummary");
console.log(`  entered: ${report.summary.enteredCount}/${report.summary.scenarioCount}`);
console.log(`  win rate: ${(report.summary.winRate * 100).toFixed(1)}%`);
console.log(`  total PnL: $${report.summary.totalPnlUsd.toFixed(2)}`);
console.log(`  max drawdown: $${report.summary.maxDrawdownUsd.toFixed(2)}`);
console.log("  report: runtime/backtest-report.json");
