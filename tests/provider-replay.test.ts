import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { MAX_REPLAY_BYTES, readReplayFile, replayProviderEvidence } from "../src/replay/provider-evidence.js";

const fixturePath = "fixtures/replay/synthetic-incomplete-provider-evidence.json";
const fixture = async () => JSON.parse(await readFile(fixturePath, "utf8"));

test("offline replay is deterministic with all incomplete safety blockers and no network", async () => {
  const text = await readFile(fixturePath, "utf8");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("network forbidden"); };
  try {
    const first = await replayProviderEvidence(text);
    assert.deepEqual(first, await replayProviderEvidence(text));
    assert.deepEqual(first.adapters, { jupiter: "accepted", helius: "accepted" });
    assert.deepEqual(first.blockers, [
      "HELIUS_OWNER_CONCENTRATION_UNKNOWN", "JUPITER_FREEZE_AUTHORITY_UNKNOWN", "JUPITER_MINT_AUTHORITY_UNKNOWN",
      "JUPITER_OWNER_CONCENTRATION_UNKNOWN", "JUPITER_SUSPICIOUS_UNKNOWN", "MISSING_CURVE_EVIDENCE",
      "MISSING_DEPLOYER_HISTORY", "MISSING_DISCOVERY_EVIDENCE", "MISSING_SOCIAL_EVIDENCE",
      "OWNER_CONCENTRATION_AGREEMENT_REJECTED", "PROVIDER_CONSENSUS_REJECTED"
    ]);
    assert.equal(first.consensusAccepted, false);
    assert.equal(first.paperFillCreated, false);
    assert.equal(first.liveExecutionEnabled, false);
    assert.equal(first.authenticationVerifiedByReplay, false);
    assert.equal(first.inputSha256.length, 64);
  } finally { globalThis.fetch = originalFetch; }
});

test("recorded labeling cannot authenticate data or make it paper eligible", async () => {
  const v = await fixture(); v.kind = "recorded"; v.authenticationVerified = true;
  const report = await replayProviderEvidence(JSON.stringify(v));
  assert.equal(report.declaredInputKind, "recorded");
  assert.equal(report.authenticationVerifiedByReplay, false);
  assert.equal(report.paperDecisionEligible, false);
});

test("adapter failures are isolated and raw provider values never reach the report", async () => {
  const v = await fixture(); v.jupiter.tokens[0].audit.isSus = "SECRET_PAYLOAD";
  v.apiKey = "SECRET_KEY"; v.helius.asset.url = "https://example.test/?api-key=SECRET_URL";
  const report = await replayProviderEvidence(JSON.stringify(v));
  assert.deepEqual(report.adapters, { jupiter: "rejected", helius: "accepted" });
  assert.ok(report.blockers.includes("JUPITER_ADAPTER_REJECTED"));
  assert.ok(report.blockers.includes("HELIUS_OWNER_CONCENTRATION_UNKNOWN"));
  assert.doesNotMatch(JSON.stringify(report), /SECRET_|example.test|api-key/);
});

test("unrelated RPC errors reject Helius rather than becoming unknown success", async () => {
  const v = await fixture(); v.helius.largestAccountsErrorCode = -32000;
  const report = await replayProviderEvidence(JSON.stringify(v));
  assert.deepEqual(report.adapters, { jupiter: "accepted", helius: "rejected" });
  assert.ok(report.blockers.includes("HELIUS_ADAPTER_REJECTED"));
});

test("unrelated adapter failures do not hide independently detectable safety or time blockers", async () => {
  const v = await fixture();
  Object.assign(v.jupiter.tokens[0].audit, { isSus: true, mintAuthorityDisabled: false });
  v.jupiter.tokens[0].mcap = "bad";
  v.jupiter.tokens[0].updatedAt = "2026-09-05T11:00:00Z";
  v.helius.largestAccountsErrorCode = -32000;
  v.helius.asset.token_info.freeze_authority = "ActiveAuthority";
  const report = await replayProviderEvidence(JSON.stringify(v));
  assert.deepEqual(report.adapters, { jupiter: "rejected", helius: "rejected" });
  for (const code of ["JUPITER_SUSPICIOUS_FLAGGED", "JUPITER_MINT_AUTHORITY_ACTIVE", "JUPITER_UPDATE_STALE", "HELIUS_FREEZE_AUTHORITY_ACTIVE"]) {
    assert.ok(report.blockers.includes(code), code);
  }
  assert.equal(report.paperFillCreated, false);
});

