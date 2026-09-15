/** V1 certifies token-owner authorities, never beneficial owners. All raw math is exact. */
export const ACCOUNT_METRIC = "top10-token-accounts/total-mint-supply/v1";
export const OWNER_METRIC = "top10-token-owners/total-mint-supply/v1";
export const JUPITER_METRIC = "jupiter-top-holders/unspecified/v1";
export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
type Commitment = "processed" | "confirmed" | "finalized";

export interface ConcentrationContext {
  schemaVersion: 1;
  metric: typeof ACCOUNT_METRIC | typeof OWNER_METRIC | typeof JUPITER_METRIC;
  topN: 10 | null;
  denominatorSemantics: "total-mint-supply/v1" | "unknown";
  exclusions: "none/v1" | "unknown";
  cluster: "mainnet-beta" | "devnet" | "testnet" | null;
  mint: string;
  tokenProgram: string | null;
  source: string;
  method: string;
  collectedAt: string;
  observedAt: string | null;
  slot: number | null;
  commitment: Commitment | null;
  evidenceRef: string;
  coverage: {
    status: "complete" | "largest-accounts" | "partial" | "unknown";
    paginationExhausted: boolean;
    evidenceRef: string | null;
  };
}

export interface ConcentrationInput {
  context: ConcentrationContext;
  supply: { amountRaw: string; mint: string; slot: number | null; commitment: Commitment | null };
  accounts: Array<{
    address: string;
    owner?: string;
    amountRaw: string;
    mint: string;
    tokenProgram: string | null;
    slot: number | null;
    commitment: Commitment | null;
  }>;
}

export interface KnownConcentration {
  status: "known";
  context: ConcentrationContext;
  numeratorRaw: string;
  denominatorRaw: string;
  displayPct: number;
  /** Retained derivation permits validation again at JSON/consumer boundaries. */
  input: ConcentrationInput;
}
export type ConcentrationEvidence = KnownConcentration | {
  status: "unknown" | "invalid";
  context: ConcentrationContext;
  reason: string;
};
export interface OwnerConcentrationAgreement {
  schemaVersion: 1;
  observations: [ConcentrationEvidence, ConcentrationEvidence];
}
export interface ConcentrationFreshnessPolicy {
  maxAgeSeconds: number;
  maxSkewSeconds: number;
  maxFutureSeconds: number;
}
export const CONCENTRATION_FRESHNESS: ConcentrationFreshnessPolicy = Object.freeze({
  maxAgeSeconds: 30, maxSkewSeconds: 10, maxFutureSeconds: 2
});

const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function isTokenAddress(value: unknown): value is string {
  if (typeof value !== "string" || value.length < 32 || value.length > 44) return false;
  let raw = 0n;
  for (const char of value) {
    const digit = alphabet.indexOf(char);
    if (digit < 0) return false;
    raw = raw * 58n + BigInt(digit);
  }
  let bytes = 0;
  while (raw > 0n) { bytes++; raw >>= 8n; }
  return bytes + (value.match(/^1*/)?.[0].length ?? 0) === 32;
}
function amount(value: unknown): bigint {
  if (typeof value !== "string" || !/^(0|[1-9]\d*)$/.test(value)) throw new Error("invalid raw amount");
  return BigInt(value);
}
const text = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const slot = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const commitment = (value: unknown) => ["processed", "confirmed", "finalized"].includes(value as string);

