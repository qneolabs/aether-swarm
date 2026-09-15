import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  ACCOUNT_METRIC, OWNER_METRIC, calculateConcentration, concentrationExceeds,
  requireKnownConcentration, requireOwnerAgreement, type ConcentrationInput, type OwnerConcentrationAgreement, type ConcentrationFreshnessPolicy
} from "../src/domain/concentration.js";
import { syntheticAddress, syntheticConcentrationInput, syntheticOwnerAgreement, SYNTHETIC_MINT } from "../src/data/synthetic-concentration.js";
import { SAMPLE_CANDIDATES } from "../src/data/sample-candidates.js";
import { SwarmPipeline } from "../src/core/pipeline.js";
import { PaperBroker } from "../src/core/paper-broker.js";
import { assembleCandidate } from "../src/providers/candidate-assembler.js";
import { runShield } from "../src/agents/shield.js";
import { DEFAULT_AGENT_THRESHOLDS } from "../src/config/agent-thresholds.js";
import { requireProviderConsensus } from "../src/providers/provider-consensus.js";
import { HeliusAssetClient } from "../src/providers/helius-asset-client.js";
import { JupiterTokenClient } from "../src/providers/jupiter-token-client.js";
import type { SolanaRpcReader } from "../src/providers/read-only-solana-rpc.js";

const time = "2026-09-05T12:00:50.000Z";
const now = new Date("2026-09-05T12:01:00.000Z");
const input = () => syntheticConcentrationInput(SYNTHETIC_MINT, time);
const pair = () => syntheticOwnerAgreement(SYNTHETIC_MINT, time);
const portfolio = { balanceUsd: 10_000, equityUsd: 10_000, dailyPnlUsd: 0, openExposureUsd: 0, openPositionCount: 0, killSwitch: false };

test("account rankings sort all rows; owner aggregation yields the contract counterexample", () => {
  const fixture = input();
  const amounts = [...Array(11).fill(10), ...Array(9).fill(9), ...Array(809).fill(1)];
  fixture.accounts = amounts.map((amount, i) => ({
    ...fixture.accounts[0]!, address: syntheticAddress(i), owner: syntheticAddress(i < 11 ? 10_000 : i + 10_000), amountRaw: String(amount)
  }));
  const owner = requireKnownConcentration(calculateConcentration(fixture));
  const accountInput = structuredClone(fixture);
  accountInput.context.metric = ACCOUNT_METRIC;
  const account = requireKnownConcentration(calculateConcentration(accountInput));
  assert.equal(owner.numeratorRaw, "191");
  assert.equal(owner.displayPct, 19.1);
  assert.equal(account.numeratorRaw, "100");
  assert.equal(account.displayPct, 10);
  accountInput.accounts.reverse();
  assert.equal(requireKnownConcentration(calculateConcentration(accountInput)).numeratorRaw, "100");
  const agreement = pair(); agreement.observations[1] = account;
  assert.throws(() => requireOwnerAgreement(agreement, SYNTHETIC_MINT, now), /incompatible/);
});

const invalidCases: Array<[string, (value: ConcentrationInput) => void]> = [
  ["duplicate trailing account", v => { v.accounts.push({ ...v.accounts[0]! }); }],
  ["missing trailing address", v => { v.accounts.at(-1)!.address = ""; }],
  ["malformed owner", v => { v.accounts[0]!.owner = "bad-owner"; }],
  ["wrong mint", v => { v.accounts[0]!.mint = syntheticAddress(99); }],
  ["wrong program", v => { v.accounts[0]!.tokenProgram = syntheticAddress(99); }],
  ["negative trailing amount", v => { v.accounts.at(-1)!.amountRaw = "-1"; }],
  ["fractional trailing amount", v => { v.accounts.at(-1)!.amountRaw = "1.1"; }],
  ["exponent amount", v => { v.accounts.at(-1)!.amountRaw = "1e3"; }],
  ["zero supply", v => { v.supply.amountRaw = "0"; }],
  ["total above supply even if rounded down", v => { v.supply.amountRaw = "999"; }],
  ["complete total below supply", v => { v.supply.amountRaw = "1001"; }],
  ["observation after collection", v => { v.context.observedAt = "2026-09-05T12:01:00Z"; }]
];
for (const [name, change] of invalidCases) test(`invalid concentration: ${name}`, () => {
  const value = input(); change(value);
  assert.equal(calculateConcentration(value).status, "invalid");
});

