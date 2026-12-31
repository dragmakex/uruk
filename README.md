# Urukai

The Urukai plugin helps your coding agent compare hypotheses and write a report with citations.

## Install the plugin

In Claude Code 2.1.275 or later, run:

```text
/plugin install urukai --marketplace dragmakex/uruk
```

[Other agents and older versions of Claude Code](plugins/urukai/README.md) · [Install instructions on urukai.app](https://urukai.app/)

The plugin uses your agent's model, tools, and permissions. You don't need the local engine.

## Ask a research question

In a new session, try this prompt:

> Use Urukai to compare two explanations for urban heat islands. Cite the evidence for each.

If your agent can't search, include your sources in the prompt.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/landing-dark.webp">
  <img src="docs/assets/readme/landing-light.webp" alt="The Supervisor with six animal scientists." width="100%">
</picture>

[Optional local engine](docs/ENGINE.md) · [MCP integrations](integrations/README.md) · [Specification](docs/SPEC.md) · [Dream-RSI](docs/DREAM.md)