test("diagnostics never attribute another mint's flags to the requested mint", async () => {
  const v = await fixture(); v.jupiter.tokens[0].id = "different-mint";
  v.jupiter.tokens[0].audit.isSus = true;
  v.helius.asset.id = "different-mint";
  v.helius.asset.token_info.freeze_authority = "ActiveAuthority";
  const report = await replayProviderEvidence(JSON.stringify(v));
  assert.ok(report.blockers.includes("JUPITER_REQUESTED_MINT_MISSING"));
  assert.ok(report.blockers.includes("HELIUS_REQUESTED_MINT_MISSING"));
  assert.ok(!report.blockers.includes("JUPITER_SUSPICIOUS_FLAGGED"));
  assert.ok(!report.blockers.includes("HELIUS_FREEZE_AUTHORITY_ACTIVE"));
});

test("explicit unsafe flags are reported alongside disagreement and concentration blockers", async () => {
  const v = await fixture(); Object.assign(v.jupiter.tokens[0].audit, { isSus: true, mintAuthorityDisabled: false, freezeAuthorityDisabled: false });
  const report = await replayProviderEvidence(JSON.stringify(v));
  for (const code of ["JUPITER_SUSPICIOUS_FLAGGED", "JUPITER_MINT_AUTHORITY_ACTIVE", "JUPITER_FREEZE_AUTHORITY_ACTIVE",
    "MINT_AUTHORITY_DISAGREEMENT", "FREEZE_AUTHORITY_DISAGREEMENT", "OWNER_CONCENTRATION_AGREEMENT_REJECTED"]) {
    assert.ok(report.blockers.includes(code), code);
  }
});

test("fresh collections never substitute for stale source update time", async () => {
  const v = await fixture(); v.jupiter.tokens[0].updatedAt = "2026-09-05T11:00:00.000Z";
  assert.ok((await replayProviderEvidence(JSON.stringify(v))).blockers.includes("JUPITER_UPDATE_STALE"));
  v.collectedAt.helius = "2026-09-05T11:00:00.000Z";
  const stale = await replayProviderEvidence(JSON.stringify(v));
  assert.ok(stale.blockers.includes("HELIUS_COLLECTION_STALE"));
  assert.ok(stale.blockers.includes("PROVIDER_COLLECTION_SKEW"));
  v.collectedAt.jupiter = "2026-09-05T12:02:00.000Z";
  assert.ok((await replayProviderEvidence(JSON.stringify(v))).blockers.includes("JUPITER_COLLECTION_FUTURE"));
});

test("future and malformed source updates remain explicit blockers", async () => {
  for (const updatedAt of ["2026-09-05T12:00:59Z", "2026-09-05T12:10:00Z", "invalid-secret"]) {
    const v = await fixture(); v.jupiter.tokens[0].updatedAt = updatedAt;
    const report = await replayProviderEvidence(JSON.stringify(v));
    assert.ok(report.blockers.includes(updatedAt === "invalid-secret" ? "JUPITER_UPDATE_TIME_INVALID" : "JUPITER_UPDATE_FUTURE"));
    assert.doesNotMatch(JSON.stringify(report), /invalid-secret/);
  }
});

test("invalid versions, identity, timestamps and ambiguous RPC outcomes reject the envelope", async () => {
  for (const change of [
    (v: any) => { v.schemaVersion = 2; }, (v: any) => { v.mint = "SECRET"; },
    (v: any) => { v.referenceTime = "2026-02-30T12:00:00.000Z"; },
    (v: any) => { delete v.collectedAt; }, (v: any) => { v.helius.largestAccounts = {}; },
    (v: any) => { delete v.helius.largestAccountsErrorCode; }
  ]) {
    const v = await fixture(); change(v);
    await assert.rejects(() => replayProviderEvidence(JSON.stringify(v)), /replay/);
  }
  await assert.rejects(() => replayProviderEvidence("SECRET_INVALID_JSON"), { message: "replay input is not valid JSON" });
  await assert.rejects(() => replayProviderEvidence(" ".repeat(MAX_REPLAY_BYTES + 1)), /size limit/);
});

test("bounded file reader and CLI reject oversized/malformed input without leaking paths", async () => {
  const dir = await mkdtemp(join(tmpdir(), "as001-replay-"));
  try {
    const path = join(dir, "SECRET_PATH.json");
    await writeFile(path, " ".repeat(MAX_REPLAY_BYTES + 1));
    await assert.rejects(() => readReplayFile(path), /size limit/);
    await writeFile(path, "SECRET_CONTENT");
    const result = spawnSync(process.execPath, ["--import", "tsx", "src/cli/replay-evidence.ts", path], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.doesNotMatch(result.stderr, /SECRET_|as001-replay/);
    assert.equal(JSON.parse(result.stderr).code, "REPLAY_INPUT_REJECTED");
  } finally { await rm(dir, { recursive: true, force: true }); }
});