const unknownCases: Array<[string, (value: ConcentrationInput) => void]> = [
  ["partial owner coverage", v => { v.context.coverage.status = "partial"; }],
  ["pagination not exhausted", v => { v.context.coverage.paginationExhausted = false; }],
  ["missing completeness evidence", v => { v.context.coverage.evidenceRef = null; }],
  ["largest accounts only", v => { v.context.coverage.status = "largest-accounts"; }],
  ["missing owner", v => { delete v.accounts.at(-1)!.owner; }],
  ["mixed account slot", v => { v.accounts.at(-1)!.slot = 101; }],
  ["mixed supply slot", v => { v.supply.slot = 101; }],
  ["unknown source slot", v => { v.context.slot = null; }],
  ["mixed commitment", v => { v.supply.commitment = "confirmed"; }],
  ["unknown exclusions", v => { v.context.exclusions = "unknown"; }],
  ["unknown denominator", v => { v.context.denominatorSemantics = "unknown"; }],
  ["missing source observation time", v => { v.context.observedAt = null; }],
  ["unsupported program", v => { v.context.tokenProgram = syntheticAddress(99); v.accounts.forEach(r => { r.tokenProgram = v.context.tokenProgram; }); }]
];
for (const [name, change] of unknownCases) test(`unknown concentration blocks consensus: ${name}`, () => {
  const value = input(); change(value);
  const evidence = calculateConcentration(value);
  assert.equal(evidence.status, "unknown");
  const agreement = pair(); agreement.observations[0] = evidence;
  assert.throws(() => requireOwnerAgreement(agreement, SYNTHETIC_MINT, now), /unknown/);
});

test("account top-ten diagnostics permit documented top-account coverage but never certify owners", () => {
  const value = input(); value.context.metric = ACCOUNT_METRIC;
  value.context.coverage.status = "largest-accounts";
  value.context.coverage.paginationExhausted = false;
  value.accounts = value.accounts.slice(0, 20);
  assert.equal(calculateConcentration(value).status, "known");
  value.accounts = value.accounts.slice(0, 9);
  assert.equal(calculateConcentration(value).status, "unknown");
});

test("equal percentages still require identical metrics, cluster, commitment, slot and supply", () => {
  for (const change of [
    (v: ConcentrationInput) => { v.context.metric = ACCOUNT_METRIC; },
    (v: ConcentrationInput) => { v.context.cluster = "mainnet-beta"; },
    (v: ConcentrationInput) => { v.context.slot = v.supply.slot = 101; v.accounts.forEach(r => { r.slot = 101; }); },
    (v: ConcentrationInput) => { v.context.commitment = v.supply.commitment = "confirmed"; v.accounts.forEach(r => { r.commitment = "confirmed"; }); },
    (v: ConcentrationInput) => { v.supply.amountRaw = "2000"; v.accounts.forEach(r => { r.amountRaw = String(BigInt(r.amountRaw) * 2n); }); }
  ]) {
    const agreement = pair();
    const value = syntheticConcentrationInput(SYNTHETIC_MINT, time, "210", "1000", "synthetic-chain-b");
    change(value); agreement.observations[1] = calculateConcentration(value);
    assert.equal(requireKnownConcentration(agreement.observations[1]).displayPct, 21);
    assert.throws(() => requireOwnerAgreement(agreement, SYNTHETIC_MINT, now), /incompatible/);
  }
});

