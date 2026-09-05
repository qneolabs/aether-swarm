# Source blueprint review

The accessible Grok project contained one shared conversation, **Multi-Agent Grok Trading Systems**, and its canvas reported **No files yet**. Aether Swarm is therefore a new implementation of the discussed design rather than a source-code export.

## Improvements over the conversation

- Paper mode is enforced in code, not merely recommended in prose.
- Safety agents can veto CORTEX regardless of social momentum.
- Stale, invalid, future-dated, and duplicate observations fail closed.
- Daily loss, exposure, position size, open-position count, and kill-switch limits are explicit.
- Backtests use conservative OHLC ordering and include fees and slippage.
- The audit journal is hash chained and verifiable.
- CI rebuilds, tests, and produces a deterministic backtest artifact.

## Corrected calculation

The conversation's priority-fee example overstated its result. For 200,000 compute units at 50,000 micro-lamports per compute unit:

```text
200,000 x 50,000 = 10,000,000,000 micro-lamports
                      10,000 lamports
                    0.00001 SOL
```

The implementation and test use `0.00001 SOL`, not `0.01 SOL`.
