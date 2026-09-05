# Contributing

## Development

```bash
pnpm install
pnpm run validate
pnpm run backtest
```

Changes to agent scores or risk defaults must include tests that demonstrate both an approval and a rejection path. Changes to backtesting must preserve deterministic fixtures and conservative intra-bar ordering: if a bar touches both a stop and a target, the stop is assumed to happen first.

## Pull requests

- Keep live trading disabled.
- Do not commit credentials or generated runtime reports.
- Explain the evidence behind new thresholds.
- Include realistic fees, slippage, failures, and latency in simulations.
- Avoid profitability claims based on sample fixtures.
