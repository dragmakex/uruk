# Urukai in Pi

Pi (pi coding agent, ≥ 1.0) speaks MCP natively. Servers are configured in
`~/.pi/agent/mcp.json` (user level) or `.pi/mcp.json` (project level, read
after project trust), managed with `pi mcp add/list/remove`.

**Verified against:** Pi 1.10.0 (`pi mcp add` + `pi mcp list --json`), using
the protocol fixture below — the server reported `state: "connected"` with all
six tools discovered.

## Add the server

```sh
# Real binary (user level, default):
pi mcp add urukai -- /path/to/urukai mcp

# Project level (writes .pi/mcp.json in the current project):
pi mcp add -l urukai -- /path/to/urukai mcp

# With an explicit project directory:
pi mcp add urukai -- /path/to/urukai --project /home/you/research mcp

# Or, before the binary is built, against the bundled fixture (free):
pi mcp add urukai --env URUK_MODEL=your-model-id -- python3 integrations/fixtures/urukai_mcp_fixture.py
```

## Environment

`URUK_PROVIDER_URL` and `URUK_MODEL` are required; `URUK_API_KEY` is optional.
Pi expands `${VAR}` in `env` values (official docs), so the file can stay
secret-free (see `mcp.snippet.json`):

```json
{
  "mcpServers": {
    "urukai": {
      "command": "/path/to/urukai",
      "args": ["mcp"],
      "env": {
        "URUK_PROVIDER_URL": "${URUK_PROVIDER_URL}",
        "URUK_MODEL": "your-model-id"
      }
    }
  }
}
```

Optionally add `"$schema": "https://pi.dev/schemas/mcp.schema.json"` for
editor validation. A project entry with the same name replaces the user-level
one; a project entry without `command` only toggles
`enabled`/`exposure`/`toolExposure`.

## Verify

```sh
pi mcp list          # state, tools, errors per server
pi mcp list --json   # machine-readable: "state": "connected", "tools": [...]
```

Inside a session, `/mcp` inspects connections; `/reload` picks up config
changes.

## Notes

- Tools appear to the model as `mcp__urukai__<tool>`.
- Server names allow letters, digits, `_`, `-` — `urukai` is safe.
- Isolated testing without touching your real config:
  `PI_CODING_AGENT_DIR=/tmp/pi-uruk pi mcp add urukai -- ...` (this is exactly
  what `integrations/tests/run_host_checks.py` does).
