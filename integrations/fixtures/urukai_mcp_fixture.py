#!/usr/bin/env python3
"""Instrumented local MCP fixture for the Urukai MCP server contract.

Speaks the Model Context Protocol (stdio transport, JSON-RPC 2.0,
newline-delimited messages) exactly as `urukai mcp` is specified to, with a
deterministic, fully in-memory run lifecycle. It performs:

  * no network access,
  * no subprocesses,
  * no model calls,
  * no writes outside optional --log / --state files you point it at.

Purpose: let hosts (Hermes, Codex, Claude Code, OpenCode, Pi, custom agents)
and the test suite in integrations/tests/ load, handshake, list tools and
exercise the tool lifecycle before (and without) the real `urukai` binary and
without any paid model calls.

Usage:
  python3 urukai_mcp_fixture.py [--log FILE] [--state FILE] [--server-name NAME]

Protocol notes (MCP specification, stdio transport):
  * Each JSON-RPC message is a single line; responses are single lines.
  * Batched requests (JSON-RPC batches) are not used by any current host.
  * The fixture negotiates the protocol version: it echoes the client's
    requested version when it is one it knows, else answers with its newest
    supported version, per the initialize negotiation rule.

Tool contract (must stay in sync with docs/AGENT_INTEGRATIONS.md):
  urukai_start(question: string, required)
             [depth: low|medium|high|extra-high|max]
             [max_calls: integer >= 1]            -> {run_id, status, ...}
  urukai_status(run_id: string, required)        -> lifecycle snapshot
  urukai_pause(run_id: string, required)         -> acknowledged pause
  urukai_resume(run_id: string, required)        -> acknowledged resume
  urukai_cancel(run_id: string, required)        -> acknowledged cancel
  urukai_result(run_id: string, required)        -> final report envelope
"""

from __future__ import annotations

import argparse
import json
import os
import signal
import sys
import time
from typing import Any

PROTOCOL_VERSIONS_SUPPORTED = ["2025-06-18", "2024-11-05"]
NEWEST_PROTOCOL_VERSION = PROTOCOL_VERSIONS_SUPPORTED[0]
SERVER_NAME = "urukai"
SERVER_VERSION = "0.1.0-fixture"

DEPTH_VALUES = ["low", "medium", "high", "extra-high", "max"]

# Tool input schemas: the integration contract other workers' engine must
# implement. Tests in integrations/tests/mcp_probe.py assert these.
TOOLS: list[dict[str, Any]] = [
    {
        "name": "urukai_start",
        "description": (
            "Start a Urukai research run for a research question and return "
            "its run id immediately. The run proceeds autonomously."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "question": {
                    "type": "string",
                    "minLength": 1,
                    "description": "The research question to investigate.",
                },
                "depth": {
                    "type": "string",
                    "enum": DEPTH_VALUES,
                    "description": "Research depth. Default: high.",
                },
                "max_calls": {
                    "type": "integer",
                    "minimum": 1,
                    "description": "Hard cap on model calls for this run.",
                },
            },
            "required": ["question"],
            "additionalProperties": False,
        },
    },
    {
        "name": "urukai_status",
        "description": "Return the current lifecycle snapshot of a research run.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "run_id": {"type": "string", "minLength": 1},
            },
            "required": ["run_id"],
            "additionalProperties": False,
        },
    },
    {
        "name": "urukai_pause",
        "description": "Pause a running research run. Research work stops and can be resumed later.",
        "inputSchema": {
            "type": "object",
            "properties": {"run_id": {"type": "string", "minLength": 1}},
            "required": ["run_id"],
            "additionalProperties": False,
        },
    },
    {
        "name": "urukai_resume",
        "description": "Resume a paused research run.",
        "inputSchema": {
            "type": "object",
            "properties": {"run_id": {"type": "string", "minLength": 1}},
            "required": ["run_id"],
            "additionalProperties": False,
        },
    },
    {
        "name": "urukai_cancel",
        "description": "Cancel a research run. Cancellation is terminal; partial findings are kept in the result.",
        "inputSchema": {
            "type": "object",
            "properties": {"run_id": {"type": "string", "minLength": 1}},
            "required": ["run_id"],
            "additionalProperties": False,
        },
    },
    {
        "name": "urukai_result",
        "description": "Return the reviewed findings/report envelope for a finished or cancelled run.",
        "inputSchema": {
            "type": "object",
            "properties": {"run_id": {"type": "string", "minLength": 1}},
            "required": ["run_id"],
            "additionalProperties": False,
        },
    },
]

TOOL_NAMES = [t["name"] for t in TOOLS]


