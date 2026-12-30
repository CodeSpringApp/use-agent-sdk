import type { AgentEvent } from "./types";

export interface AgentEventMergeResult {
  accepted: AgentEvent[];
  duplicateIds: number[];
  gap?: { expected: number; received: number };
}

/**
 * Maintains the durable cursor used by replay and live delivery.
 *
 * Live events must be contiguous: a skipped id may be an event still in flight,
 * so the caller repairs it by replaying. Replay pages come from the server's
 * durable log, which is authoritative, so they may skip ids: some runtime
 * versions left gaps that no event will ever fill.
 */
export class AgentEventBuffer {
  private ordered: AgentEvent[] = [];
  private currentCursor = 0;

  get cursor(): number {
    return this.currentCursor;
  }

  get events(): readonly AgentEvent[] {
    return this.ordered;
  }

  merge(incoming: readonly AgentEvent[], options: { durable?: boolean } = {}): AgentEventMergeResult {
    const accepted: AgentEvent[] = [];
    const duplicateIds: number[] = [];
    for (const event of incoming) {
      if (event.id <= this.currentCursor) {
        duplicateIds.push(event.id);
        continue;
      }
      const expected = this.currentCursor + 1;
      if (event.id !== expected && !options.durable) {
        return { accepted, duplicateIds, gap: { expected, received: event.id } };
      }
      this.ordered.push(event);
      this.currentCursor = event.id;
      accepted.push(event);
    }

    return { accepted, duplicateIds };
  }

  reset(): void {
    this.ordered = [];
    this.currentCursor = 0;
  }
}
