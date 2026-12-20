# `@codespring-app/use-agent`

The supported server and React SDK for CodeSpring Agents. It speaks a versioned
HTTP protocol and contains no Cloudflare runtime implementation, so the same
application can target CodeSpring-hosted or self-hosted endpoints.

![An agent built with the use-agent React SDK](./docs/screenshots/default-agent.png)

## Server

```ts
import { createAgent, createClient } from "@codespring-app/use-agent";

const support = createAgent({
  id: "support",
  revision: "7",
  instructions: "Help the customer clearly and safely.",
  model: "production-default",
  skills: [{ id: "returns", version: "1" }],
});

const agents = createClient({
  endpoint: process.env.CODESPRING_AGENTS_ENDPOINT!,
  apiKey: process.env.CODESPRING_AGENTS_API_KEY!,
});

const session = await agents.sessions.create(support);
await session.submit("Where is my order?", { idempotencyKey: crypto.randomUUID() });
```

`production-default` is a reusable, tenant-scoped virtual model profile—not a
provider model name and not an agent/use-case configuration. Multiple agents can
reference it. The control plane maps it to encrypted BYOK connections, provider
candidates, fallback, budgets, and policy. Publishing resolves the profile to an
immutable policy revision while credential rotation remains independent.

API keys are server-only. Do not pass the server client into a browser bundle.

### Partner-hosted workspaces (closed beta)

An enabled partner account can provision a separate workspace for each merchant and give its users delegated Builder access without creating CodeSpring subscriptions for them. Keep the partner key on your backend:

```ts
import { createPartnerClient } from "@codespring-app/use-agent/partner";

const partner = createPartnerClient({ apiKey: process.env.CODESPRING_PARTNER_KEY! });
const workspace = await partner.workspaces.create({
  externalCustomerId: "merchant-123",
  displayName: "Merchant 123",
  idempotencyKey: "merchant-123-create",
});
await partner.members.upsert(workspace.workspaceId, {
  externalUserId: "user-456",
  role: "builder",
});
const launch = await partner.builder.createSession(workspace.workspaceId, {
  externalUserId: "user-456",
  environmentId: workspace.environments.find(item => item.kind === "development")!.id,
});
// Redirect the authenticated merchant user to launch.launchUrl from your server.
```

Workspace suspension and member suspension revoke new access. `partner.agents.clone` creates a draft from an immutable revision. Cross-workspace clones require a destination model profile and reject source capabilities that need remapping. An operator sets the account daily turn ceiling, then `partner.limits.update` and `partner.limits.updateMember` set narrower versioned daily turn limits. `partner.limits.balance` and `partner.limits.memberBalance` show reserved, consumed, and remaining turns. New accounts and workspaces start with zero turns. Session dispatch checks the turn ledger. With the credit integration, hosted production runtime tokens additionally require an operator-configured CodeSpring rate and a technical credit policy. Hosted production AI Builder/Playground testing remains gated. The broader spending and personal capability APIs described in the platform RFCs are not live yet.

#### Credits and billing (0.19.0)

The partner owns subscriptions, payments and model/token credit pricing. Use-agent
holds and settles product credits; it does not need plan IDs. Configure a technical
policy, fund each user's wallet, and consume metering events on your server:

```ts
const scope = { workspaceId, environmentId };
const wallet = { ...scope, walletId: externalUserId };
await partner.credits.setPolicy(scope, {
  expectedVersion: 0, ratingVersion: "token-prices-v1", mode: "partner_rated",
  reserveCredits: 50, walletMode: "member",
}, "configure-v1");
await partner.credits.grant(wallet, {
  amount: 100, source: "included", reference: "period-123", expiresAt: periodEndsAt,
}, `allowance:${externalUserId}:period-123`);
const balance = await partner.credits.getBalance(wallet);
const page = await partner.usage.listEvents({ ...scope, limit: 100 });
for (const event of page.data) {
  if (event.type !== "usage.turn_ready" || event.data.mode !== "partner_rated") continue;
  const credits = yourServerPricesTheUsage(event); // use its pinned ratingVersion
  await partner.credits.capture({ ...scope, walletId: event.walletId! }, {
    operationId: event.operationId!, meteringEventId: event.eventId,
    ratingVersion: String(event.data.ratingVersion), amount: credits,
    reason: "Partner token price",
  }, `capture:${event.eventId}`);
}
```

Reads require `partner:billing:read`; mutations require `partner:credits:write`.
`walletId` is the provisioned member's stable externalUserId, scoped to the workspace
and environment. Omit it with `walletMode: "workspace"` for shared credits.
`mode: "fixed"` charges `reserveCredits` per started turn. Member-specific policy
overrides are supported. Credit policy updates use expectedVersion; ratingVersion
is immutable, and existing holds retain their version. Wallet ownership mode is
immutable. `credits.setAccess` gates spending independently of subscription status.

