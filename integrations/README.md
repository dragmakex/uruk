# Urukai engine integrations

For the **agent-native plugin** without a binary, use the [plugin guide](../plugins/urukai/README.md). The adapters below are for the optional local engine.

One engine, every agent host. This directory holds per-host configuration and
the real-client tests that verify them. `docs/AGENT_INTEGRATIONS.md` is the normative
contract reference (CLI, MCP tools, environment, lifecycle); the files here
show how to connect each host **today**, with syntax verified against the
current released versions of each host's own CLI.

## Host matrix

| Host | Config surface | Primary file | Verified with |
|------|----------------|--------------|---------------|
| Hermes | `hermes mcp add` → `$HERMES_HOME/config.yaml` `mcp_servers` | [hermes/](hermes/) | 1.0.2 |
| Codex | `codex mcp add` → `$CODEX_HOME/config.toml` `[mcp_servers.*]` | [codex/](codex/) | 0.163.0 |
| Claude Code | `claude mcp add` → `.mcp.json` / `~/.claude.json` | [claude-code/](claude-code/) | 2.1.348 |
| OpenCode | `opencode mcp add` → `opencode.json` `mcp.servers` (v2) | [opencode/](opencode/) | 2.6.4 |
| Pi | `pi mcp add` → `~/.pi/agent/mcp.json` or `.pi/mcp.json` | [pi/](pi/) | 1.10.0 |
| Custom agents | any MCP client, or the CLI adapter | [custom/](custom/) · [adapters/](adapters/) | — |

All five first-class hosts ship a native MCP client; the stdio server
(`urukai mcp`) is the primary integration everywhere. The adapter directory is
for hosts that can run shell tools but cannot speak MCP.

## Connect any host in one minute

```sh
# Before the binary is built, use the free instrumented fixture:
FIXTURE=integrations/fixtures/urukai_mcp_fixture.py

hermes  mcp add urukai -- python3 $FIXTURE
codex   mcp add urukai -- python3 $FIXTURE
claude  mcp add -s user urukai -- python3 $FIXTURE
pi      mcp add urukai -- python3 $FIXTURE
# opencode: opencode mcp add urukai -- python3 $FIXTURE
```

Swap `python3 $FIXTURE` for `/path/to/urukai mcp` once the binary exists
(see each host's README for the exact command and env wiring).

## Environment

| Variable | Required | Meaning |
|----------|----------|---------|
| `URUK_PROVIDER_URL` | yes | Model-provider endpoint base URL |
| `URUK_MODEL` | yes | Model id used for research runs |
| `URUK_API_KEY` | no | Credentials, only when the endpoint requires them |

Never write real credentials into any file in this repository. Each host
README documents its safe pattern (shell environment inheritance, `${VAR}` /
`{env:VAR}` expansion). The engine never receives anything you did not
explicitly set.

## Verify

```sh
python3 integrations/tests/run_host_checks.py --fixture
# after the binary builds:
python3 integrations/tests/run_host_checks.py --urukai /path/to/urukai
```

Details, pass criteria, and what is deliberately *not* run (no paid calls):
[integrations/tests/README.md](tests/README.md).

## Safety rules baked into this directory

- Tests and docs here never start real research runs against the real binary;
  `urukai_start` is exercised only against the fixture.
- No credentials are stored, read or echoed anywhere in these files.
- Per-host checks run in isolated scratch config homes (`HERMES_HOME`,
  `CODEX_HOME`, `CLAUDE_CONFIG_DIR`, `PI_CODING_AGENT_DIR`,
  `XDG_CONFIG_HOME` + project dir) and fail if any host writes outside them.