import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
import { HeliusAssetClient } from "../src/providers/helius-asset-client.js";
import { JupiterTokenClient } from "../src/providers/jupiter-token-client.js";
import { requireProviderConsensus } from "../src/providers/provider-consensus.js";
import type { SolanaRpcReader } from "../src/providers/read-only-solana-rpc.js";

const mint = "DemoMintSafe1111111111111111111111111111111";
const observedAt = "2026-09-05T12:00:56.000Z";
const omitted = Symbol("omitted");

async function heliusSnapshot(field: string, value: unknown) {
  const payload = JSON.parse(await readFile("fixtures/providers/helius-aeth.json", "utf8"));
  if (value === omitted) delete payload.asset.token_info[field];
  else payload.asset.token_info[field] = value;
  const values: Record<string, unknown> = {
    getAsset: payload.asset,
    getTokenLargestAccounts: payload.largestAccounts,
    getTokenSupply: payload.supply,
    getSlot: payload.slot
  };
  const rpc: SolanaRpcReader = {
    async call<T>(method: string): Promise<T> { return values[method] as T; }
  };
  return new HeliusAssetClient(rpc, () => new Date(observedAt)).getChainSnapshot(mint);
}

type JupiterSafetyField = "isSus" | "mintAuthorityDisabled" | "freezeAuthorityDisabled";

async function jupiterSnapshot(field: JupiterSafetyField, value: unknown) {
  const tokens = JSON.parse(await readFile("fixtures/providers/jupiter-token-aeth.json", "utf8"));
  const prices = JSON.parse(await readFile("fixtures/providers/jupiter-price-aeth.json", "utf8"));
  if (value === omitted) delete tokens[0].audit[field];
  else tokens[0].audit[field] = value;
  return new JupiterTokenClient("mock-key", async (url) =>
    new Response(JSON.stringify(url.includes("/price/v3") ? prices : tokens))
  ).getResearchSnapshot(mint);
}

for (const [field, output] of [
  ["mint_authority", "mintAuthorityRevoked"],
  ["freeze_authority", "freezeAuthorityRevoked"]
] as const) {
  test(`Helius ${field} distinguishes explicit null from an active authority`, async () => {
    assert.equal((await heliusSnapshot(field, null))[output], true);
    assert.equal((await heliusSnapshot(field, "AuthorityAddress"))[output], false);
  });

  test(`Helius ${field} rejects absent and malformed values without leaking payloads`, async (t) => {
    for (const [label, value] of [
      ["omitted", omitted], ["undefined", undefined], ["empty", ""],
      ["whitespace", " \t\n"], ["false", false], ["true", true],
      ["number", 42], ["array", ["sensitive-marker"]],
      ["object", { secret: "sensitive-marker" }]
    ] as const) {
      await t.test(label, async () => {
        await assert.rejects(() => heliusSnapshot(field, value), {
          message: `Helius response has invalid ${field}`
        });
      });
    }
  });
}

test("Jupiter preserves explicit suspicious flags and consensus rejects true", async () => {
  const helius = await heliusSnapshot("mint_authority", null);
  const safe = await jupiterSnapshot("isSus", false);
  assert.equal(safe.suspicious, false);
  assert.throws(() => requireProviderConsensus(safe, helius), /concentration/);
  const suspicious = await jupiterSnapshot("isSus", true);
  assert.equal(suspicious.suspicious, true);
  assert.throws(() => requireProviderConsensus(suspicious, helius), /marked the token as suspicious/);
});

test("Jupiter preserves omitted optional safety booleans as unknown and consensus fails closed", async (t) => {
  const helius = await heliusSnapshot("mint_authority", null);
  for (const [field, output] of [
    ["isSus", "suspicious"],
    ["mintAuthorityDisabled", "mintAuthorityRevoked"],
    ["freezeAuthorityDisabled", "freezeAuthorityRevoked"]
  ] as const) {
    await t.test(field, async () => {
      for (const value of [omitted, undefined, null]) {
        const snapshot = await jupiterSnapshot(field, value);
        assert.equal(snapshot[output], null);
        assert.throws(() => requireProviderConsensus(snapshot, helius), /safety attestations are incomplete/);
      }
    });
  }
});

test("Jupiter rejects malformed optional safety booleans without leaking payloads", async (t) => {
  for (const field of ["isSus", "mintAuthorityDisabled", "freezeAuthorityDisabled"] as const) {
    await t.test(field, async (fieldTest) => {
      for (const [label, value] of [
        ["string false", "false"], ["string true", "true"], ["empty", ""],
        ["zero", 0], ["one", 1], ["array", ["sensitive-marker"]],
        ["object", { secret: "sensitive-marker" }]
      ] as const) {
        await fieldTest.test(label, async () => {
          await assert.rejects(() => jupiterSnapshot(field, value), {
            message: `Jupiter response has invalid ${field === "isSus" ? "audit.isSus" : field === "mintAuthorityDisabled" ? "mint-authority audit" : "freeze-authority audit"}`
          });
        });
      }
    });
  }
});