test("exact rational tolerance includes the boundary and excludes a sub-display increment", () => {
  for (const [numerator, accepted] of [["260000", true], ["260001", false]] as const) {
    const agreement: OwnerConcentrationAgreement = { schemaVersion: 1, observations: [
      calculateConcentration(syntheticConcentrationInput(SYNTHETIC_MINT, time, "210000", "1000000", "a")),
      calculateConcentration(syntheticConcentrationInput(SYNTHETIC_MINT, time, numerator, "1000000", "b"))
    ] };
    if (accepted) assert.equal(requireOwnerAgreement(agreement, SYNTHETIC_MINT, now).numeratorRaw, numerator);
    else assert.throws(() => requireOwnerAgreement(agreement, SYNTHETIC_MINT, now), /allowed difference/);
  }
});

test("35.0001% and raw values beyond Number.MAX_SAFE_INTEGER never round into a pass", () => {
  for (const factor of [1n, 10n ** 20n]) {
    const observations = ["a", "b"].map(source => calculateConcentration(syntheticConcentrationInput(
      SYNTHETIC_MINT, time, String(350001n * factor), String(1000000n * factor), source
    ))) as OwnerConcentrationAgreement["observations"];
    const agreement: OwnerConcentrationAgreement = { schemaVersion: 1, observations };
    const known = requireOwnerAgreement(agreement, SYNTHETIC_MINT, now);
    assert.equal(known.displayPct.toFixed(2), "35.00");
    assert.equal(concentrationExceeds(known, 35), true);
    assert.equal(runShield({ ...SAMPLE_CANDIDATES[0]!, ownerConcentration: agreement }, {
      ...DEFAULT_AGENT_THRESHOLDS.shield, passScore: 0
    }).passed, false);
    assert.equal(new SwarmPipeline(undefined, undefined, () => now).evaluate({ ...SAMPLE_CANDIDATES[0]!, ownerConcentration: agreement }, portfolio).fill, undefined);
  }
  assert.equal(concentrationExceeds(requireKnownConcentration(calculateConcentration(
    syntheticConcentrationInput(SYNTHETIC_MINT, time, "350000", "1000000")
  )), 35), false);
});

test("known labels cannot bypass derivation checks and two distinct sources are required", () => {
  const agreement = pair();
  const evidence = agreement.observations[0]; assert.equal(evidence.status, "known");
  if (evidence.status !== "known") throw new Error("fixture");
  evidence.numeratorRaw = "0";
  assert.throws(() => requireOwnerAgreement(agreement, SYNTHETIC_MINT, now), /inconsistent/);
  const duplicate = pair(); duplicate.observations[1] = duplicate.observations[0];
  assert.throws(() => requireOwnerAgreement(duplicate, SYNTHETIC_MINT, now), /incompatible/);
});

test("source observation freshness is independent of fresh collection time", () => {
  const agreement = pair();
  assert.throws(() => requireOwnerAgreement(agreement, SYNTHETIC_MINT, new Date("2026-09-05T12:02:00Z")), /stale/);
  assert.throws(() => requireOwnerAgreement(agreement, SYNTHETIC_MINT, new Date("2026-09-05T11:59:00Z")), /future/);
  const value = syntheticConcentrationInput(SYNTHETIC_MINT, "2026-09-05T12:00:20Z", "210", "1000", "b");
  value.context.collectedAt = time;
  agreement.observations[1] = calculateConcentration(value);
  assert.throws(() => requireOwnerAgreement(agreement, SYNTHETIC_MINT, now), /time-aligned/);
});

test("incomplete freshness policies cannot disable source-age checks", () => {
  for (const policy of [{}, { maxSkewSeconds: 10, maxFutureSeconds: 2 }, { maxAgeSeconds: 30, maxFutureSeconds: 2 }, { maxAgeSeconds: 30, maxSkewSeconds: 10 }]) {
    assert.throws(() => requireOwnerAgreement(pair(), SYNTHETIC_MINT, now, 5,
      policy as ConcentrationFreshnessPolicy), /freshness policy/);
  }
});

