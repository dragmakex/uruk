# Agent integration contract — Urukai for agent hosts and coding agents

> **Path note:** this file is intended to live at `docs/AGENTS.md`. That exact
> write was blocked by a tooling gate (agent-instruction files need explicit
> user approval); the content is staged here unchanged — rename it once
> approved. Host-specific configuration lives in
> [`../integrations/`](../integrations/); tests live in
> [`../integrations/tests/`](../integrations/tests/).

Urukai is a portable, host-independent research engine: a deterministic Rust
supervisor that spawns probabilistic role workers, enforces the Co-Scientist
method, applies a versioned exploration policy and reserves a shared call
budget. It reads sources, forms hypotheses, reviews, ranks and reports — it
never runs code or executes user commands. Hermes, Codex, Claude Code,
OpenCode, Pi and custom agents are peer integration targets; no host defines
core behavior.

## Repository map

| Path | Contents |
|------|----------|
| `src/` | Rust engine: supervisor, runtime, agents, provider transport, tools, store, report |
| `web/` | Next.js web console (bun; the only frontend) |
| `migrations/`, `prompts/` | SQLite migrations (immutable once applied), runtime prompt templates |
| `docs/` | Product specification (`SPEC.md`), engine operator docs (`ENGINE.md`), web API (`WEB.md`) |
| `integrations/` | Per-host config, adapter, instrumented fixture, real-client tests |

House rules for agents working in this repo: Uruk changes ship as pull
requests — do not commit, push, deploy or publish unless explicitly asked.
Do not edit applied migrations. Verify with the real tools before claiming
anything works (`cargo fmt --check && cargo test --quiet` for Rust paths,
`bunx tsc --noEmit`, `bun --bun run test` for web paths). Never write
credentials into any file.

## CLI contract

The shipped binary is `urukai` (release artifact `urukai-linux-x86_64`).
Global flags come first; every command prints JSON on stdout.

```sh
urukai [--project DIRECTORY] <command> [args]
```

| Command | Arguments | Effect |
|---------|-----------|--------|
| `start` | `--question '<text>'` (required) `--depth low\|medium\|high\|extra-high\|max` `--max-calls <int>` | Launch a research run, print its `run_id`, return immediately |
| `status` | `RUN_ID` | Lifecycle snapshot (status, phase, progress, budget) |
| `pause` | `RUN_ID` | Pause a running run |
| `resume` | `RUN_ID` | Resume a paused run |
| `cancel` | `RUN_ID` | Cancel; terminal; partial findings stay available |
| `result` | `RUN_ID` | Reviewed findings/report envelope once finished |
| `mcp` | — | Run the stdio MCP server (for host integration) |

`--project` defaults to the current working directory and selects the SQLite
state directory for the run. Runs proceed autonomously after `start`: the
supervisor queues after temporary capacity limits, resumes on its own, and
returns reviewed partial findings if it cannot proceed. It never asks the
host for approval mid-run.

## MCP contract

`urukai mcp` is a stdio Model Context Protocol server (JSON-RPC 2.0,
newline-delimited messages). Tools:

| Tool | Input | Returns |
|------|-------|---------|
| `urukai_start` | `question` (string, **required**); `depth`: enum `low,medium,high,extra-high,max` (default `high`); `max_calls`: integer ≥ 1 | `{run_id, status, …}` |
| `urukai_status` | `run_id` (string, **required**) | lifecycle snapshot |
| `urukai_pause` | `run_id` (string, **required**) | `{run_id, status}` |
| `urukai_resume` | `run_id` (string, **required**) | `{run_id, status}` |
| `urukai_cancel` | `run_id` (string, **required**) | `{run_id, status}` |
| `urukai_result` | `run_id` (string, **required**) | report envelope; `result_available: false` until finished |

Behavioral contract:

- Tool failures come back as **protocol-valid tool errors** (`isError: true`)
  with short, actionable copy. Never provider names, HTTP status codes or
  error bodies — host users see this text.
- An unknown `run_id` is a clean tool error, not a crash.
- Hosts should poll `urukai_status` no faster than every few seconds; a run
  paused on capacity still reports a queued state with a position.
- `urukai_cancel` is the only destructive action; partial findings survive it
  and are returned by `urukai_result`.

## Environment

| Variable | Required | Meaning |
|----------|----------|---------|
| `URUK_PROVIDER_URL` | yes | Model-provider endpoint base URL |
| `URUK_MODEL` | yes | Model id research runs use |
| `URUK_API_KEY` | no | Only when the endpoint requires credentials |

Set these explicitly in the environment that launches the host or the MCP
server. No integration reads account credentials automatically, and no
configuration file in this repository may contain real keys — every host
README documents its `${VAR}` / `{env:VAR}` / shell-inheritance pattern.

## Host integration

| Host | Add it with | Reference |
|------|-------------|-----------|
| Hermes | `hermes mcp add urukai -- /path/to/urukai mcp` | `integrations/hermes/` |
| Codex | `codex mcp add urukai -- /path/to/urukai mcp` | `integrations/codex/` |
| Claude Code | `claude mcp add -s user urukai -- /path/to/urukai mcp` | `integrations/claude-code/` |
| OpenCode | `opencode mcp add urukai -- /path/to/urukai mcp` | `integrations/opencode/` |
| Pi | `pi mcp add urukai -- /path/to/urukai mcp` | `integrations/pi/` |
| Custom | stdio MCP client or the CLI adapter | `integrations/custom/` · `integrations/adapters/` |

While the binary is unbuilt, every command above works verbatim with
`python3 integrations/fixtures/urukai_mcp_fixture.py` in place of
`/path/to/urukai mcp` — the fixture is an instrumented, free, deterministic
stand-in that speaks the same protocol and tool contract.

## Verification

```sh
# 1. Protocol-level (works for fixture or real binary):
python3 integrations/tests/mcp_probe.py --urukai /path/to/urukai

# 2. All hosts, each in an isolated scratch config home:
python3 integrations/tests/run_host_checks.py --urukai /path/to/urukai
```

The probe checks the handshake, the exact tool set and schemas, and clean
error behavior. The host checks drive each installed host's own CLI
(`hermes mcp test`, `claude mcp list`, `opencode mcp list`, `pi mcp list`,
`codex mcp get`) and assert the config landed inside the scratch home — a
green run is also proof your real user configuration was untouched.

**Never** exercise `urukai_start` against the real binary casually: it
launches a real research run and spends paid model calls. The suite exercises
the full lifecycle against the fixture only, and refuses lifecycle probes on
non-fixture targets. Launch real runs only when the user explicitly asks for
research.
