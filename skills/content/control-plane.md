# Control-plane inspection and publication

Use supported CLI commands and SDK routes. Do not scrape private dashboard APIs or access platform storage to compensate for a missing public operation.

Find an operation and inspect its input without authentication:

```text
use-agent commands search "create an agent" --json
use-agent schema agents create --json
```

Inspect the selected endpoint, workspace and environment with `context --json` and `doctor --live --json`. `auth status --json` describes local authentication state. Follow paginated collection cursors within a bounded item count. Available command groups include:

- `providers list`: stored provider-connection metadata; credentials are not returned.
- `models discover|validate`: upstream inventory and compatibility metadata.
- `models list|get|create|publish|revisions|status`: saved workspace model profiles.
- `agents` and `tools`: inspection and supported lifecycle mutations.
- `agent-skills`: hosted skill packages and publication.
- `knowledge`: file-based shared collections, sources and search; initial Renketsu connections and Shared notes use the dashboard.
- `explain agent ID`: agent configuration and linked-resource context.

`use-agent skills list|get|install` is the coding-assistant guidance catalog, not the hosted skill API. Load `agent-concepts` when the distinction is unclear.

Mutations use `--file FILE.json` with an explicit UUID `operationId`; update commands take the resource ID positionally. `--dry-run` prints the intended request without sending it. `--yes` executes the mutation. Inspect the command schema for its actual body and flags. Keep the same body and operation ID only when retrying the same intent. Dry runs are not persisted plans or server-side validation.

Apply only changes covered by the user request. Existing authorization persists; do not add repeated approval prompts for an already approved target and operation. Verify the target and concrete payload before executing. Preserve unrelated draft changes and treat conflicts as a reason to reread current state, not overwrite it.

Use saved model profile IDs in agents and application code. A provider ID is used when configuring the saved profile. Model metadata validation does not invoke inference and does not prove quota or successful execution. Never broaden connection restrictions as an incidental repair.

Load `agent-release` for a complete create/update/publish/test flow, `knowledge-setup` for shared reference collections, `personal-memory` for partner-owned private records, and `diagnostics` for failures. There is no generic setup plan/apply or CLI personal-memory store in this release.

Interactive login uses browser device approval. Keep headless `CODESPRING_AGENTS_API_KEY` in a secret store; never pass credentials as CLI arguments or put them in mutation files. For personal ChatGPT plan access, load `workspace` and inspect eligibility and connection mode. The internal pilot has separate consent and must not silently fall back to API billing.
