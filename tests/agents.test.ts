import test from "node:test";
import assert from "node:assert/strict";
import { runRadar } from "../src/agents/radar.js";
import { runShield } from "../src/agents/shield.js";
import { runTracer } from "../src/agents/tracer.js";
import { runCurve } from "../src/agents/curve.js";
import { runSignal } from "../src/agents/signal.js";
import { runCortex } from "../src/agents/cortex.js";
import { SAMPLE_CANDIDATES } from "../src/data/sample-candidates.js";
import { DEFAULT_AGENT_THRESHOLDS } from "../src/config/agent-thresholds.js";

const safe = SAMPLE_CANDIDATES[0]!;
const risky = SAMPLE_CANDIDATES[1]!;

test("SHIELD authority veto survives permissive research thresholds", () => {
  const permissive = { ...DEFAULT_AGENT_THRESHOLDS.shield, passScore: 0.1 };
  assert.equal(runShield(safe, permissive).passed, true);
  for (const field of ["mintAuthorityRevoked", "freezeAuthorityRevoked"] as const) {
    assert.equal(runShield({ ...safe, [field]: false }, permissive).passed, false);
  }
});

test("TRACER rug veto survives a zero research score threshold", () => {
  const permissive = { ...DEFAULT_AGENT_THRESHOLDS.tracer, passScore: 0 };
  assert.equal(runTracer(safe, permissive).passed, true);
  assert.equal(runTracer({ ...safe, deployerRugCount: 1 }, permissive).passed, false);
});

test("RADAR passes the safe sample and fails thin liquidity", () => {
  assert.equal(runRadar(safe).passed, true);
  const thin = runRadar({ ...safe, liquidityUsd: 1_000 });
  assert.equal(thin.passed, false);
  assert.match(thin.reasons.join(" "), /liquidity/i);
});

test("SHIELD fails when mint authority is active", () => {
  const openMint = runShield({ ...safe, mintAuthorityRevoked: false });
  assert.equal(openMint.passed, false);
  assert.match(openMint.reasons.join(" "), /mint authority/i);
});

test("SHIELD respects tighter concentration thresholds", () => {
  const tight = runShield(safe, {
    ...DEFAULT_AGENT_THRESHOLDS.shield,
    maxHolderConcentrationPct: 15
  });
  assert.equal(tight.passed, false);
  assert.match(tight.reasons.join(" "), /concentration/i);
});

test("TRACER hard-fails known rug deployers", () => {
  const finding = runTracer(risky);
  assert.equal(finding.passed, false);
  assert.equal(finding.score, 0);
});

test("CURVE penalizes late curve progress", () => {
  const late = runCurve({ ...safe, curveProgressPct: 95 });
  assert.equal(late.passed, false);
});

test("SIGNAL stays low-weight and sparse activity fails", () => {
  const sparse = runSignal({ ...safe, socialMentions24h: 10 });
  assert.equal(sparse.passed, false);
  assert.ok(sparse.score < 0.2);
});

test("CORTEX cannot approve when SHIELD fails even if social is strong", () => {
  const findings = [
    runRadar(risky),
    runShield(risky),
    runTracer(risky),
    runCurve(risky),
    runSignal(risky)
  ];
  const idea = runCortex(risky, findings, 0.5);
  assert.equal(idea.decision, "rejected");
  assert.match(idea.reasons.join(" "), /mandatory safety/i);
});
