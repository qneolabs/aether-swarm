import test from "node:test";
import assert from "node:assert/strict";
import { BacktestEngine } from "../src/core/backtest.js";
import { SAMPLE_SCENARIOS } from "../src/data/sample-scenarios.js";

test("backtest captures a ladder win, stop loss, and safety rejection", () => {
  const report = new BacktestEngine().run(SAMPLE_SCENARIOS, 10_000, new Date("2026-09-05T13:00:00.000Z"));
  assert.equal(report.summary.scenarioCount, 3);
  assert.equal(report.summary.enteredCount, 2);
  assert.equal(report.summary.rejectedCount, 1);
  assert.equal(report.summary.winCount, 1);
  assert.equal(report.summary.lossCount, 1);
  assert.equal(report.trades[0]?.exitReason, "exit_ladder");
  assert.equal(report.trades[1]?.exitReason, "stop_loss");
  assert.equal(report.trades[2]?.exitReason, "agent_rejection");
  assert.ok(report.summary.maxDrawdownUsd > 0);
});

test("backtest rejects malformed OHLC data", () => {
  const malformed = structuredClone(SAMPLE_SCENARIOS[0]!);
  malformed.bars[0]!.lowUsd = malformed.bars[0]!.highUsd + 1;
  assert.throws(() => new BacktestEngine().run([malformed]), /invalid OHLC/i);
});