class FixtureError(Exception):
    def __init__(self, message: str, code: int = -32602):
        super().__init__(message)
        self.code = code


class RunLifecycle:
    """Deterministic in-memory stand-in for the engine's run lifecycle."""

    TERMINAL_RESULT_STATUS = "completed"

    def __init__(self) -> None:
        self.runs: dict[str, dict[str, Any]] = {}
        self._counter = 0

    def _new_run_id(self) -> str:
        self._counter += 1
        return f"run_fixture_{self._counter:04d}"

    @staticmethod
    def _require_run_id(args: dict[str, Any]) -> str:
        run_id = args.get("run_id")
        if not isinstance(run_id, str) or not run_id.strip():
            raise FixtureError("Invalid arguments for tool 'urukai_status': run_id (string) is required")
        return run_id

    def _get(self, run_id: str) -> dict[str, Any]:
        run = self.runs.get(run_id)
        if run is None:
            raise FixtureError(f"Run '{run_id}' not found in this project")
        return run

    def start(self, args: dict[str, Any]) -> dict[str, Any]:
        question = args.get("question")
        if not isinstance(question, str) or not question.strip():
            raise FixtureError("Invalid arguments for tool 'urukai_start': question (string) is required")
        depth = args.get("depth", "high")
        if depth is not None and depth not in DEPTH_VALUES:
            raise FixtureError(f"Invalid arguments for tool 'urukai_start': depth must be one of {DEPTH_VALUES}")
        max_calls = args.get("max_calls")
        if max_calls is not None and (not isinstance(max_calls, int) or isinstance(max_calls, bool) or max_calls < 1):
            raise FixtureError("Invalid arguments for tool 'urukai_start': max_calls must be an integer >= 1")

        run_id = self._new_run_id()
        run = {
            "run_id": run_id,
            "question": question.strip(),
            "depth": depth,
            "max_calls": max_calls,
            "status": "running",
            "phase": "research",
            "calls_used": 0,
            "started_at": _now_iso(),
            "updated_at": _now_iso(),
        }
        self.runs[run_id] = run
        return {
            "run_id": run_id,
            "status": run["status"],
            "depth": depth,
            "max_calls": max_calls,
        }

    def status(self, args: dict[str, Any]) -> dict[str, Any]:
        run = self._get(self._require_run_id(args))
        return {
            "run_id": run["run_id"],
            "status": run["status"],
            "phase": run["phase"],
            "depth": run["depth"],
            "calls_used": run["calls_used"],
            "started_at": run["started_at"],
            "updated_at": run["updated_at"],
        }

    def pause(self, args: dict[str, Any]) -> dict[str, Any]:
        run = self._get(self._require_run_id(args))
        if run["status"] == "running":
            run["status"] = "paused"
            run["updated_at"] = _now_iso()
        return {"run_id": run["run_id"], "status": run["status"]}

    def resume(self, args: dict[str, Any]) -> dict[str, Any]:
        run = self._get(self._require_run_id(args))
        if run["status"] == "paused":
            run["status"] = "running"
            run["updated_at"] = _now_iso()
        return {"run_id": run["run_id"], "status": run["status"]}

    def cancel(self, args: dict[str, Any]) -> dict[str, Any]:
        run = self._get(self._require_run_id(args))
        if run["status"] not in ("cancelled", "completed"):
            run["status"] = "cancelled"
            run["phase"] = "stopped"
            run["updated_at"] = _now_iso()
        return {"run_id": run["run_id"], "status": run["status"]}

    def result(self, args: dict[str, Any]) -> dict[str, Any]:
        run = self._get(self._require_run_id(args))
        if run["status"] in ("running", "paused", "queued"):
            return {
                "run_id": run["run_id"],
                "status": run["status"],
                "result_available": False,
                "note": "Run has not finished; poll urukai_status.",
            }
        return {
            "run_id": run["run_id"],
            "status": run["status"],
            "result_available": True,
            "question": run["question"],
            "summary": f"[fixture] reviewed findings for: {run['question']}",
            "findings": [],
        }


def _now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


class FrameLog:
    """Append-only frame recorder so host sessions can be audited offline."""

    def __init__(self, path: str | None):
        self._fh = open(path, "a", encoding="utf-8") if path else None

    def record(self, direction: str, payload: Any) -> None:
        if self._fh is None:
            return
        entry = {"ts": time.time(), "dir": direction, "frame": payload}
        try:
            self._fh.write(json.dumps(entry, separators=(",", ":")) + "\n")
            self._fh.flush()
        except Exception:
            pass

    def close(self) -> None:
        if self._fh is not None:
            self._fh.close()


