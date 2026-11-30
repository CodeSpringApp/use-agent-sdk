import { readFile as readTextFile } from "node:fs/promises";
import type { AgentClient } from "./client";
import { findManagementCommand, managementCommandCatalog, type CommandSchema, type ManagementCommand } from "./cli-command-catalog";

export class ManagementCommandError extends Error {
  readonly exitCode = 2;
  constructor(readonly code: string, message: string) { super(message); this.name = "ManagementCommandError"; }
}
export interface ManagementCommandContext {
  getClient: () => Promise<AgentClient>;
  readFile?: (path: string) => Promise<string>;
}
export type ManagementCommandResult = { handled: false } | { handled: true; data: unknown; human: string };
function fail(code: string, message: string): never { throw new ManagementCommandError(code, message); }
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Validate flags and input before authentication. Dry runs never open a client. */
export async function runManagementCommand(args: string[], context: ManagementCommandContext): Promise<ManagementCommandResult> {
  const [group = "", action = "", ...rest] = args;
  if (group === "schema" || (group === "commands" && action === "schema")) {
    const parsed = parseArguments(group === "schema" ? args.slice(1) : rest, { "--json": "boolean" });
    if (parsed.positional.length < 1 || parsed.positional.length > 2) fail("invalid_arguments", "Use schema <group> [action]");
    const command = findManagementCommand(parsed.positional[0]!, parsed.positional[1] ?? "");
    if (!command) fail("unknown_command", "No schema exists for this command. Use commands search to discover supported commands.");
    const data = { schemaVersion: 1, ...command, inputSchema: command.inputSchema ? { $schema: "https://json-schema.org/draft/2020-12/schema", ...command.inputSchema } : null };
    return result(data);
  }
  if (group === "commands" && action === "search") {
    const parsed = parseArguments(rest, { "--json": "boolean", "--query": "string" });
    if (parsed.positional.length > 1 || (parsed.positional.length && parsed.values.has("--query"))) fail("invalid_arguments", "Use commands search [query], or --query once");
    const query = (parsed.positional[0] ?? parsed.values.get("--query") ?? "").trim().toLowerCase();
    const terms = query.split(/\s+/u).filter(Boolean);
    const items = managementCommandCatalog.filter(item => terms.every(term => `${item.command} ${item.summary}`.toLowerCase().includes(term)));
    return { handled: true, data: { schemaVersion: 1, query, items }, human: items.map(item => `${item.command}\t${item.summary}`).join("\n") + "\n" };
  }
  const command = findManagementCommand(group, action);
  if (!command) {
    // Existing commands are handled by the host CLI; new-group typos fail before auth.
    if (["agents", "tools", "agent-skills", "mcp-servers", "providers", "knowledge", "commands", "schema"].includes(group) || (group === "models" && !["discover", "validate"].includes(action))) fail("unknown_command", "Unknown command. Use commands search or schema <group> <action>.");
    return { handled: false };
  }
  if (command.execution === "host") return { handled: false };
  const parsed = parseArguments(rest, command.flags);
  if (parsed.positional.length !== command.positional.length) fail("invalid_arguments", `Expected ${command.positional.map(name => `<${name}>`).join(" ") || "no positional arguments"}`);
  for (const value of parsed.positional) if (!value.trim() || value.length > 512 || /[\x00-\x1f\x7f]/u.test(value)) fail("invalid_arguments", "Resource IDs and paths must be nonempty text of at most 512 characters");
  const id = parsed.positional[0] ?? "";
  const second = parsed.positional[1] ?? "";
  const dryRun = parsed.booleans.has("--dry-run");
  if (command.mutation && !dryRun && !parsed.booleans.has("--yes")) fail("confirmation_required", "Review with --dry-run, then pass --yes to apply this operation");
  const options = pageOptions(parsed.values);
  const revisionId = parsed.values.get("--revision");
  if (revisionId) validateSchema(revisionId, { type: "string", format: "uuid" }, "revision");
  if (group === "knowledge" && command.positional.includes("source-id")) validateSchema(second, { type: "string", format: "uuid" }, "sourceId");
  let input: Record<string, unknown> = {};
  if (command.command === "knowledge search") {
    const query = parsed.values.get("--query");
    if (!query) fail("query_required", "Provide --query with the knowledge search text");
    input = { query, limit: parsed.values.has("--limit") ? options.limit : 6 };
    validateSchema(input, command.inputSchema!, "input");
  } else if (command.inputSchema) {
    const path = parsed.values.get("--file");
    if (!path) fail("file_required", "Provide --file with a JSON input file. Use schema <group> <action> to inspect its fields.");
    let raw: string;
    try { raw = await (context.readFile ?? (file => readTextFile(file, "utf8")))(path); }
    catch { fail("input_file_unreadable", "Could not read the JSON input file"); }
    if (Buffer.byteLength(raw!, "utf8") > 8 * 1024 * 1024) fail("input_file_too_large", "JSON input must be at most 8 MiB");
    let value: unknown;
    try { value = JSON.parse(raw!); } catch { fail("invalid_json", "The input file must contain valid JSON"); }
    if (group === "knowledge" && action === "create" && record(value) && record(value.provider) && value.provider.kind === "renketsu") fail("dashboard_connection_required", "Connect Renketsu in the dashboard. CLI knowledge creation currently supports files only.");
    validateSchema(value, command.inputSchema, "input");
    input = value as Record<string, unknown>;
    validateRelations(command, input);
  }
  if (dryRun) return result({ dryRun: true, command: command.command, resourceIds: parsed.positional, input: redactPreview(input), validation: "local_only", note: "Offline syntax and payload review only. No request sent. Target workspace, environment, server access, references and compatibility have not been checked." });
  const client = await context.getClient();
  let data: unknown;
  // These casts follow the locally validated, versioned input contracts above.
  switch (command.command) {
    case "agents list": data = await client.agents.list(options); break;
    case "agents get": data = await client.agents.get(id); break;
    case "agents revisions": data = await client.agents.revisions(id, options); break;
    case "agents create": data = await client.agents.create(input as unknown as Parameters<AgentClient["agents"]["create"]>[0]); break;
    case "agents update": data = await client.agents.updateDraft(id, input as unknown as Parameters<AgentClient["agents"]["updateDraft"]>[1]); break;
    case "agents publish": data = await client.agents.publish(id, { operationId: input.operationId as string }); break;
    case "agents status": data = await client.agents.setStatus(id, input.status as "active" | "archived", { operationId: input.operationId as string }); break;
    case "tools list": data = await client.tools.list(options); break;
    case "tools get": data = await client.tools.get(id); break;
    case "tools create": data = await client.tools.create(input as unknown as Parameters<AgentClient["tools"]["create"]>[0]); break;
    case "tools publish": data = await client.tools.publish(id, input as unknown as Parameters<AgentClient["tools"]["publish"]>[1]); break;
    case "tools status": data = await client.tools.setStatus(id, input.status as "active" | "disabled", { operationId: input.operationId as string }); break;
    case "agent-skills list": data = await client.skills.list(options); break;
    case "agent-skills get": data = await client.skills.get(id); break;
    case "agent-skills files": data = await client.skills.listFiles(id); break;
    case "agent-skills read": data = await client.skills.readFile(id, second); break;
    case "agent-skills validate": data = await client.skills.validate(input as unknown as Parameters<AgentClient["skills"]["validate"]>[0]); break;
    case "agent-skills create": data = await client.skills.create(input as unknown as Parameters<AgentClient["skills"]["create"]>[0]); break;
    case "agent-skills publish": data = await client.skills.publish(id, input as unknown as Parameters<AgentClient["skills"]["publish"]>[1]); break;
    case "agent-skills status": data = await client.skills.setStatus(id, input.status as "active" | "disabled", { operationId: input.operationId as string }); break;
    case "mcp-servers list": data = await client.mcpServers.list(options); break;
    case "mcp-servers get": data = await client.mcpServers.get(id); break;
    case "models list": data = await client.modelProfiles.list(options); break;
    case "models get": data = await client.modelProfiles.get(id); break;
    case "models revisions": data = await client.modelProfiles.revisions(id, options); break;
    case "models create": data = await client.modelProfiles.create(input as unknown as Parameters<AgentClient["modelProfiles"]["create"]>[0]); break;
    case "models publish": data = await client.modelProfiles.publish(id, input as unknown as Parameters<AgentClient["modelProfiles"]["publish"]>[1]); break;
    case "models status": data = await client.modelProfiles.setStatus(id, input.status as "active" | "disabled", { operationId: input.operationId as string }); break;
    case "providers list": data = await client.providerConnections.list(options); break;
    case "knowledge list": data = await client.knowledge.list(options); break;
    case "knowledge get": data = await client.knowledge.get(id); break;
    case "knowledge create": data = await client.knowledge.create(input as unknown as Parameters<AgentClient["knowledge"]["create"]>[0]); break;
    case "knowledge add-source": data = await client.knowledge.addSource(id, input as unknown as Parameters<AgentClient["knowledge"]["addSource"]>[1]); break;
    case "knowledge get-source": data = await client.knowledge.getSource(id, second, revisionId ? { revisionId } : {}); break;
    case "knowledge update-source": data = await client.knowledge.updateSource(id, second, input as unknown as Parameters<AgentClient["knowledge"]["updateSource"]>[2]); break;
    case "knowledge remove-source": data = await client.knowledge.removeSource(id, second, { operationId: input.operationId as string }); break;
    case "knowledge status": data = await client.knowledge.setStatus(id, input.status as "active" | "disabled", { operationId: input.operationId as string }); break;
    case "knowledge search": data = await client.knowledge.search(id, input as unknown as Parameters<AgentClient["knowledge"]["search"]>[1]); break;
    default: return { handled: false };
  }
  if ((action === "list" || action === "revisions") && record(data) && Array.isArray(data.items)) {
    const field = action === "revisions" ? "revisionId" : ({ agents: "agentId", tools: "toolId", "agent-skills": "skillId", "mcp-servers": "serverId", models: "profileId", providers: "connectionId", knowledge: "knowledgeBaseId" } as Record<string, string>)[group] ?? "id";
    const lines = data.items.filter(record).map(item => `${String(item[field] ?? "")}\t${String(item.displayName ?? item.label ?? "")}\t${String(item.status ?? "")}`);
    if (typeof data.cursor === "string" && data.cursor) lines.push(`Next cursor: ${data.cursor}`);
    return { handled: true, data, human: lines.length ? `${lines.join("\n")}\n` : "No resources found.\n" };
  }
  return result(data);
}

