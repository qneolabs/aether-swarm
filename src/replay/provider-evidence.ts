import { createHash } from "node:crypto";
import { open } from "node:fs/promises";
import { CONCENTRATION_FRESHNESS, isTokenAddress, requireKnownConcentration, requireOwnerAgreement } from "../domain/concentration.js";
import { HeliusAssetClient, type HeliusChainSnapshot } from "../providers/helius-asset-client.js";
import { JupiterTokenClient, type JupiterResearchSnapshot } from "../providers/jupiter-token-client.js";
import { requireProviderConsensus } from "../providers/provider-consensus.js";
import type { SolanaRpcReader } from "../providers/read-only-solana-rpc.js";

export const MAX_REPLAY_BYTES = 1_000_000;
type ObjectValue = Record<string, unknown>;
interface ReplayBundle {
  schemaVersion: 1;
  kind: "synthetic" | "recorded";
  mint: string;
  referenceTime: string;
  collectedAt: { jupiter: string; helius: string };
  jupiter: { tokens: unknown[]; prices: ObjectValue };
  helius: { asset: ObjectValue; supply: ObjectValue; slot: number; largestAccounts?: ObjectValue; largestAccountsErrorCode?: number };
}
const object = (v: unknown): v is ObjectValue => v !== null && typeof v === "object" && !Array.isArray(v);
function timestamp(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === (value.includes(".") ? value : value.replace("Z", ".000Z"));
}
function parseBundle(text: string): ReplayBundle {
  if (Buffer.byteLength(text, "utf8") > MAX_REPLAY_BYTES) throw new Error("replay input exceeds size limit");
  let v: unknown;
  try { v = JSON.parse(text); } catch { throw new Error("replay input is not valid JSON"); }
  if (!object(v) || v.schemaVersion !== 1 || !["synthetic", "recorded"].includes(v.kind as string) ||
      !isTokenAddress(v.mint) || !timestamp(v.referenceTime) || !object(v.collectedAt) ||
      !timestamp(v.collectedAt.jupiter) || !timestamp(v.collectedAt.helius) ||
      !object(v.jupiter) || !Array.isArray(v.jupiter.tokens) || !object(v.jupiter.prices) ||
      !object(v.helius) || !object(v.helius.asset) || !object(v.helius.supply) ||
      !Number.isSafeInteger(v.helius.slot) || (v.helius.slot as number) <= 0) throw new Error("replay envelope is invalid");
  const h = v.helius;
  const hasAccounts = Object.hasOwn(h, "largestAccounts");
  const hasError = Object.hasOwn(h, "largestAccountsErrorCode");
  if (hasAccounts === hasError || (hasAccounts && !object(h.largestAccounts)) ||
      (hasError && !Number.isSafeInteger(h.largestAccountsErrorCode))) throw new Error("replay RPC outcome is invalid");
  return v as unknown as ReplayBundle;
}

/** Bounded read even if the file grows after opening. Never prints the path or file contents. */
export async function readReplayFile(path: string): Promise<string> {
  const file = await open(path, "r");
  try {
    const buffer = Buffer.alloc(MAX_REPLAY_BYTES + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, null);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset > MAX_REPLAY_BYTES) throw new Error("replay input exceeds size limit");
    return buffer.subarray(0, offset).toString("utf8");
  } finally { await file.close(); }
}