export function calculateConcentration(input: ConcentrationInput): ConcentrationEvidence {
  const context = input?.context;
  const fail = (status: "unknown" | "invalid", reason: string): ConcentrationEvidence => ({ status, context, reason });
  try {
    if (!context || context.schemaVersion !== 1 || !isTokenAddress(context.mint) ||
        !text(context.source) || !text(context.method) || !text(context.evidenceRef) ||
        !Number.isFinite(Date.parse(context.collectedAt))) return fail("invalid", "malformed concentration context");
    if (![ACCOUNT_METRIC, OWNER_METRIC].includes(context.metric)) return fail("unknown", "metric semantics unverified");
    const supply = amount(input.supply.amountRaw);
    if (supply <= 0n || input.supply.mint !== context.mint || !Array.isArray(input.accounts)) {
      return fail("invalid", "invalid supply or account population");
    }
    const addresses = new Set<string>();
    const owners = new Map<string, bigint>();
    const balances: bigint[] = [];
    let total = 0n;
    let ownersMissing = false;
    let incoherent = !slot(context.slot) || !commitment(context.commitment) ||
      input.supply.slot !== context.slot || input.supply.commitment !== context.commitment;
    for (const row of input.accounts) {
      if (!isTokenAddress(row.address) || addresses.has(row.address) || row.mint !== context.mint ||
          row.tokenProgram !== context.tokenProgram) return fail("invalid", "invalid or contradictory account identity");
      addresses.add(row.address);
      const balance = amount(row.amountRaw);
      balances.push(balance);
      total += balance;
      if (row.owner === undefined) ownersMissing = true;
      else if (!isTokenAddress(row.owner)) return fail("invalid", "invalid token owner authority");
      else owners.set(row.owner, (owners.get(row.owner) ?? 0n) + balance);
      if (row.slot !== context.slot || row.commitment !== context.commitment) incoherent = true;
    }
    if (total > supply) return fail("invalid", "account balances exceed mint supply");
    if (!context.coverage || !["complete", "largest-accounts", "partial", "unknown"].includes(context.coverage.status) ||
        typeof context.coverage.paginationExhausted !== "boolean") return fail("invalid", "malformed coverage");
    if (context.coverage.status === "complete" && context.coverage.paginationExhausted && total !== supply) {
      return fail("invalid", "complete account balances do not reconcile to supply");
    }
    if (context.tokenProgram !== TOKEN_PROGRAM || !["mainnet-beta", "devnet", "testnet"].includes(context.cluster ?? "")) {
      return fail("unknown", "unsupported program or unknown cluster");
    }
    if (context.topN !== 10 || context.denominatorSemantics !== "total-mint-supply/v1" || context.exclusions !== "none/v1") {
      return fail("unknown", "ranking, denominator or exclusion semantics unverified");
    }
    if (incoherent || !context.observedAt || !Number.isFinite(Date.parse(context.observedAt))) {
      return fail("unknown", "coherent source state not established");
    }
    if (Date.parse(context.observedAt) > Date.parse(context.collectedAt)) return fail("invalid", "source observation follows collection");
    const complete = context.coverage.status === "complete" && context.coverage.paginationExhausted &&
      text(context.coverage.evidenceRef) && total === supply;
    if (context.metric === OWNER_METRIC && (!complete || ownersMissing)) {
      return fail("unknown", "complete coherent owner coverage required");
    }
    if (context.metric === ACCOUNT_METRIC && !complete &&
        !(context.coverage.status === "largest-accounts" && balances.length >= 10 && text(context.coverage.evidenceRef))) {
      return fail("unknown", "top-account coverage not established");
    }
    const ranked = context.metric === OWNER_METRIC ? [...owners.values()] : balances;
    ranked.sort((a, b) => a > b ? -1 : a < b ? 1 : 0);
    const numerator = ranked.slice(0, 10).reduce((sum, value) => sum + value, 0n);
    return {
      status: "known", context, numeratorRaw: numerator.toString(), denominatorRaw: supply.toString(),
      displayPct: Number(numerator * 1_000_000n / supply) / 10_000, input
    };
  } catch {
    return fail("invalid", "malformed concentration derivation");
  }
}

