# Build a CodeSpring Agents application

Use the installed `@codespring-app/use-agent` package and CLI schemas as the API source of truth. Begin with the requested outcome and inspect existing application wiring before creating duplicate resources.

1. Check `use-agent auth status --json`, verify the target with `use-agent context --json`, and run `use-agent doctor --live --json`. If login is missing, use `use-agent auth login` and let the human approve the displayed device code. Never ask for a pasted credential.
2. Use `use-agent commands search "create an agent" --json` and `use-agent schema agents create --json` to discover supported operations. Load `control-plane` or `agent-release` for setup and publication. Use `agent-concepts` for plain-language explanations.
3. Reuse an appropriate saved model or create one from a preconnected provider using the model schema. Inspect provider discovery and compatibility; do not assume every listed model is selectable.
4. Create or update the intended hosted skill and agent draft through file-based CLI mutations. Preview with `--dry-run`, then execute with `--yes` within the user-authorized scope. Preserve mutation files and operation IDs for retries. Do not overwrite unrelated changes.
5. Define application references with `createAgent({ id, revision })` using the exact published revision. An SDK reference does not itself publish an agent. Model routing uses saved model profile IDs, never provider credentials in application code.
6. Use `createClient` in trusted server code. Mint short-lived, user-bound browser tokens on the server and use `@codespring-app/use-agent/react` in the browser. Load `customer-tools` for signed tool handlers and `react-ui` for conversation UI.
7. Publish and run a bounded synthetic test through `use-agent test agent ID@REVISION --message TEXT --expect TEXT --timeout 60 --yes --json`. Report the terminal result, exact revision and dashboard link. Connecting or switching a live application is a separate target change and must be within scope.

File-based shared knowledge creation, source management and search are available through `knowledge`; initial Renketsu connections and Shared notes use the dashboard. Load `knowledge-setup`. For private facts across conversations, load `personal-memory`; shared reference collections do not split automatically per user.

For persistent session files or the experimental Codex workbench, load `workspace` and check deployment capabilities. For personal ChatGPT plan access, inspect eligibility and connection mode there before offering it. The internal local-registration mode uses CLI consent on the browser computer; subsequent API/SDK calls run on the server. Do not imply a hosted callback or automatic API-billing fallback.

CodeSpring Agents supports managed hosting and self-hosting in customer-owned infrastructure. An application can run separately, for example on Vercel, while connecting to the runtime from trusted server code. For self-hosting setup, direct the user to support@codespring.app. Setup requires assistance from the support team; do not promise automated installation or migration. A self-hosting requirement does not require building a replacement agent runtime.
