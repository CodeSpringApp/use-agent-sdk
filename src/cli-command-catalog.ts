/** Versioned CLI discovery and input contracts. Server validation remains authoritative. */
export interface CommandSchema {
  type?: "object" | "string" | "integer" | "array" | "null";
  properties?: Record<string, CommandSchema>;
  required?: readonly string[];
  additionalProperties?: boolean;
  items?: CommandSchema;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minimum?: number;
  maximum?: number;
  enum?: readonly unknown[];
  anyOf?: readonly CommandSchema[];
  format?: "uuid" | "https-url";
  description?: string;
}

export interface ManagementCommand {
  command: string;
  summary: string;
  positional: readonly string[];
  flags: Readonly<Record<string, "boolean" | "string">>;
  mutation: boolean;
  inputSchema?: CommandSchema;
  execution?: "host";
}
const str = (maxLength: number, minLength = 1): CommandSchema => ({ type: "string", minLength, maxLength });
const integer = (minimum: number, maximum: number): CommandSchema => ({ type: "integer", minimum, maximum });
const object = (properties: Record<string, CommandSchema>, required: readonly string[]): CommandSchema => ({ type: "object", properties, required, additionalProperties: false });
const array = (items: CommandSchema, maxItems: number, minItems = 0): CommandSchema => ({ type: "array", items, minItems, maxItems });
const enumeration = (...values: string[]): CommandSchema => ({ type: "string", enum: values });
const nullable = (schema: CommandSchema): CommandSchema => ({ anyOf: [schema, { type: "null" }] });
const id: CommandSchema = { ...str(128), pattern: "^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$" };
const uuid: CommandSchema = { type: "string", format: "uuid" };
const operationId = { ...uuid, description: "Reuse this UUID when retrying the same operation. Use a new UUID for different input." };
const endpoint: CommandSchema = { ...str(2048), format: "https-url", description: "Public HTTPS endpoint. Credentials must not be embedded in the URL." };
const operation = object({ operationId }, ["operationId"]);
const status = (...values: string[]) => object({ operationId, status: enumeration(...values) }, ["operationId", "status"]);
const agentFields: Record<string, CommandSchema> = {
  operationId, displayName: str(100), description: str(500, 0), instructions: str(32768), modelProfileId: id,
  maxModelSteps: integer(1, 16), maxToolCalls: integer(0, 64), voiceProfileId: nullable(id),
  toolIds: array({ ...id, maxLength: 64 }, 64), skillIds: array(id, 32), knowledgeBaseIds: array(id, 4),
  mcpServers: array(object({ serverId: id, snapshotId: str(128, 3), enabledToolNames: { ...array(str(128), 64), uniqueItems: true } }, ["serverId", "snapshotId", "enabledToolNames"]), 16),
  assetResolver: nullable(object({ type: enumeration("customer_hosted"), endpoint, handlerRevision: str(128) }, ["type", "endpoint", "handlerRevision"])),
};
const agentRequired = ["operationId", "displayName", "instructions", "modelProfileId"];
const toolFields: Record<string, CommandSchema> = {
  modelName: { ...str(64), pattern: "^[A-Za-z0-9_-]+$" }, description: str(500), inputSchema: { type: "object" },
  transport: { anyOf: [object({ type: enumeration("https_get"), endpoint }, ["type", "endpoint"]), object({ type: enumeration("customer_hosted"), endpoint, handlerRevision: { ...str(128), pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$" } }, ["type", "endpoint", "handlerRevision"])] },
  risk: enumeration("read", "write"), timeoutMs: integer(100, 30000), maxResponseBytes: integer(1024, 65536),
};
const toolRequired = ["modelName", "description", "inputSchema", "transport"];
const skillFields: Record<string, CommandSchema> = {
  operationId,
  package: object({ files: array(object({ path: str(512), contentBase64: str(2796208, 0), mediaType: str(100) }, ["path", "contentBase64"]), 128, 1) }, ["files"]),
  contextBudgetChars: integer(256, 32768),
};
const modelFields: Record<string, CommandSchema> = { providerConnectionId: uuid, providerModel: str(255), contextWindowTokens: integer(1024, 2000000), defaultMaxOutputTokens: integer(1, 1000000) };
const modelRequired = ["providerConnectionId", "providerModel", "defaultMaxOutputTokens"];
const sourceFields = { operationId, displayName: str(100), content: str(1048576) };
const readFlags = { "--json": "boolean" } as const;
const pageFlags = { ...readFlags, "--limit": "string", "--cursor": "string" } as const;
const fileFlags = { ...readFlags, "--file": "string", "--dry-run": "boolean" } as const;
const mutationFlags = { ...fileFlags, "--yes": "boolean" } as const;
function read(command: string, summary: string, positional: readonly string[] = [], flags: ManagementCommand["flags"] = readFlags): ManagementCommand {
  return { command, summary, positional, flags, mutation: false };
}
function write(command: string, summary: string, positional: readonly string[], inputSchema: CommandSchema): ManagementCommand {
  return { command, summary, positional, inputSchema, flags: mutationFlags, mutation: true };
}

export const managementCommandCatalog: readonly ManagementCommand[] = [
  { ...read("context", "Show the verified workspace, environment and permissions"), execution: "host" },
  { ...read("explain agent", "Explain agent instructions, skills, memory and published configuration", ["agent-id"]), execution: "host" },
  { ...read("test agent", "Run a bounded synthetic test of a published agent", ["agent-id@revision"], { "--message": "string", "--expect": "string", "--timeout": "string", "--include-output": "boolean", "--yes": "boolean", "--json": "boolean" }), mutation: true, execution: "host" },
  { ...read("doctor", "Check runtime access with --live and optionally diagnose an agent", [], { "--live": "boolean", "--agent": "string", "--json": "boolean" }), execution: "host" },
  read("agents list", "List agent drafts and their current published revisions", [], pageFlags),
  read("agents get", "Inspect an agent draft, tools, skills, and published revision", ["agent-id"]),
  read("agents revisions", "List immutable published agent revisions", ["agent-id"], pageFlags),
  write("agents create", "Create an agent draft; publication is a separate step", [], object({ agentId: id, ...agentFields }, ["agentId", ...agentRequired])),
  write("agents update", "Replace agent draft fields; existing published sessions stay pinned", ["agent-id"], object(agentFields, agentRequired)),
  write("agents publish", "Publish the current draft as an immutable revision", ["agent-id"], operation),
  write("agents status", "Activate or archive an agent", ["agent-id"], status("active", "archived")),
  read("tools list", "List registered agent tools", [], pageFlags),
  read("tools get", "Inspect a registered tool and its current revision", ["tool-id"]),
  write("tools create", "Register a tool with its first revision", [], object({ operationId, toolId: { ...id, maxLength: 64 }, displayName: str(100), initialRevision: object(toolFields, toolRequired) }, ["operationId", "toolId", "displayName", "initialRevision"])),
  write("tools publish", "Publish a new immutable tool revision", ["tool-id"], object({ operationId, ...toolFields }, ["operationId", ...toolRequired])),
  write("tools status", "Activate or disable a registered tool", ["tool-id"], status("active", "disabled")),
  read("agent-skills list", "List runtime skill packages; packaged CLI guidance uses skills list", [], pageFlags),
  read("agent-skills get", "Inspect a runtime skill package", ["skill-id"]),
  read("agent-skills files", "List files in a runtime skill package", ["skill-id"]),
  read("agent-skills read", "Read one file from a runtime skill package", ["skill-id", "path"]),
  { ...read("agent-skills validate", "Validate a package on the server without installing it", [], fileFlags), inputSchema: object(skillFields, ["operationId", "package"]) },
  write("agent-skills create", "Install a runtime skill package", [], object(skillFields, ["operationId", "package"])),
  write("agent-skills publish", "Publish a new runtime skill revision", ["skill-id"], object({ ...skillFields, expectedRevisionId: str(128, 3) }, ["operationId", "package"])),
  write("agent-skills status", "Activate or disable a runtime skill", ["skill-id"], status("active", "disabled")),
  read("mcp-servers list", "List MCP servers and their connection state", [], pageFlags),
  read("mcp-servers get", "Inspect an MCP server, tool snapshot and connection state", ["server-id"]),
  read("models list", "List saved model profiles", [], pageFlags),
  read("models get", "Inspect a saved model profile", ["profile-id"]),
  read("models revisions", "List immutable model profile revisions", ["profile-id"], pageFlags),
  { ...read("models discover", "Discover available provider models using a stored connection", [], { ...pageFlags, "--connection": "string", "--query": "string", "--refresh": "boolean" }), execution: "host" },
  { ...read("models validate", "Check provider model compatibility using a stored connection", [], { ...readFlags, "--connection": "string", "--model": "string" }), execution: "host" },
  write("models create", "Create a model profile with an optional first revision", [], object({ operationId, profileId: id, displayName: str(100), initialRevision: object(modelFields, modelRequired) }, ["operationId", "profileId", "displayName"])),
  write("models publish", "Publish a new model profile revision using a stored provider connection", ["profile-id"], object({ operationId, ...modelFields }, ["operationId", ...modelRequired])),
  write("models status", "Activate or disable a saved model profile", ["profile-id"], status("active", "disabled")),
  read("providers list", "List stored provider connections without credential values", [], pageFlags),
  read("knowledge list", "List shared knowledge bases", [], pageFlags),
  read("knowledge get", "Inspect a knowledge base and its sources", ["knowledge-base-id"]),
  write("knowledge create", "Create a files knowledge base; connect Renketsu in the dashboard", [], object({ operationId, knowledgeBaseId: id, displayName: str(100), description: str(500, 0), provider: object({ kind: enumeration("files") }, ["kind"]) }, ["operationId", "knowledgeBaseId", "displayName"])),
  write("knowledge add-source", "Add text or Markdown to a shared knowledge base", ["knowledge-base-id"], object(sourceFields, ["operationId", "displayName", "content"])),
  read("knowledge get-source", "Read a knowledge source document", ["knowledge-base-id", "source-id"], { ...readFlags, "--revision": "string" }),
  write("knowledge update-source", "Replace a knowledge source using its expected revision", ["knowledge-base-id", "source-id"], object({ ...sourceFields, expectedRevisionId: uuid }, ["operationId", "displayName", "content", "expectedRevisionId"])),
  write("knowledge remove-source", "Remove a source from future knowledge revisions", ["knowledge-base-id", "source-id"], operation),
  write("knowledge status", "Activate or disable a knowledge base", ["knowledge-base-id"], status("active", "disabled")),
  { ...read("knowledge search", "Search shared knowledge; this does not create private user memory", ["knowledge-base-id"], { ...readFlags, "--query": "string", "--limit": "string", "--dry-run": "boolean" }), inputSchema: object({ query: str(500), limit: integer(1, 12) }, ["query"]) },
];

export function findManagementCommand(group: string, action: string): ManagementCommand | undefined {
  return managementCommandCatalog.find(command => command.command === `${group} ${action}`.trim());
}
