# Changelog

## 0.23.5

- `AgentChat`: two sends in one tick (double click, or Enter plus click) no longer create two turns. The in-flight guard is a ref, so it holds before React re-renders.
- The session store shows a turn at once when its events arrive before the submit response, instead of one frame later.
- Verified end to end against production with the published browser client and the store: multi-turn over one socket, a second tab, cancel, socket drop and catch-up, refresh mid-turn, a 170 s idle, client-token refresh, and `AgentChat` driven in a DOM.

## 0.23.4

- Fix 0.23.3's session store never staying live: moving from syncing to connecting aborted its own socket request, and moving to live closed the socket it had just opened. Replies only appeared after a reconnect. Store tests now use a fake that honours abort and close.

## 0.23.3

- The session store's connection lifecycle is one explicit state. Sending or cancelling no longer closes the socket and re-reads the session; the new turn shows as queued at once. Live events publish at most once per frame.
- `AgentChat` blocks a second send while the first is in flight. Files added and text typed while sending are kept.
- Transcript items keep their place: `eventId` on messages and tool calls is now the first event that produced them, not the latest update.
- A turn that ends without `message.completed` no longer leaves its message streaming, which hid the thinking indicator for later turns.
- MCP apps no longer reload on every parent render.
- `useAgentWorkspace` fetches the list and the selected file in one request (new `workspace.get`), refreshes only after workspace tools or turn ends, and recovers when the selected file is deleted.
- Tool handlers: a failure caused by an aborted delivery is retryable, so a redelivery runs the tool again instead of replaying the failure for 10 minutes.
- Browser client: a 401 for a token another request already replaced does not mint another; tokens are reused under a skewed clock; voice audio is received as `ArrayBuffer` so it stays in order with control messages; socket replay pages from the replay cursor; the abort listener is removed when a socket closes.
- `useAgentAttachments().clear(ids)` forgets only the given attachments.

## 0.23.2

- Fix a finished turn showing as still running. After a message is sent the session store refreshes; a turn that completed during that refresh stayed "running" because replayed events were not applied to the fetched turns.

## 0.23.1

- Load sessions whose event ids have gaps. Durable replay now accepts them instead of reconnecting forever, which left a finished turn showing as still running.

## 0.23.0

- Add offline command search and input schemas for coding assistants.
- Manage agent drafts and versions, tools, hosted skills, saved models and file knowledge through the CLI.
- Expose model profiles, provider metadata, knowledge management and verified workspace context in the server SDK.
- Require explicit mutation files and stable operation IDs for CLI writes, with offline previews.
- Add live metadata diagnostics and bounded tests of exact agent versions, including timing and completion receipts.
- Ship setup, shared knowledge, personal memory, release and diagnostics skills with a complete setup guide.

The new context, provider listing and model management commands require the corresponding runtime update. Personal memory still requires application-owned storage and identity integration.

## 0.22.1

- Retry CLI refresh throttling with bounded backoff and preserve the saved login.
- Match workspace and environment slugs without case sensitivity.
- Align agent draft MCP selections and execution limits with the runtime contract.

## 0.22.0

- Complete internal dynamic registration through a temporary loopback callback.
- Expose `authorizeLocal`, callback client IDs and the Node connection helper.
- Add private plan metrics through the API, SDK and CLI.
- Document local consent versus server-side session execution in packaged skills.

## 0.21.0

- Add personal ChatGPT plan status, authorization, model discovery and disconnect APIs for the internal pilot.
- Pin the selected plan model and grant when creating a workspace session.
- Add CLI connection commands and explicit session flags, with matching capability and skill guidance.
- Show the ChatGPT billing source in the React workspace.

Hosted OAuth registration and account eligibility are required; plan errors never switch to API pricing.

## 0.20.2

- Correct the packaged skill catalog version and check it against the package version during release tests.

## 0.20.1

- Keep device login polling alive when the authorization service returns HTTP 429. Respect Retry-After, slow down subsequent polls, and stop at the device-code expiry.

## 0.20.0

- Add experimental workspace session creation, explicit browser ownership, runtime capability discovery, and file list/read APIs.
- Add `AgentWorkspace`, `AgentWorkspaceLayout`, `AgentWorkspaceFiles`, and `useAgentWorkspace` with responsive previews, scoped styles, and safe file rendering.
- Add guarded CLI session creation, submission, cancellation, event replay, and workspace reads.
- Add version-matched workspace guidance and correct the React skill to use `AgentChat`.
- Requires a runtime with the workspace API; execution remains opt-in and operator-gated.