`credits.listGrants` exposes funding lots; `credits.revoke` removes only unspent,
unreserved, unexpired credits. `credits.refund` restores one positive usage charge
once. Neither method makes a money refund. `credits.capture` accepts 0..reserved
credits and releases the remainder; it requires a terminal runtime metering event.
A zero capture is an explicit audited waiver. Missing receipts retain holds until
review. Metering covers committed model steps, not all possible provider charges.

Persist mutation bodies and keys before sending; replay exactly after timeouts.
Grants additionally deduplicate wallet/source/reference. Use a durable outbox and
ordered event consumer; save a processed event sequence only after successful
capture. Follow page cursors, then poll from the last processed sequence. The
runtime emits `usage.turn_ready` once; partner retries do not rerun model work.

CodeSpring's flat operator fee is separate from product credits and excludes
provider charges in this preview. Summaries are `not_invoiced`; finalized invoices
and push webhooks are not implemented. Keep operator charges on your backend.
The local example lives in `use-agent/examples/partner-credits` and uses the actual
SDK/Workers runtime with a deterministic model, partner-owned pricing and no
payment-provider integration. Available in SDK 0.19.0 with the matching runtime credit API.

`partner.members.upsert` returns an account-level `partnerSubjectId` plus a distinct workspace `subjectId`. `partner.subjects.list` and `get` provide a cross-workspace directory. `partner.subjects.suspend` and `partner.subjects.resume` take an expected version. Resumption rotates workspace identities and invalidates old runtime tokens and unused Builder launch links. `partner.subjects.erase` requires the separate `partner:users:erase` scope, an expected version, and a UUID operation ID. It immediately revokes and redacts the hosted identity, then starts resumable session and Builder attachment cleanup. `partner.subjects.erasureStatus` reports progress. The partner remains responsible for deleting memory and integrations in its own systems. `partner.provisioning.get` and `getWorkspace` show operator-owned live capacity and UTC daily creation limits. The partner cannot raise those ceilings through the SDK.

`partner.provisioning.update` and `updateWorkspace` let a partner set lower versioned limits within the operator ceilings. A workspace can explicitly enable end-user creation on a trusted backend token request; the request must also set `provisionIfMissing: true`. This remains unavailable for hosted production traffic while paid admission is gated. `partner.members.upsertBatch` accepts at most 25 members with unique operation IDs, returns a result for each item, and safely skips successful items on retry.

After `partner.subjects.erase`, the partner can page through `partner.subjects.erasureManifest` to find every retired workspace subject namespace. `completePartnerDataErasure(client, partnerSubjectId, { memory, integrations })` runs partner-owned deletion callbacks and acknowledges completion only after they return. Callbacks must be idempotent because a failed or interrupted cleanup can be retried. Use `"not_applicable"` only when that category has no partner-owned data. The platform reports its own live-data cleanup separately. Provider logs and retained backups follow their actual retention rules.

`partner.templates.publish` snapshots a reviewed, portable agent revision as an immutable partner-private template version. The source must not have tool, MCP, skill, knowledge, voice, or asset bindings. `partner.templates.list` and `get` read versions, and `partner.templates.install` creates a new unpublished draft in a hosted development workspace using its own saved model profile. The template contains no source model ID or credential. Review instructions for private content before publishing.

For partner-owned personal memory, `@codespring-app/use-agent/partner/tools` exports `createUserMemoryTools`. It creates a signed tool handler and the `search_my_memory` and `propose_my_memory` tool definitions. The partner resolves a live subject from the signed session and owns the search, proposal, approval, deletion, and storage paths. Search results carry exact record revisions; the handler calls `store.assertReadable` before returning each result, including cached replays. `propose_my_memory` creates only a pending proposal. The partner application must confirm exact content with the user before saving it. Keep the execution store durable in production and enforce item count, storage, retention, and write quotas in the partner store.

`createUserMemoryService` supports the authenticated partner UI. `getProposal` returns the exact content, revision, personal audience, and digest to display. `confirm` passes the revision, digest, and an operation ID to the partner store for an atomic, idempotent approval and quota check. `list` and `forget` use the same live user resolver and consent check. The partner store must enforce current consent, item and storage limits, daily writes, and tombstones in its own transaction. These methods are server-side building blocks, not browser routes or a hosted memory database.

