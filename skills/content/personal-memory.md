# Integrate private memory for each person

Use this skill when an application should remember approved facts across conversations for each signed-in person. The SDK provides server helpers, not a hosted personal-memory database or a dashboard switch that partitions shared knowledge.

Import `createUserMemoryTools` and `createUserMemoryService` from `@codespring-app/use-agent/partner/tools`. Inspect their installed TypeScript interfaces before implementing a store. The application owns persistence, authentication, consent, authorization, quotas, retention and deletion.

The helper exposes `search_my_memory` and `propose_my_memory`. A proposal is pending until the authenticated application UI confirms the exact content, revision and digest through the service. Do not add an agent-callable confirmation tool or treat a model response as user consent.

Bind the signed tool session to current application identity through `resolveSubject`. The resolved account, workspace and subject must come from trusted application state. Tool arguments must not select the trusted user. Check current membership, consent, allowed agent and record access in the backend. Use a durable execution store and recheck exact result revisions through `assertReadable`, including cached deliveries.

`UserMemoryNamespace` contains `accountId`, `workspaceId` and `subjectId`. It does not automatically add agent or environment separation. Hosted subjects may span environments. Select separate test and production stores/endpoints from trusted configuration or enforce an equivalent store boundary, validate the signed environment, and decide explicitly which agents can use the records. One shared storage service can support many people only when every query and mutation enforces the intended namespace.

Use `createUserMemoryService` for authenticated proposal review, confirmation, listing and forgetting. Implement atomic, idempotent store operations with the supplied expected revision, digest and operation ID. Enforce storage and write limits in the same authoritative transaction. A helper callback does not make an arbitrary database adapter secure or transactional.

Validate these cases before real data:

- Two users in one workspace and the same external user in two workspaces cannot read each other through searches, direct IDs or replay.
- Test data and production data remain separate; unauthorized agents cannot reuse personal records.
- Revoked consent and deleted record revisions are denied on cached delivery.
- Duplicate confirmation does not duplicate a memory; stale approval fails.
- Private memory is not returned into a shared channel without a suitable authenticated recipient boundary.

For deletion, distinguish future memory retrieval from already delivered messages, conversation history, partner storage and backups. Do not promise immediate erasure everywhere. These helpers do not provide CLI memory CRUD; do not invent such commands. Load `customer-tools` for the signed tool transport and `agent-release` to attach and publish the resulting authorized tools.
