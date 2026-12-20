# Channels

Load this when a user wants an agent in Slack, Microsoft Teams or on the phone, or is about to build their own Slack or Teams bot on top of the SDK.

- Channels are console-managed: **Channels** at agents.codespring.app/channels. There is no SDK, CLI or API-key operation to create, configure or post through a channel. Don't invent one; guide the user through the console.
- Slack: one Slack app is one agent in one environment. Install with **Add to Slack** (CodeSpring's shared app, one managed installation per Slack workspace) or the user's own app from a generated manifest. Access is **Linked CodeSpring members** or **Anyone in this Slack workspace**, plus a channel allowlist and DMs. Answers go in a thread; publishing a new agent version needs **Use latest published version** on the Slack agent.
- Defaults: 100 turns a day per Slack agent, 5 queued messages per thread, queued messages older than 15 minutes dropped, answers capped near 10,000 characters. A lapsed Agents licence stops channel answers.
- Teams answers personal chats and mentions in allowed teams, using the customer's single-tenant Entra app and Azure Bot. No history import or learning.
- Phone channel: inbound Twilio calls only. It doesn't send texts.
- A tool called from a channel turn gets the session ID and subject `channel:<id>`. That is a conversation identifier, not an application user, and it doesn't say which Slack user or surface sent the message. Never authorize on it as a user identity.
- Approvals: if a tool is marked **Ask before running** on the agent (`approvalRequiredTools`), a Slack or Teams turn posts an approval card with the exact arguments. Only the person who asked can Approve or Reject; approve runs those arguments once and the agent replies in the thread. Phone calls have no card; decide in the console or with `session.approvals.decide`. See the `tool-approvals` skill.
- Channels can't yet start a conversation from the user's application. If the user needs that, recommend their own bot built on the SDK.
- Learning features (channel observation, task status, skill suggestions, introductions) are opt-in per Slack agent and reviewed in the console.

Read `docs/channels.md` in the installed package for the full guide.
