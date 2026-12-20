# Tool approvals

Some tools should only run after a person says yes: sending an email, writing to
a database, paying an invoice. Mark them **Ask before running** on the agent.
When the agent calls one, the tool does not run. The exact call waits for a
person to approve or reject it.

| | |
| --- | --- |
| What waits | The tool name and the exact arguments the agent chose |
| Where people decide | Slack or Teams approval card, the CodeSpring console, or your application through the API |
| Who can decide | The person who started the conversation, a workspace owner or admin, or your server with an API key |
| What approve does | Runs exactly those arguments once, in a new turn, and the agent reports the result |
| What reject does | Nothing runs; the agent is told and replies |
| Expiry | 24 hours. Expired requests can't be decided |

## Mark a tool

In the console, open the agent, then **Tools**. Under **Ask before running**,
tick each tool that needs approval, save, and publish a new version.

With the SDK, list model-facing tool names in `approvalRequiredTools`:

```ts
await client.agents.updateDraft("lead-replies", {
  displayName: "Lead replies",
  instructions: "Draft replies to leads. Send a reply only with send_reply.",
  modelProfileId: "general",
  toolIds: ["send-reply", "lookup-lead"],
  approvalRequiredTools: ["send_reply"],
});
await client.agents.publish("lead-replies");
```

- Names must be tools attached to the agent. Server tools and MCP tools can be
  marked; built-in CodeSpring tools can't.
- The mark is saved with each published version. The model, a prompt or a tool
  description can't turn it off. Sessions on an older version keep that
  version's marks.
- An update that leaves out `approvalRequiredTools` keeps the current marks.
  Pass `[]` to remove them all.
- Cloning an agent and promoting it to another environment keep the marks.

## What happens in a conversation

1. The agent calls `send_reply`. The runtime stores the call and does not run
   it. The agent is told the action is waiting and tells the person so. The
   turn finishes normally.
2. Events: `tool.proposed` has `approval: "required"`, then
   `tool.approval_requested` carries `approvalId`, `arguments`, `digest` and
   `expiresAt`.
3. A person approves or rejects. That starts a new turn, shown in the
   transcript as `Approved: send_reply` or `Rejected: send_reply`.
4. On approve, that turn first runs the stored call once, with the same
   operation ID as idempotency key, then the agent reports the outcome. If the
   run is interrupted, it is never retried automatically; the agent is told it
   may or may not have happened.
5. `tool.approval_resolved` reports `approved`, `rejected` or `expired`.

A request counts against the turn's tool-call budget. Each request stands on
its own: if the agent asks to email A and then B, both wait, each with its own
arguments.

## Decide from your application

```ts
const session = client.sessions.get(sessionId);
const { items } = await session.approvals.list({ status: "pending" });

for (const approval of items) {
  // Show approval.toolName and approval.arguments to the person, then:
  const result = await session.approvals.decide(approval.approvalId, {
    decision: "approve", // or "reject"
    digest: approval.digest,
  });
  // result.turnId is the turn that runs the call; stream its events as usual.
}
```

- `digest` binds the decision to the exact arguments shown. A wrong digest
  returns `409 tool_approval_digest_mismatch`.
- Each request can be decided once. Retrying the same decision is safe (the
  SDK uses a stable operation ID); a different second decision returns
  `409 tool_approval_already_decided`. An expired one returns
  `409 tool_approval_expired`.
- A browser client token can decide only for its own session. An API key can
  decide any session in its environment, so your server is responsible for
  asking the right person.

HTTP:

```
GET  /v1/sessions/:sessionId/approvals?status=pending
POST /v1/sessions/:sessionId/approvals/:approvalId/decision
     { "operationId": "...", "decision": "approve", "digest": "..." }
```

## In Slack and Teams

The thread gets a card with the tool, its exact arguments and **Approve** /
**Reject**. Only the person who asked can decide. See
[Channels](channels.md#approving-actions-in-slack-and-teams).

## In the console

**Sessions** shows a **Waiting for approval** panel on the conversation with the
exact arguments. The person who started a console conversation, or a workspace
owner or admin, can decide. For Slack conversations, owners and admins can
decide in the console; the requester decides in Slack.

## Your tool still checks

Approval decides whether a call runs, not what it is allowed to do. Your tool
receives the normal signed request and must authorize it as usual.
