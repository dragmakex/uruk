# Real-client tests

Reusable verification for the Urukai MCP server against **real host clients**
— no paid model calls, no credentials, no user configuration touched. All
host checks run inside isolated scratch config homes; the target is either
the bundled instrumented fixture (works today, free) or the real `urukai`
binary once it is built (pass its path).

## Quick start

```sh
cd integrations/tests

# Everything that can run today (fixture target):
python3 run_host_checks.py --fixture

# After the binary builds — same checks, real server:
python3 run_host_checks.py --urukai /path/to/urukai --project /some/project

# Protocol-only check of one server (works for fixture or real binary):
python3 mcp_probe.py --urukai /path/to/urukai
python3 mcp_probe.py --fixture --lifecycle
```

## What each check verifies

`run_host_checks.py` drives each host's **own CLI** with its documented
commands, in an isolated config home:

| Host | Isolation | Commands run | Pass evidence |
|------|-----------|--------------|---------------|
| Hermes | `HERMES_HOME=<scratch>` | `hermes mcp add urukai -- …`, `mcp list`, `mcp test urukai` | config saved; probe `✓ Connected`, 6 tools discovered |
| Codex | `CODEX_HOME=<scratch>` | `codex mcp add --env … -- …`, `mcp list`, `mcp get urukai` | `[mcp_servers.urukai]` written and listed |
| Claude Code | `CLAUDE_CONFIG_DIR=<scratch>` | `claude mcp add -s user …`, trust seed, `mcp list` | health check `✔ Connected` |
| OpenCode | `XDG_CONFIG_HOME=<scratch>` + project `opencode.json` | `opencode mcp list` (retried: cold service) | `✓ urukai connected` |
| Pi | `PI_CODING_AGENT_DIR=<scratch>` | `pi mcp add --env …`, `pi mcp list --json` | `state: connected`, 6 tools |
| Custom | — | `mcp_probe.py` against the target | all probe steps PASS |

Every check additionally asserts the written config landed **inside the
scratch home** — the harness fails if a host writes outside it, so a run is
also proof that your real user configuration was untouched.

`mcp_probe.py` checks, step by step:

1. `initialize` handshake (server name, protocol version)
2. `tools/list` returns exactly the six `urukai_*` tools with the contract
   schemas (`question` required; depth enum `low|medium|high|extra-high|max`;
   `max_calls` integer; `run_id` required on the other five)
3. `tools/call urukai_status` on a nonexistent run answers with a
   protocol-valid error (reachable, correct failure shape)
4. Optional `--lifecycle` (fixture only): start → status → pause → resume →
   cancel → result

## What is deliberately NOT run

- `urukai_start` against the **real binary**: it launches a real research run
  and costs paid model calls. The probe refuses `--lifecycle` for non-fixture
  targets; run a real research run only when you actually want one.
- Anything requiring credentials: the harness never sets `URUK_API_KEY` and
  never reads your accounts. `URUK_MODEL=uruk-integration-check` is the only
  value it passes, and only to prove env wiring reaches the server config.

## Options

```text
--urukai PATH        real binary (adds "mcp" itself)
--project DIR        pass --project DIR to the binary (MCP project override)
--fixture            bundled fixture target (default)
--only a,b,c         subset of hosts: hermes,codex,claude-code,opencode,pi,custom
--bin HOST=PATH      explicit host CLI path (e.g. --bin opencode=/path/opencode)
--scratch-root DIR   isolation root (default: fresh temp dir; removed on pass)
--keep               keep scratch dirs (logs under <root>/logs/)
--timeout SECONDS    per-command timeout (default 120)
--json               machine-readable report
```

Exit codes: `0` all executed checks passed · `1` failure (logs kept) ·
`2` usage error. Hosts whose CLI is not installed are reported `SKIP`, not
failures — so the suite is reusable on machines with any subset of hosts.

## Tested-with versions

Fixture-based checks verified 2026-12-19 with: Hermes 1.0.2, Codex CLI
0.163.0, Claude Code 2.1.348, OpenCode 2.6.4 (installed scratch-only), Pi
1.10.0 (installed scratch-only). Rerun after upgrading any host; config
formats move (see OpenCode's v1→v2 change in `../opencode/README.md`).
