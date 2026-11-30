# Diagnose setup and runtime failures

Use this skill when a model is unavailable, setup fails, a turn errors or someone reports slow responses. Start with the selected endpoint, workspace, environment and exact resource or session. Keep credentials and private content out of diagnostic output.

```text
use-agent auth status --json
use-agent context --json
use-agent doctor --json
use-agent doctor --live --json
use-agent capabilities --json
use-agent explain agent AGENT_ID --json
```

Local doctor checks installed setup and stored authentication presence. Live doctor makes supported read requests and reports their results; it is not an inference test or a guarantee that every integration works. Explain reports configuration and available linked resources. Missing permissions or unavailable endpoints must remain visible, not become empty-success results.

For models:

```text
use-agent providers list --json
use-agent models discover --connection CONNECTION_ID --query haiku --json
use-agent models validate --connection CONNECTION_ID --model EXACT_PROVIDER_MODEL_ID --json
use-agent models list --json
```

Distinguish provider inventory, connection restrictions, runtime compatibility, a saved model profile and successful inference. Metadata validation does not prove provider quota or a completed turn. Do not broaden key restrictions to fix an unavailable choice without authority to change that policy.

For a reported turn, inspect existing data first:

```text
use-agent sessions get SESSION_ID --json
use-agent sessions events SESSION_ID --after 0 --json
```

Follow returned cursors within a bounded range. Event output may contain user content. Summarize request/session/turn IDs, error codes and timestamps for support rather than sharing raw transcripts by default. Inspect terminal events to distinguish failure, cancellation and a turn still running. Synthetic test output omits response content by default and reports timing fields such as `waitingToStartMs`, `executionMs` and `elapsedMs`; keep their meanings separate.

A measured accepted-to-started interval is not automatically proof of a busy queue. Record the actual timestamps and event definitions. Separate request admission, queue delivery, runtime initialization, provider response, tool execution and final delivery when evidence exists. State which phases are unavailable instead of assigning the entire delay to one component.

Use `use-agent test agent ID@REVISION --message TEXT --expect TEXT --timeout SECONDS --yes --json` only when a new synthetic model turn is useful and within scope. It creates remote state and may incur provider charges. Do not repeat expensive tests once the specific acceptance check passes.

For a recovery, change the smallest verified cause, preserve other resources and re-run the affected check. Give the user the result and any remaining limitation. A local passing test is not a production fix until the intended endpoint has been checked.
