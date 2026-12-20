export type * from "./management-types";
export interface ChatGPTPlanSelection { source: "chatgpt_plan"; model: string; grantId: string }
export interface ChatGPTPlanStatus {
  eligible: boolean;
  connectionMethod?: "browser" | "local";
  status: "unavailable" | "setup_required" | "disconnected" | "authorizing" | "connected" | "reconnect_required";
  grantId: string | null;
  account: { label: string; email?: string } | null;
  manageUsageUrl: "https://chatgpt.com/settings/usage";
}
export interface ChatGPTPlanModels { models: Array<{ id: string; label: string }> }
export interface ChatGPTPlanAuthorization { authorizationUrl: string; expiresAt: string }
export interface ChatGPTPlanMetrics {
  since: string; updatedAt: string | null;
  finishedRequests: number; completed: number; failed: number; cancelled: number; planLimited: number;
  durationMsTotal: number; firstTextMsTotal: number; requestsWithText: number;
  inputTokens: number; outputTokens: number;
}

export type ExecutionHarness = "native_v1" | "codex_wasm_v1";
export interface CreateSessionOptions extends RequestOptions {
  externalUserId?: string;
  /** Server only: bind the session to the same authenticated user as the browser token. */
  browserUserId?: string;
  executionHarness?: ExecutionHarness;
  inference?: ChatGPTPlanSelection;
}
export interface WorkspaceFile { path: string; version: number; sizeBytes: number }
export interface WorkspaceFileContent extends WorkspaceFile { content: string }
export interface SessionWorkspace { inference?: ChatGPTPlanSelection; executionHarness: ExecutionHarness; files: WorkspaceFile[]; file: WorkspaceFileContent | null }
export interface RuntimeCapabilities {
  chatGPTPlan?: { eligible: boolean };
  schemaVersion: 1;
  workspace: { enabled: boolean; canCreate: boolean; experimental: true; limits: { maxFileBytes: number; maxFiles: number; maxTotalBytes: number } };
}

export type TurnStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

export interface AgentEvent {
  schemaVersion: 1;
  id: number;
  sessionId: string;
  turnId?: string;
  attempt: number;
  type: string;
  createdAt: string;
  data: unknown;
}

export interface SessionSnapshot {
  executionHarness?: ExecutionHarness;
  inference?: ChatGPTPlanSelection;
  sessionId: string;
  agentRevisionId: string;
  createdAt: string;
  updatedAt: string;
  cursor: number;
  turns: Array<{
    id: string;
    status: TurnStatus;
    attempt: number;
    createdAt: string;
    updatedAt: string;
  }>;
}

export interface CreateSessionResponse {
  executionHarness?: ExecutionHarness;
  inference?: ChatGPTPlanSelection;
  sessionId: string;
  agentRevisionId: string;
  createdAt: string;
}

export interface SubmitTurnResponse {
  sessionId: string;
  turnId: string;
  status: TurnStatus;
  cursor: number;
  duplicate: boolean;
}

export interface ListEventsResponse {
  events: AgentEvent[];
  cursor: number;
  hasMore: boolean;
}

export interface CreateWebSocketTicketResponse {
  ticket: string;
  expiresAt: string;
}

export type WebSocketServerMessage =
  | { type: "event"; event: AgentEvent }
  | { type: "replay.completed"; cursor: number; hasMore: boolean }
  | { type: "error"; code: string; message: string };

export interface AgentWebSocketEventMap {
  open: Event;
  message: MessageEvent;
  error: Event;
  close: CloseEvent;
}

export interface AgentWebSocket {
  readonly readyState: number;
  addEventListener<K extends keyof AgentWebSocketEventMap>(
    type: K,
    listener: (event: AgentWebSocketEventMap[K]) => void,
  ): void;
  send(data: string | ArrayBuffer | ArrayBufferView | Blob): void;
  close(code?: number, reason?: string): void;
}

export type AgentWebSocketFactory = (url: string) => AgentWebSocket;

