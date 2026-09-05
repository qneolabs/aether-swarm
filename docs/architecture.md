# Architecture

## Trust boundary

Market and social inputs are untrusted. The pipeline validates freshness, numeric integrity, identity, and duplicate mints before any agent score can influence a decision. A stale or malformed candidate fails closed.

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

## Backtest assumptions

The backtest is deterministic and processes ordered OHLC bars. It includes entry and exit fees plus directional slippage. Within one bar, the engine checks the stop before profit targets; this deliberately avoids assuming favorable ordering that OHLC data cannot prove.

Sample fixtures prove mechanics, not an edge. Historical provider data, survivorship-bias controls, failed-transaction modeling, and out-of-sample validation remain required.

## Auditability

Each JSONL journal entry contains its sequence number, the previous record hash, payload, timestamp, and its own SHA-256 hash. The writer refuses to append to a journal whose existing chain is invalid.

This detects later editing; it is not equivalent to an externally anchored or cryptographically signed audit trail.

## Execution-readiness boundary

Version 0.2 adds a separate execution lane. The supported runtime stops at shadow simulation; `src/live.ts` still throws and the shipped approval, signer, and broadcaster adapters cannot authorize a transaction.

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