export function requireKnownConcentration(evidence: ConcentrationEvidence): KnownConcentration {
  if (!evidence || evidence.status !== "known") throw new Error("concentration evidence is unknown, invalid or untagged");
  const computed = calculateConcentration(evidence.input);
  if (computed.status !== "known" || JSON.stringify(evidence.context) !== JSON.stringify(computed.context) ||
      evidence.numeratorRaw !== computed.numeratorRaw || evidence.denominatorRaw !== computed.denominatorRaw ||
      evidence.displayPct !== computed.displayPct) throw new Error("concentration evidence has inconsistent derivation");
  return computed;
}

/** Convert even scientific-notation policy numbers to exact decimal rationals. */
function percentage(value: number): [bigint, bigint] {
  if (!Number.isFinite(value) || value < 0 || value > 100) throw new Error("concentration percentage policy is invalid");
  const [mantissa, exponent = "0"] = value.toString().split("e");
  const [whole, fraction = ""] = mantissa!.split(".");
  const power = Number(exponent) - fraction.length;
  const digits = BigInt(whole! + fraction);
  return power >= 0 ? [digits * 10n ** BigInt(power), 1n] : [digits, 10n ** BigInt(-power)];
}
export function concentrationExceeds(evidence: KnownConcentration, thresholdPct: number): boolean {
  const [threshold, scale] = percentage(thresholdPct);
  return amount(evidence.numeratorRaw) * 100n * scale > threshold * amount(evidence.denominatorRaw);
}

export function requireOwnerAgreement(
  agreement: OwnerConcentrationAgreement,
  mint: string,
  now?: Date,
  maxDifferencePct = 5,
  freshness = CONCENTRATION_FRESHNESS
): KnownConcentration {
  if (!agreement || agreement.schemaVersion !== 1 || !Array.isArray(agreement.observations) || agreement.observations.length !== 2) {
    throw new Error("two comparable owner concentration observations are required");
  }
  const [a, b] = agreement.observations.map(requireKnownConcentration) as [KnownConcentration, KnownConcentration];
  const x = a.context, y = b.context;
  if (x.metric !== OWNER_METRIC || y.metric !== OWNER_METRIC || x.mint !== mint || y.mint !== mint || x.source === y.source ||
      x.cluster !== y.cluster || x.tokenProgram !== y.tokenProgram || x.topN !== y.topN ||
      x.exclusions !== y.exclusions || x.denominatorSemantics !== y.denominatorSemantics ||
      x.slot !== y.slot || x.commitment !== y.commitment || a.denominatorRaw !== b.denominatorRaw) {
    throw new Error("incompatible owner concentration evidence");
  }
  const policyValues = [freshness?.maxAgeSeconds, freshness?.maxSkewSeconds, freshness?.maxFutureSeconds];
  if (policyValues.some(value => !Number.isFinite(value) || value < 0)) throw new Error("invalid concentration freshness policy");
  const times = [Date.parse(x.observedAt!), Date.parse(y.observedAt!)];
  if (Math.abs(times[0]! - times[1]!) > freshness.maxSkewSeconds * 1000) throw new Error("concentration source observations are not time-aligned");
  if (now && (!Number.isFinite(now.getTime()) || times.some(time => now.getTime() - time > freshness.maxAgeSeconds * 1000 ||
      time - now.getTime() > freshness.maxFutureSeconds * 1000))) throw new Error("concentration source observations are stale or future-dated");
  if (now && [x.collectedAt, y.collectedAt].some(time => Date.parse(time) - now.getTime() > freshness.maxFutureSeconds * 1000)) {
    throw new Error("concentration collection time is future-dated");
  }
  const left = amount(a.numeratorRaw) * amount(b.denominatorRaw);
  const right = amount(b.numeratorRaw) * amount(a.denominatorRaw);
  const [tolerance, scale] = percentage(maxDifferencePct);
  if ((left > right ? left - right : right - left) * 100n * scale >
      tolerance * amount(a.denominatorRaw) * amount(b.denominatorRaw)) throw new Error("owner concentration exceeds allowed difference");
  return left >= right ? a : b;
}