export interface AgentConnectionOptions {
  after?: number;
  signal?: AbortSignal;
  onEvent: (event: AgentEvent) => void;
  onReplayComplete?: (cursor: number) => void;
  onError?: (error: Error) => void;
  onClose?: (event: CloseEvent) => void;
}

export interface AgentConnection {
  readonly cursor: number;
  close(code?: number, reason?: string): void;
}

export type VoiceCallTransport = "browser_pcm" | "sdk_bridge";
export type VoiceCallState =
  | "created"
  | "connecting"
  | "listening"
  | "transcribing"
  | "thinking"
  | "speaking"
  | "ended"
  | "failed";

export interface VoiceMediaConfiguration {
  encoding: "pcm_s16le" | "mulaw";
  sampleRateHz: 8_000 | 16_000 | 24_000;
  channels: 1;
  frameDurationMs: 10 | 20 | 40;
}

export interface VoiceEndpointingOptions {
  silenceDurationMs?: number;
  minimumSpeechMs?: number;
  maximumUtteranceMs?: number;
  speechThreshold?: number;
}

export type VoiceCallServerMessage =
  | { type: "ready"; callId: string; sessionId: string; media: VoiceMediaConfiguration }
  | { type: "state"; state: VoiceCallState; sequence: number }
  | { type: "transcript"; utteranceId: string; text: string; final: boolean }
  | { type: "turn"; turnId: string; status: TurnStatus }
  | {
      type: "speech.start";
      speechGenerationId: string;
      clauseIndex: number;
      contentType: string;
    }
  | {
      type: "speech.end";
      speechGenerationId: string;
      clauseIndex: number;
      interrupted: boolean;
    }
  | { type: "error"; code: string; message: string; retryable: boolean };

export interface VoiceCallConnectionOptions {
  transport?: VoiceCallTransport;
  clientCallId?: string;
  endpointing?: VoiceEndpointingOptions;
  /** Request a carrier-friendly speech payload. `pcm` is raw signed 24 kHz PCM16. */
  speechOutputFormat?: "mp3" | "wav" | "pcm";
  signal?: AbortSignal;
  onReady?: (media: VoiceMediaConfiguration) => void;
  onState?: (state: VoiceCallState, sequence: number) => void;
  onTranscript?: (input: { utteranceId: string; text: string; final: boolean }) => void;
  onTurn?: (input: { turnId: string; status: TurnStatus }) => void;
  onSpeechStart?: (input: {
    speechGenerationId: string;
    clauseIndex: number;
    contentType: string;
  }) => void;
  onAudio?: (audio: ArrayBuffer) => void;
  onSpeechEnd?: (input: {
    speechGenerationId: string;
    clauseIndex: number;
    interrupted: boolean;
  }) => void;
  onError?: (error: Error) => void;
  onClose?: (event: CloseEvent) => void;
}

export interface VoiceCallConnection {
  readonly callId: string;
  readonly sessionId: string;
  readonly media: VoiceMediaConfiguration;
  readonly state: VoiceCallState;
  sendAudio(frame: ArrayBuffer | ArrayBufferView): void;
  sendText(content: string, clientTurnId?: string): void;
  endpoint(utteranceId?: string): void;
  interrupt(): void;
  end(reason?: string): void;
  close(code?: number, reason?: string): void;
}

/** Tenant-scoped model profile configured in the CodeSpring control plane. */
export type ModelProfileId = string;

export interface AgentToolReference {
  name: string;
  description?: string;
}

export interface AgentMcpServerReference {
  id: string;
  allowedTools?: string[];
}

export interface AgentSkillReference {
  id: string;
  version?: string;
}

export interface AgentDefinition {
  readonly id: string;
  readonly revision: string;
  readonly revisionId: string;
  readonly instructions?: string;
  readonly model?: ModelProfileId;
  readonly tools: readonly AgentToolReference[];
  readonly mcpServers: readonly AgentMcpServerReference[];
  readonly skills: readonly AgentSkillReference[];
  readonly metadata: Readonly<Record<string, string>>;
}

