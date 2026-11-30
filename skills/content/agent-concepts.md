# Explain agent setup in product language

Use this skill when a person is unsure how instructions, skills, knowledge, memory or versions fit together. Match explanations to the task; do not turn setup into an agent-engineering lesson.

- Instructions define the job, tone and boundaries.
- Tools perform authorized reads or changes in another service.
- Hosted skills are reusable procedures attached to an agent. They can describe tool use but cannot grant access or install arbitrary code.
- Knowledge supplies shared reference material. A collection attached to an agent is not automatically filtered per end user.
- Conversation history belongs to a session and is bounded by context limits. A new session does not automatically load every earlier conversation with that person.
- A published version records an immutable configuration. Saving a draft, publishing, testing and selecting it in a live destination are separate outcomes. Existing conversations normally retain their starting configuration.

`use-agent skills` manages instructions for the external coding assistant. `use-agent agent-skills` manages hosted skill packages. Keep these namespaces distinct when explaining commands.

Use `use-agent explain agent AGENT_ID --json` to inspect the actual setup before describing what an agent can do. Report missing or unavailable information as such. The explanation is configuration evidence, not proof of a successful live turn.

When someone says training or memory, identify the intended change:

| Intent | Appropriate path |
| --- | --- |
| Change how it answers | Edit instructions or a reusable skill, then review the agent release |
| Supply business facts | Attach ready shared knowledge |
| Remember a fact for everyone | Reviewed Shared notes, where configured |
| Remember a private user preference | Partner-owned personal-memory integration |
| Improve the underlying model | A separate fine-tuning workflow, not these setup operations |

Load `knowledge-setup` for shared references and notes, `personal-memory` for per-user data, or `agent-release` for changing what is published. Shared notes have a reviewed per-turn update mechanism; ordinary knowledge and skills stay pinned by the agent release.

Do not claim that no platform data is used for training. CodeSpring Router has a separate disclosed example-collection policy and agreed business exclusions. Reference material and skills do not themselves fine-tune the model.