function result(data: unknown): ManagementCommandResult { return { handled: true, data, human: `${JSON.stringify(data, null, 2)}\n` }; }
function parseArguments(args: string[], flags: ManagementCommand["flags"]) {
  const values = new Map<string, string>(); const booleans = new Set<string>(); const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (!arg.startsWith("-")) { positional.push(arg); continue; }
    const kind = flags[arg];
    if (!kind) fail("unsupported_option", "Unsupported option. Use schema <group> <action> to inspect supported flags.");
    if (values.has(arg) || booleans.has(arg)) fail("duplicate_option", "Provide each option only once");
    if (kind === "boolean") { booleans.add(arg); continue; }
    const value = args[++i];
    if (!value || value.startsWith("--")) fail("option_value_required", `${arg} requires a value`);
    values.set(arg, value);
  }
  return { values, booleans, positional };
}
function pageOptions(values: Map<string, string>) {
  const raw = values.get("--limit");
  if (raw !== undefined && !/^[0-9]+$/u.test(raw)) fail("invalid_limit", "--limit must be an integer between 1 and 100");
  const limit = raw === undefined ? 50 : Number(raw);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) fail("invalid_limit", "--limit must be an integer between 1 and 100");
  const cursor = values.get("--cursor");
  if (cursor !== undefined && cursor.length > 4096) fail("invalid_cursor", "Pagination cursor is too long");
  return { limit, ...(cursor === undefined ? {} : { cursor }) };
}