test("future collection metadata cannot certify an otherwise fresh observation", () => {
  const agreement = pair();
  for (const evidence of agreement.observations) {
    assert.equal(evidence.status, "known");
    if (evidence.status !== "known") throw new Error("fixture");
    evidence.context.collectedAt = "2026-09-05T12:10:00Z";
  }
  assert.throws(() => requireOwnerAgreement(agreement, SYNTHETIC_MINT, now), /collection.*future/);
  const candidate = { ...SAMPLE_CANDIDATES[0]!, ownerConcentration: agreement };
  assert.equal(new SwarmPipeline(undefined, undefined, () => now).evaluate(candidate, portfolio).fill, undefined);
  assert.throws(() => new PaperBroker().buy(candidate, 200, now), /collection.*future/);
});

test("legacy, unknown and incompatible concentration create no paper fill", async () => {
  const legacy = JSON.parse(await readFile("fixtures/providers/candidate-observations-aeth.json", "utf8"));
  assert.throws(() => assembleCandidate(legacy.bundle, now), /owner concentration/);
  const unknown = pair(); unknown.observations[0] = { status: "unknown", context: unknown.observations[0].context, reason: "incomplete" };
  const incompatible = pair(); incompatible.observations[1].context.metric = ACCOUNT_METRIC;
  for (const ownerConcentration of [undefined, unknown, incompatible]) {
    const candidate = { ...SAMPLE_CANDIDATES[0]!, ownerConcentration } as typeof SAMPLE_CANDIDATES[number];
    let buys = 0;
    const broker = new PaperBroker(); broker.buy = () => { buys++; throw new Error("must not buy"); };
    const result = new SwarmPipeline(broker, undefined, () => now).evaluate(candidate, portfolio);
    assert.equal(result.preflight.passed, false);
    assert.equal(result.fill, undefined); assert.equal(buys, 0);
    assert.throws(() => new PaperBroker().buy(candidate, 200, now), /concentration/);
  }
  const replay = JSON.parse(await readFile("fixtures/providers/candidate-observations-owner-v1.json", "utf8"));
  assert.equal(new SwarmPipeline(undefined, undefined, () => now).evaluate(assembleCandidate(replay.bundle, now), portfolio).fill?.mode, "paper");
});

test("actual mocked provider paths block owner consensus, including numerically matching percentages", async () => {
  const payload = JSON.parse(await readFile("fixtures/providers/helius-aeth.json", "utf8"));
  const values: Record<string, unknown> = { getAsset: payload.asset, getTokenSupply: payload.supply, getTokenLargestAccounts: payload.largestAccounts, getSlot: payload.slot };
  const rpc: SolanaRpcReader = { async call<T>(method: string) { return values[method] as T; } };
  const h = await new HeliusAssetClient(rpc, () => now).getChainSnapshot(payload.asset.id);
  const tokens = JSON.parse(await readFile("fixtures/providers/jupiter-token-aeth.json", "utf8"));
  const prices = JSON.parse(await readFile("fixtures/providers/jupiter-price-aeth.json", "utf8"));
  const j = await new JupiterTokenClient("mock-key", async url => new Response(JSON.stringify(url.includes("price/v3") ? prices : tokens)), () => now).getResearchSnapshot(payload.asset.id);
  assert.throws(() => requireProviderConsensus(j, h, 5, now), /concentration/);
  assert.equal(j.ownerConcentration.context.observedAt, null);
  for (const pct of [-1, 101, NaN, Infinity]) {
    tokens[0].audit.topHoldersPercentage = pct;
    await assert.rejects(() => new JupiterTokenClient("mock-key", async url => new Response(JSON.stringify(url.includes("price/v3") ? prices : tokens))).getResearchSnapshot(payload.asset.id), /concentration/);
  }
});
