# Instrumented local protocol fixture

`urukai_mcp_fixture.py` is a drop-in stand-in for `urukai mcp`: it speaks the
same stdio MCP protocol, advertises the same six tools with the same input
schemas, and implements a deterministic in-memory run lifecycle — with

- no network access,
- no subprocesses,
- no model calls and no cost,
- no writes outside the optional `--log` / `--state` files you name.

It exists so every host integration and the whole test suite can be exercised
**before the real binary is built** and at any time without spending money or
touching accounts.

## Usage

```sh
# Plain (responds on stdin, replies on stdout — exactly like the real server):
python3 urukai_mcp_fixture.py

# With frame instrumentation: every JSON-RPC frame in/out is appended as JSON lines:
python3 urukai_mcp_fixture.py --log /tmp/uruk-fixture.jsonl

# With a lifecycle snapshot dumped at exit:
python3 urukai_mcp_fixture.py --state /tmp/uruk-fixture-state.json
```

Point any host config at it as the server command, e.g.:

```sh
hermes  mcp add urukai -- python3 .../urukai_mcp_fixture.py
codex   mcp add urukai -- python3 .../urukai_mcp_fixture.py
claude  mcp add -s user urukai -- python3 .../urukai_mcp_fixture.py
pi      mcp add urukai -- python3 .../urukai_mcp_fixture.py
```

## What it implements

- `initialize` with protocol-version negotiation (`2025-06-18`,
  `2024-11-05`; falls back to its newest supported version), `ping`,
  `tools/list`, `tools/call`; unknown methods get JSON-RPC `-32601`.
- The six tools from the contract in `docs/AGENT_INTEGRATIONS.md`:
  `urukai_start` (question required; depth enum; max_calls ≥ 1),
  `urukai_status/pause/resume/cancel/result` (run_id required).
- A clean lifecycle: start → running → pause → resume → cancel/complete,
  with `result` refusing politely until a run is finished or cancelled.
- Failures surface as protocol-valid tool errors (`isError: true`) with short
  actionable copy — the same contract the real server must honor, including
  never leaking provider names, HTTP codes or error bodies.

## Keep it honest

The fixture is the contract reference, not the product. When the engine's MCP
implementation changes its tool schemas or output shapes, update the fixture
**and** `docs/AGENT_INTEGRATIONS.md` together — `integrations/tests/mcp_probe.py` asserts
both against whatever server it is pointed at.
