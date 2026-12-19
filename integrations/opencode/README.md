# Urukai in OpenCode

OpenCode (v2) speaks MCP natively. Servers live under `mcp.servers` in
`opencode.json` / `opencode.jsonc` (project root or `.opencode/`), or globally
in `~/.config/opencode/opencode.json`, managed with
`opencode mcp add/list`.

**Verified against:** OpenCode 2.6.4 (`opencode mcp add` + `opencode mcp
list`), using the protocol fixture below — `opencode mcp list` reported
`✓ urukai connected`.

> OpenCode 1 and older tutorials put server names directly under `mcp` with an
> `enabled` key. OpenCode 2 groups them under `mcp.servers`, uses `disabled`
> (inverse of the old `enabled`), and splits `timeout` into
> `{catalog, execution}`. See opencode.ai/docs/mcp-servers and /migrate-v1.

## Add the server

```sh
# In the project that should use Urukai (writes ./opencode.json):
opencode mcp add urukai --env URUK_MODEL=your-model-id -- /path/to/urukai mcp

# Or globally (writes ~/.config/opencode/opencode.json):
opencode mcp add --global urukai -- /path/to/urukai mcp

# Or, before the binary is built, against the bundled fixture (free):
opencode mcp add urukai -- python3 integrations/fixtures/urukai_mcp_fixture.py
```

## Environment

`URUK_PROVIDER_URL` and `URUK_MODEL` are required; `URUK_API_KEY` is optional.
The `environment` object is merged into the server's environment; OpenCode
also supports `{env:VAR}` references so the file can stay secret-free:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "urukai": {
        "type": "local",
        "command": ["/path/to/urukai", "mcp"],
        "environment": {
          "URUK_PROVIDER_URL": "{env:URUK_PROVIDER_URL}",
          "URUK_MODEL": "your-model-id"
        }
      }
    }
  }
}
```

A higher-precedence config **replaces** a server entry with the same name
whole; repeat every required field when overriding.

## Verify

```sh
opencode mcp list    # ✓ urukai  connected
```

The first call may hit a cold background service and report an empty list;
run it again (the harness in `integrations/tests/run_host_checks.py` retries
for exactly this reason).

## Notes

- `command` is a single array: executable plus all arguments. `type` must be
  `"local"`; the remote equivalent is `"remote"` with `url`.
- Isolated testing without touching your global config: point
  `XDG_CONFIG_HOME` at a scratch dir and keep the project `opencode.json` in a
  scratch project (this is exactly what
  `integrations/tests/run_host_checks.py` does).