export interface CreateAgentOptions {
  id: string;
  revision: string;
  instructions?: string;
  model?: ModelProfileId;
  tools?: AgentToolReference[];
  mcpServers?: AgentMcpServerReference[];
  skills?: AgentSkillReference[];
  metadata?: Record<string, string>;
}

export interface RequestOptions {
  signal?: AbortSignal;
  /** Reuse for retries of the same management mutation. */
  operationId?: string;
}

export interface SubmitOptions extends RequestOptions {
  idempotencyKey?: string;
  attachments?: ExternalAssetRef[];
}

export interface ExternalAssetRef {
  kind: "external";
  assetId: string;
  mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  sizeBytes: number;
  sha256?: string;
}

export interface AgentAssetResolver {
  type: "customer_hosted";
  endpoint: string;
  handlerRevision: string;
}

export interface PageOptions extends RequestOptions {
  limit?: number;
  cursor?: string;
}

export interface Page<T> {
  items: T[];
  cursor: string | null;
  hasMore: boolean;
}

export type ManagedAgentStatus = "active" | "archived";
export type ManagedToolStatus = "active" | "disabled";

export interface ManagedAgentSummary {
  agentId: string;
  displayName: string;
  description: string;
  modelProfileId: string;
  assetResolver: AgentAssetResolver | null;
  status: ManagedAgentStatus;
  currentRevisionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ManagedAgentRevision {
  revisionId: string;
  revisionNumber: number;
  agentId: string;
  displayName: string;
  description: string;
  instructions: string;
  modelProfileId: string;
  modelProfileRevisionId: string;
  maxModelSteps: number;
  maxToolCalls: number;
  tools: Array<{ toolId: string; revisionId: string; modelName: string; approvalRequired?: true }>;
  mcpTools: Array<{
    serverId: string;
    snapshotId: string;
    sourceName: string;
    modelName: string;
    approvalRequired?: true;
  }>;
  skills: Array<{ skillId: string; revisionId: string }>;
  knowledgeBases?: Array<{ knowledgeBaseId: string; revisionId: string }>;
  assetResolver: AgentAssetResolver | null;
  createdAt: string;
}

export interface ManagedAgent extends ManagedAgentSummary {
  instructions: string;
  toolIds: string[];
  mcpServers?: Array<{ serverId: string; snapshotId: string; enabledToolNames: string[] }>;
  /** @deprecated Older servers only. */
  mcpToolIds?: string[];
  skillIds: string[];
  /** Model-facing tool names that wait for a person's approval before they run. */
  approvalRequiredTools?: string[];
  currentRevision: ManagedAgentRevision | null;
  hasUnpublishedChanges: boolean;
  knowledgeBaseIds?: string[];
  maxModelSteps?: number;
  maxToolCalls?: number;
}

export interface AgentDraftInput {
  operationId?: string;
  displayName: string;
  description?: string;
  instructions: string;
  modelProfileId: string;
  toolIds?: string[];
  /** @deprecated Use mcpServers. Only an empty legacy list is accepted. */
  mcpToolIds?: string[];
  mcpServers?: Array<{ serverId: string; snapshotId: string; enabledToolNames: string[] }>;
  maxModelSteps?: number;
  maxToolCalls?: number;
  voiceProfileId?: string | null;
  knowledgeBaseIds?: string[];
  skillIds?: string[];
  /**
   * Model-facing names of attached tools that must wait for a person's approval.
   * Omit on update to keep the current marks; pass [] to remove them all.
   */
  approvalRequiredTools?: string[];
  assetResolver?: AgentAssetResolver | null;
}

export interface CreateManagedAgentInput extends AgentDraftInput {
  agentId: string;
}

export type ManagedToolTransport =
  | { type: "https_get"; endpoint: string }
  | { type: "customer_hosted"; endpoint: string; handlerRevision: string };

export interface ManagedToolRevision {
  revisionId: string;
  revisionNumber: number;
  toolId: string;
  modelName: string;
  description: string;
  inputSchema: Record<string, unknown>;
  transport: ManagedToolTransport;
  timeoutMs: number;
  maxResponseBytes: number;
  risk: "read" | "write";
  effectClass: "read" | "idempotent_write";
  createdAt: string;
}

export interface ManagedTool {
  toolId: string;
  displayName: string;
  status: ManagedToolStatus;
  currentRevisionId: string;
  currentRevision: ManagedToolRevision;
  createdAt: string;
  updatedAt: string;
}

export interface ToolRevisionInput {
  operationId?: string;
  modelName: string;
  description: string;
  inputSchema: Record<string, unknown>;
  transport: ManagedToolTransport;
  risk?: "read" | "write";
  timeoutMs?: number;
  maxResponseBytes?: number;
}

export interface CreateManagedToolInput {
  operationId?: string;
  toolId: string;
  displayName: string;
  initialRevision: Omit<ToolRevisionInput, "operationId">;
}

export type ManagedMcpServerStatus =
  | "authorization_required"
  | "authorizing"
  | "active"
  | "scope_required"
  | "disabled"
  | "error";
export type ManagedMcpAuthMode = "none" | "oauth" | "bearer" | "header";
export type ManagedMcpAuthConnectionStatus =
  | "discovering"
  | "authorization_required"
  | "authorizing"
  | "pending_validation"
  | "active"
  | "scope_required"
  | "invalid"
  | "revoked"
  | "error";
export interface ManagedMcpAuthConnection {
  connectionId: string;
  label: string;
  mode: Exclude<ManagedMcpAuthMode, "none">;
  headerName: string | null;
  status: ManagedMcpAuthConnectionStatus;
  displayHint: string | null;
  createdAt: string;
  updatedAt: string;
  lastValidatedAt: string | null;
  lastUsedAt: string | null;
  issuer: string | null;
  grantedScopes: string[];
  accessTokenExpiresAt: string | null;
}
export interface CreateManagedMcpAuthConnectionInput {
  operationId?: string;
  label: string;
  mode: Exclude<ManagedMcpAuthMode, "none">;
  headerName?: string | null;
  secret: string;
}
export interface RotateManagedMcpAuthConnectionInput {
  operationId?: string;
  secret: string;
}
export interface ManagedMcpTool {
  toolId: string;
  sourceName: string;
  modelName: string;
  description: string;
  inputSchema: Record<string, unknown>;
  app: {
    resourceUri: `ui://${string}`;
    visibility: Array<"model" | "app">;
  } | null;
}
export interface ManagedMcpSnapshot {
  snapshotId: string;
  snapshotNumber: number;
  protocolVersion: string;
  serverName: string;
  serverVersion: string;
  toolsDigest: string;
  tools: ManagedMcpTool[];
  createdAt: string;
}
export interface ManagedMcpServer {
  serverId: string;
  displayName: string;
  endpoint: string;
  authMode: ManagedMcpAuthMode;
  authConnection: ManagedMcpAuthConnection | null;
  status: ManagedMcpServerStatus;
  currentSnapshotId: string | null;
  currentSnapshot: ManagedMcpSnapshot | null;
  lastErrorCode: string | null;
  lastDiscoveredAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface CreateManagedMcpServerInput {
  operationId?: string;
  serverId: string;
  displayName: string;
  endpoint: string;
  authMode?: ManagedMcpAuthMode;
  authConnectionId?: string | null;
}
export interface CreateAuthenticatedManagedMcpServerInput
  extends Omit<CreateManagedMcpServerInput, "authMode" | "authConnectionId"> {
  authentication: {
    label?: string;
    mode: "bearer" | "header";
    headerName?: string | null;
    secret: string;
  };
}

export interface BeginManagedMcpOAuthInput {
  operationId?: string;
  scopes?: string[];
}
export interface BeginManagedMcpOAuthResult {
  serverId: string;
  connection: ManagedMcpAuthConnection;
  transactionId: string;
  authorizationUrl: string;
  state: string;
  expiresAt: string;
}
export interface CompleteManagedMcpOAuthInput {
  transactionId: string;
  code: string;
  state: string;
  issuer?: string;
}
export interface CompleteManagedMcpOAuthResult {
  serverId: string;
  connection: ManagedMcpAuthConnection;
  server: ManagedMcpServer;
}
export interface ManagedMcpAppResource {
  serverId: string;
  snapshotId: string;
  resourceUri: `ui://${string}`;
  resourceDigest: string;
  mediaType: "text/html;profile=mcp-app";
  html: string;
  csp: Record<string, unknown> | null;
  permissions: Record<string, unknown> | null;
}
export interface ReadManagedMcpAppResourceInput {
  serverId: string;
  snapshotId: string;
  resourceUri: `ui://${string}`;
}
export interface CallManagedMcpAppToolInput {
  serverId: string;
  snapshotId: string;
  resourceUri: `ui://${string}`;
  toolName: string;
  arguments?: Record<string, unknown>;
  operationId?: string;
}

export type ManagedSkillStatus = "active" | "disabled";
export type ManagedSkillFileKind = "instructions" | "reference" | "asset" | "script" | "other";
export interface ManagedSkillPackageFileInput { path: string; contentBase64: string; mediaType?: string }
export interface ManagedSkillPackageInput { files: ManagedSkillPackageFileInput[] }
export interface ManagedSkillFile {
  path: string;
  kind: ManagedSkillFileKind;
  mediaType: string;
  digest: string;
  bytes: number;
  text: boolean;
}
export interface ManagedSkillRevision {
  revisionId: string;
  revisionNumber: number;
  skillId: string;
  format: "agentskills.io/v1";
  packageDigest: string;
  packageBytes: number;
  fileCount: number;
  instructionsDigest: string;
  instructionsBytes: number;
  contextBudgetChars: number;
  name: string;
  description: string;
  license: string | null;
  compatibility: string | null;
  metadata: Record<string, string>;
  allowedTools: string | null;
  source: "tenant_upload" | "codespring_catalogue";
  sourceId: string | null;
  sourceVersion: string | null;
  publisher: string | null;
  diagnostics: string[];
  createdAt: string;
}
export interface ManagedSkillSummary {
  skillId: string;
  displayName: string;
  description: string;
  status: ManagedSkillStatus;
  currentRevisionId: string;
  currentRevision: ManagedSkillRevision;
  createdAt: string;
  updatedAt: string;
}
export interface ManagedSkill extends ManagedSkillSummary {
  skillMd: string;
  files: ManagedSkillFile[];
}
export interface CreateManagedSkillInput {
  operationId?: string;
  package: ManagedSkillPackageInput;
  contextBudgetChars?: number;
}
export interface SkillRevisionInput {
  operationId?: string;
  expectedRevisionId?: string;
  package: ManagedSkillPackageInput;
  contextBudgetChars?: number;
}
export interface ManagedSkillPackagePreview extends Omit<ManagedSkillRevision, "revisionId" | "revisionNumber" | "skillId" | "fileCount" | "instructionsDigest" | "instructionsBytes" | "contextBudgetChars" | "source" | "sourceId" | "sourceVersion" | "publisher" | "createdAt"> {
  displayName: string;
  files: ManagedSkillFile[];
}
export interface ManagedSkillFileContent { file: ManagedSkillFile; text: string | null; contentBase64: string | null }
export interface ManagedSkillCatalogueSummary {
  catalogueId: string;
  version: string;
  publisher: string;
  category: string;
  summary: string;
  packageDigest: string;
  name: string;
  description: string;
  license: string | null;
  compatibility: string | null;
  metadata: Record<string, string>;
  allowedTools: string | null;
}
export interface ManagedSkillCatalogueEntry extends ManagedSkillCatalogueSummary { files: ManagedSkillFile[] }
export interface InstallManagedSkillCatalogueInput { operationId?: string; version?: string; contextBudgetChars?: number }
export interface SkillCataloguePageOptions extends PageOptions {
  query?: string;
  category?: string;
}
export interface SkillCatalogueCategory { name: string; count: number }
export interface SkillCataloguePage extends Page<ManagedSkillCatalogueSummary> {
  total: number;
  categories: SkillCatalogueCategory[];
}

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface AgentClientOptions {
  endpoint: string;
  apiKey: string;
  fetch?: FetchLike;
  /** Injectable for server runtimes that do not provide a global WebSocket. */
  webSocket?: AgentWebSocketFactory;
}

export interface BrowserAgentClientOptions {
  endpoint: string;
  getClientToken: () => Promise<ClientTokenResult>;
  /** Fallback lifetime for opaque legacy tokens without an expiry. Defaults to 60 seconds. */
  clientTokenTtlMs?: number;
  /** Refresh before expiry. Defaults to 30 seconds and is bounded for short tokens. */
  refreshSkewMs?: number;
  fetch?: FetchLike;
  /** Injectable for tests or non-DOM browser runtimes. Defaults to the global WebSocket constructor. */
  webSocket?: AgentWebSocketFactory;
}

export type ClientTokenResult =
  | string
  | {
      token: string;
      /** ISO timestamp or Unix time in seconds/milliseconds. */
      expiresAt?: string | number;
    };

/** Provider inventory is distinct from reusable workspace model IDs. */
export interface ProviderModel {
  id: string;
  displayName: string;
  provider: "openai" | "anthropic" | "openrouter";
  compatibility: "supported" | "unknown";
  capabilities: string[];
  contextTokens: number | null;
  maxOutputTokens: number | null;
  disabledReason: string | null;
}
export interface ProviderModelPage extends Page<ProviderModel> {
  snapshotId: string;
  fetchedAt: string;
  stale: boolean;
  warning: string | null;
}
export interface ProviderModelOptions extends PageOptions {
  query?: string;
  refresh?: boolean;
}
/** Metadata check only; no inference call or charge is made. */
export interface ProviderModelValidation {
  modelId: string;
  provider: ProviderModel["provider"];
  listed: boolean;
  inferenceValidated: false;
  compatibility: ProviderModel["compatibility"];
  allowed: boolean;
  contextTokens: number | null;
  maxOutputTokens: number | null;
  capabilities: string[];
  fetchedAt: string;
  stale: boolean;
}

/** A tool call that is waiting for, or received, a person's decision. */
export type ToolApprovalStatus = "pending" | "approved" | "rejected" | "expired";
export type ToolApprovalDecider = "session_principal" | "workspace_admin" | "api_key" | "browser_user" | "channel_member";
export interface ToolApproval {
  approvalId: string;
  sessionId: string;
  turnId: string;
  operationId: string;
  toolName: string;
  toolRevision: string;
  /** The exact arguments that run if approved. */
  arguments: Record<string, unknown>;
  /** Echo this back when deciding; it binds the decision to these exact arguments. */
  digest: string;
  status: ToolApprovalStatus;
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
  decidedBy: ToolApprovalDecider | null;
  resolutionTurnId: string | null;
}
export interface DecideToolApprovalInput {
  decision: "approve" | "reject";
  digest: string;
  /** Retrying with the same ID is safe. Defaults to one derived from the approval and decision. */
  operationId?: string;
}
export interface DecideToolApprovalResponse {
  approval: ToolApproval;
  /** The new turn that runs the approved call (or tells the agent it was rejected). */
  turnId: string | null;
  duplicate: boolean;
}
/** `tool.approval_requested` event data. */
export interface ToolApprovalRequestedEventData {
  operationId: string;
  callId: string;
  toolName: string;
  toolRevision: string;
  approvalId: string;
  modelStep: number;
  arguments: Record<string, unknown>;
  digest: string;
  expiresAt: string;
}
/** `tool.approval_resolved` event data. */
export interface ToolApprovalResolvedEventData {
  approvalId: string;
  operationId: string;
  toolName: string;
  decision: "approved" | "rejected" | "expired";
  decidedBy: ToolApprovalDecider | null;
  resolutionTurnId: string | null;
}
