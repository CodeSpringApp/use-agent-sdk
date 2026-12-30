import { describe, expect, test } from "bun:test";
import { SessionStore } from "../src/react";
import { AgentError } from "../src/client";
import type { AgentConnection, AgentConnectionOptions, AgentEvent, SessionSnapshot } from "../src/types";

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function event(id: number, type: string, turnId = "turn-1"): AgentEvent {
  return { schemaVersion: 1, id, sessionId: "session-1", turnId, attempt: 1, type, createdAt: new Date(id * 1000).toISOString(), data: {} } as AgentEvent;
}

/** A fake session: durable log, snapshot reads and sockets the test drives. */
function fakeSession(log: AgentEvent[] = []) {
  const calls = { get: 0, events: [] as number[], connect: [] as number[], closed: 0 };
  let socket: (AgentConnectionOptions & { connection: AgentConnection }) | null = null;
  let failGet: Error | null = null;
  const snapshotOf = (): SessionSnapshot => {
    const turns = new Map<string, SessionSnapshot["turns"][number]>();
    for (const e of log) {
      const status = ({ "turn.queued": "queued", "turn.started": "running", "turn.completed": "completed" } as const)[e.type as "turn.queued"];
      if (status && e.turnId) turns.set(e.turnId, { id: e.turnId, status, attempt: 1, createdAt: e.createdAt, updatedAt: e.createdAt });
    }
    return { sessionId: "session-1", agentRevisionId: "a@1", createdAt: "", updatedAt: "", cursor: log.at(-1)?.id ?? 0, turns: [...turns.values()] } as SessionSnapshot;
  };
  const session = {
    id: "session-1",
    async get() { calls.get += 1; if (failGet) throw failGet; return snapshotOf(); },
    async events(after: number) { calls.events.push(after); return { events: log.filter((e) => e.id > after), hasMore: false, cursor: log.at(-1)?.id ?? after }; },
    // Behaves like the real client: an aborted signal rejects or closes, and close() reports onClose.
    async connect(options: AgentConnectionOptions) {
      calls.connect.push(options.after ?? 0);
      if (options.signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
      let open = true;
      const close = () => {
        if (!open) return;
        open = false;
        calls.closed += 1;
        if (socket?.connection === connection) socket = null;
        options.onClose?.({} as CloseEvent);
      };
      const connection: AgentConnection = { cursor: options.after ?? 0, close };
      options.signal?.addEventListener("abort", close, { once: true });
      socket = { ...options, connection };
      setTimeout(() => { if (open) options.onReplayComplete?.(options.after ?? 0); }, 0);
      return connection;
    },
    async submit() { return { sessionId: "session-1", turnId: "turn-2", status: "queued", cursor: 0, duplicate: false }; },
    async cancel() {},
  };
  return {
    session, calls,
    append(e: AgentEvent) { log.push(e); },
    push(e: AgentEvent) { log.push(e); socket?.onEvent(e); },
    closeSocket() { socket?.connection.close(); },
    get open() { return socket !== null; },
    failNextGet(error: Error | null) { failGet = error; },
  };
}

function storeFor(fake: ReturnType<typeof fakeSession>) {
  const store = new SessionStore(fake.session as never);
  const unsubscribe = store.subscribe(() => {});
  return { store, unsubscribe, state: () => store.getSnapshot() };
}

describe("session store", () => {
  test("goes live after one snapshot, one replay and one socket", async () => {
    const fake = fakeSession([event(1, "turn.queued"), event(2, "turn.started"), event(3, "turn.completed")]);
    const { state } = storeFor(fake);
    await tick(20);
    expect(state().connection).toBe("live");
    expect(state().snapshot?.turns[0]?.status).toBe("completed");
    expect(fake.calls).toMatchObject({ get: 1, events: [0], connect: [3], closed: 0 });
    expect(fake.open).toBe(true);
    // Still live a while later: nothing tore down the socket it just opened.
    await tick(600);
    expect(state().connection).toBe("live");
    expect(fake.calls.connect).toEqual([3]);
  });

  test("submitting shows the turn at once and does not re-sync", async () => {
    const fake = fakeSession([event(1, "turn.queued"), event(2, "turn.completed")]);
    const { store, state } = storeFor(fake);
    await tick(20);
    store.noteSubmitted(await fake.session.submit() as never);
    expect(state().snapshot?.turns.find((t) => t.id === "turn-2")?.status).toBe("queued");
    fake.push(event(3, "turn.queued", "turn-2"));
    fake.push(event(4, "turn.started", "turn-2"));
    fake.push(event(5, "turn.completed", "turn-2"));
    await tick(30);
    expect(state().snapshot?.turns.find((t) => t.id === "turn-2")?.status).toBe("completed");
    expect(fake.calls).toMatchObject({ get: 1, connect: [2] });
  });

  test("publishes a burst of live events once per frame", async () => {
    const fake = fakeSession([event(1, "turn.queued")]);
    const store = new SessionStore(fake.session as never);
    let notified = 0;
    store.subscribe(() => { notified += 1; });
    await tick(20);
    notified = 0;
    for (let id = 2; id < 52; id++) fake.push(event(id, "message.delta"));
    await tick(30);
    expect(store.getSnapshot().events).toHaveLength(51);
    expect(notified).toBe(1);
  });

  test("reconnects from its cursor after the socket closes", async () => {
    const fake = fakeSession([event(1, "turn.queued")]);
    const { state } = storeFor(fake);
    await tick(20);
    fake.append(event(2, "turn.completed"));
    fake.closeSocket();
    expect(state().connection).toBe("reconnecting");
    await tick(700);
    expect(state().connection).toBe("live");
    expect(fake.calls.events).toEqual([0, 1]);
    expect(state().snapshot?.turns[0]?.status).toBe("completed");
  });

  test("ignores a sync that finishes after the last subscriber left", async () => {
    const fake = fakeSession([event(1, "turn.queued")]);
    const { unsubscribe, state } = storeFor(fake);
    unsubscribe();
    await tick(20);
    expect(state().connection).toBe("idle");
    expect(fake.calls.connect).toEqual([]);
  });

  test("stops retrying on a permanent error", async () => {
    const fake = fakeSession();
    fake.failNextGet(new AgentError("Session not found", 404, "session_not_found"));
    const { state } = storeFor(fake);
    await tick(20);
    expect(state()).toMatchObject({ status: "error", connection: "closed" });
    await tick(700);
    expect(fake.calls.get).toBe(1);
  });
});
