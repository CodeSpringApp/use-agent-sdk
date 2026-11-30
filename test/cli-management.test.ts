import { describe, expect, test } from "bun:test";
import { createClient } from "../src/client";
import { runManagementCommand, ManagementCommandError } from "../src/cli-management";
import { managementCommandCatalog } from "../src/cli-command-catalog";

const operationId = "11111111-1111-4111-8111-111111111111";
const sourceId = "22222222-2222-4222-8222-222222222222";
const draft = { operationId, agentId: "helper", displayName: "Helper", instructions: "Use approved sources", modelProfileId: "fast" };
function fixture(input: unknown = draft, responder?: (path: string) => Response) {
  const calls: Array<{ path: string; method: string; body: unknown }> = [];
  let clients = 0;
  const client = createClient({ endpoint: "https://runtime.example", apiKey: "test-secret", fetch: async (url, init) => {
    const path = new URL(String(url)).pathname + new URL(String(url)).search;
    calls.push({ path, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null });
    return responder?.(path) ?? Response.json({ items: [], hasMore: true, cursor: "next-cursor" });
  } });
  return { calls, get clients() { return clients; }, context: { getClient: async () => { clients++; return client; }, readFile: async () => JSON.stringify(input) } };
}

async function rejectsBeforeAuth(args: string[], input: unknown = draft, code = "invalid_arguments") {
  const f = fixture(input);
  await expect(runManagementCommand(args, f.context)).rejects.toMatchObject({ code });
  expect(f.clients).toBe(0);
  expect(f.calls).toHaveLength(0);
}