def _tool_error(request_id: Any, message: str, *, code: int = -32602) -> dict[str, Any]:
    """A tool-level failure: protocol-valid response carrying isError content.

    The real server must keep provider names, HTTP codes and error bodies out
    of these strings; only short actionable copy is exposed.
    """
    return {
        "jsonrpc": "2.0",
        "id": request_id,
        "result": {
            "content": [{"type": "text", "text": message}],
            "isError": True,
        },
    }


def _tool_result(request_id: Any, payload: dict[str, Any]) -> dict[str, Any]:
    return {
        "jsonrpc": "2.0",
        "id": request_id,
        "result": {
            "content": [
                {"type": "text", "text": json.dumps(payload, indent=2, sort_keys=True)}
            ],
            "structuredContent": payload,
            "isError": False,
        },
    }


def _protocol_error(request_id: Any, code: int, message: str) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": request_id, "error": {"code": code, "message": message}}


def dispatch(request: dict[str, Any], lifecycle: RunLifecycle) -> dict[str, Any] | None:
    """Handle one decoded request; returns the response frame (or None)."""
    method = request.get("method")
    request_id = request.get("id")

    if method.startswith("notifications/"):
        return None  # notifications get no response

    if method == "initialize":
        client_version = (request.get("params") or {}).get("protocolVersion")
        version = client_version if client_version in PROTOCOL_VERSIONS_SUPPORTED else NEWEST_PROTOCOL_VERSION
        return {
            "jsonrpc": "2.0",
            "id": request_id,
            "result": {
                "protocolVersion": version,
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION},
                "instructions": (
                    "Urukai research engine (fixture). Start a run with urukai_start, "
                    "poll urukai_status, finish with urukai_result."
                ),
            },
        }

    if method == "ping":
        return {"jsonrpc": "2.0", "id": request_id, "result": {}}

    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": request_id, "result": {"tools": TOOLS}}

    if method == "tools/call":
        params = request.get("params") or {}
        name = params.get("name")
        args = params.get("arguments") or {}
        if name not in TOOL_NAMES:
            return _protocol_error(request_id, -32602, f"Unknown tool: {name}")
        handlers = {
            "urukai_start": lifecycle.start,
            "urukai_status": lifecycle.status,
            "urukai_pause": lifecycle.pause,
            "urukai_resume": lifecycle.resume,
            "urukai_cancel": lifecycle.cancel,
            "urukai_result": lifecycle.result,
        }
        try:
            payload = handlers[name](args)  # type: ignore[operator]
        except FixtureError as exc:
            return _tool_error(request_id, str(exc), code=exc.code)
        return _tool_result(request_id, payload)

    return _protocol_error(request_id, -32601, f"Method not found: {method}")


def serve(log: FrameLog, lifecycle: RunLifecycle) -> int:
    stop = {"flag": False}

    def _terminate(_signum: int, _frame: Any) -> None:
        stop["flag"] = True

    signal.signal(signal.SIGINT, _terminate)
    signal.signal(signal.SIGTERM, _terminate)

    for raw_line in sys.stdin:
        if stop["flag"]:
            break
        line = raw_line.strip()
        if not line:
            continue
        try:
            frame = json.loads(line)
        except json.JSONDecodeError:
            response = _protocol_error(None, -32700, "Parse error")
            log.record("parse_error", {"raw": line[:2000]})
        else:
            log.record("in", frame)
            response = dispatch(frame, lifecycle) if isinstance(frame, dict) else None
            if response is None:
                continue
            log.record("out", response)
        if response is not None:
            sys.stdout.write(json.dumps(response, separators=(",", ":")) + "\n")
            sys.stdout.flush()
    log.close()
    return 0


def main() -> int:
    global SERVER_NAME
    parser = argparse.ArgumentParser(description="Urukai MCP protocol fixture (no network, no model calls)")
    parser.add_argument("--log", default=None, help="Append every protocol frame as JSON lines to FILE")
    parser.add_argument("--state", default=None, help="Optional state echo file (run lifecycle snapshot)")
    parser.add_argument("--server-name", default=SERVER_NAME, help="serverInfo.name to report (default: urukai)")
    args = parser.parse_args()

    SERVER_NAME = args.server_name

    lifecycle = RunLifecycle()

    def _dump_state() -> None:
        if args.state:
            try:
                with open(args.state, "w", encoding="utf-8") as fh:
                    json.dump({"runs": lifecycle.runs}, fh, indent=2)
            except Exception:
                pass

    import atexit

    atexit.register(_dump_state)

    return serve(FrameLog(args.log), lifecycle)


if __name__ == "__main__":
    os.environ.setdefault("URUK_FIXTURE", "1")
    sys.exit(main())
