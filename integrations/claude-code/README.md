# Urukai in Claude Code

Claude Code speaks MCP natively. Servers are stdio processes registered with
`claude mcp add` (scopes: `local`, `project`, `user`) or by editing
`.mcp.json` in the project root directly.

**Verified against:** Claude Code 2.1.348 (`claude mcp add` + `claude mcp list`
health check), using the protocol fixture below — `claude mcp list` reported
`✔ Connected`.

## Add the server

```sh
# Real binary, user scope (available in all projects):
claude mcp add -s user urukai -- /path/to/urukai mcp

# Project scope (writes .mcp.json, shareable via version control):
claude mcp add -s project urukai -- /path/to/urukai mcp

# With an explicit project directory:
claude mcp add -s user urukai -- /path/to/urukai --project /home/you/research mcp

# Or, before the binary is built, against the bundled fixture (free):
claude mcp add -s user urukai -- python3 integrations/fixtures/urukai_mcp_fixture.py
```

Everything after `--` is passed to the server untouched. `-e KEY=value`
(repeatable) fills the entry's `env` object.

## Environment

`URUK_PROVIDER_URL` and `URUK_MODEL` are required; `URUK_API_KEY` is optional.
`.mcp.json` supports `${VAR}` and `${VAR:-default}` expansion (official docs:
command, args, env, url, headers), so a shared file can stay secret-free:

```json
{
  "mcpServers": {
    "urukai": {
      "type": "stdio",
      "command": "/path/to/urukai",
      "args": ["mcp"],
      "env": { "URUK_MODEL": "your-model-id" }
    }
  }
}
```

Export `URUK_PROVIDER_URL` / `URUK_API_KEY` in the shell that launches
`claude`; the server child inherits them, or reference them as `${VAR}`.

## Verify

```sh
claude mcp list          # "Checking MCP server health…" → urukai ... ✔ Connected
claude mcp get urukai    # scope, type, command, args
```

Two gating rules to know:

- **Folder trust**: in a directory you have not trusted, Claude Code does not
  start stdio servers (`Not checked`). Run `claude` once in the folder and
  accept the trust dialog.
- **Project-scope approval**: `.mcp.json` servers show `⏸ Pending approval`
  until approved for that folder (or `claude mcp reset-project-choices`).

## Notes

- Local scope (default) lives in `~/.claude.json` under the project path.
- Isolated testing without touching your real config:
  `CLAUDE_CONFIG_DIR=/tmp/claude-uruk claude mcp add ...` (this is exactly
  what `integrations/tests/run_host_checks.py` does, including seeding the
  trust flag so the health check actually runs).