The runtime signs its session ID and, when present, its opaque authenticated
subject into each customer-hosted tool authorization. The verified handler
exposes these as `context.sessionId` and `context.subjectId`. Bind the session
to an application user and resource on your server. The handler's
`authorize(context, input)` hook receives validated tool input and rechecks
current access on every signed delivery, including stored-result replay. The
opaque subject is scoped to the tenant and environment; it is not an
application user ID.

For searches that return personal or other revocable records, also set
`authorizeResult(context, input, output)`. The handler calls it on every
successful delivery, including cached replay, so the application can recheck
IDs found only in the result before any result is returned. Both input and
output are frozen copies. A denied check returns a tool error without exposing
the cached output. The application must look up current permissions in its own
store; the hook does not create or manage personal memory.

For compatibility, sessions created with `externalUserId` still expose
`context.externalUserId`. Create these sessions from an authenticated server
or supply the ID when creating a browser session with a matching user-bound
client token. Existing sessions may have no external user ID; tools that need
one must handle its absence. Local tool tests can pass `sessionId` and
`subjectId` to `executeToolLocally` to exercise tool execution. That helper
does not call the handler's `authorize` hook; test authorization with a signed
handler request as well.

### Slack, Microsoft Teams and phone channels

A published agent can answer in Slack, Microsoft Teams or inbound phone calls
without your application holding any channel token. Channels are set up in the
console under **Channels**; there is no SDK or API-key call for them. Tools
called from a channel turn receive a normal signed request whose subject is a
conversation identifier, not an application user. Tools marked **Ask before
running** show an Approve/Reject card in Slack and Teams. Channels can't yet start a
conversation from your application. See [docs/channels.md](docs/channels.md)
for setup, access, limits and when to build your own bot instead.

### Tool approvals

Mark tools an agent may only run after a person says yes, such as sending an
email. The agent prepares the call and stops; the exact arguments wait for
Approve or Reject in Slack, the console, or your application:

```ts
await client.agents.updateDraft("lead-replies", { ...draft, approvalRequiredTools: ["send_reply"] });
await client.agents.publish("lead-replies");

const session = client.sessions.get(sessionId);
const { items } = await session.approvals.list({ status: "pending" });
for (const approval of items) {
  // Show approval.toolName and approval.arguments to the right person, then:
  await session.approvals.decide(approval.approvalId, { decision: "approve", digest: approval.digest });
}
```

Approving starts a new turn that runs exactly those arguments once and lets
the agent report the result. See [docs/tool-approvals.md](docs/tool-approvals.md).

### Realtime voice and phone calls

Every agent session can open a durable realtime voice connection. The same
session transcript, tools, approvals, and generated UI remain available whether
the caller speaks or types. Audio input is mono PCM16 at 16 kHz; the runtime
handles endpointing, interruption, transcription, agent execution, and streamed
speech output.

```ts
const call = await session.connectVoice({
  onTranscript: ({ text, final }) => final && console.log(text),
  onAudio: (audio) => playAudio(audio),
});

call.sendAudio(pcm16Frame);
call.sendText("Check the CRM before answering");
call.endpoint(); // Optional manual endpoint; silence detection is automatic.
```

For managed inbound phone calls, connect a customer-owned Twilio account in the
Agents dashboard, sync its numbers, and attach one number to a published agent
and voice profile. CodeSpring validates and encrypts the write-only credential,
configures the inbound webhook, verifies Twilio signatures, and maps each call
to a normal durable session. Model, transcription, and speech generation remain
BYOK; carrier minutes stay on the customer's Twilio account.

Customers who manage telephony themselves can bridge any carrier through the
provider-neutral server adapter. The package includes a Twilio Media Streams
adapter; webhook admission and carrier credential verification stay in the
customer's server boundary.

```ts
import { bridgeTelephonyCall } from "@codespring-app/use-agent/telephony";
import { createTwilioMediaAdapter } from "@codespring-app/use-agent/telephony/twilio";

const bridge = await bridgeTelephonyCall(
  session,
  createTwilioMediaAdapter(twilioWebSocket, { expectedCallSid }),
  { clientCallId: crypto.randomUUID() },
);

// Later, after the carrier disconnects:
bridge.end("carrier_ended");
```

The generic `TelephonyMediaAdapter` contract can be implemented for Telnyx,
SIP gateways, or an existing contact-center media layer without giving
CodeSpring the carrier credential.

The same client exposes cursor-paginated control-plane reads and idempotent
mutations when its API key carries the corresponding scope:

```ts
const agentsPage = await agents.agents.list({ limit: 25 });
const tool = await agents.tools.get("customer-lookup");
```

### MCP servers and skills

Register a public stateless Streamable HTTP server, inspect its normalized tool
snapshot, and explicitly select tool IDs in an agent draft:

