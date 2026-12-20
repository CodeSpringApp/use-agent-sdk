# Channels: Slack, Microsoft Teams and phone calls

Channels put a published agent where people already talk. CodeSpring runs the
connection: it receives the Slack, Teams or Twilio events, checks signatures and
access, runs a normal agent session, and posts the answer back. Your application
holds no Slack, Teams or Twilio token.

Channels are set up in the console under **Channels**
([agents.codespring.app/channels](https://agents.codespring.app/channels)).
There is no SDK or API-key call to create, configure or post through a channel
today. The SDK's role is your agent's tools: a tool called from a channel
session is a normal signed tool request.

| Channel | What it does | What it doesn't do |
| --- | --- | --- |
| Slack | Answers mentions in allowed channels and DMs, in a thread | Start a conversation from your app; files; Slack Connect; Enterprise Grid org installs |
| Microsoft Teams | Answers personal chats and mentions in allowed teams | History import or channel learning |
| Phone (Twilio) | Answers inbound calls to a connected number | Send texts or place outbound calls |

## Slack

### Two ways to install

- **Add to Slack** uses CodeSpring's shared Slack app. Nobody creates a Slack
  app or copies credentials. Only one managed installation can own a Slack
  workspace at a time, across all CodeSpring workspaces.
- **Your own Slack app**: generate a manifest in the console, create the app in
  Slack from it, and paste its App ID, Client ID, Client Secret and Signing
  Secret into the console. Secrets are encrypted and can't be read back.

One Slack app is one agent in one environment. To have a development and a
production bot in the same Slack workspace, create two apps. Names are only
labels; routing uses Slack's app, team and bot IDs.

### Who can use it, and where

- **Linked CodeSpring members**: each person links their Slack account to their
  CodeSpring membership once, with a six-digit code.
- **Anyone in this Slack workspace**: people need no CodeSpring account. They
  get the agent's tools and knowledge, and their turns use the workspace's
  allowance. They get no console access.
- Choose **All channels the app is invited to** or **Selected channels** (by
  channel ID). DMs can be allowed or not. In a channel, someone mentions the
  agent; the answer goes in a thread. To continue, mention it again in the
  thread, or turn on **Reply in threads without another mention**.

### Versions

A Slack agent runs a pinned agent version. Publishing a new version doesn't
move the bot: select **Use latest published version** in its settings.
Existing threads keep the version they started with.

### Limits

| Setting | Default |
| --- | --- |
| Turns per day, per Slack agent | 100 (configurable up to 10,000) |
| Messages waiting per thread | 5 (up to 20) |
| A queued message older than | 15 minutes is dropped |
| Answer length in Slack | about 10,000 characters, with a link to the full run |

Every turn checks that the CodeSpring workspace's Agents licence is active. If
it lapses, the agent stops answering in Slack until it is renewed.

### Learning features (optional, per Slack agent)

These are off by default and only cover channels an admin lists:

- **Observe channels** reads unaddressed messages to propose shared notes for
  review. It never starts a turn. **Import last 30 days** feeds history into the
  same review.
- **Task status**: people can ask the agent to remember a task and record
  replies in that thread.
- **Improve skills** proposes a new skill after repeated corrections in a
  thread. An admin approves it in the console.
- **Introduce the agent** and **offer help** post fixed wording, at most twice a
  channel a day, on weekdays between 08:00 and 19:00 in the workspace's time
  zone (unless quiet hours are turned off), never in DMs. They are not messages
  your application can send.

## Microsoft Teams

Create a single-tenant Microsoft Entra app and an Azure Bot with the Teams
channel enabled. In the console, open **Channels → Microsoft Teams**, enter the
app ID, tenant ID, client secret and allowed team IDs, then copy the messaging
endpoint into the Azure Bot. Download the Teams package from the console and
install it in Teams. It answers personal chats and mentions in allowed teams.
The daily turn limit also defaults to 100.

## Phone calls (Twilio)

Connect your own Twilio account in the console, sync its numbers, and attach a
number to a published agent and voice profile. The agent answers calls to that
number. It doesn't send texts. Carrier minutes stay on your Twilio account. To
bridge another carrier yourself, see "Realtime voice and phone calls" in the
README.

## What your tools see

A tool called during a channel turn receives a normal signed request with the
session ID. Its subject is `channel:<id>`, an identifier for the conversation,
not an application user. The request doesn't yet say which surface the message
came from (Slack or Teams) or which Slack user sent it. Don't use the subject as
an application user ID, and don't grant a tool more power because it was called
from a channel.

## Approving actions in Slack and Teams

If the agent has tools marked **Ask before running** (see
[Tool approvals](tool-approvals.md)), a Slack turn that calls one doesn't run
it. The thread gets an approval card showing the tool and its exact arguments,
with **Approve** and **Reject**:

- Only the Slack user who asked can decide, and only while their CodeSpring
  link still resolves to the same member. Others who click get a private note.
- **Approve** runs exactly the arguments on the card, once, and the agent
  replies in the thread with the result. **Reject** tells the agent not to.
- The card changes to "Approved by …" or "Rejected by …". Clicking twice, or
  clicking after a decision, does nothing more.
- Requests expire after 24 hours. Clicking an expired card says so and runs
  nothing.
- When the arguments are too long to show in full, the card has no Approve
  button. Use **Open in CodeSpring** to review and decide in the console.

Microsoft Teams shows the same card in personal chats and channel threads.
Only the Teams user who asked can decide; the card changes to "Approved" or
"Rejected" and the agent replies in the thread. Phone calls don't show
approval cards. Decide those in the console or through the API.

## Channels or your own bot?

Use a channel when people should chat with the agent and its answers are the
result. Build your own Slack app on top of the SDK when your application must
start the conversation, for example post when a new email arrives. Channels
don't do that yet.