## 0.19.1 - 2026-11-20

- Document hosted and assisted self-hosted options in the SDK and CLI skills.
- Direct self-hosting setup requests to support@codespring.app without promising
  automated provisioning or migration.
- Align the bundled skill catalog version with the package release.

## 0.19.0 - 2026-10-28

- Add server-only credit policies, member/shared wallets, funding lots, partial or
  zero capture, access suspension, available-credit revocation and usage refunds.
- Add runtime token measurements and pinned partner rating versions, ordered replay,
  authoritative balances and separate platform charge summaries.
- Partners own plans, payments and token credit prices; no payment/plan API is added.
- Add `partner:billing:read` and `partner:credits:write` scopes. Full provider receipt reconciliation and invoice APIs remain separate.

## 0.18.0 — 2026-10-03

- Add a server-only partner admin client for hosted workspaces, member provisioning,
  per-workspace limits, delegated Builder access, agent cloning, and private templates.
- Add batch member provisioning, opt-in first-use end-user creation, and account and
  workspace provisioning controls with version checks.
- Add account-level subject suspension, resume, and erasure APIs. The erasure helper
  pages through retired subject namespaces and acknowledges partner-owned memory
  and integration cleanup only after the supplied callbacks succeed.
- Add partner-owned memory and signed tool identity helpers for subject-scoped
  integrations. Hosted production token issuance remains gated by the runtime.

## 0.17.0 — 2026-09-25

- Pass schema-validated tool input to customer-hosted `authorize(context, input)`
  before every execution or stored-result replay, so applications can recheck
  record-level access after permissions change.
- Keep one-argument authorization callbacks compatible. Invalid arguments are
  rejected before authorization or the execution store, and policy code
  receives a frozen copy that cannot change what the tool executes.
- Clarify signed-handler authorization tests and local tool execution in the
  bundled customer-tools guidance.

## 0.16.0 — 2026-09-25

- Verify generic signed runtime session and opaque subject claims on
  customer-hosted tool calls, and expose them to authorization hooks and tool
  handlers without requiring a legacy external user ID.
- Let local tool tests supply the same session and subject context. Existing
  signed tool requests and external user IDs remain compatible.

## 0.15.0 — 2026-09-23

- Let authenticated sessions carry an external user ID. Browser-created sessions
  must match the subject in their client token; the runtime signs the session and
  user IDs into customer-hosted tool requests.
- Verify both signed IDs and expose them to hosted tool handlers. An optional
  authorization hook rechecks access before each execution or receipt replay.
  Legacy sessions remain supported without identity-bound tool access.

## 0.14.0 — 2026-09-23

- Add providerModels.list/validate and CLI models discover/validate for stored provider connections. These are metadata-only operations; runtime model IDs and session APIs are unchanged.

## 0.13.0 — 2026-09-17

- Add durable realtime voice calls with automatic endpointing, interruption,
  typed turns on the live call, and streamed speech events.
- Add a provider-neutral telephony bridge and a first-party Twilio bidirectional
  Media Streams adapter with PCM16/μ-law conversion, DTMF normalization,
  playback marks, and playback clearing.
- Export dedicated `telephony` and `telephony/twilio` server entrypoints.

## 0.12.0 — 2026-09-05

- Add an opt-in MCP Apps host built on the official AppBridge, with a required
  cross-origin sandbox, bounded resource metadata, lifecycle cleanup, and
  structured-result fallback.
- Add a session-bound MCP Apps host that reads UI resources and invokes
  app-visible tools only through the immutable server snapshot pinned to the
  running agent version.
- Bind sandbox navigation to the embedding origin and transmit CSP and browser
  permission declarations before the isolated proxy loads.
- Let `AgentChat` render compatible MCP tool results through the configured Apps
  host while preserving custom tool renderers and the default tool UI.
- Add OAuth 2.1 connection lifecycle APIs for remote MCP servers, including
  discovery, PKCE authorization completion, refresh, and disconnect metadata.
- Add server-filtered curated-skill catalogue queries, totals, and category
  facets to the headless client.

## 0.11.1 — 2026-09-04

- Correct the package-validation preview type so it matches the runtime payload;
  callers can use `files.length` for the validated file count.

## 0.11.0 — 2026-09-04

- Adopt Agent Skills packages with required `SKILL.md` and optional references,
  assets, scripts, and arbitrary bounded resources.
- Add package validation, file inspection, immutable revision metadata, and the
  CodeSpring curated skill catalogue APIs.
