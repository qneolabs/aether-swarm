# Aether Swarm

A safety-first reconstruction of the Grok **Aether Swarm Project blueprint**: a modular multi-agent research pipeline for evaluating newly launched Solana tokens.

Version `0.3.0` adds credential-safe Helius/Jupiter research clients and persistent shadow records while remaining deliberately **paper/shadow trading only**. It can assemble fresh provider observations and evaluate a simulated transaction, but the supported runtime cannot sign or broadcast real orders.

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
- Provider observations must agree on mint identity, freshness, and collection time.
- The Solana RPC transport has a hard read-only method allowlist.
- Execution intents are short-lived and bound to the exact risk-approved amount.
- Transaction simulation is checked for age, slot, blockhash, price impact, fees, and compute use.
- Execution approval is bound to the intent, simulated transaction digest, policy fingerprint, and an independent quorum.
- Replay protection permits an approved transaction to be claimed only once.
- Two compatible known owner-concentration observations must reach consensus before downstream use. Current Helius/Jupiter concentration evidence fails closed; successful paper/shadow examples use explicit synthetic complete-owner populations.
- Durable file claims survive process restarts and use atomic create-if-absent semantics.

## Quick start

```bash
npm install
npm test
npm run paper
npm run backtest
npm run readiness
npm run shadow
npm run providers:status
```

The simulation writes `runtime/paper-trades-v2.jsonl`; the backtest writes `runtime/backtest-report.json`. This repository uses pnpm in CI, so `pnpm install` is preferred when available.

## Read-only provider authentication

Copy `.env.example` to the ignored `.env` file and set provider credentials locally. Do not commit the file or paste credentials into issues, logs, or chat.

```dotenv
HELIUS_API_KEY=your_helius_key
JUPITER_API_KEY=your_jupiter_key
```

AS-001 requires both Helius and Jupiter API keys for configured provider access. Jupiter keys are sent only in the `x-api-key` header; redirects are rejected. `pnpm run providers:status` reports configuration only and never prints keys or contacts providers. Even with both keys configured, authentication and live-data readiness remain unverified. See [Jupiter schema and authentication policy](docs/jupiter-schema-auth.md).

The checked-in files under `fixtures/providers/` are sanitized contract fixtures, not live market observations. They test modeled contracts without network access or secrets. PR #12 and Work Core `ctx_bafe9c9f4eed` record successful representative authenticated Jupiter/Helius probes. Missing safety and owner-concentration evidence remains unknown and blocks downstream decisions; probe success does not establish complete live-data readiness.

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
                      reject   PaperBroker / shadow simulator
                                    |
                                  LADDER
```

## Safety boundaries

- Live trading is disabled in code.
- No wallet secrets or exchange credentials are accepted.
- The shipped approval verifier denies every live request.
- The shipped signer and broadcaster adapters are disabled.
- Private key material is intentionally absent from every interface.
- Signed and unsigned transaction payloads are excluded from audit events.
- Provider errors redact API key values.
- Local `.env` parsing accepts only an explicit configuration allowlist.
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
pnpm run readiness
pnpm run shadow
```

GitHub Actions runs the same validation and retains the deterministic backtest report as a short-lived artifact. See [architecture](docs/architecture.md), [source review](docs/source-review.md), and [security policy](SECURITY.md).

## Roadmap

1. Extend the completed representative read-only probes into sanitized, reproducible offline evidence replay and explicit missing-evidence reports.
2. Supply independent deployer-history, bonding-curve, and social-signal providers without fabricating missing values.
3. Add replayable provider data with survivorship-bias, latency, and failed-transaction modeling.
4. Add PostgreSQL persistence, external audit anchoring, and operational telemetry.
5. Add a read-only dashboard and an out-of-process operator kill switch.
6. Run shadow mode and paper mode for several weeks with reproducible reports.
7. Threat-model and independently review the detached signer and approval service before implementing a restricted broadcaster.

## Source material status

The accessible Grok project contained a conversation blueprint but reported **No files yet** in its canvas. This repository is therefore an original implementation derived from the discussed architecture, not an export of existing source code.

## Disclaimer

This software is for engineering research and simulation. It is not financial advice and must not be used with real funds in its current form.
