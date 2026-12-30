import { describe, expect, it } from "bun:test";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import {
  CustomerToolError,
  createMemoryToolExecutionStore,
  createToolHandler,
  defineTool,
  executeToolLocally,
  type CustomerToolInvocation,
} from "../src";
import { createUserMemoryTools } from "../src/partner-tools";

const endpoint = "https://customer.example.com/api/agent-tools";
const issuer = "https://runtime.example.com";

describe("customer-hosted tools", () => {
  it("verifies an invocation, dispatches the pinned handler revision, and replays it", async () => {
    const signing = await signingFixture();
    let calls = 0;
    const lookup = defineTool<{ customerId: string }, { name: string }>({
      name: "lookup_customer",
      revision: "2026-08-30.1",
      description: "Look up a customer by ID.",
      inputSchema: {
        type: "object",
        properties: { customerId: { type: "string", minLength: 1, maxLength: 100 } },
        required: ["customerId"],
        additionalProperties: false,
      },
      async execute(input, context) {
        calls += 1;
        expect(context.tenantId).toBe("tenant_1");
        await Promise.resolve();
        return { name: input.customerId === "cus_123" ? "Ada" : "Unknown" };
      },
    });
    const handler = createToolHandler({
      endpoint,
      issuer,
      jwks: signing.jwks,
      executionStore: createMemoryToolExecutionStore(),
      tools: [lookup],
    });
    const invocation = fixtureInvocation();
    const request = await signedRequest(signing.privateKey, invocation);
    const [first, concurrent] = await Promise.all([
      handler(request),
      handler(await signedRequest(signing.privateKey, invocation)),
    ]);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({
      ok: true,
      operationId: invocation.operationId,
      output: { name: "Ada" },
    });
    expect(await concurrent.json()).toEqual({
      ok: true,
      operationId: invocation.operationId,
      output: { name: "Ada" },
    });
    const replay = await handler(await signedRequest(signing.privateKey, invocation));
    expect(replay.status).toBe(200);
    expect(calls).toBe(1);
  });

  it("runs a redelivery again when the first delivery was aborted", async () => {
    const signing = await signingFixture();
    let calls = 0;
    const lookup = defineTool<{ customerId: string }, { name: string }>({
      name: "lookup_customer",
      revision: "2026-08-30.1",
      description: "Look up a customer by ID.",
      inputSchema: { type: "object", properties: { customerId: { type: "string" } }, required: ["customerId"], additionalProperties: false },
      async execute(_input, context) {
        calls += 1;
        if (calls === 1) {
          await new Promise((resolve) => context.signal.addEventListener("abort", resolve, { once: true }));
          throw context.signal.reason;
        }
        return { name: "Ada" };
      },
    });
    const handler = createToolHandler({ endpoint, issuer, jwks: signing.jwks, executionStore: createMemoryToolExecutionStore(), tools: [lookup] });
    const invocation = fixtureInvocation();
    const abort = new AbortController();
    const signed = await signedRequest(signing.privateKey, invocation);
    const first = handler(new Request(signed, { signal: abort.signal }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    abort.abort();
    expect(await (await first).json()).toMatchObject({ ok: false, error: { retryable: true } });
    const retried = await handler(await signedRequest(signing.privateKey, invocation));
    expect(await retried.json()).toEqual({ ok: true, operationId: invocation.operationId, output: { name: "Ada" } });
    expect(calls).toBe(2);
  });

  it("rechecks authorization before replaying a completed operation", async () => {
    const signing = await signingFixture();
    let allowed = true;
    let authorizations = 0;
    let executions = 0;
    const tool = defineTool<{ customerId: string }, string>({
      name: "lookup_customer",
      revision: "2026-08-30.1",
      description: "Look up a customer by ID.",
      inputSchema: {
        type: "object",
        properties: { customerId: { type: "string" } },
        required: ["customerId"],
        additionalProperties: false,
      },
      execute() {
        executions += 1;
        return "Ada";
      },
    });
    const handler = createToolHandler({
      endpoint,
      issuer,
      jwks: signing.jwks,
      tools: [tool],
      executionStore: createMemoryToolExecutionStore(),
      authorize(context) {
        authorizations += 1;
        expect(context.sessionId).toBe("00000000-0000-4000-8000-000000000001");
        expect(context.externalUserId).toBe("customer-user-1");
        if (!allowed) throw new CustomerToolError("project_access_denied", "Project access is unavailable");
      },
    });
    const invocation = {
      ...fixtureInvocation(),
      sessionId: "00000000-0000-4000-8000-000000000001",
      externalUserId: "customer-user-1",
    };

    const first = await handler(await signedRequest(signing.privateKey, invocation));
    expect(await first.json()).toMatchObject({ ok: true, output: "Ada" });
    allowed = false;
    const deniedReplay = await handler(await signedRequest(signing.privateKey, invocation));
    expect(deniedReplay.status).toBe(200);
    expect(await deniedReplay.json()).toEqual({
      ok: false,
      operationId: invocation.operationId,
      error: { code: "project_access_denied", message: "Project access is unavailable", retryable: false },
    });
    expect(authorizations).toBe(2);
    expect(executions).toBe(1);

    allowed = true;
    const permittedReplay = await handler(await signedRequest(signing.privateKey, invocation));
    expect(await permittedReplay.json()).toMatchObject({ ok: true, output: "Ada" });
    expect(authorizations).toBe(3);
    expect(executions).toBe(1);
  });

  it("denies a privileged tool to an HR role and rechecks a signed session on replay", async () => {
    const signing = await signingFixture();
    const sessionId = "00000000-0000-4000-8000-000000000001";
    const roles = new Map([[sessionId, "hr" as "hr" | "superadmin"]]);
    let searches = 0;
    let promotions = 0;
    const noInput = {
      type: "object" as const,
      properties: {},
      required: [],
      additionalProperties: false as const,
    };
    const search = defineTool({
      name: "search_candidates",
      revision: "1",
      description: "Search permitted applications.",
      inputSchema: noInput,
      execute() {
        searches += 1;
        return "permitted results";
      },
    });
    const promote = defineTool({
      name: "promote_user",
      revision: "1",
      description: "Promote a user to super admin.",
      inputSchema: noInput,
      execute() {
        promotions += 1;
        return "promoted";
      },
    });
    const handler = createToolHandler({
      endpoint, issuer, jwks: signing.jwks,
      tools: [search, promote],
      executionStore: createMemoryToolExecutionStore(),
      authorize(context) {
        const role = context.sessionId && roles.get(context.sessionId);
        if (!role || (context.toolId === "promote-user" && role !== "superadmin")) {
          throw new CustomerToolError("access_denied", "Access unavailable");
        }
      },
    });
    const base = {
      ...fixtureInvocation(),
      input: {},
    };
    const searchCall = {
      ...base,
      operationId: "tool:turn_1:0:1",
      toolId: "search-candidates",
      toolRevisionId: "search-candidates@1",
      toolName: "search_candidates",
      handlerRevision: "1",
    };
    const promotionCall = {
      ...base,
      operationId: "tool:turn_1:0:2",
      toolId: "promote-user",
      toolRevisionId: "promote-user@1",
      toolName: "promote_user",
      handlerRevision: "1",
    };
    const claims = { agent_session_id: sessionId, subject_id: "opaque-actor" };

    expect(await (await handler(await signedRequest(signing.privateKey, searchCall, searchCall, claims))).json())
      .toMatchObject({ ok: true, output: "permitted results" });
    expect(await (await handler(await signedRequest(signing.privateKey, promotionCall, promotionCall, claims))).json())
      .toMatchObject({ ok: false, error: { code: "access_denied" } });
    expect(searches).toBe(1);
    expect(promotions).toBe(0);

    roles.set(sessionId, "superadmin");
    expect(await (await handler(await signedRequest(signing.privateKey, promotionCall, promotionCall, claims))).json())
      .toMatchObject({ ok: true, output: "promoted" });
    expect(promotions).toBe(1);

    roles.set(sessionId, "hr");
    expect(await (await handler(await signedRequest(signing.privateKey, promotionCall, promotionCall, claims))).json())
      .toMatchObject({ ok: false, error: { code: "access_denied" } });
    expect(promotions).toBe(1);
  });

  it("rechecks validated record access before concurrent delivery and stored-result replay", async () => {
    const signing = await signingFixture();
    const sessionId = "00000000-0000-4000-8000-000000000001";
    const allowedCandidates = new Set(["candidate-1"]);
    let authorizations = 0;
    let executions = 0;
    let stores = 0;
    const memoryStore = createMemoryToolExecutionStore();
    const readCandidate = defineTool<{ candidateId: string; labels?: string[] }, string>({
      name: "read_candidate",
      revision: "1",
      description: "Read an allowed candidate.",
      inputSchema: {
        type: "object",
        properties: {
          candidateId: { type: "string" },
          labels: { type: "array", items: { type: "string" } },
        },
        required: ["candidateId"],
        additionalProperties: false,
      },
      execute(input) {
        executions += 1;
        expect(input).toEqual({ candidateId: "candidate-1", labels: ["urgent"] });
        return "permitted candidate";
      },
    });
    const handler = createToolHandler({
      endpoint, issuer, jwks: signing.jwks,
      tools: [readCandidate],
      executionStore: {
        run(operationId, execute) {
          stores += 1;
          return memoryStore.run(operationId, execute);
        },
      },
      authorize(context, input) {
        authorizations += 1;
        expect(context.sessionId).toBe(sessionId);
        expect(context.subjectId).toBe("opaque-actor");
        expect(context.externalUserId).toBeUndefined();
        expect(input).toEqual({ candidateId: "candidate-1", labels: ["urgent"] });
        expect(Object.isFrozen(input)).toBe(true);
        expect(Object.isFrozen(input.labels)).toBe(true);
        expect(() => (input.labels as string[]).push("forged")).toThrow();
        if (!allowedCandidates.has(input.candidateId as string)) {
          throw new CustomerToolError("candidate_access_denied", "Candidate access is unavailable");
        }
      },
    });
    const invocation = {
      ...fixtureInvocation(),
      toolId: "read-candidate",
      toolRevisionId: "read-candidate@1",
      toolName: "read_candidate",
      handlerRevision: "1",
      input: { candidateId: "candidate-1", labels: ["urgent"] },
    };
    const claims = { agent_session_id: sessionId, subject_id: "opaque-actor" };
    const [first, concurrent] = await Promise.all([
      handler(await signedRequest(signing.privateKey, invocation, invocation, claims)),
      handler(await signedRequest(signing.privateKey, invocation, invocation, claims)),
    ]);
    expect(await first.json()).toMatchObject({ ok: true, output: "permitted candidate" });
    expect(await concurrent.json()).toMatchObject({ ok: true, output: "permitted candidate" });
    expect(authorizations).toBe(2);
    expect(stores).toBe(2);
    expect(executions).toBe(1);

    allowedCandidates.clear();
    const deniedReplay = await handler(await signedRequest(signing.privateKey, invocation, invocation, claims));
    expect(await deniedReplay.json()).toMatchObject({ ok: false, error: { code: "candidate_access_denied" } });
    expect(authorizations).toBe(3);
    expect(stores).toBe(2);
    expect(executions).toBe(1);
  });

  it("rechecks records found only in a cached result before each delivery", async () => {
    const signing = await signingFixture();
    const availableRecords = new Set(["private-note-1"]);
    let executions = 0;
    let resultChecks = 0;
    const search = defineTool<Record<string, never>, { items: { id: string; text: string }[] }>({
      name: "search_notes", revision: "1", description: "Search personal notes.",
      inputSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
      execute() {
        executions += 1;
        return { items: [{ id: "private-note-1", text: "Private content" }] };
      },
    });
    const handler = createToolHandler({
      endpoint, issuer, jwks: signing.jwks,
      tools: [search], executionStore: createMemoryToolExecutionStore(),
      authorizeResult(context, input, output) {
        resultChecks += 1;
        expect(context.subjectId).toBe("opaque-actor");
        expect(input).toEqual({});
        const items = (output as { items: { id: string; text: string }[] }).items;
        expect(Object.isFrozen(items)).toBe(true);
        if (items.some(item => !availableRecords.has(item.id)))
          throw new CustomerToolError("memory_access_revoked", "Memory access is unavailable");
      },
    });
    const invocation = { ...fixtureInvocation(), toolId: "search-notes",
      toolRevisionId: "search-notes@1", toolName: "search_notes", handlerRevision: "1", input: {} };
    const claims = { agent_session_id: "00000000-0000-4000-8000-000000000001",
      subject_id: "opaque-actor" };
    const first = await handler(await signedRequest(signing.privateKey, invocation, invocation, claims));
    expect(await first.json()).toMatchObject({ ok: true,
      output: { items: [{ id: "private-note-1", text: "Private content" }] } });
    availableRecords.clear();
    const replay = await handler(await signedRequest(signing.privateKey, invocation, invocation, claims));
    expect(await replay.json()).toMatchObject({ ok: false,
      error: { code: "memory_access_revoked" } });
    expect(executions).toBe(1);
    expect(resultChecks).toBe(2);
  });

  it("keeps partner memory subject scoped and fences stale search revisions", async () => {
    const signing = await signingFixture();
    let activeRevision = "2";
    let proposalVisible = true;
    let resolvedWorkspace = "tenant_1";
    let memoryEnabled = true;
    let searches = 0;
    let proposals = 0;
    const memory = createUserMemoryTools({
      endpoint, issuer, jwks: signing.jwks, revision: "1",
      executionStore: createMemoryToolExecutionStore(),
      async resolveSubject(context) {
        return { accountId: "partner-1", workspaceId: resolvedWorkspace,
          subjectId: context.subjectId ?? "" };
      },
      async authorize({ namespace }) {
        expect(namespace.subjectId).toBe("opaque-actor");
        if (!memoryEnabled)
          throw new CustomerToolError("memory_disabled", "Memory is disabled");
      },
      store: {
        async search({ namespace, query }) {
          searches += 1;
          expect(namespace).toEqual({ accountId: "partner-1", workspaceId: "tenant_1",
            subjectId: "opaque-actor" });
          expect(query).toBe("project");
          return [{ id: "note-1", revision: "2", content: "Private project note" }];
        },
        async assertReadable({ namespace, records }) {
          expect(namespace.subjectId).toBe("opaque-actor");
          if (records.some(item => item.revision !== activeRevision))
            throw new CustomerToolError("memory_revision_revoked", "Memory access is unavailable");
        },
        async propose({ namespace, content }) {
          proposals += 1;
          expect(namespace.subjectId).toBe("opaque-actor");
          expect(content).toBe("Keep this fact");
          return { proposalId: "proposal-1" };
        },
        async assertProposalVisible({ namespace, proposalId }) {
          expect(namespace.subjectId).toBe("opaque-actor");
          expect(proposalId).toBe("proposal-1");
          if (!proposalVisible)
            throw new CustomerToolError("memory_proposal_revoked", "Memory access is unavailable");
        },
      },
    });
    expect(memory.tools.map(tool => tool.name)).toEqual(["search_my_memory", "propose_my_memory"]);
    const searchInvocation = { ...fixtureInvocation(), toolId: "personal-search",
      toolRevisionId: "personal-search@1", toolName: "search_my_memory",
      handlerRevision: "1", input: { query: "project" } };
    const claims = { agent_session_id: "00000000-0000-4000-8000-000000000001",
      subject_id: "opaque-actor" };
    const first = await memory.handler(await signedRequest(signing.privateKey,
      searchInvocation, searchInvocation, claims));
    expect(await first.json()).toMatchObject({ ok: true,
      output: { items: [{ id: "note-1", revision: "2", content: "Private project note" }] } });
    activeRevision = "3";
    const replay = await memory.handler(await signedRequest(signing.privateKey,
      searchInvocation, searchInvocation, claims));
    expect(await replay.json()).toMatchObject({ ok: false,
      error: { code: "memory_revision_revoked" } });
    expect(searches).toBe(1);
    memoryEnabled = false;
    const disabled = await memory.handler(await signedRequest(signing.privateKey,
      searchInvocation, searchInvocation, claims));
    expect(await disabled.json()).toMatchObject({ ok: false,
      error: { code: "memory_disabled" } });
    memoryEnabled = true;
    const unbound = await memory.handler(await signedRequest(signing.privateKey,
      { ...searchInvocation, operationId: "tool:turn_1:0:3" }));
    expect(await unbound.json()).toMatchObject({ ok: false,
      error: { code: "memory_subject_required" } });
    expect(searches).toBe(1);
    const proposeInvocation = { ...searchInvocation, operationId: "tool:turn_1:0:4",
      toolId: "personal-propose", toolRevisionId: "personal-propose@1",
      toolName: "propose_my_memory", input: { content: "Keep this fact" } };
    const proposal = await memory.handler(await signedRequest(signing.privateKey,
      proposeInvocation, proposeInvocation, claims));
    expect(await proposal.json()).toMatchObject({ ok: true,
      output: { proposalId: "proposal-1", status: "pending_confirmation" } });
    proposalVisible = false;
    const proposalReplay = await memory.handler(await signedRequest(signing.privateKey,
      proposeInvocation, proposeInvocation, claims));
    expect(await proposalReplay.json()).toMatchObject({ ok: false,
      error: { code: "memory_proposal_revoked" } });
    resolvedWorkspace = "another-workspace";
    const wrongWorkspace = await memory.handler(await signedRequest(signing.privateKey,
      { ...searchInvocation, operationId: "tool:turn_1:0:5" }, undefined,
      claims));
    expect(await wrongWorkspace.json()).toMatchObject({ ok: false,
      error: { code: "memory_access_denied" } });
    expect(searches).toBe(1);
    expect(proposals).toBe(1);
  });

  it("rejects signed invalid input before calling authorization or the execution store", async () => {
    const signing = await signingFixture();
    let authorizations = 0;
    let stores = 0;
    let executions = 0;
    const tool = defineTool<{ candidateId: string }, string>({
      name: "read_candidate",
      revision: "1",
      description: "Read an allowed candidate.",
      inputSchema: {
        type: "object",
        properties: { candidateId: { type: "string" } },
        required: ["candidateId"],
        additionalProperties: false,
      },
      execute() {
        executions += 1;
        return "candidate";
      },
    });
    const handler = createToolHandler({
      endpoint, issuer, jwks: signing.jwks,
      tools: [tool],
      executionStore: {
        run(_operationId, execute) {
          stores += 1;
          return execute();
        },
      },
      authorize() {
        authorizations += 1;
      },
    });
    const invocation = {
      ...fixtureInvocation(),
      toolId: "read-candidate",
      toolRevisionId: "read-candidate@1",
      toolName: "read_candidate",
      handlerRevision: "1",
      input: { candidateId: 42 },
    };
    const invalid = await handler(await signedRequest(signing.privateKey, invocation));
    expect(await invalid.json()).toMatchObject({ ok: false, error: { code: "invalid_tool_arguments" } });
    const unexpected = {
      ...invocation,
      operationId: "tool:turn_1:0:1",
      input: { candidateId: "candidate-1", extra: "not declared" },
    };
    const invalidExtra = await handler(await signedRequest(signing.privateKey, unexpected));
    expect(await invalidExtra.json()).toMatchObject({ ok: false, error: { code: "invalid_tool_arguments" } });
    expect(authorizations).toBe(0);
    expect(stores).toBe(0);
    expect(executions).toBe(0);
  });

  it("requires the pinned endpoint and protocol envelope", async () => {
    const signing = await signingFixture();
    const handler = createToolHandler({
      endpoint,
      issuer,
      jwks: signing.jwks,
      executionStore: createMemoryToolExecutionStore(),
      tools: [],
    });
    const invocation = fixtureInvocation();
    const queryRequest = await signedRequest(signing.privateKey, invocation);
    const withQuery = new Request(`${endpoint}?unexpected=1`, queryRequest);
    expect((await handler(withQuery)).status).toBe(404);

    const missingVersion = await signedRequest(signing.privateKey, invocation);
    missingVersion.headers.delete("CodeSpring-Agent-Tool-Version");
    expect((await handler(missingVersion)).status).toBe(400);
  });

  it("rejects a body changed after signing", async () => {
    const signing = await signingFixture();
    const handler = createToolHandler({
      endpoint,
      issuer,
      jwks: signing.jwks,
      executionStore: createMemoryToolExecutionStore(),
      tools: [],
    });
    const invocation = fixtureInvocation();
    const request = await signedRequest(signing.privateKey, invocation, {
      ...invocation,
      input: { customerId: "cus_tampered" },
    });
    const response = await handler(request);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: {
        code: "invalid_tool_authorization",
        message: "Tool authorization is invalid",
      },
    });
  });

  it("passes only verified session and end-user identity to the tool", async () => {
    const signing = await signingFixture();
    let executed = false;
    const tool = defineTool<{ customerId: string }, string>({
      name: "lookup_customer",
      revision: "2026-08-30.1",
      description: "Look up a customer by ID.",
      inputSchema: {
        type: "object",
        properties: { customerId: { type: "string" } },
        required: ["customerId"],
        additionalProperties: false,
      },
      execute(_input, context) {
        executed = true;
        expect(context.sessionId).toBe("00000000-0000-4000-8000-000000000001");
        expect(context.externalUserId).toBe("customer-user-1");
        return "ok";
      },
    });
    const handler = createToolHandler({
      endpoint, issuer, jwks: signing.jwks,
      executionStore: createMemoryToolExecutionStore(), tools: [tool],
    });
    const invocation = {
      ...fixtureInvocation(),
      sessionId: "00000000-0000-4000-8000-000000000001",
      externalUserId: "customer-user-1",
    };
    const wrongClaim = await handler(await signedRequest(
      signing.privateKey, invocation, invocation,
      { external_user_id: "customer-user-2" },
    ));
    expect(wrongClaim.status).toBe(401);
    const incompleteInvocation: CustomerToolInvocation = { ...invocation };
    delete incompleteInvocation.externalUserId;
    const incompleteBody = await handler(await signedRequest(
      signing.privateKey, invocation, incompleteInvocation,
    ));
    expect(incompleteBody.status).toBe(400);
    expect(executed).toBe(false);
    const accepted = await handler(await signedRequest(signing.privateKey, invocation));
    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toMatchObject({ ok: true, output: "ok" });
    expect(executed).toBe(true);
  });

  it("exposes generic signed session and subject claims without legacy body identity", async () => {
    const signing = await signingFixture();
    let received: { sessionId: string | undefined; subjectId: string | undefined; externalUserId: string | undefined } | undefined;
    const tool = defineTool<{ customerId: string }, string>({
      name: "lookup_customer",
      revision: "2026-08-30.1",
      description: "Look up a customer by ID.",
      inputSchema: {
        type: "object",
        properties: { customerId: { type: "string" } },
        required: ["customerId"],
        additionalProperties: false,
      },
      execute(_input, context) {
        received = {
          sessionId: context.sessionId,
          subjectId: context.subjectId,
          externalUserId: context.externalUserId,
        };
        return "ok";
      },
    });
    const handler = createToolHandler({
      endpoint, issuer, jwks: signing.jwks,
      executionStore: createMemoryToolExecutionStore(), tools: [tool],
    });
    const invocation = fixtureInvocation();
    const claims = {
      agent_session_id: "00000000-0000-4000-8000-000000000001",
      subject_id: "opaque-user-1",
    };
    const accepted = await handler(await signedRequest(signing.privateKey, invocation, invocation, claims));
    expect(accepted.status).toBe(200);
    expect(received).toEqual({
      sessionId: claims.agent_session_id,
      subjectId: claims.subject_id,
      externalUserId: undefined,
    });

    const wrongClaim = await handler(await signedRequest(signing.privateKey, {
      ...invocation,
      operationId: "tool:turn_1:0:1",
      sessionId: "00000000-0000-4000-8000-000000000001",
      externalUserId: "customer-user-1",
    }, undefined, {
      agent_session_id: "00000000-0000-4000-8000-000000000002",
    }));
    expect(wrongClaim.status).toBe(401);

    const malformedClaim = await handler(await signedRequest(signing.privateKey, {
      ...invocation, operationId: "tool:turn_1:0:2",
    }, undefined, { agent_session_id: "not-a-session" }));
    expect(malformedClaim.status).toBe(401);

    const orphanedSubject = await handler(await signedRequest(signing.privateKey, {
      ...invocation, operationId: "tool:turn_1:0:3",
    }, undefined, { subject_id: "opaque-user-1" }));
    expect(orphanedSubject.status).toBe(401);
  });

  it("supports local execution without an HTTP round trip", async () => {
    let localIdentity: { sessionId: string | undefined; subjectId: string | undefined; externalUserId: string | undefined } | undefined;
    const add = defineTool<{ left: number; right: number }, number>({
      name: "add",
      revision: "1",
      description: "Add two integers.",
      inputSchema: {
        type: "object",
        properties: {
          left: { type: "integer" },
          right: { type: "integer" },
        },
        required: ["left", "right"],
        additionalProperties: false,
      },
      execute(input, context) {
        localIdentity = {
          sessionId: context.sessionId,
          subjectId: context.subjectId,
          externalUserId: context.externalUserId,
        };
        return input.left + input.right;
      },
    });

    await expect(executeToolLocally(add, { left: 2, right: 3 }, {
      sessionId: "00000000-0000-4000-8000-000000000001",
      subjectId: "opaque-user-1",
      externalUserId: "customer-user-1",
    })).resolves.toBe(5);
    expect(localIdentity).toEqual({
      sessionId: "00000000-0000-4000-8000-000000000001",
      subjectId: "opaque-user-1",
      externalUserId: "customer-user-1",
    });
    await expect(executeToolLocally(add, { left: 2.5, right: 3 })).rejects.toMatchObject({
      code: "invalid_tool_arguments",
    });
  });
});

