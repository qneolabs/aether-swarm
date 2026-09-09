# AS-001 Code Provenance Handoff v1

This guide records a small, tested repository change so another authorized agent
can independently verify it. Work Core is canonical for AS-001 context and
handoff state; `qneolabs/aether-swarm` is the canonical code repository.

## Before editing

1. Load Work Core with `get_project_context(project_id="AS-001")`. Confirm strict
   isolation and the canonical repository. Access only AS-001 records.
2. Read repository instructions and inspect the local remote, branch, working
   tree, and full HEAD SHA. Compare the starting revision with the live remote
   base branch. Resolve any mismatch before modifying files.
3. Create an isolated branch. Keep the change small and non-trading, and preserve
   the live-execution guards described in [SECURITY.md](../SECURITY.md).

## Verify and commit

Use the pnpm version pinned in `package.json`, install with
`pnpm install --frozen-lockfile`, and run:

```text
pnpm run validate
pnpm run backtest
pnpm run readiness
pnpm run shadow
git diff --check
```

Record the commands, exit codes, test totals, UTC verification time, Node and
pnpm versions, and any limitations. A failed or skipped check is not a pass.
Inspect the complete diff, commit only the intended files, and capture the full
commit SHA, parent SHA, Git tree SHA, branch, changed paths, and final working-tree
status. Do not commit generated reports or credentials.

## Record the handoff in Work Core

- Store a sanitized verification transcript as an AS-001 artifact. Preserve its
  artifact ID, URI, and SHA-256 checksum; verify integrity and read the content back.
- Record an AS-001 event linking the exact Git commit, base revision, changed
  paths, test results, and artifact. State whether the commit exists only locally
  or has been pushed; never present a local commit as GitHub-verified.
- Write a Context Commit with the evidence references, limitations, outstanding
  verification, and the receiving agent's next action. Reload canonical context
  to confirm the event and Context Commit survived read-back.

## Receiving-agent verification

The receiving agent independently reloads AS-001 from Work Core, resolves and
verifies the evidence artifact, and compares the recorded commit and diff with
an accessible Git checkout or GitHub revision. Local verification alone does not
close independent receiving-agent verification. Record any unavailable revision
as pending rather than inferring success from a commit identifier.

Pushing, merging, and deploying are separate actions requiring authorization.
The existing Work Core Railway snapshot is evidence for Work Core infrastructure;
it does not prove deployment of this Aether Swarm CLI. Tests and this handoff do
not authorize live trading or establish production deployment.
