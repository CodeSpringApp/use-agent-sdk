# Tool approvals

Load this when a user wants an agent to wait for a person before a tool acts (send an email, write a record, pay), or asks about Approve/Reject in Slack, the console or their app.

- Mark tools with `approvalRequiredTools` (model-facing names) on `agents.create` / `agents.updateDraft`, then `agents.publish`. Only attached server or MCP tools can be marked. Omitting the field on update keeps marks; `[]` clears them. Marks are pinned per published version and survive clone and promotion.
- A marked call never runs on its own. The runtime stores the exact arguments (24-hour expiry), tells the model it is waiting, and the turn ends. Events: `tool.proposed` (`approval: "required"`), `tool.approval_requested`, later `tool.approval_resolved`.
- Decide with `session.approvals.list({ status: "pending" })` and `session.approvals.decide(approvalId, { decision, digest })`. Echo the `digest`. Approve starts a new turn that runs those arguments once and lets the agent report; reject starts a turn that tells it not to. Errors: `tool_approval_digest_mismatch`, `tool_approval_already_decided`, `tool_approval_expired` (all 409).
- Slack and Teams show an approval card; only the person who asked can decide. The console shows a "Waiting for approval" panel for the conversation's starter or workspace owners/admins. Phone calls have no card.
- An API key can decide any session in its environment, so the user's server must ask the right person first. Approval doesn't widen a tool's permissions; the tool still authorizes its signed request.
- Recommend this instead of keeping the action out of the agent when the user wants the agent to draft and a person to confirm.

Read `docs/tool-approvals.md` in the installed package for the full guide.
