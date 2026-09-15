# Holder concentration contract v1

Status: runtime enforcement implemented on the follow-up branch; independent review and merge pending. Live-provider owner evidence remains unavailable and fails closed.
Project: AS-001 only. Reviewed baseline: `4f4854dc1c4c0e9eb8c09cfef54c7e96e37dbf5b`.
Source: Work Core readiness review `art_d2e1fa397188`.
Documentation checked: 2026-09-15.

## Problem and verified evidence

The baseline Helius adapter sums the first ten token-account amounts and divides
by mint supply. It does not read owners, deduplicate account addresses, verify
ordering or preserve the balance/supply response context slots. Its separate
getSlot result does not prove those reads describe one state.

The Jupiter adapter copies audit.topHoldersPercentage. Consensus compares these
two numbers with a five-percentage-point tolerance and selects the larger.
Matching values do not establish matching definitions.

[Solana's RPC reference](https://solana.com/docs/rpc/http/gettokenlargestaccounts)
defines a largest-20-token-accounts response and shows account addresses, raw
amounts and a context slot.
[Solana token documentation](https://solana.com/docs/tokens) distinguishes a token
account from its owner. Account rankings cannot establish owner rankings.

[Jupiter's token information documentation](https://developers.jup.ag/docs/tokens/token-information)
specifies a 0–100 scale. The reviewed pages do not establish a complete definition
of ranked population, top-N, exclusions, denominator or concentration observation
slot. Provider equivalence remains UNVERIFIED; a field name is insufficient.

The existing synthetic Helius fixture contains ten amount-only rows totaling
210,000,000,000 against supply 1,000,000,000,000: 21%. It proves arithmetic only.
It provides no account identities, owner coverage or synchronized context.

## Proposed metric definitions

| Identifier | Numerator | Denominator | Permitted use |
| --- | --- | --- | --- |
| top10-token-accounts/total-mint-supply/v1 | Ten largest unique token-account balances, or all accounts when fewer exist and completeness is proven | Raw mint supply at the same state | Account concentration diagnostic |
| top10-token-owners/total-mint-supply/v1 | Aggregate every account by token owner, rank owners, sum largest ten (or all when fewer) | Raw mint supply at the same state | Owner concentration safety input |
| jupiter-top-holders/unspecified/v1 | Provider-reported percentage; derivation unverified | Unverified | Provider diagnostic only |

Owner means the token account's token-owner authority, not its Token Program
account owner and not an inferred human or beneficial owner. Several authorities
may still belong to one person. No clustering claim is made.

V1 excludes nothing: pool vaults, custodians, treasuries and inaccessible balances
remain included when present in token accounts. Burns already reflected in mint
supply are not subtracted again. Exclusion changes require another metric version
and denominator definition. Unsupported Token-2022 balance semantics, including
unaccounted withheld balances, block owner certification.

## Evidence and validation contract

Every observation must include schema version, metric identifier, cluster, mint,
token program, source/method, collection time, source state/slot, commitment,
coverage status, exclusion policy and an evidence reference. Locally calculated
metrics also retain decimal integer strings for numerator and denominator.
Provider-reported numbers must not fabricate those raw amounts.

Use a discriminated result:
- known: validated metric value and evidence.
- unknown: incomplete coverage, missing semantics, unsupported program, or state
  coherence not established; no usable percentage.
- invalid: malformed amount/address, duplicate account, impossible total,
  contradictory mint/program, or inconsistent evidence; no usable percentage.

Required calculation checks:
1. Validate all input rows, not only the first ten. Require account identities,
   nonnegative integer amounts, positive supply and unique accounts. Sort by raw
   balance descending before selecting ten. Never sum duplicates.
2. For owner metrics require complete mint-wide coverage, all token owners,
   exhausted pagination and reconciliation of total balances to mint supply.
   Resolving owners for the largest 20 accounts is insufficient.
3. Require a coherent balance/supply state. V1 accepts the same source context
   slot with the same commitment and mint, plus completeness evidence. A later
   getSlot, minContextSlot lower bound, close timestamps or exhausted pages alone
   do not establish one snapshot. If the collector cannot prove this, return
   unknown rather than relaxing the requirement.
4. Reject sums above supply before percentage rounding. Perform raw arithmetic
   with BigInt. Keep the exact rational for threshold comparison; display rounding
   must never turn an above-threshold result into a pass.
5. Reject NaN, infinity, negative percentages and values over 100 from providers.
   Collection time must not substitute for an unknown provider observation time.

## Consensus and migration

Only compare known observations with identical metric identifiers, top-N,
denominator semantics, exclusion policy, mint, cluster and supported program,
and compatible evidenced observation states under an explicit freshness policy.
The existing five-point tolerance applies only after these checks. It is not a
definition-matching rule.

An unknown or incompatible required concentration input blocks provider consensus
and candidate assembly before paper fills. Do not use zero, the other provider's
value, or Math.max as fallback. A single-source policy would be a separate
explicit decision, not an implicit relaxation of consensus.

Legacy untagged holderConcentrationPct must not be upgraded automatically to
owner evidence. Rename adapter diagnostics, migrate interfaces and consumers,
and explicitly mark synthetic fixture semantics. Keep original evidence unchanged.
Tests may construct comparable known observations to exercise success; real
Jupiter data remains diagnostic until its contract is established.

The follow-up runtime enforces this contract and migrates architecture prose and
the successful synthetic replay. Source age, source skew and future-time policy
limits must all be present; future collection metadata cannot certify evidence.

## Implementation acceptance criteria

- Typed known/unknown/invalid observations; explicit account and owner metrics.
- Unordered input produces the same account ranking; duplicate/missing addresses,
  malformed raw amounts, zero supply and totals above supply fail.
- Demonstrate account/owner divergence: supply 1,000; eleven accounts of 10 owned
  by A, nine accounts of 9 owned by B–J, and 809 accounts of 1 each owned by
  809 other distinct owners. Top ten accounts = 10%; the complete
  top ten owners = 19.1%. Account concentration cannot certify owner concentration.
- Incomplete owner coverage, mixed slots, unknown exclusions, incompatible
  denominators and untagged legacy snapshots cannot produce provider consensus.
- Equal numeric percentages with different metric IDs still block; comparable
  known observations exercise tolerance boundaries.
- At a 35% threshold, 350,001 / 1,000,000 remains above threshold even if display
  rounds to 35%. Include values larger than Number.MAX_SAFE_INTEGER.
- Mocked pipeline test proves unknown concentration creates no paper fill.
- Preserve authority/rug vetoes, live guards and existing risk thresholds.
- Run pinned pnpm validate plus backtest, readiness and shadow. A live-provider
  path may intentionally block; retain a clearly synthetic successful replay
  and prove both expected outcomes.

## Separate compatibility finding and next boundary

[Jupiter's current guide](https://developers.jup.ag/docs/guides/how-to-get-token-information)
describes absent audit.isSus as not flagged and requires API-key headers.
The current adapter deliberately requires an explicit boolean, and its auth
status logic can report read-only readiness with Helius alone. These are separate
provider compatibility issues. Do not silently undo the merged fail-closed policy;
record a distinct compatibility task before live observation capture.

No authenticated live responses were collected. Representative provider data and
Jupiter definition confirmation remain prerequisites for certifying real
cross-provider owner concentration. Runtime enforcement and synthetic replay are
implemented on the follow-up branch. Provider compatibility and representative
capture/replay remain unverified; independent review and merge are pending.
