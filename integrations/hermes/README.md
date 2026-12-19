# Urukai in Hermes Agent

Hermes speaks MCP natively. Urukai is added as a stdio MCP server through
`hermes mcp add`, which stores it in `config.yaml` under `mcp_servers`.

**Verified against:** Hermes Agent v1.0.2 (`hermes mcp add/list/test`), using
the protocol fixture below — `hermes mcp test` connected and discovered all
six tools.

## Add the server

```sh
# Real binary:
hermes mcp add urukai -- /path/to/urukai mcp

# With an explicit project directory:
hermes mcp add urukai -- /path/to/urukai --project /home/you/research mcp

# Or, before the binary is built, against the bundled fixture (free):
hermes mcp add urukai -- python3 integrations/fixtures/urukai_mcp_fixture.py
```

`hermes mcp add` probes the server and asks which tools to enable; answer
`Y` to enable all six (`urukai_start`, `urukai_status`, `urukai_pause`,
`urukai_resume`, `urukai_cancel`, `urukai_result`). To add it without a
terminal prompt, pipe an answer: `printf 'Y\n' | hermes mcp add ...`.

## Environment

`URUK_PROVIDER_URL` and `URUK_MODEL` are required; `URUK_API_KEY` is optional.
Hermes expands `${VAR}` references in server config, and the server process
also inherits the shell environment Hermes itself runs with. Keep secrets out
of `config.yaml`:

```sh
export URUK_PROVIDER_URL="https://your-endpoint.example/v1"
export URUK_MODEL="your-model-id"
export URUK_API_KEY="..."   # only if the endpoint needs it
```

The resulting `config.yaml` entry (see `config.snippet.yaml`):

```yaml
mcp_servers:
  urukai:
    command: /path/to/urukai
    args: [mcp]
    enabled: true
```

## Verify

```sh
hermes mcp list          # shows: urukai ... ✓ enabled
hermes mcp test urukai   # live probe: ✓ Connected, Tools discovered: 6
```

## Notes

- `hermes mcp configure urukai` toggles individual tools later.
- Hermes validates server entries and refuses obviously unsafe stdio shapes;
  a plain binary path plus `mcp` is fine.
- Isolated testing without touching your real config:
  `HERMES_HOME=/tmp/hermes-uruk hermes mcp add urukai -- ...` (this is exactly
  what `integrations/tests/run_host_checks.py` does).
