# Aether Swarm

A safety-first reconstruction of the Grok **Aether Swarm Project blueprint**: a modular multi-agent research pipeline for evaluating newly launched Solana tokens.

Version `0.1.0` is deliberately **paper trading only**. It cannot submit blockchain transactions, hold private keys, or place real orders.

## What works

- `RADAR` screens freshness, liquidity, and demand.
- `SHIELD` checks token authorities, holder concentration, and liquidity quality.
- `TRACER` evaluates simulated deployer history.
- `CURVE` checks bonding-curve timing.
- `SIGNAL` scores social activity without allowing hype to override safety.
- `CORTEX` produces a weighted decision with mandatory safety vetoes.
- `RISK` enforces position, exposure, daily-loss, and kill-switch limits.
- `PaperBroker` simulates fees and slippage.
- `LADDER` defines staged exits.
- Preflight rejects stale, invalid, future-dated, and duplicate data.
- A deterministic OHLC backtester models stop-first ordering, fees, and slippage.
- Every evaluation is written to a verifiable hash-chained JSONL audit journal.

## Quick start

```bash
npm install
npm test
npm run paper
npm run backtest
```

The simulation writes `runtime/paper-trades-v2.jsonl`; the backtest writes `runtime/backtest-report.json`. This repository uses pnpm in CI, so `pnpm install` is preferred when available.

## Architecture

```text
Candidate data
     |
     v
RADAR --> SHIELD --> TRACER --> CURVE --> SIGNAL
     \_______________________________________/
                         |
                      CORTEX
                         |
                    approved?
                    /       \
                  no         yes
                  |           |
                reject      RISK
                              |
                         limits pass?
                          /       \
                        no         yes
                        |           |
                      reject   PaperBroker
                                    |
                                  LADDER
```

## Safety boundaries

- Live trading is disabled in code.
- No wallet secrets or exchange credentials are accepted.
- `SHIELD` and `TRACER` have veto authority.
- Social activity contributes only 10% of the score.
- Default maximum position is 2% of equity.
- Default portfolio exposure is 10% of equity.
- Default daily-loss stop is 5% of starting balance.
- Default maximum open positions is five.
- Stale or duplicate market observations are rejected before scoring.
- The repository makes no profitability claim.

## Verification

```bash
pnpm run validate
pnpm run backtest
```

GitHub Actions runs the same validation and retains the deterministic backtest report as a short-lived artifact. See [architecture](docs/architecture.md), [source review](docs/source-review.md), and [security policy](SECURITY.md).

## Roadmap

1. Replace sample candidates with recorded, read-only market fixtures.
2. Add provider interfaces and read-only Helius/Jupiter adapters.
3. Build replayable backtests with fees, failed transactions, and latency.
4. Add PostgreSQL persistence and operational telemetry.
5. Add a read-only dashboard and explicit operator kill switch.
6. Run paper mode for several weeks and publish reproducible results.
7. Consider live execution only after a separate security and risk review.

## Source material status

The accessible Grok project contained a conversation blueprint but reported **No files yet** in its canvas. This repository is therefore an original implementation derived from the discussed architecture, not an export of existing source code.

## Disclaimer

This software is for engineering research and simulation. It is not financial advice and must not be used with real funds in its current form.