/** Diagnostic only. No live transports, environment loading, broker or execution adapters. */
export async function replayProviderEvidence(text: string) {
  const bundle = parseBundle(text);
  const now = new Date(bundle.referenceTime);
  const maxAgeMs = CONCENTRATION_FRESHNESS.maxAgeSeconds * 1_000;
  const maxSkewMs = CONCENTRATION_FRESHNESS.maxSkewSeconds * 1_000;
  const maxFutureMs = CONCENTRATION_FRESHNESS.maxFutureSeconds * 1_000;
  const blockers = new Set<string>([
    "MISSING_DISCOVERY_EVIDENCE", "MISSING_DEPLOYER_HISTORY", "MISSING_CURVE_EVIDENCE", "MISSING_SOCIAL_EVIDENCE"
  ]);
  for (const provider of ["jupiter", "helius"] as const) {
    const age = now.getTime() - Date.parse(bundle.collectedAt[provider]);
    if (age > maxAgeMs) blockers.add(`${provider.toUpperCase()}_COLLECTION_STALE`);
    if (age < -maxFutureMs) blockers.add(`${provider.toUpperCase()}_COLLECTION_FUTURE`);
  }
  if (Math.abs(Date.parse(bundle.collectedAt.jupiter) - Date.parse(bundle.collectedAt.helius)) > maxSkewMs) {
    blockers.add("PROVIDER_COLLECTION_SKEW");
  }
  const rpc: SolanaRpcReader = {
    async call<T>(method: string): Promise<T> {
      const h = bundle.helius;
      if (method === "getTokenLargestAccounts" && h.largestAccountsErrorCode !== undefined) {
        throw new Error(`Solana RPC returned error code ${h.largestAccountsErrorCode}`);
      }
      const responses: Record<string, unknown> = {
        getAsset: h.asset, getTokenSupply: h.supply, getSlot: h.slot, getTokenLargestAccounts: h.largestAccounts
      };
      if (!Object.hasOwn(responses, method)) throw new Error("replay RPC method is unsupported");
      return responses[method] as T;
    }
  };
  const jupiter = new JupiterTokenClient("offline-replay-placeholder", async url => {
    const path = new URL(url).pathname;
    if (path !== "/tokens/v2/search" && path !== "/price/v3") throw new Error("replay HTTP path is unsupported");
    return new Response(JSON.stringify(path === "/tokens/v2/search" ? bundle.jupiter.tokens : bundle.jupiter.prices));
  }, () => new Date(bundle.collectedAt.jupiter));
  const outcomes = await Promise.allSettled([
    jupiter.getResearchSnapshot(bundle.mint),
    new HeliusAssetClient(rpc, () => new Date(bundle.collectedAt.helius)).getChainSnapshot(bundle.mint)
  ]);
  const j: JupiterResearchSnapshot | undefined = outcomes[0].status === "fulfilled" ? outcomes[0].value : undefined;
  const h: HeliusChainSnapshot | undefined = outcomes[1].status === "fulfilled" ? outcomes[1].value : undefined;
  if (!j) blockers.add("JUPITER_ADAPTER_REJECTED");
  if (!h) blockers.add("HELIUS_ADAPTER_REJECTED");
  // An unrelated malformed market field must not hide independently readable safety flags.
  // Diagnose only responses identifying the requested mint; never promote adapter success.
  const rawToken = bundle.jupiter.tokens.find(entry => object(entry) && entry.id === bundle.mint);
  const rawAsset = bundle.helius.asset.id === bundle.mint ? bundle.helius.asset : undefined;
  const audit = object(rawToken) && object(rawToken.audit) ? rawToken.audit : undefined;
  const tokenInfo = rawAsset && object(rawAsset.token_info) ? rawAsset.token_info : undefined;
  if (!rawToken) blockers.add("JUPITER_REQUESTED_MINT_MISSING");
  if (!rawAsset) blockers.add("HELIUS_REQUESTED_MINT_MISSING");
  if (rawToken && !audit) blockers.add("JUPITER_AUDIT_UNAVAILABLE");
  if (rawAsset && !tokenInfo) blockers.add("HELIUS_AUTHORITY_EVIDENCE_UNAVAILABLE");
  if (!j) {
    blockers.add("JUPITER_OWNER_CONCENTRATION_UNAVAILABLE");
    if (audit) {
      for (const [field, label] of [["mintAuthorityDisabled", "MINT_AUTHORITY"], ["freezeAuthorityDisabled", "FREEZE_AUTHORITY"], ["isSus", "SUSPICIOUS"]] as const) {
        const value = audit[field];
        if (value === null || value === undefined) blockers.add(`JUPITER_${label}_UNKNOWN`);
        else if (typeof value !== "boolean") blockers.add(`JUPITER_${label}_INVALID`);
        else if (field === "isSus" ? value : !value) blockers.add(`JUPITER_${label}_${field === "isSus" ? "FLAGGED" : "ACTIVE"}`);
      }
    }
  }
  if (!h) {
    blockers.add("HELIUS_OWNER_CONCENTRATION_UNAVAILABLE");
    if (tokenInfo) {
      for (const [field, label] of [["mint_authority", "MINT_AUTHORITY"], ["freeze_authority", "FREEZE_AUTHORITY"]] as const) {
        const value = tokenInfo[field];
        if (value === null) continue;
        if (typeof value === "string" && value.trim()) blockers.add(`HELIUS_${label}_ACTIVE`);
        else blockers.add(`HELIUS_${label}_INVALID`);
      }
    }
  }
  for (const [provider, snapshot] of [["JUPITER", j], ["HELIUS", h]] as const) {
    if (!snapshot) continue;
    for (const [field, label] of [["mintAuthorityRevoked", "MINT_AUTHORITY"], ["freezeAuthorityRevoked", "FREEZE_AUTHORITY"]] as const) {
      if (snapshot[field] === null) blockers.add(`${provider}_${label}_UNKNOWN`);
      else if (snapshot[field] !== true) blockers.add(`${provider}_${label}_ACTIVE`);
    }
    const evidence = snapshot.ownerConcentration;
    if (evidence.status !== "known") blockers.add(`${provider}_OWNER_CONCENTRATION_${evidence.status.toUpperCase()}`);
    else {
      try { requireKnownConcentration(evidence); }
      catch { blockers.add(`${provider}_OWNER_CONCENTRATION_INVALID`); }
    }
  }
  if (j) {
    if (j.suspicious === null) blockers.add("JUPITER_SUSPICIOUS_UNKNOWN");
    if (j.suspicious === true) blockers.add("JUPITER_SUSPICIOUS_FLAGGED");
  }
  if (object(rawToken)) {
    const providerUpdatedAt = j?.providerUpdatedAt ?? rawToken.updatedAt;
    if (!timestamp(providerUpdatedAt)) blockers.add("JUPITER_UPDATE_TIME_INVALID");
    else {
      const updated = Date.parse(providerUpdatedAt);
      if (now.getTime() - updated > maxAgeMs) blockers.add("JUPITER_UPDATE_STALE");
      if (updated - now.getTime() > maxFutureMs || updated > Date.parse(bundle.collectedAt.jupiter)) blockers.add("JUPITER_UPDATE_FUTURE");
    }
  }
  let consensusAccepted = false;
  if (j && h) {
    if (j.mintAuthorityRevoked !== null && j.mintAuthorityRevoked !== h.mintAuthorityRevoked) blockers.add("MINT_AUTHORITY_DISAGREEMENT");
    if (j.freezeAuthorityRevoked !== null && j.freezeAuthorityRevoked !== h.freezeAuthorityRevoked) blockers.add("FREEZE_AUTHORITY_DISAGREEMENT");
    try { requireOwnerAgreement({ schemaVersion: 1, observations: [j.ownerConcentration, h.ownerConcentration] }, bundle.mint, now); }
    catch { blockers.add("OWNER_CONCENTRATION_AGREEMENT_REJECTED"); }
    try { requireProviderConsensus(j, h, 5, now); consensusAccepted = true; }
    catch { blockers.add("PROVIDER_CONSENSUS_REJECTED"); }
  }
  return {
    schemaVersion: 1, mode: "offline-diagnostic" as const,
    declaredInputKind: bundle.kind, inputSha256: createHash("sha256").update(text).digest("hex"),
    mint: bundle.mint, referenceTime: bundle.referenceTime,
    adapters: { jupiter: j ? "accepted" : "rejected", helius: h ? "accepted" : "rejected" },
    consensusAccepted, blockers: [...blockers].sort(),
    paperDecisionEligible: false, paperFillCreated: false, authenticationVerifiedByReplay: false,
    liveExecutionEnabled: false
  };
}
