# Architecture

## Trust boundary

Market and social inputs are untrusted. The pipeline validates freshness, numeric integrity, identity, and duplicate observations before any agent score can influence a decision. A stale or malformed candidate fails closed.

```text
untrusted candidate
       |
       v
preflight gate ---- reject stale / invalid / duplicate
       |
       v
RADAR + SHIELD + TRACER + CURVE + SIGNAL
       |
       v
CORTEX weighted decision
       |
       +---- SHIELD/TRACER veto
       |
       v
RISK circuit breakers
       |
       +---- kill switch
       +---- daily loss
       +---- exposure
       +---- open positions
       |
       v
PaperBroker ----> exit LADDER ----> hash-chained audit record
```

## Decision design

Safety agents have two protections: larger weights and mandatory vetoes. Social activity has only a 10% weight and cannot override a failed SHIELD or TRACER result.

The risk manager sizes against equity, per-trade risk, the configured stop distance, remaining exposure, and maximum position size. The smallest result wins.

Agent scoring thresholds (liquidity floors, concentration caps, curve windows, social scale) live in `src/config/agent-thresholds.ts`. Risk limits (position size, daily loss, staleness) live in `src/config/risk.ts`. Keep those surfaces separate: tuning discovery strictness must not silently change portfolio circuit breakers.

SHIELD always rejects active mint or freeze authorities, and TRACER always rejects known rug deployers, regardless of research score thresholds. These mandatory vetoes cannot be relaxed by lowering a pass score.

## Backtest assumptions

The backtest is deterministic and processes ordered OHLC bars. It includes entry and exit fees plus directional slippage. Within one bar, the engine checks the stop before profit targets; this deliberately avoids assuming favorable ordering that OHLC data cannot prove.

Sample fixtures prove mechanics, not an edge. Historical provider data, survivorship-bias controls, failed-transaction modeling, and out-of-sample validation remain required.

## Auditability

Each JSONL journal entry contains its sequence number, the previous record hash, payload, timestamp, and its own SHA-256 hash. The writer refuses to append to a journal whose existing chain is invalid.

This detects later editing; it is not equivalent to an externally anchored or cryptographically signed audit trail.

## Execution-readiness boundary

Version 0.3 retains the separate execution-readiness lane introduced in 0.2. The supported runtime stops at shadow simulation; `src/live.ts` still throws and the shipped approval, signer, and broadcaster adapters cannot authorize a transaction.

```text
fresh provider observations
       |
       v
candidate assembler -- reject mismatched / stale / skewed data
       |
       v
swarm decision + RISK-approved amount
       |
       v
short-lived execution intent
       |
       v
transaction simulator
       |
       +-- reject failed / stale / excessive impact, fee, or compute
       |
       v
external approval verifier -- bind intent + tx digest + policy + quorum
       |
       v
one-time replay claim --> detached signer --> restricted broadcaster
```

The execution interfaces exchange a public key and transaction envelopes, never seed phrases or raw private keys. Audit events record decisions, hashes, and public transaction signatures, but deliberately omit serialized transaction payloads and credentials.

The policy fingerprint includes the live-enabled state and every execution limit. Changing a cap or arming state invalidates an existing approval.

The in-memory replay guard is adequate only for deterministic tests and one-process shadow runs. A future distributed deployment must replace it with an atomic durable claim store.

If a broadcaster times out or returns an invalid receipt after accepting a signed transaction, the outcome is `unknown`, the replay claim remains consumed, and reconciliation is mandatory. The system must never classify an ambiguous submission as safely blocked and retry it blindly.

## Provider and shadow-data boundary

The Helius adapter uses only allowlisted read methods. DAS supplies authority state. Largest token accounts and mint supply retain their response slots and request finalized commitment. A separate current-slot read cannot establish concentration coherence. These reads lack complete owner coverage, program verification and source observation time, so the adapter cannot produce known owner concentration. The Jupiter adapter retains its reported percentage only as a diagnostic with unspecified semantics. Its existing identity, price, authority and suspicious-token checks remain in force.

Concentration evidence is tagged known, unknown or invalid. Account and token-owner authority rankings have separate metric identifiers. Known owner evidence retains every account, raw balance, owner, supply, slot, commitment and coverage reference. Consumers recompute the derivation, reject duplicates and incomplete pagination, reconcile all balances to supply and require coherent state. Unsupported token-program semantics remain unknown. No exclusions or beneficial-owner claims are supported in v1.

Consensus requires two separately sourced, compatible known owner observations. Metric, mint, cluster, program, supply, slot, commitment and exclusions must match; source observation times must align. BigInt cross-products enforce the existing five-percentage-point tolerance and SHIELD concentration cap without rounding. Display percentages never drive decisions. Unknown or incompatible evidence is rejected by consensus, candidate assembly, pipeline preflight and PaperBroker. SHIELD treats an exceeded cap as a mandatory veto even if its pass score is lowered. Existing risk limits and other vetoes remain unchanged.

The current Helius/Jupiter observations therefore fail closed at concentration consensus. Neither source invents owner coverage, deployer history, bonding-curve progress or social activity. PR #12 completed representative authenticated read-only adapter probes, recorded in Work Core. Those probes did not establish complete decision evidence; see the [current provider policy](jupiter-schema-auth.md).

Provider contract fixtures are sanitized and deterministic. Live responses must be recorded separately with collection timestamps and reviewed for schema changes before being promoted into replay datasets.

Safety fields must be explicit: Helius mint/freeze authority fields accept only
null (revoked) or a nonempty string (active). Missing or malformed values reject
the snapshot; this checks field shape, not address validity. Jupiter omitted/null
authority and suspicious flags are retained as null/unknown by the adapter and
rejected by consensus. Malformed nonbooleans reject the snapshot. An explicit
false suspicious flag permits further checks; true remains a consensus veto.
The exact observed Helius largest-accounts error -32600 yields unknown
concentration; other RPC failures still propagate. Missing evidence never implies safety.
The synthetic safe-token fixture explicitly sets `audit.isSus` to false; this is
test data, not a claim about any live provider response.

Shadow mode uses the normal decision and risk pipeline with the explicitly synthetic complete-owner replay `candidate-observations-owner-v1.json`. It proves downstream mechanics, not live-provider compatibility. Legacy percentage-only fixtures are not upgraded into evidence. Shadow creates paper fills only, appends to a hash-chained journal, and atomically claims each mint/observation tuple on disk. A second process using the same claim directory cannot process the same observation again, while a genuinely newer observation remains eligible.
