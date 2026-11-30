# Set up an agent with your coding assistant

The Use Agent CLI can create a saved model, a hosted skill, shared reference material and an agent, then publish and test an exact version. This guide uses synthetic data and an existing provider connection. It does not connect a live customer application or create private personal memory.

Your coding assistant can run these steps for you. You choose the workspace and the intended changes; the assistant prepares the files, checks the results and returns a reviewable agent version. Keep credentials in the existing secret store or interactive login, never in these files.

## Start with the installed version

This workflow requires `@codespring-app/use-agent` 0.23.0 and a runtime that exposes the corresponding management routes. Install it in your project using its normal package manager, then use the project CLI. The examples below use `use-agent` as the command name.

```text
use-agent auth login
use-agent auth status --json
use-agent context --json
use-agent doctor --live --json
use-agent capabilities --json
use-agent skills get app-builder
use-agent commands search "create an agent" --json
```

Complete device approval in the browser. Check the reported endpoint, workspace and environment before continuing. A local login or doctor result is not proof that every provider works. A missing runtime route must be reported as a compatibility gap, not worked around through private APIs.

`use-agent skills` supplies guidance for your coding assistant. `use-agent agent-skills` manages reusable procedures attached to your hosted agents.

## Choose a model from an existing provider

```text
use-agent providers list --json
use-agent models discover --connection CONNECTION_ID --query haiku --json
use-agent models validate --connection CONNECTION_ID --model EXACT_PROVIDER_MODEL_ID --json
use-agent schema models create --json
```

Replace the uppercase placeholders with values returned by your workspace. Select a model that is listed, permitted and supported. Model validation is metadata-only; it does not run inference or prove provider quota. Follow returned cursors if more results exist.

Use the returned context and output limits when preparing the model. A provider model ID identifies the upstream model; the saved profile ID is the name your agent will use.

## Prepare one set of setup files

Create a local directory for these files. They contain configuration and synthetic content only. Choose unique IDs if these names already exist. For an existing agent, inspect it and use a draft update instead of overwriting it.

The following Node script produces complete JSON bodies with stable operation IDs. Fill in the selected connection and exact provider model, plus its verified limits. Run the script once for this setup intent. Keep the generated files unchanged if a request needs to be retried.

```js
// prepare-agent-setup.mjs
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";

const connectionId = "REPLACE_WITH_CONNECTION_ID";
const providerModel = "REPLACE_WITH_EXACT_PROVIDER_MODEL_ID";
const contextTokens = 200000; // Replace with the selected model metadata.
const maxOutputTokens = 2048; // Must be within its output limit and below contextTokens.
const modelId = "setup-demo-model";
const skillId = "setup-demo-style";
const knowledgeId = "setup-demo-reference";
const agentId = "setup-demo";

if (connectionId.startsWith("REPLACE_") || providerModel.startsWith("REPLACE_")) {
  throw new Error("Choose the provider connection and exact supported model first");
}

const write = (file, body) => writeFileSync(
  file, JSON.stringify({ operationId: randomUUID(), ...body }, null, 2) + "\n",
);

write("model.json", {
  profileId: modelId,
  displayName: "Setup demo model",
  initialRevision: {
    providerConnectionId: connectionId,
    providerModel,
    contextWindowTokens: contextTokens,
    defaultMaxOutputTokens: maxOutputTokens,
  },
});

const skill = `---
name: ${skillId}
description: Write concise answers for the setup demonstration.
---

Use this procedure when a setup demonstration needs a concise answer.
Answer the question directly. Keep a requested exact test phrase unchanged.
`;
write("skill.json", {
  package: { files: [{
    path: "SKILL.md",
    contentBase64: Buffer.from(skill, "utf8").toString("base64"),
    mediaType: "text/markdown",
  }] },
});

write("knowledge.json", {
  knowledgeBaseId: knowledgeId,
  displayName: "Setup demo reference",
  description: "Synthetic shared reference material for a setup test.",
  provider: { kind: "files" },
});
write("source.json", {
  displayName: "Demo support hours",
  content: "# Demo support hours\n\nThe fictional demo team opens at 09:00 UTC.\n",
});

write("agent.json", {
  agentId,
  displayName: "Setup demo",
  description: "A synthetic agent for verifying setup.",
  instructions: "Help with the setup demonstration. Use the reference material for factual questions. If asked for an exact readiness phrase, return that phrase exactly.",
  modelProfileId: modelId,
  toolIds: [],
  mcpServers: [],
  skillIds: [skillId],
  knowledgeBaseIds: [knowledgeId],
  maxModelSteps: 3,
  maxToolCalls: 4,
});
write("publish.json", {});
```

