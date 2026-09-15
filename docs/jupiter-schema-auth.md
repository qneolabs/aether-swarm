# Jupiter schema and authentication policy

AS-001 task `task_3cae7b5867ee`. Reviewed 2026-09-16 against main
`a759c81a5df46c6168aecb3826e95a20ac1fc88a`. This is a documented-policy and
mock-tested implementation checkpoint, not representative live compatibility.

## Authentication

The [token guide](https://developers.jup.ag/docs/guides/how-to-get-token-information)
and [Price V3 reference](https://developers.jup.ag/docs/api-reference/price)
require an API-key header. The [portal setup guide](https://developers.jup.ag/docs/portal/setup)
also describes keyless prototyping. These pages differ on keyless availability.
AS-001 deliberately requires a configured Jupiter key, avoiding an implicit
keyless fallback. This is project policy, not a claim that every Jupiter endpoint
universally rejects keyless requests.

Both token search and price requests use the same validated key in `x-api-key`,
never a query parameter. Missing or malformed keys reject before network access.
Redirects reject so a credential-bearing request cannot move to another origin.
Authentication failures omit response bodies and key values.

`providers:status` makes no provider requests. `credentialsConfigured` requires
both keys; `authenticationVerified` and the retained `liveReadOnlyDataReady`
field remain false. Key presence establishes neither authentication success nor
complete safety evidence. A future verified-capture workflow must record those
outcomes separately; this status command cannot promote itself to ready.

## Conditional audit fields

The token guide describes `audit.isSus` as conditional and presents an example
without it. The meanings and current project treatment are:

| Input | Provider interpretation | AS-001 treatment |
| --- | --- | --- |
| `true` | Flagged suspicious | Consensus veto |
| `false` | Explicit negative flag | Continue other checks; not proof of safety |
| Omitted | Not flagged in documented schema | Reject research snapshot under existing explicit-boolean policy |
| Null or malformed | Invalid flag evidence | Reject research snapshot |

The stricter merged PR #7 policy is preserved intentionally. A valid documented
provider response can therefore be rejected by AS-001. This does not constitute
a parsing bug or permission to invent `false`. Supporting an absent flag in a
future capture diagnostic must retain `not_flagged` separately from safety
eligibility and requires an explicit policy change before downstream use.

Other conditional audit fields and five-minute data remain required by the
research adapter. Missing values are rejected rather than defaulted. Jupiter
holder percentages remain diagnostics with unspecified semantics; they cannot
certify owner concentration. The token update time is not proof of concentration
observation time or coherent chain state.

## Verification and next boundary

Mocks cover key configuration combinations, rejection before requests, both
authenticated GET endpoints, 401/403 redaction, and the existing absent/malformed
audit rejection and suspicious-token veto. Original provider fixtures are unchanged.

No portal login, real keys, live-provider requests or representative captures were
used. Authenticated capture remains unverified and needs separately authorized
scope. Live policy remains false, approval denies all, and signer/broadcaster
adapters remain disabled. API credentials never authorize trading.
