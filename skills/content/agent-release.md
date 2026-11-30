# Review, publish and test an agent

Use this skill for creating an agent or changing its model, tools, hosted skills or shared knowledge. Work within the user-authorized target and scope; do not ask again for an action already authorized in that scope.

Inspect before editing:

```text
use-agent auth status --json
use-agent context --json
use-agent doctor --live --json
use-agent explain agent AGENT_ID --json
use-agent schema agents create --json
use-agent schema agents update --json
```

For a new agent, inspect available models, tools, hosted skills and knowledge instead of calling explain on an ID that does not exist. Use exact resource IDs returned by those reads. `models discover` returns provider inventory; `models list` returns saved workspace model profiles.

Mutations take JSON through `--file`. Include a UUID `operationId` in every mutation body and preserve the file when retrying the same intent. Use a new operation ID for a new intent. Resource updates and publication take the resource ID as a positional argument. Inspect the command schema rather than guessing fields.

```text
use-agent agents create --file agent.json --dry-run --json
use-agent agents create --file agent.json --yes --json
use-agent agents update AGENT_ID --file draft.json --dry-run --json
use-agent agents update AGENT_ID --file draft.json --yes --json
use-agent agents publish AGENT_ID --file publish.json --dry-run --json
use-agent agents publish AGENT_ID --file publish.json --yes --json
```

A dry run previews the request without sending it. It is not a server validation, a persisted plan or a guarantee that the target has not changed. Review current state and the full draft body before applying; do not overwrite unrelated edits. `--yes` executes a mutation within the existing task authorization. There is no `setup plan/apply` command in this release.

Hosted skill publication and agent publication are separate. `agent-skills create` or `publish` makes a skill revision; the intended agent draft must reference that skill and be published to adopt it. Use `knowledge-setup` for file-based reference collections. Initial Renketsu connections and Shared notes remain dashboard workflows.

After publication, read the returned exact revision and run one bounded synthetic test:

```text
use-agent test agent AGENT_ID@REVISION --message "Reply exactly SETUP_READY" --expect SETUP_READY --timeout 60 --yes --json
```

The test creates a session and a model turn, so normal usage and provider charges may apply. Test only the approved scenario and inspect terminal status; a request being accepted is not completion. This simple test proves a basic response, not every tool, permission or knowledge path.

Report the exact revision, test result and the `dashboardUrl` returned by explain. Test output omits generated content by default; use `--include-output` only when that content is appropriate to expose. `--timeout` defaults to 60 seconds and is capped at 300 seconds. Publishing does not switch every application or channel, and existing sessions normally retain their pinned revision. Update a live destination only when that change is in scope. Keep SDK application references explicit; never replace an ID or revision with a guessed latest alias.