export function validateSchema(value: unknown, schema: CommandSchema, path: string): void {
  const invalid = (reason: string): never => fail("invalid_input", `${path}: ${reason}`);
  if (schema.anyOf) {
    for (const candidate of schema.anyOf) { try { validateSchema(value, candidate, path); return; } catch (error) { if (!(error instanceof ManagementCommandError)) throw error; } }
    invalid("does not match an allowed shape");
  }
  if (schema.enum && !schema.enum.some(item => item === value)) invalid("must be one of the documented values");
  if (schema.type === "null") { if (value !== null) invalid("must be null"); return; }
  if (schema.type === "string") {
    if (typeof value !== "string") invalid("must be a string");
    const text = value as string;
    if ((schema.minLength !== undefined && text.trim().length < schema.minLength) || (schema.maxLength !== undefined && text.length > schema.maxLength)) invalid("length is outside the documented bounds");
    if (schema.pattern && !new RegExp(schema.pattern, "u").test(text)) invalid("has an invalid format");
    if (schema.format === "uuid" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(text)) invalid("must be a UUID");
    if (schema.format === "https-url") {
      let url: URL; try { url = new URL(text); } catch { invalid("must be an HTTPS URL"); }
      if (url!.protocol !== "https:" || url!.username || url!.password) invalid("must use HTTPS without embedded credentials");
    }
  }
  if (schema.type === "integer" && (typeof value !== "number" || !Number.isSafeInteger(value) || (schema.minimum !== undefined && value < schema.minimum) || (schema.maximum !== undefined && value > schema.maximum))) invalid("must be an integer within the documented bounds");
  if (schema.type === "array") {
    if (!Array.isArray(value)) invalid("must be an array");
    const items = value as unknown[];
    if ((schema.minItems !== undefined && items.length < schema.minItems) || (schema.maxItems !== undefined && items.length > schema.maxItems)) invalid("item count is outside the documented bounds");
    if (schema.uniqueItems && new Set(items.map(item => JSON.stringify(item))).size !== items.length) invalid("items must be unique");
    if (schema.items) items.forEach((item, index) => validateSchema(item, schema.items!, `${path}[${index}]`));
  }
  if (schema.type === "object") {
    if (!record(value)) invalid("must be an object");
    const obj = value as Record<string, unknown>;
    if (schema.required?.some(key => !Object.hasOwn(obj, key))) invalid("required fields are missing; inspect the command schema");
    if (schema.additionalProperties === false && Object.keys(obj).some(key => !Object.hasOwn(schema.properties ?? {}, key))) invalid("contains unsupported fields");
    for (const [key, child] of Object.entries(schema.properties ?? {})) if (Object.hasOwn(obj, key)) validateSchema(obj[key], child, `${path}.${key}`);
  }
}
function validateRelations(command: ManagementCommand, input: Record<string, unknown>): void {
  const revision = record(input.initialRevision) ? input.initialRevision : input;
  if (command.command.startsWith("tools ") && record(revision.transport) && revision.transport.type === "https_get" && revision.risk === "write") fail("invalid_input", "HTTPS GET tools must use read risk");
  if (command.command.startsWith("models ") && typeof revision.defaultMaxOutputTokens === "number" && revision.defaultMaxOutputTokens >= Number(revision.contextWindowTokens ?? 128000)) fail("invalid_input", "Maximum output tokens must be smaller than the context window");
  if (Array.isArray(input.mcpServers)) {
    const servers = input.mcpServers as Array<{ serverId: string; enabledToolNames: string[] }>;
    if (new Set(servers.map(server => server.serverId)).size !== servers.length || servers.reduce((sum, server) => sum + server.enabledToolNames.length, 0) > 64) fail("invalid_input", "MCP server selections must be unique and enable at most 64 tools in total");
  }
}
/** Previews omit content and credential-like values, including URL query values. */
export function redactPreview(value: unknown, key = ""): unknown {
  if (/secret|password|token|api.?key|authorization|credential/iu.test(key) && !["contextWindowTokens", "defaultMaxOutputTokens"].includes(key)) return "[redacted]";
  if (["content", "contentBase64", "instructions"].includes(key)) return { omitted: true, characters: typeof value === "string" ? value.length : 0 };
  if (Array.isArray(value)) return value.map(item => redactPreview(item));
  if (record(value)) return Object.fromEntries(Object.entries(value).map(([childKey, child]) => [childKey, redactPreview(child, childKey)]));
  if (typeof value === "string" && /^https?:\/\//iu.test(value)) {
    try { const url = new URL(value); url.username = ""; url.password = ""; for (const name of [...url.searchParams.keys()]) url.searchParams.set(name, "[redacted]"); url.hash = ""; return url.toString(); } catch { return "[invalid URL]"; }
  }
  return value;
}
