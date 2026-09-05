# Security policy

## Current boundary

Aether Swarm `0.3.x` is a research and paper/shadow-trading system. It must not receive wallet seed phrases, private keys, exchange secrets, withdrawal credentials, or real-money signing authority.

`src/live.ts` fails closed by design. Removing that guard is not a supported configuration change.

The execution-readiness interfaces are architectural seams, not permission to trade. Default policy disables live execution, the default approval verifier rejects all requests, and the shipped signer and broadcaster throw.

## Secret handling

- Keep `.env` untracked.
- Store Helius and Jupiter keys only in the local ignored `.env` or a production secret manager; use separate, least-privilege keys per environment.
- Never put API keys in provider fixture files.
- Use read-only API credentials during the data-adapter phase.
- Give any future trading identity no withdrawal capability and isolate it from treasury wallets.
- Keep signing in a separate process or hardware-backed service; only its public key crosses into the agent process.
- Never print credentials, signed transactions, or sensitive headers to logs.
- Bind approvals to the exact intent, transaction digest, policy fingerprint, expiry, and distinct approver quorum.
- Treat a broadcast timeout as an unknown transaction state; reconcile by signature or transaction digest before any retry.
- Treat provider disagreement and missing safety fields as a rejection, not as a reason to substitute zero or a favorable default.
- Rotate a credential immediately if it appears in a commit, issue, CI log, or chat.

## Reporting

Report a suspected vulnerability privately to the repository owner. Do not open a public issue containing exploit details or credentials.

## Future live-execution gate

Live execution requires a separate threat model, independent code review, least-privilege signing design, spend caps enforced outside the agent process, durable replay protection, emergency revocation, transaction confirmation/reconciliation, and several weeks of reproducible shadow and paper results. Passing unit tests alone does not satisfy this gate.
