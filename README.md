<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="web/public/logo-light.svg">
    <img src="web/public/logo-dark.svg" alt="Urukai" width="72" height="72">
  </picture>
</p>

<h1 align="center">Urukai</h1>

<p align="center">
  Compare hypotheses, check sources and get a cited report in your coding agent.
</p>

<p align="center">
  <a href="#get-started"><strong>Get started</strong></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="#use-it-from-any-agent">Agents</a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="#documentation">Documentation</a>
</p>

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/landing-dark.webp">
  <img src="docs/assets/readme/landing-light.webp" alt="The Supervisor with eight animal scientists." width="100%">
</picture>
</p>

## Get started

Paste this in Claude Code (2.1.275 or newer):

```text
/plugin install urukai --marketplace dragmakex/uruk
```

[Other agents and older clients](plugins/urukai/README.md) · [Install commands](https://urukai.app/)

Start a new session and ask: **Use Urukai to compare two explanations for urban heat islands. Cite the evidence.**

The plugin uses the model, tools and permissions in your session. No Urukai binary, API key or additional endpoint is needed. It works through the roles in one session if your host cannot delegate. The host controls cost and tool access.

## Optional local engine

The rest of this guide describes the separate Rust CLI and MCP server. Use this path for durable SQLite projects, enforced budgets, resumable runs, exports and Dream-RSI policy learning. Installing the plugin alone does not run the engine.

Give Urukai a research question. A deterministic supervisor coordinates six
specialist roles that draft hypotheses, screen and review them, rank them in a
tournament, and write a report from the records the run kept. There is no
server, no account and no hosted console: one SQLite file, one binary, and the
model endpoint you already have.

## What it does

**Runs by itself.** After `start` there is no approval step. The supervisor
narrows exploration to fit the remaining budget, protects the reviews and the
final report, and queues around temporary capacity limits. You can pause,
resume or cancel at any time.

**Reports you can check.** Every claim carries its provenance: which source
supports it, what was read, and what remains unknown. Exports are Markdown,
PDF, and structured JSON, built from stored records without calling a model.

**Knows what it read.** Each source is recorded as full text, abstract only,
metadata only, or unavailable — and the report repeats it.

**Stops on budget.** Logical model calls, physical requests, tokens, a
micro-USD ceiling and a wall-clock deadline are all enforced before each
request. Everything already recorded stays exported, labelled partial.

## Configure the engine

You need the `urukai` binary (or Rust, pinned in `rust-toolchain.toml`) and an
OpenAI-compatible model endpoint such as Ollama.

Point Urukai at a model in the environment you start it from:

```sh
export URUK_PROVIDER_URL=http://localhost:11434/v1
export URUK_MODEL=qwen3.5:9b
```

Then run research from any directory; state lives in `./.uruk`:

```sh
urukai start --question "Which mechanisms explain this anomaly?" \
             --depth high --max-calls 60
# {"run_id":"run_...","state":"queued",...}

urukai status  run_...      # progress, usage, controls
urukai pause   run_...      # stop new model requests
urukai resume  run_...      # continue within the same limits
urukai result  run_...      # the report and its artifact directory
```

Everything prints JSON, so scripts and agents consume it directly. `urukai
recover` resumes runs interrupted by a crash without overriding deliberate
pauses.

## The five depths

| Depth | Breadth | Rounds | Debate turns | Acquisitions |
| --- | --- | --- | --- | --- |
| `low` | 2 | 6 | 1 | 2 |
| `medium` | 3 | 12 | 2 | 4 |
| `high` | 4 | 24 | 3 | 8 |
| `extra-high` | 6 | 48 | 5 | 16 |
| `max` | 8 | 128 | 8 | 32 |

Depth sets how widely the run explores and how much review pressure each idea
receives. It never raises your hard limits: `--max-calls`, `--max-requests`,
`--max-tokens`, `--max-micro-usd` and `--deadline-seconds` are enforced
whatever the depth. Host-side ceilings (`URUK_MAX_CALLS` and friends) bound
what any run in this project may request.

## How a run works

A run is a loop, not a pipeline. The Supervisor reads the current records and
picks the next useful work. Each result is committed before it can influence
anything else, and feedback from Meta-review reaches later prompts.

| Role | What it does |
| --- | --- |
| Supervisor | Plans research, allocates work and checks stopping conditions |
| Generation | Drafts literature-grounded ideas, alone or through simulated debate |
| Reflection | Reviews each idea, from a quick screen to deep verification |
| Ranking | Compares ideas in pairs and keeps an Elo ranking |
| Proximity | Groups related ideas and flags duplicates |
| Evolution | Refines reviewed ideas into new, linked candidates |
| Meta-review | Summarises recurring critiques and writes the final overview |

A run ends when its rounds, calls or budget are spent, when no useful work
remains, or when you cancel it. Stopping keeps everything recorded so far and
still exports a report, labelled partial.

The exploration policy is [Dream-RSI](docs/DREAM.md): each finished run
records a world, and the next run's branching policy is revised against that
frozen history — no background trainer, no manual promotion, and policy
parameters only, never historical text injected into prompts.

The architecture follows Gottweis et al.,
[Towards an AI co-scientist](https://arxiv.org/abs/2502.18864) (2025) and
[Accelerating scientific discovery with Co-Scientist](https://doi.org/10.1038/s41586-026-10644-y)
(2026). The Rust runtime and the evidence provenance model are Urukai's own.

## Use it from any agent

Urukai speaks MCP over stdio, so hosts drive research as tools:

```sh
urukai mcp    # urukai_start, urukai_status, urukai_pause,
              # urukai_resume, urukai_cancel, urukai_result
```

Ready-made configurations for Hermes, Codex, Claude Code, OpenCode, Pi and
custom clients live in [`integrations/`](integrations/README.md), with a
real-client probe and a no-network fixture under
[`integrations/tests/`](integrations/tests/README.md).
[`docs/AGENT_INTEGRATIONS.md`](docs/AGENT_INTEGRATIONS.md) is the normative
contract.

The same actions are available as a Rust API (`uruk::local::Engine`) and as
optional native bindings:

```sh
cargo build --release --features python   # import urukai
cargo build --release --features napi     # require('urukai')
```

## What a run produces

```
<project>/runs/<run-id>/
  REPORT.md          the report, with claim provenance
  REPORT.pdf         the same report, rendered deterministically
  AGENT_REPORT.json  the full audit snapshot, for tools and agents
  manifest.json      versions, models, permissions, usage, artifact hashes
  research.jsonl     items, evidence, reviews, decisions, lineage
  sources.jsonl      source provenance, citation locators, search records
  works.jsonl        every work a literature search found
  tournament.jsonl   matches and ratings
  artifacts/         transcripts, logs and outputs, per task
```

## Careful by default

**Local first.** State is one SQLite file under `./.uruk`, mode 0700. No
listener, no cookie, no accounts. The only network traffic is the model
endpoint you configured, plus literature search when you explicitly enable it
(`--search` with `URUK_ALLOW_SEARCH=1`).

**Permissioned inputs.** Hosted files are read only through an explicit
`URUK_INPUT_DIR` allowlist; the path is canonicalized and enforced at the
boundary. Permissions are recorded in the manifest.

**Honest about uncertainty.** Screened-out candidates never enter findings;
they stay in the audit trail. Ranking is Elo ordering under one rubric, never
a probability.

**Durable.** A task's records and its budget commit together, so a crash
resumes without duplicates. Interrupted runs are recovered, not silently
dropped.

## Develop

```sh
cargo fmt --check
cargo clippy --all-targets --locked -- -D warnings
cargo test --locked          # no network, no API key, no paid model
cd web && bun run check      # the landing page: lint, typecheck, tests, build
```

```
src/records/    data contracts
src/store/      SQLite persistence and the single write path
src/agents/     the roles, their typed outputs, and the Supervisor
src/prompts/    versioned prompt templates (assets in prompts/)
src/provider/   the OpenAI-compatible adapter
src/runtime/    scheduler, limits, executor
src/search/     passages, connectors, deduplication, rank fusion
src/tools/      ingestion, PDF and HTML extraction
src/report/     deterministic export
src/local/      the local engine: CLI actions, MCP, metering, workers
src/bindings/   optional Python and Node native modules
src/bin/        the urukai executable
web/            the static landing page
integrations/   per-host agent configurations and probes
```

## Documentation

| Guide | Covers |
| --- | --- |
| [Agent integrations](docs/AGENT_INTEGRATIONS.md) | The MCP tool contract and every host |
| [Engine reference](docs/ENGINE.md) | Model configuration, guarantees, verification runs |
| [Specification](docs/SPEC.md) | The full design |
| [Dream-RSI policy](docs/DREAM.md) | Exploration-policy revision between runs |
| [Literature discovery](docs/LITERATURE.md) | Query planning, deduplication, ranking |
| [Diagnostics](docs/DIAGNOSTICS.md) | Request logs and operator queries |
| [Landing page](web/README.md) | Commands, layout, accessibility, testing |

The name joins Uruk, the city of Gilgamesh, where writing and record-keeping
began, with AI.