```ts
const server = await agents.mcpServers.create({
  serverId: "catalog",
  displayName: "Product catalog",
  endpoint: "https://mcp.example.com/mcp",
});

const secureServer = await agents.mcpServers.createAuthenticated({
  serverId: "private-catalog",
  displayName: "Private product catalog",
  endpoint: "https://mcp.example.com/mcp",
  authentication: {
    mode: "header",
    headerName: "X-API-Key",
    secret: process.env.CATALOG_MCP_API_KEY!,
  },
});

const draft = await agents.agents.create({
  agentId: "catalog-assistant",
  displayName: "Catalog assistant",
  instructions: "Help customers find the right product.",
  modelProfileId: "production-default",
  mcpToolIds: server.currentSnapshot?.tools.map((tool) => tool.toolId) ?? [],
  skillIds: ["support-style"],
});
```

MCP endpoints may be public, use OAuth 2.1, a bearer token, or one bounded
custom header. Credential values are write-only and encrypted by the runtime;
only safe connection metadata is returned. Discovery is snapshotted, and
publishing an agent pins the exact snapshot and source tools rather than
trusting fresh discovery during a turn.

OAuth connections use authorization-server discovery and PKCE. Create the
server first, redirect the user to the returned authorization URL, and complete
the callback on your server route:

```ts
await agents.mcpServers.create({
  serverId: "private-catalog",
  displayName: "Private product catalog",
  endpoint: "https://mcp.example.com/mcp",
  authMode: "oauth",
});

const authorization = await agents.mcpServers.beginOAuth("private-catalog");
// Redirect the browser to authorization.authorizationUrl.

await agents.mcpServers.completeOAuth({
  transactionId: callback.transactionId,
  code: callback.code,
  state: callback.state,
  ...(callback.issuer ? { issuer: callback.issuer } : {}),
});
```

Skills follow the Agent Skills folder specification: a required `SKILL.md` plus
optional references, assets, scripts, and other resources. Publishing a new
package revision does not mutate existing agent versions. Hosted agents load
instructions only when relevant; bundled scripts are portable but never executed.

```ts
import { readSkillDirectory } from "@codespring-app/use-agent/node";

const package = await readSkillDirectory("./skills/support-style");

await agents.skills.create({
  package,
  contextBudgetChars: 4096,
});

await agents.skills.publish("support-style", {
  package: await readSkillDirectory("./skills/support-style"),
  contextBudgetChars: 4096,
});

const curated = await agents.skillCatalogue.list({ limit: 25 });
await agents.skillCatalogue.install(curated.items[0]!.catalogueId);
```

The dashboard accepts a folder, ZIP, or pasted `SKILL.md`; the same strict
validation, size limits, path checks, and immutable package digests apply to SDK
uploads. All registry and catalogue lists use opaque cursor pagination.

## Experimental session workspaces

Workspace sessions use the Worker-native Codex-derived turn loop and persistent
text files. Check `await client.capabilities.get()` for deployment availability.
The configured model API and workspace credits pay for inference by default.
An explicitly enabled internal pilot can select personal ChatGPT plan usage through
Sign in with ChatGPT. The internal registration mode uses a local CLI callback
for initial consent, then runs API/SDK sessions entirely on the server. Partner
mode uses a provisioned hosted OAuth client. A subscription alone does not enable
either mode. Check `use-agent chatgpt status --json` and the
[workspace guide](skills/content/workspace.md) before offering this option.
Workspace sessions do not run a shell or process video files.

```ts
const session = await client.sessions.create(agent, {
  executionHarness: "codex_wasm_v1",
  // Trusted server only. Omit for sessions that will remain server-only.
  browserUserId: authenticatedUser.id,
});
await session.submit("Save a short plan in notes.md", {
  idempotencyKey: crypto.randomUUID(),
});
// Wait for turn.completed through event replay or streaming before reading output.
const workspace = await session.workspace.list();
const file = await session.workspace.read("notes.md");
```

For browser use, issue a normal short-lived client token with `externalUserId`
equal to the authenticated `browserUserId` above. The token origin and allowed
agent revisions must match the application. A server-created session with only
`externalUserId` does not establish browser ownership. Browser tokens can read
and continue their own workspace sessions; creation stays on the server.

```tsx
import { AgentWorkspace, AgentProvider } from "@codespring-app/use-agent/react";

<AgentProvider client={browserClient} appearance={appearance}>
  <AgentWorkspace sessionId={sessionId} title="Research" />
</AgentProvider>
```

`AgentWorkspace` uses the existing session store, composer, cancellation, and
streaming. Files refresh after durable changes. The UI includes Markdown/source
preview, safe text rendering, copy/download, and mobile pane switching. No
Tailwind dependency or separate stylesheet is required. Set its height through
`style` or the containing layout. An optional `onInspect` callback can open your
session diagnostics after a failed turn.