function fixtureInvocation(): CustomerToolInvocation {
  return {
    schemaVersion: 1,
    operationId: "tool:turn_1:0:0",
    tenantId: "tenant_1",
    environmentId: "production",
    agentRevisionId: "support@7",
    toolId: "customer-lookup",
    toolRevisionId: "customer-lookup@3",
    toolName: "lookup_customer",
    handlerRevision: "2026-08-30.1",
    input: { customerId: "cus_123" },
  };
}

async function signingFixture() {
  const pair = await generateKeyPair("ES256", { extractable: true });
  const publicJwk = await exportJWK(pair.publicKey);
  return {
    privateKey: pair.privateKey,
    jwks: {
      keys: [{ ...publicJwk, kid: "test-v1", alg: "ES256", use: "sig" }],
    },
  };
}

async function signedRequest(
  privateKey: CryptoKey,
  signedInvocation: CustomerToolInvocation,
  requestInvocation: CustomerToolInvocation = signedInvocation,
  claimOverrides: Record<string, unknown> = {},
): Promise<Request> {
  const signedBody = JSON.stringify(signedInvocation);
  const requestBody = JSON.stringify(requestInvocation);
  const token = await new SignJWT({
    body_sha256: await sha256Base64Url(signedBody),
    operation_id: signedInvocation.operationId,
    tenant_id: signedInvocation.tenantId,
    environment_id: signedInvocation.environmentId,
    agent_revision_id: signedInvocation.agentRevisionId,
    tool_id: signedInvocation.toolId,
    tool_revision_id: signedInvocation.toolRevisionId,
    tool_name: signedInvocation.toolName,
    handler_revision: signedInvocation.handlerRevision,
    ...(signedInvocation.sessionId === undefined ? {} : {
      session_id: signedInvocation.sessionId,
      external_user_id: signedInvocation.externalUserId,
    }),
    ...claimOverrides,
  })
    .setProtectedHeader({ alg: "ES256", kid: "test-v1", typ: "codespring-agent-tool+jwt" })
    .setIssuer(issuer)
    .setAudience(endpoint)
    .setSubject(`${signedInvocation.tenantId}:${signedInvocation.environmentId}`)
    .setJti(signedInvocation.operationId)
    .setIssuedAt()
    .setExpirationTime("30s")
    .sign(privateKey);
  return new Request(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "CodeSpring-Agent-Tool-JWT": token,
      "CodeSpring-Agent-Tool-Version": "1",
    },
    body: requestBody,
  });
}

async function sha256Base64Url(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Buffer.from(digest).toString("base64url");
}