describe("CLI management commands", () => {
  test("validates flags and positional cardinality before authentication", async () => {
    await rejectsBeforeAuth(["agents", "list", "unexpected"]);
    await rejectsBeforeAuth(["agents", "get"]);
    await rejectsBeforeAuth(["agents", "get", "a", "b"]);
    await rejectsBeforeAuth(["agents", "list", "--api-key", "credential-value"], draft, "unsupported_option");
    await rejectsBeforeAuth(["agents", "list", "--limit", "1", "--limit", "2"], draft, "duplicate_option");
    await rejectsBeforeAuth(["agents", "list", "--json=true"], draft, "unsupported_option");
    await rejectsBeforeAuth(["agents", "list", "--limit"], draft, "option_value_required");
    await rejectsBeforeAuth(["agent-skills", "publish", "a", "--file", "in.json", "--dry-run", "--force"], draft, "unsupported_option");
  });

  test("requires confirmation and a stable operation ID", async () => {
    await rejectsBeforeAuth(["agents", "create", "--file", "in.json"], draft, "confirmation_required");
    await rejectsBeforeAuth(["agents", "create", "--yes"], draft, "file_required");
    const { operationId: ignored, ...missing } = draft;
    await rejectsBeforeAuth(["agents", "create", "--file", "in.json", "--yes"], missing, "invalid_input");
    await rejectsBeforeAuth(["agents", "publish", "helper", "--file", "in.json", "--yes"], {}, "invalid_input");
  });

  test("dry run validates and previews offline without exposing content", async () => {
    const f = fixture({ ...draft, instructions: "super-private-content" });
    const r = await runManagementCommand(["agents", "create", "--file", "draft.json", "--dry-run"], f.context);
    expect(r).toMatchObject({ handled: true, data: { dryRun: true, validation: "local_only", input: { operationId, agentId: "helper", instructions: { omitted: true } } } });
    expect(JSON.stringify(r)).not.toContain("super-private-content");
    expect(f.clients).toBe(0);
    expect(f.calls).toHaveLength(0);
  });

  test("rejects unknown fields and malformed JSON without echoing their values", async () => {
    const f = fixture({ ...draft, secret: "provider-secret" });
    try { await runManagementCommand(["agents", "create", "--file", "in.json", "--dry-run"], f.context); throw Error("expected rejection"); }
    catch (error) { expect(error).toBeInstanceOf(ManagementCommandError); expect(String(error)).not.toContain("provider-secret"); }
    expect(f.clients).toBe(0);
    await expect(runManagementCommand(["agents", "create", "--file", "in.json", "--dry-run"], { ...f.context, readFile: async () => "{ secret: BAD" })).rejects.toMatchObject({ code: "invalid_json" });
  });

  test("uses stable operation IDs across retries for create, publish and status", async () => {
    const f = fixture();
    for (let i = 0; i < 2; i++) await runManagementCommand(["agents", "create", "--file", "in.json", "--yes"], f.context);
    expect(f.calls.map(call => (call.body as { operationId: string }).operationId)).toEqual([operationId, operationId]);
    for (const group of ["agents", "tools", "agent-skills", "models", "knowledge"]) {
      const status = fixture({ operationId, status: "active" });
      for (let i = 0; i < 2; i++) await runManagementCommand([group, "status", "helper", "--file", "in.json", "--yes"], status.context);
      expect(status.calls.map(call => call.body)).toEqual([{ operationId, status: "active" }, { operationId, status: "active" }]);
    }
    const publish = fixture({ operationId });
    await runManagementCommand(["agents", "publish", "helper", "--file", "in.json", "--yes"], publish.context);
    expect(publish.calls[0]?.body).toEqual({ operationId });
  });

  test("preserves concise human list output", async () => {
    const empty = fixture(draft, () => Response.json({ items: [], hasMore: false, cursor: null }));
    expect(await runManagementCommand(["agents", "list"], empty.context)).toMatchObject({ human: "No resources found.\n" });
    const listed = fixture(draft, () => Response.json({ items: [{ toolId: "lookup", displayName: "Lookup", status: "active" }], hasMore: true, cursor: "next" }));
    expect(await runManagementCommand(["tools", "list"], listed.context)).toMatchObject({ human: "lookup\tLookup\tactive\nNext cursor: next\n" });
  });

  test("keeps SDK path encoding and explicit pagination", async () => {
    const f = fixture();
    await runManagementCommand(["agents", "get", "agent/with?fragment"], f.context);
    expect(f.calls[0]?.path).toBe("/v1/agents/agent%2Fwith%3Ffragment");
    const page = await runManagementCommand(["agents", "list", "--limit", "12", "--cursor", "next/+"], f.context);
    expect(f.calls[1]?.path).toBe("/v1/agents?limit=12&cursor=next%2F%2B");
    expect(page).toMatchObject({ data: { cursor: "next-cursor", hasMore: true } });
    expect(f.calls).toHaveLength(2);
    await rejectsBeforeAuth(["agents", "list", "--limit", "101"], draft, "invalid_limit");
    await rejectsBeforeAuth(["agents", "list", "--limit", "1e1"], draft, "invalid_limit");
  });

  test("exposes stable offline schema discovery and search", async () => {
    const f = fixture();
    const a = await runManagementCommand(["schema", "agents", "create", "--json"], f.context);
    const b = await runManagementCommand(["commands", "schema", "agents", "create"], f.context);
    expect(a).toEqual(b);
    expect(a).toMatchObject({ data: { schemaVersion: 1, command: "agents create", mutation: true, inputSchema: { required: expect.arrayContaining(["operationId", "agentId"]), additionalProperties: false } } });
    expect(await runManagementCommand(["commands", "search", "--query", "runtime skill"], f.context)).toMatchObject({ data: { items: expect.arrayContaining([expect.objectContaining({ command: "agent-skills create" })]) } });
    expect(await runManagementCommand(["schema", "test", "agent"], f.context)).toMatchObject({ data: { command: "test agent", mutation: true, flags: { "--timeout": "string" } } });
    expect(await runManagementCommand(["schema", "context"], f.context)).toMatchObject({ data: { command: "context" } });
    expect(await runManagementCommand(["commands", "search", "agent test"], f.context)).toMatchObject({ data: { items: expect.arrayContaining([expect.objectContaining({ command: "test agent" })]) } });
    expect(await runManagementCommand(["commands", "search", "provider models"], f.context)).toMatchObject({ data: { items: expect.arrayContaining([expect.objectContaining({ command: "models discover" })]) } });
    expect(await runManagementCommand(["schema", "models", "validate"], f.context)).toMatchObject({ data: { command: "models validate", flags: { "--connection": "string", "--model": "string" } } });
    expect(await runManagementCommand(["models", "discover", "--connection", sourceId, "--refresh"], f.context)).toEqual({ handled: false });
    expect(await runManagementCommand(["models", "validate", "--connection", sourceId, "--model", "model"], f.context)).toEqual({ handled: false });
    expect(f.clients).toBe(0);
    expect(new Set(managementCommandCatalog.map(command => command.command)).size).toBe(managementCommandCatalog.length);
    await rejectsBeforeAuth(["commands", "search", "one", "two"]);
    await rejectsBeforeAuth(["commands", "schema", "missing", "action"], draft, "unknown_command");
  });

  test("validates tool risk and redacts URL query values in previews", async () => {
    const payload = { operationId, toolId: "lookup", displayName: "Lookup", initialRevision: { modelName: "lookup", description: "Read a record", inputSchema: { type: "object" }, transport: { type: "https_get", endpoint: "https://tools.example/lookup?token=hide-me&filter=private" }, risk: "read" } };
    const f = fixture(payload);
    const r = await runManagementCommand(["tools", "create", "--file", "in.json", "--dry-run"], f.context);
    expect(JSON.stringify(r)).not.toContain("hide-me");
    expect(JSON.stringify(r)).not.toContain("private");
    expect(f.clients).toBe(0);
    await rejectsBeforeAuth(["tools", "create", "--file", "in.json", "--dry-run"], { ...payload, initialRevision: { ...payload.initialRevision, risk: "write" } }, "invalid_input");
    await rejectsBeforeAuth(["tools", "create", "--file", "in.json", "--dry-run"], { ...payload, initialRevision: { ...payload.initialRevision, transport: { type: "https_get", endpoint: "https://user:password@tools.example/" } } }, "invalid_input");
  });

  test("routes skill validate separately from creation and encodes file paths", async () => {
    const f = fixture({ operationId, package: { files: [{ path: "SKILL.md", contentBase64: "SGVsbG8=" }] } });
    await runManagementCommand(["agent-skills", "validate", "--file", "in.json"], f.context);
    expect(f.calls[0]?.path).toBe("/v1/skills/validate");
    await runManagementCommand(["agent-skills", "read", "research", "references/note one.md"], f.context);
    expect(f.calls[1]?.path).toBe("/v1/skills/research/file?path=references%2Fnote%20one.md");
    await rejectsBeforeAuth(["agent-skills", "create", "--file", "in.json", "--dry-run"], { operationId, package: { files: [] } }, "invalid_input");
  });

  test("skill publication preserves the expected revision and operation ID", async () => {
    const input = { operationId, package: { files: [{ path: "SKILL.md", contentBase64: "SGVsbG8=" }] }, expectedRevisionId: "research@4" };
    const f = fixture(input);
    await runManagementCommand(["agent-skills", "publish", "research", "--file", "in.json", "--yes"], f.context);
    expect(f.calls[0]?.path).toBe("/v1/skills/research/publish");
    expect(f.calls[0]?.body).toEqual(input);
    await rejectsBeforeAuth(["agent-skills", "publish", "research", "--file", "in.json", "--dry-run"], { ...input, expectedRevisionId: "x" }, "invalid_input");
  });

  test("uses model profile revision APIs and checks token limits offline", async () => {
    const input = { operationId, providerConnectionId: sourceId, providerModel: "qwen/qwen3-coder", contextWindowTokens: 32768, defaultMaxOutputTokens: 4096 };
    const f = fixture(input);
    await runManagementCommand(["models", "publish", "fast", "--file", "in.json", "--yes"], f.context);
    expect(f.calls[0]?.path).toBe("/v1/model-profiles/fast/revisions");
    expect(f.calls[0]?.body).toEqual(input);
    await rejectsBeforeAuth(["models", "publish", "fast", "--file", "in.json", "--dry-run"], { ...input, defaultMaxOutputTokens: 32768 }, "invalid_input");
    expect(await runManagementCommand(["models", "discover"], f.context)).toEqual({ handled: false });
  });

  test("knowledge mutations preserve operation IDs and expected revisions", async () => {
    const payload = { operationId, displayName: "Policy", content: "Approved shared policy", expectedRevisionId: sourceId };
    const f = fixture(payload);
    await runManagementCommand(["knowledge", "update-source", "policy", sourceId, "--file", "in.json", "--yes"], f.context);
    expect(f.calls[0]?.path).toBe(`/v1/knowledge-bases/policy/sources/${sourceId}/revisions`);
    expect(f.calls[0]?.body).toEqual(payload);
    const remove = fixture({ operationId });
    await runManagementCommand(["knowledge", "remove-source", "policy", sourceId, "--file", "in.json", "--yes"], remove.context);
    expect(remove.calls[0]?.body).toEqual({ operationId });
    await rejectsBeforeAuth(["knowledge", "update-source", "policy", sourceId, "--file", "in.json", "--dry-run"], { operationId, displayName: "Policy", content: "text" }, "invalid_input");
    await rejectsBeforeAuth(["knowledge", "create", "--file", "in.json", "--dry-run"], { operationId, knowledgeBaseId: "personal", displayName: "Personal", provider: { kind: "renketsu", ownership: "managed" } }, "dashboard_connection_required");
  });

  test("knowledge search is bounded and offline preview does not authenticate", async () => {
    const f = fixture();
    await runManagementCommand(["knowledge", "search", "policy", "--query", "annual leave", "--limit", "3"], f.context);
    expect(f.calls[0]?.body).toEqual({ query: "annual leave", limit: 3 });
    const preview = fixture();
    expect(await runManagementCommand(["knowledge", "search", "policy", "--query", "leave", "--dry-run"], preview.context)).toMatchObject({ data: { dryRun: true, input: { query: "leave", limit: 6 } } });
    expect(preview.clients).toBe(0);
    await rejectsBeforeAuth(["knowledge", "search", "policy"], draft, "query_required");
    await rejectsBeforeAuth(["knowledge", "search", "policy", "--query", "leave", "--limit", "13"], draft, "invalid_input");
  });

  test("passes structured pending-server failures through without a fallback mutation", async () => {
    const f = fixture(draft, () => Response.json({ error: { code: "model_profile_unpublished", message: "Publish the model profile before this operation" } }, { status: 409, headers: { "x-request-id": "request-safe" } }));
    await expect(runManagementCommand(["agents", "create", "--file", "in.json", "--yes"], f.context)).rejects.toMatchObject({ status: 409, code: "model_profile_unpublished", requestId: "request-safe" });
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]?.method).toBe("POST");
  });
});
