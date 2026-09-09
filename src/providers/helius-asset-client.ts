import type { SolanaCluster } from "../domain/execution.js";
import { ReadOnlySolanaRpcClient, type RpcFetchLike, type SolanaRpcReader } from "./read-only-solana-rpc.js";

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
  value?: Array<{ amount?: unknown }>;
}

interface TokenSupplyPayload {
  value?: { amount?: unknown };
}

export interface HeliusChainSnapshot {
  mint: string;
  observedAt: string;
  slot: number;
  supplyRaw: string;
  decimals: number;
  holderConcentrationPct: number;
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
    private readonly now: () => Date = () => new Date()
  ) {}

  async getChainSnapshot(mint: string): Promise<HeliusChainSnapshot> {
    if (!mint.trim()) throw new Error("Helius token mint is required");
    const [asset, largestAccounts, tokenSupply, slot] = await Promise.all([
      this.rpc.call<HeliusAssetPayload>("getAsset", { id: mint }),
      this.rpc.call<TokenAccountsPayload>("getTokenLargestAccounts", [mint]),
      this.rpc.call<TokenSupplyPayload>("getTokenSupply", [mint]),
      this.rpc.call<number>("getSlot")
    ]);
    if (asset.id !== mint || !asset.token_info) throw new Error("Helius did not return the requested token asset");
    const supplyRaw = integerString(tokenSupply.value?.amount ?? asset.token_info.supply, "token supply");
    const supply = BigInt(supplyRaw);
    if (supply <= 0n) throw new Error("Helius token supply must be positive");
    if (!Array.isArray(largestAccounts.value) || largestAccounts.value.length === 0) {
      throw new Error("Helius response is missing largest token accounts");
    }
    const topTen = largestAccounts.value.slice(0, 10).reduce((sum, account) => {
      return sum + BigInt(integerString(account.amount, "largest-account amount"));
    }, 0n);
    const holderConcentrationPct = Number((topTen * 1_000_000n) / supply) / 10_000;
    if (holderConcentrationPct < 0 || holderConcentrationPct > 100) {
      throw new Error("Helius holder concentration is outside the valid percentage range");
    }
    const decimals = asset.token_info.decimals;
    if (typeof decimals !== "number" || !Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
      throw new Error("Helius response has invalid token decimals");
    }
    return {
      mint,
      observedAt: this.now().toISOString(),
      slot: positiveInteger(slot, "slot"),
      supplyRaw,
      decimals,
      holderConcentrationPct,
      mintAuthorityRevoked: authorityRevoked(asset.token_info.mint_authority, "mint_authority"),
      freezeAuthorityRevoked: authorityRevoked(asset.token_info.freeze_authority, "freeze_authority")
    };
  }
}
