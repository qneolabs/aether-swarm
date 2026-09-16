# Jupiter schema and authentication policy

AS-001 tasks `task_3cae7b5867ee` and `task_c86c6ffcfb0e`. Reconciled against
PR #12 main `dfa06f4c85a86ac95fa225c262d65f301bcc4acf` and production Work Core
pause context `ctx_bafe9c9f4eed`. Representative authenticated read-only probes
passed; complete decision evidence and live execution remain unavailable.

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
| Omitted or null | No explicit safety attestation | Preserve as null/unknown in snapshot; consensus rejects |
| Malformed nonboolean | Invalid flag evidence | Reject research snapshot |

PR #12 moved the explicit-attestation requirement to consensus so the read-only
adapter can retain incomplete diagnostic observations. The adapter never invents
`false` for an omitted flag. Both authority booleans use the same null/unknown
representation. Consensus rejects incomplete safety attestations before owner
concentration can certify a candidate. This supersedes the earlier adapter-level
rejection described by PR #11 while retaining fail-closed downstream behavior.

Other required fields, including the diagnostic holder percentage and five-minute
data, still reject when missing rather than defaulting. Jupiter
holder percentages remain diagnostics with unspecified semantics; they cannot
certify owner concentration. The token update time is not proof of concentration
observation time or coherent chain state.

## Verification and next boundary

Mocks cover key configuration combinations, rejection before requests, both
authenticated GET endpoints, 401/403 redaction, omitted/null audit preservation,
malformed audit rejection, incomplete-attestation rejection and suspicious-token
veto. Helius degrades the exact observed largest-accounts RPC error -32600 to
unknown concentration; unrelated RPC errors propagate.

Work Core events `evt_39e034fb102c` and `evt_7893c5758786` record successful Jupiter
and Helius representative probes on reviewed head
`3b2d7bc65cd9dc50109234456dc77d605cef0a99`. Event `evt_0d967dde88e2` records merge
verification and successful main CI run `35031913369`. These are recorded probe
outcomes, not a fresh credential check or a claim of broad token coverage.

Unavailable safety/concentration evidence remained unknown and non-certifying.
The configuration-only status command still cannot establish authentication or
data readiness. Live policy remains false, approval denies all, and signer and
broadcaster remain disabled. API credentials never authorize trading. xAI is not
required for this milestone and remains unused.
