/** Public management contracts. All resources are scoped by the authenticated workspace and environment. */
export interface RuntimeContext {
  schemaVersion: 1;
  tenantId: string;
  environmentId: string;
  workspaceName: string;
  environmentName: string;
  environmentKind: string | null;
  authMethod: string;
  scopes: string[];
  dashboardUrl: string | null;
  management: { version: 1; modelProfiles: boolean; providerConnectionsRead: boolean; knowledgeFiles: boolean };
}
export interface ProviderConnection {
  connectionId: string;
  provider: "openai" | "anthropic" | "openrouter";
  authMode: "tenant_byok";
  label: string;
  displayHint: string | null;
  lastValidatedAt: string | null;
  lastUsedAt: string | null;
  status: "pending_validation" | "active" | "invalid" | "revoked";
  allowedModels: string[];
  modelAccess?: { mode: "all_supported" } | { mode: "restricted"; modelIds: string[] };
  routingMode?: "direct" | "codespring";
  createdAt: string;
  updatedAt: string;
}
export type ModelProfileStatus = "draft" | "active" | "disabled";
export interface ModelProfileRevisionInput {
  operationId?: string;
  providerConnectionId: string;
  providerModel: string;
  contextWindowTokens?: number;
  defaultMaxOutputTokens: number;
}
export interface ModelProfileRevision extends Omit<ModelProfileRevisionInput, "operationId"> {
  revisionId: string;
  provider: "openai" | "anthropic" | "openrouter";
  providerConnectionLabel: string;
  contextWindowTokens: number;
  createdAt: string;
}
export interface ModelProfile {
  profileId: string;
  displayName: string;
  status: ModelProfileStatus;
  currentRevisionId: string | null;
  currentRevision: ModelProfileRevision | null;
  createdAt: string;
  updatedAt: string;
}
export interface CreateModelProfileInput {
  operationId?: string;
  profileId: string;
  displayName: string;
  initialRevision?: Omit<ModelProfileRevisionInput, "operationId">;
}
export type KnowledgeBaseStatus = "active" | "disabled";
export interface KnowledgeRevision {
  revisionId: string; revisionNumber: number; sourceCount: number; segmentCount: number;
  manifestDigest: string; providerSnapshotId: string | null; providerCorpusDigest: string | null;
  providerIndexProfileRevision: string | null; createdAt: string;
}
export interface KnowledgeSource {
  sourceId: string; displayName: string; mediaType: "text/markdown"; status: "ready" | "deleted";
  currentRevisionId: string; revisionNumber: number; contentDigest: string; bytes: number;
  segmentCount: number; createdAt: string; updatedAt: string;
}
export type KnowledgeProvider = {kind:"files"} | {
  kind:"renketsu"; connectionId:string; ownership:"managed"|"linked";
  status:"provisioning"|"syncing"|"ready"|"attention"|"disconnected";
  projectId:string|null; projectName:string|null; latestGeneration:number|null; currentSnapshotId:string|null;
  usage:{payer:"codespring_agents_included";status:"active"|"suspended";periodStart:string;periodEnd:string;
    searches:{used:number;limit:number};ingestedBytes:{used:number;limit:number}}|null;
  lastError:{code:string;message:string}|null;updatedAt:string;
};
export interface KnowledgeBaseSummary {
  knowledgeBaseId:string; displayName:string; description:string; status:KnowledgeBaseStatus;
  provider:KnowledgeProvider; currentRevisionId:string|null;currentRevision:KnowledgeRevision|null;
  createdAt:string;updatedAt:string;
}
export interface KnowledgeBase extends KnowledgeBaseSummary { sources: KnowledgeSource[] }
export interface CreateKnowledgeBaseInput {
  operationId?:string;knowledgeBaseId:string;displayName:string;description?:string;
  /** Renketsu connections are configured in the dashboard. */
  provider?:{kind:"files"};
}
export interface AddKnowledgeSourceInput {operationId?:string;displayName:string;content:string}
export interface UpdateKnowledgeSourceInput extends AddKnowledgeSourceInput {expectedRevisionId:string}
export interface KnowledgeSourceDocument {sourceId:string;revisionId:string;revisionNumber:number;displayName:string;content:string}
export interface KnowledgeSearchResult {
  marker:string;knowledgeBaseId:string;knowledgeRevisionId:string;sourceId:string;sourceRevisionId:string;
  segmentId:string;displayName:string;heading:string|null;content:string;contentDigest:string;score:number;
}
export interface KnowledgeSearchResponse {query:string;results:KnowledgeSearchResult[]}
