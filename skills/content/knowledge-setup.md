# Set up shared knowledge accurately

Use this skill to add reference material or explain why an agent has not picked up a document change. The CLI supports file-based shared collections and source management. Initial Renketsu connection setup and reviewed Shared notes remain in the dashboard.

```text
use-agent knowledge list --json
use-agent knowledge get BASE_ID --json
use-agent knowledge search BASE_ID --query "your question" --limit 6 --json
use-agent explain agent AGENT_ID --json
```

Follow returned cursors. Inspect `use-agent schema knowledge create --json` and `use-agent schema knowledge add-source --json`. A file-based collection uses `provider: { "kind": "files" }`. Source bodies contain `displayName` and Markdown `content`; mutations include a UUID `operationId`.

```text
use-agent knowledge create --file knowledge.json --dry-run --json
use-agent knowledge create --file knowledge.json --yes --json
use-agent knowledge add-source BASE_ID --file source.json --dry-run --json
use-agent knowledge add-source BASE_ID --file source.json --yes --json
```

Inspect schemas for source reads, updates, removal, collection status and search. Source updates require the current `expectedRevisionId`; reread after a conflict instead of overwriting. Initial Renketsu connection uses the dashboard. Then attach the ready base through `knowledgeBaseIds` in the agent draft, inspect the proposed change and publish within the user-authorized scope. Load `agent-release` for release commands.

Keep these audience and update rules explicit:

- An attached reference collection can be used for everyone allowed to use the agent. A user ID in a document or a prompt instruction does not make that document private.
- Ordinary reference collections are pinned to a version when the agent is published. Updating a collection is not proof that a live agent or existing session uses the new version.
- Shared notes require their dedicated dashboard setup and exact-content review. A notes destination belongs to one agent. Saved notes are shared with everyone the agent can answer and may update at a later admitted turn without another agent publication.
- Do not silently convert personal-memory requests to shared notes. Load `personal-memory` when information should remain private to one person.

Before reporting success, test a question whose answer is in the intended collection using the exact agent revision. Inspect available evidence or citations rather than assuming that a fluent answer proves retrieval. Use synthetic or approved test content. A provider connection being ready does not guarantee every search will succeed.

If the selected endpoint does not expose a supported inspection route, report the endpoint capability gap and use the documented dashboard or support path. Do not query platform databases or scrape private dashboard APIs as a substitute for a public API.
