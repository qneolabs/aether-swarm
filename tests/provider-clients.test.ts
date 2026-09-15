import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { loadProviderAuth, providerAuthStatus } from "../src/config/provider-auth.js";
import { createHeliusRpcClient, HeliusAssetClient } from "../src/providers/helius-asset-client.js";
import { JupiterTokenClient } from "../src/providers/jupiter-token-client.js";
import { requireProviderConsensus } from "../src/providers/provider-consensus.js";
import { ReadOnlyJsonClient } from "../src/providers/read-only-json-client.js";
import type { SolanaRpcReader } from "../src/providers/read-only-solana-rpc.js";
import { syntheticOwnerAgreement, SYNTHETIC_MINT } from "../src/data/synthetic-concentration.js";
import { requireOwnerAgreement } from "../src/domain/concentration.js";

const mint = "DemoMintSafe1111111111111111111111111111111";

async function fixture(name: string): Promise<unknown> {
  return JSON.parse(await readFile(resolve("fixtures", "providers", name), "utf8")) as unknown;
}

test("provider auth reports configuration without claiming authentication or data readiness", () => {
  const auth = loadProviderAuth({ HELIUS_API_KEY: "helius-test-key", JUPITER_API_KEY: "jup_test_key" });
  assert.deepEqual(providerAuthStatus(auth), {
    heliusConfigured: true,
    jupiterConfigured: true,
    credentialsConfigured: true,
    authenticationVerified: false,
    liveReadOnlyDataReady: false
  });
  assert.throws(() => loadProviderAuth({ HELIUS_API_KEY: "bad\nkey" }), /malformed/i);
  for (const env of [{}, { HELIUS_API_KEY: "helius-test-key" }, { JUPITER_API_KEY: "jup_test_key" }]) {
    const status = providerAuthStatus(loadProviderAuth(env));
    assert.equal(status.credentialsConfigured, false);
    assert.equal(status.authenticationVerified, false);
    assert.equal(status.liveReadOnlyDataReady, false);
  }
  assert.throws(() => providerAuthStatus({ jupiterApiKey: "bad\nkey" }), /malformed/);
  assert.doesNotMatch(JSON.stringify(providerAuthStatus(auth)), /helius-test-key|jup_test_key/);
});

test("Jupiter requires a valid configured key before any request", () => {
  let calls = 0;
  for (const key of [undefined, "", "  ", "short", "secret\nkey", "secret\0key"]) {
    assert.throws(() => new JupiterTokenClient(key, async () => { calls++; return new Response("{}"); }), /JUPITER_API_KEY/);
  }
  assert.equal(calls, 0);
});

test("Jupiter authenticates both read endpoints without exposing the key in URLs", async () => {
  const tokens = await fixture("jupiter-token-aeth.json");
  const prices = await fixture("jupiter-price-aeth.json");
  const paths: string[] = [];
  const client = new JupiterTokenClient("  mock-key  ", async (url, init) => {
    assert.equal(init.method, "GET");
    assert.equal(init.redirect, "error");
    assert.equal((init.headers as Record<string, string>)["x-api-key"], "mock-key");
    assert.doesNotMatch(url, /mock-key/);
    paths.push(new URL(url).pathname);
    return new Response(JSON.stringify(url.includes("/price/v3") ? prices : tokens));
  });
  await client.getResearchSnapshot(mint);
  assert.deepEqual(paths.sort(), ["/price/v3", "/tokens/v2/search"]);
});

test("Jupiter rejects authentication failures without response bodies or key leakage", async () => {
  for (const status of [401, 403]) {
    const client = new JupiterTokenClient("mock-key", async () => new Response("mock-key sensitive-body", { status }));
    await assert.rejects(() => client.getResearchSnapshot(mint), (error: Error) => {
      assert.match(error.message, /authentication or permission/);
      assert.doesNotMatch(error.message, /mock-key|sensitive-body/);
      return true;
    });
  }
});