For custom UI, use `useAgentWorkspace(sessionId)` for `files`, `file`, `selected`,
`select`, `loading`, `error`, `refresh`, and `executionHarness`.
`AgentWorkspaceLayout` and `AgentWorkspaceFiles` are composable React components.
Changing the client or session hides old file data immediately.

Limits: 16 KiB UTF-8 text per file, 128 files, and 1 MiB per session. Files stay
with that session. Writes use the built-in tools and expected file versions.
File reads accept `{ signal }`. Existing sessions keep their original harness;
`native_v1` remains the default. Disabled or unsupported deployments return an
error for explicit workspace requests rather than silently changing execution.

Load `use-agent skills get workspace` for the full workflow. CLI inspection:

```sh
use-agent capabilities --json
use-agent workspace list SESSION_ID --json
use-agent workspace read SESSION_ID --path notes.md --json
```

`use-agent help` lists the session create, submit, events, and cancel commands.
Creation, submission, and cancellation require `--yes`; submit also requires an
explicit idempotency key. CLI-created sessions belong to the logged-in human.
API-key sessions use the scope and agent restrictions of that server key.

A local interactive fixture is available with `bun run workspace:showcase`.
It uses mock responses and never sends model requests.

## CLI and coding-agent skill

Version 0.23 adds a complete setup workflow for an existing provider connection.
Your coding assistant can discover commands, prepare configuration, create a model,
attach skills and shared knowledge, then publish and test an exact agent version.
See the [setup guide](./docs/cli-agent-setup.md) for a runnable example.

```sh
use-agent commands search "create an agent" --json
use-agent schema agents create --json
use-agent skills get app-builder
use-agent context --json
use-agent doctor --live --json
```

CLI mutations use a JSON file containing a stable `operationId`. Preview with
`--dry-run`, then execute the reviewed file with `--yes`. A preview validates local
syntax only. `test agent ID@REVISION --message TEXT --yes` runs a real bounded turn
and reports completion, output matching and timings. It can invoke configured tools.

The server SDK also exposes `client.context`, `client.providerConnections`,
`client.modelProfiles` and `client.knowledge`. Knowledge attached to an agent is
shared reference material. Private per-user memory requires the separate
application integration described in `use-agent skills get personal-memory`.


The package installs a `use-agent` executable and exports a testable Node-only
entrypoint at `@codespring-app/use-agent/cli`.

```sh
npx @codespring-app/use-agent skills get app-builder
npx @codespring-app/use-agent skills install --target codex --yes
npx @codespring-app/use-agent auth login
npx @codespring-app/use-agent auth status --json
```

`skills get` works offline and verifies the bundled content digest. The small
installed discovery skill points coding agents back to this version-matched
catalog. Source changes and remote publication remain separate permissions.

For local development, `auth login` opens CodeSpring in the browser and displays
a short verification code. The human approves the exact CLI request and account;
the CLI stores the refresh credential in macOS Keychain or Linux Secret Service,
never in its JSON config or project files. Use `--no-browser` on a remote shell
and open the displayed URL yourself.

For headless server/CI access, put a scoped key in
`CODESPRING_AGENTS_API_KEY`; credentials are never accepted as command-line
arguments or persisted by the CLI. An environment API key takes precedence over
device login.

## Customer-hosted Node tools

Advanced tools run in your application, with your dependencies, network access,
and database clients. CodeSpring sends a short-lived signed invocation; the SDK
verifies it before dispatching the exact published handler revision.

```ts
import {
  createToolHandler,
  CustomerToolError,
  defineTool,
} from "@codespring-app/use-agent";
import { db } from "./db";
import { sessionBindings } from "./session-bindings";
import { toolExecutionStore } from "./durable-tool-execution-store";

const lookupCustomer = defineTool<{ customerId: string }, { name: string }>({
  name: "lookup_customer",
  revision: "2026-08-30.1",
  description: "Look up a customer in the application database.",
  inputSchema: {
    type: "object",
    properties: {
      customerId: { type: "string", minLength: 1, maxLength: 100 },
    },
    required: ["customerId"],
    additionalProperties: false,
  },
  risk: "read",
  async execute({ customerId }, context) {
    return db.customers.findForAgent(customerId, {
      operationId: context.operationId,
      signal: context.signal,
    });
  },
});

export const POST = createToolHandler({
  endpoint: "https://app.example.com/api/agent-tools",
  tools: [lookupCustomer],
  executionStore: toolExecutionStore,
  async authorize(context, input) {
    // Application-owned lookups; recheck both the actor and this resource.
    if (!context.sessionId || typeof input.customerId !== "string") {
      throw new CustomerToolError("access_denied", "Access unavailable");
    }
    const actor = await sessionBindings.resolve(context.sessionId);
    if (!actor || !(await db.customers.canRead(actor, input.customerId))) {
      throw new CustomerToolError("access_denied", "Access unavailable");
    }
  },
});
```

