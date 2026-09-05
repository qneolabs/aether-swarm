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
