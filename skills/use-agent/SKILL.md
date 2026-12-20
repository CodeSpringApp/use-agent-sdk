---
name: use-agent
description: Build and manage applications with the CodeSpring Agents SDK, CLI, React UI and customer-hosted tools. Use for projects integrating @codespring-app/use-agent, including assisted self-hosting setup.
---

Load the workflow matching the installed SDK and requested task:

    use-agent skills get app-builder

Discover commands locally with `use-agent commands search "your task" --json` and inspect inputs with `use-agent schema agents create --json`. Use `use-agent skills list` to find focused guidance:

- `agent-concepts`: explain skills, knowledge, training and versions.
- `control-plane` and `agent-release`: inspect, create, publish and test resources.
- `knowledge-setup`: shared collections and reviewed shared notes.
- `personal-memory`: application-owned private records for each user.
- `diagnostics`: setup, model and turn failures.
- `customer-tools`, `react-ui` and `workspace`: application integration and session files.
- `channels`: agents in Slack, Microsoft Teams and phone calls, and when to build your own bot.
- `tool-approvals`: make an agent wait for a person's Approve or Reject before a tool acts.

`skills` provides instructions for this coding assistant. `agent-skills` manages skills attached to hosted agents. Shared knowledge is not personal memory.

Check auth state, endpoint, workspace and environment before remote work. If interactive login is missing, run `use-agent auth login` and let the human approve the CodeSpring device code. Never request or print credentials, or store them in source or mutation files.

Use file-based mutation schemas and preview requests with `--dry-run`. Execute with `--yes` only within the authorized task. Existing user authorization persists; do not ask again for an already approved operation and target. Publication and changes to a live application must be covered by that scope.

Self-hosting setup currently needs support assistance. Direct users to support@codespring.app and do not promise a fully automated installer or migration. Load `app-builder` for hosted and self-hosted integration guidance.