test("transport errors cannot impersonate trusted provider errors to leak credentials", async () => {
  const client = new JupiterTokenClient("mock-key", async () => { throw new Error("provider mock-key sensitive-body"); });
  await assert.rejects(() => client.getResearchSnapshot(mint), { message: "provider network request failed" });
});

test("read-only JSON client uses header auth and redacts authentication failures", async () => {
  let capturedHeader = "";
  let capturedUrl = "";
  const client = new ReadOnlyJsonClient("https://api.example.test", "secret-test-key", async (url, init) => {
    capturedUrl = url;
    capturedHeader = String((init.headers as Record<string, string>)["x-api-key"]);
    return new Response(JSON.stringify({ code: 401, message: "key secret-test-key rejected" }), { status: 401 });
  });
  await assert.rejects(() => client.getJson("/tokens", { query: "A B" }), (error: Error) => {
    assert.match(error.message, /authentication/i);
    assert.doesNotMatch(error.message, /secret-test-key/);
    return true;
  });
  assert.equal(capturedHeader, "secret-test-key");
  assert.match(capturedUrl, /query=A\+B/);
});

test("Jupiter fixture normalizes token and Price V3 data", async () => {
  const tokenFixture = await fixture("jupiter-token-aeth.json");
  const priceFixture = await fixture("jupiter-price-aeth.json");
  const client = new JupiterTokenClient("jup_test_key", async (url, init) => {
    assert.equal((init.headers as Record<string, string>)["x-api-key"], "jup_test_key");
    return new Response(JSON.stringify(url.includes("/price/v3") ? priceFixture : tokenFixture));
  });
  const snapshot = await client.getResearchSnapshot(mint);
  assert.equal(snapshot.mint, mint);
  assert.equal(snapshot.priceUsd, 0.00421);
  assert.equal(snapshot.buySellRatio, 1.8);
  assert.equal(snapshot.mintAuthorityRevoked, true);
  assert.equal(snapshot.providerReportedConcentrationPct, 21);
  assert.equal(snapshot.ownerConcentration.status, "unknown");
});

test("legacy Helius fixture cannot certify concentration but preserves authority state", async () => {
  const payload = await fixture("helius-aeth.json") as {
    asset: unknown;
    largestAccounts: unknown;
    supply: unknown;
    slot: number;
  };
  const rpc: SolanaRpcReader = {
    async call<T>(method: string): Promise<T> {
      const values: Record<string, unknown> = {
        getAsset: payload.asset,
        getTokenLargestAccounts: payload.largestAccounts,
        getTokenSupply: payload.supply,
        getSlot: payload.slot
      };
      return values[method] as T;
    }
  };
  const snapshot = await new HeliusAssetClient(rpc, () => new Date("2026-09-05T12:00:56.000Z")).getChainSnapshot(mint);
  assert.equal(snapshot.accountConcentration.status, "invalid");
  assert.equal(snapshot.ownerConcentration.status, "invalid");
  assert.equal(snapshot.mintAuthorityRevoked, true);
  assert.equal(snapshot.freezeAuthorityRevoked, true);
  assert.equal(snapshot.slot, 348004026);
});

test("Helius endpoint remains read-only and requires an API key", async () => {
  assert.throws(() => createHeliusRpcClient(""), /API key is required/i);
  let calls = 0;
  const client = createHeliusRpcClient("helius-test-key", "mainnet-beta", async () => {
    calls += 1;
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "unused" }));
  });
  await assert.rejects(() => client.call("sendTransaction", ["payload"]), /not allowed/i);
  assert.equal(calls, 0);

  const failing = createHeliusRpcClient("helius-secret-key", "mainnet-beta", async (url) => {
    throw new Error(`failed to fetch ${url}`);
  });
  await assert.rejects(() => failing.call("getSlot"), (error: Error) => {
    assert.match(error.message, /network request failed/i);
    assert.doesNotMatch(error.message, /helius-secret-key/);
    return true;
  });
});