```text
node prepare-agent-setup.mjs
use-agent schema agent-skills create --json
use-agent schema knowledge create --json
use-agent schema knowledge add-source --json
use-agent schema agents create --json
```

Inspect the files and command schemas. `operationId` identifies one intended change; use the same body and operation ID only for retries of that change. A different change needs a new operation ID.

## Create the model, skill and shared knowledge

Preview each request, then execute it within the authorized scope:

```text
use-agent models create --file model.json --dry-run --json
use-agent models create --file model.json --yes --json
use-agent agent-skills create --file skill.json --dry-run --json
use-agent agent-skills create --file skill.json --yes --json
use-agent knowledge create --file knowledge.json --dry-run --json
use-agent knowledge create --file knowledge.json --yes --json
use-agent knowledge add-source setup-demo-reference --file source.json --dry-run --json
use-agent knowledge add-source setup-demo-reference --file source.json --yes --json
use-agent knowledge get setup-demo-reference --json
use-agent knowledge search setup-demo-reference --query "demo support hours" --limit 6 --json
```

Stop at a failed operation and resolve its reported cause before continuing. A dry run prints the request without sending it. It is not server validation or a persisted plan. A provider or resource can change after the preview.

The reference content is shared with everyone allowed to use the attached agent. It is not split by user. File-based collections are supported by this CLI flow; initial Renketsu connections and reviewed Shared notes use the dashboard.

## Create, inspect and publish the agent

```text
use-agent agents create --file agent.json --dry-run --json
use-agent agents create --file agent.json --yes --json
use-agent explain agent setup-demo --json
use-agent agents publish setup-demo --file publish.json --dry-run --json
use-agent agents publish setup-demo --file publish.json --yes --json
use-agent agents get setup-demo --json
```

Read the exact published revision from the result. Do not assume that the revision is `@1` or substitute a latest alias. Review the attached model, skill and knowledge before testing.

For an existing agent, `agents update AGENT_ID --file draft.json` changes the draft. Read its current fields and preserve unrelated settings before preparing that body. Publishing the hosted skill alone does not change an existing published agent.

## Verify the exact version

Replace `AGENT_ID@REVISION` with the full revision returned above:

```text
use-agent test agent AGENT_ID@REVISION --message "Reply exactly SETUP_READY" --expect SETUP_READY --timeout 60 --yes --json
```

The command creates a session and a model turn. Normal usage and provider charges may apply. Inspect the terminal result rather than treating request acceptance as success. Generated response content is omitted by default; use `--include-output` only when appropriate. The result includes timing fields and whether the expected response matched. The timeout defaults to 60 seconds and cannot exceed 300 seconds. This verifies a basic response, not every permission, tool or knowledge path.

To verify the shared reference, run a separate bounded test asking when the fictional demo team opens. Check the answer and any available retrieval evidence. Use the specific scenario your application needs before real data or users are introduced.

Open the `dashboardUrl` returned by `explain agent` to review the agent in the dashboard. Confirm the same workspace and environment as the verified CLI context. For self-hosted deployments, use the dashboard address supplied by that deployment when no link is returned. Publishing does not switch a channel or an application that still calls another revision, and existing conversations normally keep their original version.

Your completion message should state the workspace/environment, exact revision, test result and dashboard link. Do not claim that a customer application is live until its own integration has been verified.

## When you need more

| Task | Guidance |
| --- | --- |
| Understand skills, versions and training | `use-agent skills get agent-concepts` |
| Add or update shared references | `use-agent skills get knowledge-setup` |
| Remember private facts for each person | `use-agent skills get personal-memory` |
| Publish a change or verify a release | `use-agent skills get agent-release` |
| Investigate setup, model or turn errors | `use-agent skills get diagnostics` |
| Build signed application tools | `use-agent skills get customer-tools` |

Private memory needs a partner-owned store and authenticated, subject-bound integration. The SDK helpers do not automatically separate agents or environments, and a shared knowledge collection is not a replacement. There is no CLI personal-memory database or generic setup plan/apply service in this release.

Use Agent supports managed hosting and assisted self-hosting. Contact support@codespring.app for self-hosting setup. An application may run on Vercel or another host while connecting to the runtime from its trusted backend; that does not make runtime installation or migration fully automatic.