Register the matching tool in the Agents dashboard:

- Executor: `Customer-hosted Node tool`
- Endpoint: `https://app.example.com/api/agent-tools`
- Model-visible name: `lookup_customer`
- Handler revision: `2026-08-30.1`
- Input schema and risk: the same values used by `defineTool`

The handler is based on the standard `Request`/`Response` APIs, so the same
function works in Next.js route handlers, Hono, Bun, and Node adapters. Keep old
handler revisions deployed while published agents or resumable sessions can
still reference them.

A dependency-injected handler example is included at
[`examples/customer-hosted-tool.ts`](./examples/customer-hosted-tool.ts).

`executionStore` is mandatory. Its `run` method must atomically join concurrent
calls and replay a completed result for the supplied tenant-scoped operation
key. Use a durable database or key-value store in production. The included
`createMemoryToolExecutionStore()` is only for local development and tests.
The `authorize` callback receives a frozen copy of the schema-validated input
before the store is consulted. A denied call cannot receive a prior result.
One-argument `authorize(context)` callbacks remain supported.

```ts
import {
  createMemoryToolExecutionStore,
  executeToolLocally,
} from "@codespring-app/use-agent";

await executeToolLocally(lookupCustomer, { customerId: "cus_123" });

const localHandler = createToolHandler({
  endpoint: "https://tools.example.test/agent-tools",
  issuer: "https://runtime.example.test",
  jwks: localTestJwks,
  tools: [lookupCustomer],
  executionStore: createMemoryToolExecutionStore(),
});
```

Write tools receive the same stable `context.operationId`. Use it as the
idempotency key for the underlying mutation in addition to the handler-level
execution store. Arbitrary uploaded code is not executed by the hosted runtime.

## Plug-and-play React UI

```tsx
import {
  AgentChat,
  AgentProvider,
  createAgentAppearance,
  createAgentClient,
} from "@codespring-app/use-agent/react";

const agentClient = createAgentClient({
  endpoint: "https://api.agents.codespring.app/browser",
  clientTokenEndpoint: "/api/agents/token",
});

const acmeAppearance = createAgentAppearance({
  theme: { accent: "#2856D8" },
  copy: { placeholder: "Ask us anything" },
});

export function App({ sessionId }: { sessionId: string }) {
  return (
    <AgentProvider client={agentClient} appearance={acmeAppearance}>
      <AgentChat sessionId={sessionId} />
    </AgentProvider>
  );
}
```

`/api/agents/token` returns `{ token, expiresAt }`. The SDK caches it in memory,
deduplicates concurrent refreshes, refreshes before expiry, and retries once
after a 401. It never persists the token. `createAgentAppearance` produces a
frozen, reusable preset so unrelated renders do not invalidate theme/copy
consumers; use `useMemo` when appearance must be dynamic.

The `/browser` endpoint is intentional: it accepts only short-lived client
tokens and is the only runtime surface with browser CORS. Server API keys stay
on the endpoint root and must never be shipped to a browser.

### Customer-owned attachments

Third-party attachments upload directly to storage owned by your application.
The browser receives a presigned target from your server and sends only an
opaque asset reference to CodeSpring; bucket URLs and storage credentials are
never part of a turn.

```tsx
import { createPresignedAttachmentAdapter } from "@codespring-app/use-agent";

const attachments = createPresignedAttachmentAdapter({
  maximumFiles: 4,
  maximumBytes: 10 * 1024 * 1024,
  maximumTotalBytes: 20 * 1024 * 1024,
  async prepareUpload(file, { signal }) {
    const response = await fetch("/api/agent-assets/prepare", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: file.name,
        mediaType: file.type,
        sizeBytes: file.size,
      }),
    });
    return response.json(); // { asset: ExternalAssetRef, upload: { url, headers } }
  },
});

<AgentChat sessionId={sessionId} attachmentAdapter={attachments} />;
```

The default composer shows the image immediately, uploads it in the background,
and keeps retry/removal local to that attachment. File picker, paste, and drag
and drop share the same state machine. Sending stays disabled until every
selected attachment is resolved or removed.

Your server exposes the resolver pinned on the published agent revision:

```ts
import { createAttachmentResolverHandler } from "@codespring-app/use-agent";

export const POST = createAttachmentResolverHandler({
  endpoint: "https://app.example.com/api/agent-assets/resolve",
  handlerRevision: "assets-2026-09-01",
  async resolve({ asset, tenantId, signal }) {
    return storageFor(tenantId).get(asset.assetId, { signal });
  },
});
```

The handler verifies CodeSpring's short-lived signature, exact request body,
tenant/environment, agent revision, endpoint audience, handler revision, and
asset metadata before returning bytes. Register the same endpoint and handler
revision as the agent's `assetResolver`. Keep pinned resolver revisions
available while durable sessions can still replay them.

The React session store loads durable history, then switches to a live
WebSocket using a 30-second, single-use ticket. It keeps one contiguous event
cursor, removes replay/live duplicates, repairs gaps over HTTP, and reconnects
with bounded jitter. `useAgentSession` exposes `connection` as `idle`,
`connecting`, `live`, `reconnecting`, or `closed` for custom status UI.

The default Paper experience renders assistant replies as document content on
an edge-to-edge canvas, user messages as quiet trailing wells, tool calls as
compact inspectable activity rows, and the live-edge composer without a shadow.
`paperLightTheme`, `paperDarkTheme`, theme/copy overrides, slots, and render
functions are available for customization.

The composer grows from one to eight lines and sends only on bare Enter; Shift,
Option, Command, or Control with Enter inserts a newline. During a turn, the
default thinking indicator rotates customizable verbs, shimmers the active
label, shows elapsed time, and animates the spring glyph without moving its
layout box. Reduced-motion preferences disable nonessential motion.

Message actions are opt-in. Copy can work locally; retry and feedback are
callback-driven so applications can call their authenticated, rate-limited
server endpoints. Token totals are reduced only from durable runtime usage
events.

```tsx
<AgentChat
  sessionId={sessionId}
  messageActions={{
    retry: "failed",
    feedback: "binary",
    copy: true,
    usage: "tokens",
  }}
  onRetryMessage={(message) => retryTurn(message.turnId)}
  onFeedback={(message, value) => submitFeedback({
    turnId: message.turnId,
    messageId: message.id,
    value,
  })}
/>
```

Setting an action option only changes presentation. It does not grant runtime
scopes or bypass server-side authorization, idempotency, quotas, or abuse
controls.

Assistant text is rendered as hardened, streaming-safe GFM through Streamdown.
Fenced code uses the exported `AgentCodeBlock`, with a readable immediate
fallback and lazy Shiki highlighting. The renderer requires no Tailwind source
configuration, shadcn variables, or global stylesheet.

```tsx
import {
  AgentCodeBlock,
  AgentMarkdown,
} from "@codespring-app/use-agent/react";

<AgentMarkdown streaming={isStreaming}>
  {generatedMarkdown}
</AgentMarkdown>

<AgentCodeBlock
  code={'const agent = createAgent({ id: "support" });'}
  language="typescript"
  filename="agent.ts"
  showLineNumbers
/>
```

The highlighted language set covers common web, systems, mobile, data, and
scripting languages—including TypeScript, Python, Go, Rust, Java, SQL, shell,
HTML/CSS, and JSON. Grammars load only when used. Unknown language identifiers
fall back to plain code instead of failing. Raw HTML and remote images are
disabled in model Markdown by default; advanced clients can pass semantic
component overrides to `AgentMarkdown`.

The React entrypoint also includes bounded generative-UI controls. Applications
provide typed data; the component never evaluates model-authored HTML, styles,
URLs, handlers, or code:

```tsx
import { AgentGenerativeUI } from "@codespring-app/use-agent/react";

<AgentGenerativeUI
  request={{
    requestId: "model-priority",
    kind: "choice",
    title: "What matters most?",
    options: [
      { id: "quality", label: "Best quality" },
      { id: "speed", label: "Faster responses" },
    ],
  }}
  onSubmit={(response) => saveResponse(response)}
/>
```

`AgentMarkdown`, `AgentCodeBlock`, and `AgentGenerativeUI` can render
standalone. Session hooks and connected chat components still require
`AgentProvider`.

### MCP Apps

MCP tools can return interactive Apps linked by `_meta.ui.resourceUri`. Enable
them explicitly with a dedicated, cross-origin sandbox proxy and server-backed
callbacks. App HTML never enters your React tree or main document.

```tsx
import {
  AgentChat,
  AgentProvider,
  createSessionMcpAppsHost,
} from "@codespring-app/use-agent/react";

const session = agentClient.sessions.get(sessionId);
const mcpApps = createSessionMcpAppsHost({
  session,
  sandboxUrl: "https://your-dedicated-sandbox.example.com/",
  openLink: async (_context, url) => confirm(`Open ${url}?`),
});

<AgentProvider client={agentClient} mcpApps={mcpApps}>
  <AgentChat sessionId={sessionId} />
</AgentProvider>;
```

