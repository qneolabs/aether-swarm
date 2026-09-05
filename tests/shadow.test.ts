import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { ShadowTrader } from "../src/core/shadow-trader.js";
import { SwarmPipeline } from "../src/core/pipeline.js";
import { FileReplayGuard } from "../src/execution/file-replay-guard.js";
import { InMemoryReplayGuard } from "../src/execution/guarded-executor.js";
import { SAMPLE_CANDIDATES } from "../src/data/sample-candidates.js";
import type { PortfolioState } from "../src/domain/types.js";

const now = new Date("2026-09-05T12:01:00.000Z");
const portfolio: PortfolioState = {
  balanceUsd: 10_000,
  equityUsd: 10_000,
  dailyPnlUsd: 0,
  openExposureUsd: 0,
  openPositionCount: 0,
  killSwitch: false
};

test("file replay claims are atomic and persist across guard instances", async () => {
  const directory = await mkdtemp(join(tmpdir(), "aether-replay-"));
  try {
    const first = new FileReplayGuard(directory, () => now);
    const second = new FileReplayGuard(directory, () => now);
    assert.equal(await first.claim("intent:abc"), true);
    assert.equal(await second.claim("intent:abc"), false);
    const claimFiles = await readFile(join(directory, (await import("node:crypto")).createHash("sha256").update("intent:abc").digest("hex") + ".claim"), "utf8");
    assert.match(claimFiles, /claimedAt/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("shadow trader records one evaluation and rejects a duplicate observation", async () => {
  const records: unknown[] = [];
  const candidate = SAMPLE_CANDIDATES[0]!;
  const trader = new ShadowTrader(
    { async observe() { return candidate; } },
    new SwarmPipeline(undefined, undefined, () => now),
    new InMemoryReplayGuard(),
    { async write(payload) { records.push(payload); } },
    () => now
  );
  const first = await trader.evaluate(candidate.mint, portfolio);
  const duplicate = await trader.evaluate(candidate.mint, portfolio);
  assert.equal(first.status, "evaluated");
  assert.equal(first.result?.risk.approved, true);
  assert.equal(duplicate.status, "duplicate");
  assert.equal(records.length, 2);
});

test("shadow trader accepts a newer observation for the same mint", async () => {
  const records: unknown[] = [];
  let candidate = SAMPLE_CANDIDATES[0]!;
  const trader = new ShadowTrader(
    { async observe() { return candidate; } },
    new SwarmPipeline(undefined, undefined, () => now),
    new InMemoryReplayGuard(),
    { async write(payload) { records.push(payload); } },
    () => now
  );
  const first = await trader.evaluate(candidate.mint, portfolio);
  candidate = { ...candidate, observedAt: "2026-09-05T12:00:55.000Z" };
  const second = await trader.evaluate(candidate.mint, portfolio);
  assert.equal(first.status, "evaluated");
  assert.equal(second.status, "evaluated");
  assert.equal(second.result?.preflight.passed, true);
  assert.equal(records.length, 2);
});
