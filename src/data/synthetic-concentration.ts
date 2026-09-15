/** Synthetic complete populations only; never use this to upgrade provider data. */
import {
  calculateConcentration, OWNER_METRIC, TOKEN_PROGRAM,
  type ConcentrationInput, type OwnerConcentrationAgreement
} from "../domain/concentration.js";

export function syntheticAddress(index: number): string {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let value = BigInt(index + 1), encoded = "", bytes = 0;
  for (let n = value; n > 0n; n >>= 8n) bytes++;
  while (value > 0n) { encoded = alphabet[Number(value % 58n)] + encoded; value /= 58n; }
  return "1".repeat(32 - bytes) + encoded;
}
export const SYNTHETIC_MINT = syntheticAddress(100_000);
export const SYNTHETIC_RISK_MINT = syntheticAddress(100_001);

export function syntheticConcentrationInput(
  mint: string, observedAt: string, numeratorRaw = "210", denominatorRaw = "1000", source = "synthetic-chain-a"
): ConcentrationInput {
  const numerator = BigInt(numeratorRaw), denominator = BigInt(denominatorRaw);
  const top = numerator / 10n;
  if (top < 1n || numerator > denominator || numerator * 10n < denominator) throw new Error("unsupported synthetic population");
  const amounts = Array.from({ length: 10 }, (_, i) => top + (BigInt(i) < numerator % 10n ? 1n : 0n));
  for (let rest = denominator - numerator; rest > 0n;) {
    const next = rest > top ? top : rest;
    amounts.push(next); rest -= next;
  }
  return {
    context: {
      schemaVersion: 1, metric: OWNER_METRIC, topN: 10, denominatorSemantics: "total-mint-supply/v1",
      exclusions: "none/v1", cluster: "devnet", mint, tokenProgram: TOKEN_PROGRAM, source,
      method: "synthetic-complete-population", collectedAt: observedAt, observedAt, slot: 100, commitment: "finalized",
      evidenceRef: `fixture:${source}`, coverage: { status: "complete", paginationExhausted: true, evidenceRef: `fixture:${source}:population` }
    },
    supply: { amountRaw: denominatorRaw, mint, slot: 100, commitment: "finalized" },
    accounts: amounts.map((amount, i) => ({
      address: syntheticAddress(i), owner: syntheticAddress(i + 10_000), amountRaw: amount.toString(),
      mint, tokenProgram: TOKEN_PROGRAM, slot: 100, commitment: "finalized"
    }))
  };
}
export function syntheticOwnerAgreement(mint: string, observedAt: string, pct = 21): OwnerConcentrationAgreement {
  return {
    schemaVersion: 1,
    observations: ["synthetic-chain-a", "synthetic-chain-b"].map(source => calculateConcentration(
      syntheticConcentrationInput(mint, observedAt, String(pct * 10), "1000", source)
    )) as OwnerConcentrationAgreement["observations"]
  };
}