The host uses the official MCP Apps bridge and renders the View through the
specification's double-iframe sandbox. Without `mcpApps`, compatible results
fall back to the normal structured tool-call UI. `McpApp` and
`getMcpAppDescriptor` are also exported from
`@codespring-app/use-agent/mcp-apps` for custom transcript implementations.

## CSS variables, Tailwind CSS, and StyleX

Every default component resolves theme tokens through inherited
`--codespring-agent-*` custom properties. Variables override the appearance
preset; unset variables use the selected Paper or custom appearance value as a
fallback.

```css
.acme-agent-theme {
  --codespring-agent-accent: #2856d8;
  --codespring-agent-container-radius: 18px;
  --codespring-agent-content-max-width: 52rem;
}
```

The public names are also exported as `agentThemeVariables`. Supported tokens
are `canvas`, `ink`, `inkSecondary`, `inkTertiary`, `well`, `hairline`,
`statusGood`, `statusBad`, `statusWarn`, `accent`, `fontFamily`, `monoFamily`,
`contentMaxWidth`, `containerRadius`, and `wellRadius`.

Tailwind CSS can set the variables on any ancestor:

```css
@theme {
  --color-acme-primary: #2856d8;
}
```

```tsx
<div className="[--codespring-agent-accent:var(--color-acme-primary)] [--codespring-agent-container-radius:18px]">
  <AgentProvider client={agentClient} appearance={acmeAppearance}>
    <AgentChat sessionId={sessionId} />
  </AgentProvider>
</div>
```

StyleX variables can be used as appearance values and themed from an ancestor:

```tsx
// agent-theme.stylex.ts
import * as stylex from "@stylexjs/stylex";

export const agentTokens = stylex.defineVars({ accent: "#3B6AC5" });
```

```tsx
import * as stylex from "@stylexjs/stylex";
import { agentTokens } from "./agent-theme.stylex";

const brandedTheme = stylex.createTheme(agentTokens, { accent: "#2856D8" });
const stylexAppearance = createAgentAppearance({
  theme: { accent: agentTokens.accent },
});

<div {...stylex.props(brandedTheme)}>
  <AgentProvider client={agentClient} appearance={stylexAppearance}>
    <AgentChat sessionId={sessionId} />
  </AgentProvider>
</div>;
```

## Headless React

Advanced clients can use `useAgentSession`, `useAgentMessages`,
`useAgentToolCalls`, `useAgentClient`, `useAgentTheme`, and `useAgentCopy` to
build a completely custom interface. The composable `AgentMessageList`,
`AgentMessage`, `AgentToolCall`, and `AgentComposer` primitives can also be
mixed with client-owned components.

The browser entrypoint never accepts an API key. A trusted application backend
must issue short-lived, origin-bound client tokens.

For a non-React browser UI, connect to the same durable stream directly:

```ts
const session = agentClient.sessions.get(sessionId);
const connection = await session.connect({
  after: lastAppliedCursor,
  onEvent(event) {
    // Persist or reduce the event, then advance lastAppliedCursor.
  },
  onReplayComplete(cursor) {
    console.log("Live at", cursor);
  },
});

connection.close();
```

The SDK performs the authenticated ticket exchange and automatically follows
multi-page WebSocket replay. `AgentEventBuffer` is available to headless
clients that want the same contiguous-cursor, deduplication, and gap-detection
rules as the React store.

## Local showcase

```sh
bun run showcase
```

Open `http://127.0.0.1:5173` for the Paper UI or append `?theme=dark` for
the dark palette. The showcase uses mocked durable events and makes no
external API calls.

### Discover provider models

Provider inventory is separate from the reusable model IDs used by agents. With
`provider_connections:read` permission, inspect a stored connection without
exposing its key or making inference calls:

```sh
use-agent models discover --connection CONNECTION_ID --query sonnet --json
use-agent models validate --connection CONNECTION_ID --model EXACT_PROVIDER_MODEL_ID --json
```

Follow `cursor` with `--cursor` to load later pages. `--refresh` requests a bounded
catalogue refresh. Validation reports provider listing, connection policy, and
runtime compatibility separately; `inferenceValidated` is always false.
Discovery can be stale or unavailable without making a saved agent unusable.

The typed server client exposes `client.providerModels.list(connectionId, options)`
and `client.providerModels.validate(connectionId, modelId)`. Neither method changes
key restrictions or creates a saved model. Existing model IDs/session APIs remain
unchanged. These methods require the model-discovery server release.
