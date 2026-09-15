import type { SolanaCluster } from "../domain/execution.js";
import { ReadOnlySolanaRpcClient, type RpcFetchLike, type SolanaRpcReader } from "./read-only-solana-rpc.js";
import { ACCOUNT_METRIC, OWNER_METRIC, calculateConcentration, type ConcentrationContext, type ConcentrationEvidence } from "../domain/concentration.js";

interface HeliusAssetPayload {
  id?: unknown;
  last_indexed_slot?: unknown;
  token_info?: {
    supply?: unknown;
    decimals?: unknown;
    mint_authority?: unknown;
    freeze_authority?: unknown;
  };
}

interface TokenAccountsPayload {
  context?: { slot?: number };
  value?: Array<{ address?: string; amount?: unknown }>;
}

interface TokenSupplyPayload {
  context?: { slot?: number };
  value?: { amount?: unknown };
}

export interface HeliusChainSnapshot {
  mint: string;
  observedAt: string;
  slot: number;
  supplyRaw: string;
  decimals: number;
  accountConcentration: ConcentrationEvidence;
  ownerConcentration: ConcentrationEvidence;
  mintAuthorityRevoked: boolean;
  freezeAuthorityRevoked: boolean;
}

function positiveInteger(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) throw new Error(`Helius response has invalid ${field}`);
  return value;
}

function integerString(value: unknown, field: string): string {
  if (typeof value !== "string" || !/^\d+$/.test(value)) throw new Error(`Helius response has invalid ${field}`);
  return value;
}

function authorityRevoked(value: unknown, field: string): boolean {
  if (value === null) return true;
  if (typeof value === "string" && value.trim()) return false;
  throw new Error(`Helius response has invalid ${field}`);
}

function isUnavailableLargestAccountsError(error: unknown): boolean {
  return error instanceof Error && error.message === "Solana RPC returned error code -32600";
}

export function createHeliusRpcClient(
  apiKey: string,
  cluster: SolanaCluster = "mainnet-beta",
  fetcher: RpcFetchLike = fetch
): ReadOnlySolanaRpcClient {
  const key = apiKey.trim();
  if (!key) throw new Error("Helius API key is required");
  if (/\s/.test(key)) throw new Error("Helius API key is malformed");
  const subdomain = cluster === "devnet" ? "devnet" : "mainnet";
  return new ReadOnlySolanaRpcClient(`https://${subdomain}.helius-rpc.com/?api-key=${encodeURIComponent(key)}`, fetcher);
}

export class HeliusAssetClient {
  constructor(
    private readonly rpc: SolanaRpcReader,
    private readonly now: () => Date = () => new Date(),
    private readonly cluster: SolanaCluster = "mainnet-beta"
  ) {}

  async getChainSnapshot(mint: string): Promise<HeliusChainSnapshot> {
    if (!mint.trim()) throw new Error("Helius token mint is required");
    const largestAccountsPromise = this.rpc
      .call<TokenAccountsPayload>("getTokenLargestAccounts", [mint, { commitment: "finalized" }])
      .catch((error: unknown): TokenAccountsPayload | null => {
        if (isUnavailableLargestAccountsError(error)) return null;
        throw error;
      });
    const [asset, largestAccounts, tokenSupply, slot] = await Promise.all([
      this.rpc.call<HeliusAssetPayload>("getAsset", { id: mint, displayOptions: { showFungible: true } }),
      largestAccountsPromise,
      this.rpc.call<TokenSupplyPayload>("getTokenSupply", [mint, { commitment: "finalized" }]),
      this.rpc.call<number>("getSlot")
    ]);
    if (asset.id !== mint || !asset.token_info) throw new Error("Helius did not return the requested token asset");
    const supplyRaw = integerString(tokenSupply.value?.amount, "token supply");
    const supply = BigInt(supplyRaw);
    if (supply <= 0n) throw new Error("Helius token supply must be positive");
    if (largestAccounts && (!Array.isArray(largestAccounts.value) || largestAccounts.value.length === 0)) {
      throw new Error("Helius response is missing largest token accounts");
    }
    const observedAt = this.now().toISOString();
    const context: ConcentrationContext = {
      schemaVersion: 1, metric: ACCOUNT_METRIC, topN: 10, denominatorSemantics: "total-mint-supply/v1",
      exclusions: "none/v1", cluster: this.cluster, mint, tokenProgram: null, source: "helius",
      method: "getTokenLargestAccounts/getTokenSupply", collectedAt: observedAt,
      observedAt: null, slot: largestAccounts?.context?.slot ?? null, commitment: largestAccounts ? "finalized" : null,
      evidenceRef: `helius:${mint}:${observedAt}:getTokenLargestAccounts`,
      coverage: largestAccounts
        ? { status: "largest-accounts", paginationExhausted: false, evidenceRef: "solana-rpc:getTokenLargestAccounts" }
        : { status: "unknown", paginationExhausted: false, evidenceRef: null }
    };
    const accountConcentration: ConcentrationEvidence = largestAccounts
      ? calculateConcentration({
          context,
          supply: { amountRaw: supplyRaw, mint, slot: tokenSupply.context?.slot ?? null, commitment: "finalized" },
          accounts: largestAccounts.value!.map(row => ({
            address: row.address ?? "", amountRaw: row.amount as string, mint, tokenProgram: null,
            slot: largestAccounts.context?.slot ?? null, commitment: "finalized" as const
          }))
        })
      : {
          status: "unknown",
          context,
          reason: "getTokenLargestAccounts is unavailable from the configured Helius endpoint"
        };
    const decimals = asset.token_info.decimals;
    if (typeof decimals !== "number" || !Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
      throw new Error("Helius response has invalid token decimals");
    }
    return {
      mint,
      observedAt,
      slot: positiveInteger(slot, "slot"),
      supplyRaw,
      decimals,
      accountConcentration,
      ownerConcentration: {
        status: accountConcentration.status === "invalid" ? "invalid" : "unknown",
        context: { ...context, metric: OWNER_METRIC, coverage: { status: "partial", paginationExhausted: false, evidenceRef: null } },
        reason: accountConcentration.status === "known"
          ? "largest token accounts cannot establish complete coherent owner coverage"
          : "owner concentration cannot be certified because account concentration evidence is unavailable or invalid"
      },
      mintAuthorityRevoked: authorityRevoked(asset.token_info.mint_authority, "mint_authority"),
      freezeAuthorityRevoked: authorityRevoked(asset.token_info.freeze_authority, "freeze_authority")
    };
  }
}
