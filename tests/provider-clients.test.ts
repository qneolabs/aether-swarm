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

const mint = "DemoMintSafe1111111111111111111111111111111";

async function fixture(name: string): Promise<unknown> {
  return JSON.parse(await readFile(resolve("fixtures", "providers", name), "utf8")) as unknown;
}

test("provider auth reports readiness without exposing secret values", () => {
  const auth = loadProviderAuth({ HELIUS_API_KEY: "helius-test-key", JUPITER_API_KEY: "jup_test_key" });
  assert.deepEqual(providerAuthStatus(auth), {
    heliusConfigured: true,
    jupiterConfigured: true,
    liveReadOnlyDataReady: true
  });
  assert.throws(() => loadProviderAuth({ HELIUS_API_KEY: "bad\nkey" }), /malformed/i);
  assert.equal(providerAuthStatus(loadProviderAuth({ HELIUS_API_KEY: "helius-test-key" })).liveReadOnlyDataReady, true);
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
  assert.equal(snapshot.holderConcentrationPct, 21);
});

test("Helius fixture computes top-ten concentration and authority state", async () => {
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
  assert.equal(snapshot.holderConcentrationPct, 21);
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

test("provider consensus fails closed on safety disagreement", async () => {
  const tokenFixture = await fixture("jupiter-token-aeth.json");
  const priceFixture = await fixture("jupiter-price-aeth.json");
  const jupiter = await new JupiterTokenClient(undefined, async (url) => {
    return new Response(JSON.stringify(url.includes("/price/v3") ? priceFixture : tokenFixture));
  }).getResearchSnapshot(mint);
  const helius = {
    mint,
    observedAt: "2026-09-05T12:00:56.000Z",
    slot: 348004026,
    supplyRaw: "1000000000000",
    decimals: 6,
    holderConcentrationPct: 21,
    mintAuthorityRevoked: true,
    freezeAuthorityRevoked: true
  };
  assert.equal(requireProviderConsensus(jupiter, helius).holderConcentrationPct, 21);
  assert.throws(() => requireProviderConsensus(jupiter, { ...helius, mintAuthorityRevoked: false }), /disagree/i);
  assert.throws(() => requireProviderConsensus(jupiter, { ...helius, holderConcentrationPct: 40 }), /allowed difference/i);
  const bothUnsafe = requireProviderConsensus(
    { ...jupiter, mintAuthorityRevoked: false, freezeAuthorityRevoked: false },
    { ...helius, mintAuthorityRevoked: false, freezeAuthorityRevoked: false }
  );
  assert.equal(bothUnsafe.mintAuthorityRevoked, false);
  assert.equal(bothUnsafe.freezeAuthorityRevoked, false);
});