test("Helius degrades live -32600 largest-account incompatibility to unknown concentration", async () => {
  const payload = await fixture("helius-aeth.json") as {
    asset: unknown; largestAccounts: unknown; supply: unknown; slot: number;
  };
  const params = new Map<string, unknown>();
  const values: Record<string, unknown> = { getAsset: payload.asset, getTokenSupply: payload.supply, getSlot: payload.slot };
  const rpc: SolanaRpcReader = {
    async call<T>(method: string, methodParams?: unknown): Promise<T> {
      params.set(method, methodParams);
      if (method === "getTokenLargestAccounts") throw new Error("Solana RPC returned error code -32600");
      return values[method] as T;
    }
  };
  const snapshot = await new HeliusAssetClient(rpc, () => new Date("2026-09-05T12:00:56.000Z")).getChainSnapshot(mint);
  assert.equal(snapshot.accountConcentration.status, "unknown");
  assert.equal(snapshot.ownerConcentration.status, "unknown");
  assert.equal(snapshot.mintAuthorityRevoked, true);
  assert.equal(snapshot.freezeAuthorityRevoked, true);
  assert.deepEqual(params.get("getAsset"), { id: mint, displayOptions: { showFungible: true } });
});

test("Helius does not suppress unrelated largest-account RPC failures", async () => {
  const payload = await fixture("helius-aeth.json") as { asset: unknown; supply: unknown; slot: number };
  const values: Record<string, unknown> = { getAsset: payload.asset, getTokenSupply: payload.supply, getSlot: payload.slot };
  const rpc: SolanaRpcReader = {
    async call<T>(method: string): Promise<T> {
      if (method === "getTokenLargestAccounts") throw new Error("Solana RPC returned error code -32000");
      return values[method] as T;
    }
  };
  await assert.rejects(
    () => new HeliusAssetClient(rpc).getChainSnapshot(mint),
    { message: "Solana RPC returned error code -32000" }
  );
});

test("provider consensus fails closed on safety disagreement", async () => {
  const tokenFixture = await fixture("jupiter-token-aeth.json");
  const priceFixture = await fixture("jupiter-price-aeth.json");
  const rawJupiter = await new JupiterTokenClient("mock-key", async (url) => {
    return new Response(JSON.stringify(url.includes("/price/v3") ? priceFixture : tokenFixture));
  }).getResearchSnapshot(mint);
  const now = new Date("2026-09-05T12:01:00.000Z");
  const pair = syntheticOwnerAgreement(SYNTHETIC_MINT, "2026-09-05T12:00:56.000Z");
  // Synthetic comparable observations explicitly replace unverified provider diagnostics.
  const jupiter = { ...rawJupiter, mint: SYNTHETIC_MINT, ownerConcentration: pair.observations[0] };
  const helius = {
    mint: SYNTHETIC_MINT,
    observedAt: "2026-09-05T12:00:56.000Z",
    slot: 348004026,
    supplyRaw: "1000000000000",
    decimals: 6,
    accountConcentration: pair.observations[1],
    ownerConcentration: pair.observations[1],
    mintAuthorityRevoked: true,
    freezeAuthorityRevoked: true
  };
  assert.equal(requireOwnerAgreement(requireProviderConsensus(jupiter, helius, 5, now).ownerConcentration, SYNTHETIC_MINT).displayPct, 21);
  assert.throws(() => requireProviderConsensus(jupiter, { ...helius, mintAuthorityRevoked: false }), /disagree/i);
  const high = syntheticOwnerAgreement(SYNTHETIC_MINT, "2026-09-05T12:00:56.000Z", 40);
  assert.throws(() => requireProviderConsensus(jupiter, { ...helius, ownerConcentration: high.observations[1] }, 5, now), /allowed difference/i);
  const bothUnsafe = requireProviderConsensus(
    { ...jupiter, mintAuthorityRevoked: false, freezeAuthorityRevoked: false },
    { ...helius, mintAuthorityRevoked: false, freezeAuthorityRevoked: false }, 5, now
  );
  assert.equal(bothUnsafe.mintAuthorityRevoked, false);
  assert.equal(bothUnsafe.freezeAuthorityRevoked, false);
});
