# Host-native adapters (for hosts without MCP client support)

Every current peer host — Hermes, Codex, Claude Code, OpenCode, Pi — ships a
native MCP client, so the stdio server (`urukai mcp`) is the primary
integration everywhere (see the per-host directories next to this one). Use
the adapter here only for hosts that can register **shell commands as tools**
but cannot speak MCP: lightweight function-calling agents, cron wrappers,
CI jobs, bespoke in-house runners.

## What the adapter is

`urukai-cli.sh` is a thin, dependency-free POSIX shell passthrough to the
`urukai` CLI. It exists so a host's shell-tool registration has one stable
entry point and so the project directory is injectable via `URUKAI_PROJECT`
instead of rewriting argv templates.

It adds no behavior beyond the CLI: same commands, same JSON on stdout, same
exit codes. It never touches credentials — `URUK_PROVIDER_URL`,
`URUK_MODEL` and (optionally) `URUK_API_KEY` must already be set in the
environment that launches it.

## Wiring it into a shell-tool host

Register the six commands as separate tools with these schemas (JSON Schema,
matching the MCP contract in `docs/AGENT_INTEGRATIONS.md`):

| Tool            | Arguments                                                     |
|-----------------|---------------------------------------------------------------|
| `urukai_start`  | `question` (string, required), `depth` (enum, optional), `max_calls` (integer >= 1, optional) |
| `urukai_status` | `run_id` (string, required)                                    |
| `urukai_pause`  | `run_id` (string, required)                                    |
| `urukai_resume` | `run_id` (string, required)                                    |
| `urukai_cancel` | `run_id` (string, required)                                    |
| `urukai_result` | `run_id` (string, required)                                    |

Example tool implementations a shell-tool host would call:

```sh
# urukai_start
URUKAI_BIN=/path/to/urukai URUKAI_PROJECT="$WORKSPACE" \
  /path/to/integrations/adapters/urukai-cli.sh start \
  --question "$QUESTION" --depth high --max-calls 60

# urukai_status / pause / resume / cancel / result
URUKAI_BIN=/path/to/urukai URUKAI_PROJECT="$WORKSPACE" \
  /path/to/integrations/adapters/urukai-cli.sh status "$RUN_ID"
```

## Semantics to preserve in the host

- `start` returns immediately with a `run_id`; the run proceeds autonomously
  in the engine. Poll `status`; do not poll faster than every few seconds.
- `pause` / `resume` / `cancel` are explicit operator actions. `cancel` is
  terminal; partial findings remain available through `result`.
- `result` returns the reviewed findings envelope once the run has finished
  (or been cancelled); before that it reports that no result is available yet.
- `status` on an unknown `run_id` is a clean JSON error — treat it as data,
  not as a host-level failure.

## Verification

The adapter is a passthrough, so verifying it means verifying the CLI plus a
successful round-trip:

```sh
chmod +x integrations/adapters/urukai-cli.sh
URUKAI_BIN=/path/to/urukai integrations/adapters/urukai-cli.sh help
# then, against a project dir:
URUKAI_BIN=/path/to/urukai URUKAI_PROJECT=/tmp/demo \
  integrations/adapters/urukai-cli.sh status does-not-exist   # expect clean JSON error, rc != 0
```

The protocol-level equivalent for MCP-capable hosts is
`integrations/tests/mcp_probe.py` — see `integrations/tests/README.md`.
