# Urukai in Codex CLI

Codex speaks MCP natively. Servers are stdio processes declared in
`$CODEX_HOME/config.toml` (default `~/.codex/config.toml`) under
`[mcp_servers.<name>]`, managed with `codex mcp add/list/get/remove`.

**Verified against:** Codex CLI 0.163.0 (`codex mcp add/list/get`), using the
protocol fixture below — the server was written to `config.toml` and listed
correctly.

## Add the server

```sh
# Real binary:
codex mcp add urukai -- /path/to/urukai mcp

# With an explicit project directory:
codex mcp add urukai -- /path/to/urukai --project /home/you/research mcp

# Or, before the binary is built, against the bundled fixture (free):
codex mcp add urukai -- python3 integrations/fixtures/urukai_mcp_fixture.py
```

`--env KEY=VALUE` (repeatable) writes a server-local `env` table. Codex
redacts values in its own list/get output.

## Environment

`URUK_PROVIDER_URL` and `URUK_MODEL` are required; `URUK_API_KEY` is optional.
The `env` table in `config.toml` holds **literal** values — do not put secrets
there. Export the environment in the shell that launches Codex; the MCP server
child inherits it:

```sh
export URUK_PROVIDER_URL="https://your-endpoint.example/v1"
export URUK_MODEL="your-model-id"
```

The resulting `config.toml` entry (see `config.snippet.toml`):

```toml
[mcp_servers.urukai]
command = "/path/to/urukai"
args = ["mcp"]

[mcp_servers.urukai.env]
URUK_MODEL = "your-model-id"   # non-secret defaults only
```

## Verify

```sh
codex mcp list          # lists urukai, enabled
codex mcp get urukai    # shows transport: stdio, command, args
```

## Notes

- Codex launches the stdio server per session; `codex mcp list` shows
  configuration, not a live health check. For a protocol-level check run
  `python3 integrations/tests/mcp_probe.py --urukai /path/to/urukai`.
- Isolated testing without touching your real config:
  `CODEX_HOME=/tmp/codex-uruk codex mcp add urukai -- ...` (this is exactly
  what `integrations/tests/run_host_checks.py` does).