- Add `@codespring-app/use-agent/node` for symlink-safe directory packaging.
- Clarify that hosted agents progressively load relevant skills and never execute
  uploaded scripts.

## 0.10.0 — 2026-09-02

- Add tenant-scoped MCP bearer and bounded custom-header credential lifecycle APIs.
- Add `mcpServers.createAuthenticated()` with automatic credential rollback when
  server discovery fails.
- Expose only credential metadata; secret values remain write-only.

## 0.9.0 — 2026-09-02

- Add namespaced MCP server discovery, refresh, status, and pagination APIs.
- Add versioned Markdown skill creation, publication, status, and pagination APIs.
- Allow managed agent drafts to select MCP tools and skills; published versions
  expose the exact pinned snapshot and skill revisions.

## 0.8.3 — 2026-09-02

- Add an adapter-level aggregate attachment byte limit and enforce it before
  upload/retry so multi-image turns stay within the runtime memory boundary.

## 0.8.2 — 2026-09-02

- Bind customer-owned attachment authorization to the exact opaque asset ID in
  addition to the request digest, tenant, environment, agent revision, and
  handler revision.

## 0.8.1 — 2026-09-02

- Allow the presentational `AgentThinkingIndicator` to render outside
  `AgentProvider`, while still inheriting provider theme and copy when present.

## 0.8.0 — 2026-09-01

- Add customer-owned, presigned attachment uploads with optimistic previews,
  paste/drop/picker input, retry, removal, and opaque asset references.
- Add a signed customer-hosted asset resolver handler; runtime requests are
  pinned to an immutable agent revision and never accept storage URLs in turns.
- Add an eight-line auto-growing composer without native resize chrome.
- Add customizable Ferb-style thinking verbs, shimmer, elapsed time, and a
  reduced-motion-safe four-point sparkle animation.

## 0.7.0 — 2026-08-31

- Add opt-in message copy, retry, binary feedback, and token-usage presentation
  with callback-driven privileged actions.
- Associate durable `usage.recorded` events with terminal assistant messages.

## 0.6.1 — 2026-08-31

- Preserve the required browser receiver when the SDK uses the global `fetch`
  implementation for client-token and runtime requests.

## 0.6.0 — 2026-08-31

- Replace the hand-written assistant Markdown parser with Streamdown for
  hardened, streaming-safe GFM.
- Export reusable `AgentMarkdown` and `AgentCodeBlock` primitives.
- Add lazy, fine-grained Shiki highlighting with immediate plain-code fallback,
  bounded caching, Paper themes, and reliable copy controls.
- Add public-neutral `AgentGenerativeUI` choice, multi-select, form, and review
  primitives with controlled pending/submitting/resolved state.
- Allow presentation-only components to render standalone while keeping client
  and durable-session hooks gated by `AgentProvider`.

## 0.5.0 — 2026-08-31

- Add RFC 8628 device authorization for interactive CLI login with explicit
  browser approval.
- Store refresh credentials only in macOS Keychain or Linux Secret Service and
  exchange them for short-lived, workspace- and environment-bound runtime tokens.
- Keep environment API keys as the non-interactive CI authentication method.

## 0.4.0 — 2026-08-30

- Add scoped, cursor-paginated agent and customer-tool management APIs to the
  server client.
- Ship the Node-only `@codespring-app/use-agent/cli` entrypoint and `use-agent`
  executable without affecting the root or React bundles.
- Add offline, digest-verified coding-agent skills and guarded installation for
  Codex, Claude, Cursor, Ferb, or an explicit destination.
- Add environment-only API-key authentication for headless inspection; secrets
  are not accepted as CLI arguments or persisted by the package.

## 0.3.0 — 2026-08-30

- Add versioned customer-hosted tools with `defineTool` and local execution.
- Add a Web-standard signed tool handler with exact body, audience, tenant,
  agent revision, tool revision, and handler revision verification.
- Require an execution store for replay and concurrent duplicate coordination;
  include an explicitly local in-memory implementation.
- Ensure `createAgent` retains only portable tool references and never embeds
  customer execution callbacks in an agent definition.

## 0.2.0 — 2026-08-30

- Add origin-bound, single-use browser WebSocket ticket exchange.
- Add durable multi-page replay and the public `AgentSession.connect` API.
- Add contiguous cursor tracking, replay/live deduplication, gap recovery, and
  reconnect state to the React session store.
- Align message and tool reducers with the canonical runtime event protocol.
- Add the reusable `AgentEventBuffer` and a production live-replay smoke.

## 0.1.0 — 2026-08-30

- Publish the initial public server and React SDK preview.
