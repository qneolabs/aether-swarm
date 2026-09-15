import test from "node:test";
import assert from "node:assert/strict";
import {
  assembleCandidate,
  CompositeCandidateProvider,
  type CandidateObservationBundle
} from "../src/providers/candidate-assembler.js";
import { ReadOnlySolanaRpcClient } from "../src/providers/read-only-solana-rpc.js";
import { syntheticOwnerAgreement, SYNTHETIC_MINT } from "../src/data/synthetic-concentration.js";

const now = new Date("2026-09-05T12:01:00.000Z");

function bundle(): CandidateObservationBundle {
  return {
    discovery: {
      mint: SYNTHETIC_MINT,
      symbol: "AETH",
      detectedAt: "2026-09-05T11:56:00.000Z",
      observedAt: "2026-09-05T12:00:50.000Z"
    },
    chain: {
      mint: SYNTHETIC_MINT,
      observedAt: "2026-09-05T12:00:52.000Z",
      ownerConcentration: syntheticOwnerAgreement(SYNTHETIC_MINT, "2026-09-05T12:00:52.000Z", 20),
      mintAuthorityRevoked: true,
      freezeAuthorityRevoked: true,
      deployerRugCount: 0,
      deployerSuccessfulLaunches: 2
    },
    market: {
      mint: SYNTHETIC_MINT,
      observedAt: "2026-09-05T12:00:55.000Z",
      priceUsd: 0.0042,
      liquidityUsd: 48_000,
      marketCapUsd: 310_000,
      curveProgressPct: 43,
      buySellRatio: 1.8
    },
    social: {
      mint: SYNTHETIC_MINT,
      observedAt: "2026-09-05T12:00:51.000Z",
      socialMentions24h: 240
    }
  };
}

test("candidate assembler requires fresh, time-aligned observations for one mint", () => {
  const candidate = assembleCandidate(bundle(), now);
  assert.equal(candidate.mint, SYNTHETIC_MINT);
  assert.equal(candidate.ageMinutes, 5);
  assert.equal(candidate.observedAt, "2026-09-05T12:00:50.000Z");

  const mismatched = bundle();
  mismatched.social.mint = "OtherMint";
  assert.throws(() => assembleCandidate(mismatched, now), /same mint/i);

  const stale = bundle();
  stale.chain.observedAt = "2026-09-05T11:59:00.000Z";
  assert.throws(() => assembleCandidate(stale, now), /stale/i);

  assert.throws(() => assembleCandidate(bundle(), now, {
    maxObservationAgeSeconds: -1,
    maxObservationSkewSeconds: 10,
    maxFutureSkewSeconds: 2
  }), /policy limits/i);
});

test("read-only Solana client rejects transaction methods before network access", async () => {
  let calls = 0;
  const client = new ReadOnlySolanaRpcClient("https://rpc.example.test", async () => {
    calls += 1;
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "unused" }));
  });
  await assert.rejects(() => client.call("sendTransaction", ["payload"]), /not allowed/i);
  await assert.rejects(() => client.call("requestAirdrop", ["wallet", 1]), /not allowed/i);
  assert.equal(calls, 0);
});

test("composite provider assembles independent observations into one candidate", async () => {
  const observations = bundle();
  const provider = new CompositeCandidateProvider(
    { async observe() { return observations.discovery; } },
    { async observe() { return observations.chain; } },
    { async observe() { return observations.market; } },
    { async observe() { return observations.social; } },
    undefined,
    () => now
  );
  const candidate = await provider.observe(SYNTHETIC_MINT);
  assert.equal(candidate.symbol, "AETH");
  await assert.rejects(() => provider.observe(" "), /mint is required/i);
  await assert.rejects(() => provider.observe("DifferentMint"), /different mint/i);
});

test("read-only Solana client accepts allowlisted queries and validates responses", async () => {
  let requestBody = "";
  const client = new ReadOnlySolanaRpcClient("https://rpc.example.test", async (_url, init) => {
    requestBody = String(init.body);
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: 123 }), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  });
  const slot = await client.call<number>("getSlot");
  assert.equal(slot, 123);
  assert.match(requestBody, /"method":"getSlot"/);
});

test("read-only Solana client fails closed on malformed provider responses", async () => {
  const client = new ReadOnlySolanaRpcClient("https://rpc.example.test", async () => new Response("not-json"));
  await assert.rejects(() => client.call("getSlot"), /invalid JSON/i);
});
