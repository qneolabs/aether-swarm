# Offline provider evidence replay v1

AS-001 task `task_8c6a43f41bbf`. This diagnostic replays a bounded JSON bundle
through existing Jupiter and Helius adapters. It loads no environment files,
uses no live network transport and never calls a broker, signer or broadcaster.

Run `pnpm run replay:evidence` for the checked-in synthetic example, or
`pnpm run replay:evidence path/to/sanitized-bundle.json` for an existing local
bundle. Output is deterministic for identical input bytes and the supplied
reference time. No current wall clock is substituted. The SHA-256 identifies
input bytes; it is not an authentication or provenance attestation.

The example reproduces incomplete Jupiter safety flags and unavailable Helius
largest-account data using synthetic responses. It is not a reconstruction of
the earlier authenticated probes, whose Work Core summaries are not full raw
response fixtures. Existing original provider fixtures are unchanged.

## Bundle and report

See `fixtures/replay/synthetic-incomplete-provider-evidence.json` for the version1
envelope. Required fields are declared input kind (`synthetic` or `recorded`),
mint, explicit UTC reference and per-provider collection timestamps, Jupiter
tokens/prices responses and Helius asset/supply/slot responses. Supply exactly
one largest-accounts response or integer RPC error code. Missing, malformed,
oversized (>1,000,000 bytes) or ambiguous envelopes reject before replay.

Jupiter/Helius adapter outcomes are reported separately. A successful adapter
does not certify safety. Stable blocker codes report unknown/active authorities,
suspicious flags, unknown/invalid owner concentration, disagreement, consensus
rejection, stale/future timestamps and collection skew. Source update time is
checked separately from collection time; it cannot establish concentration state.
Age30s, skew10s and future2s checks match the current default evidence policy.

This envelope has no independent discovery, deployer-history, curve or social
observations, so their missing-evidence blockers always remain. The v1 report
never creates a candidate or paper fill. `consensusAccepted` reports only the
existing consensus function outcome; it is not overall paper eligibility.
Both adapters currently lack certifying owner concentration, so success is not
fabricated. Unknown evidence remains unknown even for a bundle labeled recorded.

The report allowlists validated mint/time, digest, declared kind, status and
fixed blocker codes. It never prints raw responses, exception messages, headers,
keys or input paths. Invalid CLI input produces one generic error and exit1;
a valid diagnostic report exits0 even when blockers exist. Reports do not save
raw files, authenticate credentials, or prove complete coverage of live tokens.
Sanitize any future capture before storing or committing it; labeling a bundle
recorded does not make its contents safe or its provenance verified.

## Acceptance

Tests prove deterministic replay, no default fetch, incomplete-safety and exact
Helius -32600 handling, other-error rejection, stale/future detection, malformed
and oversized input rejection, report redaction and zero paper/live execution.
The existing paper/shadow success replay remains a separate explicitly synthetic
pipeline check. Risk vetoes, concentration rules and disabled live guards are
unchanged. Authenticated capture and a complete live-data pipeline are outside
this milestone; xAI remains unused.
