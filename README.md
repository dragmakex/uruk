<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="web/public/logo-light.svg">
    <img src="web/public/logo-dark.svg" alt="Urukai" width="72" height="72">
  </picture>
</p>

<h1 align="center">Urukai</h1>

<p align="center">
  An autonomous research engine that runs on your machine and shows its work.
</p>

<p align="center">
  <a href="#get-started"><strong>Get started</strong></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="#documentation">Documentation</a>
</p>

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/landing-dark.webp">
  <img src="docs/assets/readme/landing-light.webp" alt="The Urukai home screen. A Supervisor stands at the centre of six specialist agents: Generation, Reflection, Ranking, Proximity, Evolution and Meta-review." width="100%">
</picture>
</p>

Give Urukai a research goal. A Supervisor and six specialist agents draft
hypotheses, review them, and rank them in a tournament. You watch it happen,
then read a report built from the records the run kept.

## What you can do

**Start from a question.** Describe the goal, attach files or links, and set a
budget. That is the whole setup.

**Watch the work.** The live view shows which agent is active, what it
recorded, and which candidates lead as comparisons come in.

**Read a report you can check.** Each run explains its leading ideas: how they
work, what trying them would involve, and what to read. Download it as
Markdown, PDF, or structured JSON.

**Inspect every source.** The library lists what each run read, passage by
passage, and says when a source was abstract-only or could not be read.

## You set the limits

One form defines a run: the goal, how candidates are compared, the budget, and
the sources. Network retrieval and literature search stay off until you turn
them on.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/run-specification-dark.webp">
  <img src="docs/assets/readme/run-specification-light.webp" alt="The run specification form, with sections for the research goal, ranking, guidance, budget, sources and network grants." width="100%">
</picture>
</p>

## Autonomous runs

After launch there is no confirmation step. The supervisor narrows exploration
when a branch and its initial screen cannot both fit the remaining calls and
rounds. It keeps the original question, permissions and report reserve. A failed
screen leaves a record, not a finding. You can still cancel a run.

Temporary capacity limits queue the work. Recovery resumes automatically;
restarting the service reopens the durable queue. Unknown external actions are
not repeated. [Routing and policy selection](docs/WEB.md#autonomous-research)
explain the optional alternate connection and how prior runs influence new ones.

## How a run works

A run is a loop, not a pipeline. The Supervisor reads the current records and
picks the next useful work. Each result is committed before it can influence
anything else, and feedback from Meta-review reaches later prompts. Up to four
tasks run in parallel.

| Role | What it does |
| --- | --- |
| Supervisor | Plans research, allocates work and checks stopping conditions |
| Generation | Drafts literature-grounded ideas, alone or through simulated debate |
| Reflection | Reviews each idea, from a quick screen to deep verification |
| Ranking | Compares ideas in pairs and keeps an Elo ranking |
| Proximity | Groups related ideas and flags duplicates |
| Evolution | Refines reviewed ideas into new, linked candidates |
| Meta-review | Summarises recurring critiques and writes the final overview |

A run ends when its rounds or model calls are spent, when no useful work
remains, or when you stop it. Stopping keeps everything recorded so far and
still exports a report, labelled partial.

The architecture follows Gottweis et al.,
[Towards an AI co-scientist](https://arxiv.org/abs/2502.18864) (2025) and
[Accelerating scientific discovery with Co-Scientist](https://doi.org/10.1038/s41586-026-10644-y)
(2026). The Rust runtime and the evidence provenance model are Urukai's own.

## Get started

You need Rust (the toolchain is pinned in `rust-toolchain.toml`),
[Bun](https://bun.sh), and an OpenAI-compatible model endpoint such as Ollama.

Point Urukai at a model with a `.env` file in the directory you start the
engine from:

```sh
URUK_PROVIDER_URL=http://localhost:11434/v1
URUK_MODEL=qwen3.5:9b
```

Then start the engine and the app:

```sh
cargo run --release -- serve              # the engine, on 127.0.0.1:7913
cd web && bun install && bun run dev      # the app, in a second terminal
```

Open <http://localhost:3000> and choose **Start research**.

No model yet? Skip the `.env` file. Runs complete against an offline stand-in
that analyses nothing and says so in the report.

API keys, key pools, request pacing and timeouts are covered in the
[engine reference](docs/ENGINE.md#configure-a-model).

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

Reports are built from stored records, so exporting one never calls a model.

## Careful by default

**Local first.** The engine binds to `127.0.0.1`. A browser is identified by
one anonymous cookie, and there are no accounts.

**Offline unless you say otherwise.** Supplied links are fetched only with the
network grant. Literature search is a separate grant, and every query it sends
is printed in the report.

**Honest about what was read.** Each source is recorded as full text, abstract
only, metadata only, or unavailable, and the report repeats it.

**Ranking is not proof.** Elo orders candidates under one rubric. It is never
presented as a probability or as confirmation.

**Durable.** A task's records and its budget commit together, so a crash or
restart resumes without duplicates.

Before you expose Urukai beyond your own machine, read
[Security](docs/WEB.md#security-read-this-first).

## Use it from code

Every screen is backed by a JSON API, so another program can drive a run.

```sh
curl -c jar -b jar -X POST localhost:7913/api/runs \
     -H 'content-type: application/json' \
     -d '{"goal": "Find competing explanations for this anomaly"}'
curl -b jar localhost:7913/api/runs/<id>/report
```

The cookie jar is the identity: a client sees only the runs it started. The
full surface is in [API surface](docs/WEB.md#api-surface).

## Develop

```sh
cargo fmt --check
cargo clippy --all-targets --locked -- -D warnings
cargo test --locked          # no network, no API key, no paid model
cd web && bun run check      # lint, typecheck, tests, build
```

The engine is Rust with SQLite. The app is Next.js and React. Tests that need
an OS sandbox skip themselves where none is available.

```
src/records/   data contracts
src/store/     SQLite persistence and the single write path
src/agents/    the roles, their typed outputs, and the Supervisor
src/prompts/   versioned prompt templates (assets in prompts/)
src/provider/  the OpenAI-compatible adapter
src/runtime/   scheduler, limits, executor
src/search/    passages, connectors, deduplication, rank fusion
src/tools/     ingestion, PDF and HTML extraction, contained execution
src/report/    deterministic export
src/web/       the HTTP API
web/           the Next.js app
```

## Documentation

| Guide | Covers |
| --- | --- |
| [Web app and API](docs/WEB.md) | Security, the run queue, the API surface, deployment |
| [Engine reference](docs/ENGINE.md) | Model configuration, guarantees, verification runs |
| [Specification](docs/SPEC.md) | The full design |
| [Literature discovery](docs/LITERATURE.md) | Query planning, deduplication, ranking |
| [Diagnostics](docs/DIAGNOSTICS.md) | Request logs and operator queries |
| [Frontend](web/README.md) | Commands, layout, accessibility, testing |

The name joins Uruk, the city of Gilgamesh, where writing and record-keeping
began, with AI.
