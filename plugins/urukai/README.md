# Urukai

Use the research workflow inside your agent. No setup hooks, external model configuration or background service. Review the [skill](skills/urukai/SKILL.md) before installing. The repository hosts the marketplaces below; no default directory is required.

### Claude Code

```text
/plugin install urukai --marketplace dragmakex/uruk
```

On versions before 2.1.275, enter these separately instead:

```text
/plugin marketplace add dragmakex/uruk
/plugin install urukai@urukai
```

### Codex

```sh
codex plugin marketplace add dragmakex/uruk
codex plugin add urukai@urukai
```

### GitHub Copilot CLI

```sh
copilot plugin marketplace add dragmakex/uruk
copilot plugin install urukai@urukai
```

Or without registering the marketplace (deprecated by GitHub):

```sh
copilot plugin install dragmakex/uruk:plugins/urukai
```

### Oh My Pi

```sh
omp plugin marketplace add dragmakex/uruk
omp plugin install urukai@urukai
```

### Pi

```sh
pi install git:github.com/dragmakex/uruk
```

### Other agents

Install just the skill with Node.js. Choose your agent when prompted, or append `-a opencode`, `-a cursor`, `-a hermes-agent` or `-a gemini-cli`.

```sh
npx skills add dragmakex/uruk --skill urukai
```

### Run research

In a new session ask: “Use Urukai at medium depth to compare two explanations for urban heat islands. Cite the evidence.” The Supervisor checks competing predictions, objections and sources before reporting. Give it public material or documents you are authorized to share with the host. Without search, supply the evidence yourself. With no delegation, the same roles run as sequential checks. Only hosts that read the `agents/` directory register the eight specialist definitions separately.

The plugin relies on host permissions and usage limits. It does not start the separate local engine or enforce its budgets. Remove it through your host’s plugin or skill manager.
