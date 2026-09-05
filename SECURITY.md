# Security policy

## Current boundary

Aether Swarm `0.1.x` is a research and paper-trading system. It must not receive wallet seed phrases, private keys, exchange secrets, withdrawal credentials, or real-money signing authority.

`src/live.ts` fails closed by design. Removing that guard is not a supported configuration change.

## Secret handling

- Keep `.env` untracked.
- Use read-only API credentials during the data-adapter phase.
- Give any future trading identity no withdrawal capability and isolate it from treasury wallets.
- Never print credentials, signed transactions, or sensitive headers to logs.
- Rotate a credential immediately if it appears in a commit, issue, CI log, or chat.

## Reporting

Report a suspected vulnerability privately to the repository owner. Do not open a public issue containing exploit details or credentials.

## Future live-execution gate

Live execution requires a separate threat model, independent code review, least-privilege signing design, spend caps enforced outside the agent process, replay protection, emergency revocation, and several weeks of reproducible paper results. Passing unit tests alone does not satisfy this gate.
