#!/usr/bin/env python3
"""Real-client MCP probe for the Urukai server contract.

Connects to an MCP stdio server over the same wire protocol a host uses and
verifies, step by step:

  1. initialize handshake (protocol negotiation + serverInfo)
  2. tools/list returns the six urukai_* tools with the contract schemas
  3. tools/call on a nonexistent run answers with a protocol-valid error
  4. optional full lifecycle (start -> status -> pause -> resume -> result)
     -- only against the local fixture; real runs cost paid model calls.

Stdlib only. No model calls, no credentials, no account changes.

Usage:
  # Against the real binary (path parameter — run this after the binary builds):
  python3 mcp_probe.py --urukai /path/to/urukai --project /some/project

  # Against the bundled fixture (no binary needed):
  python3 mcp_probe.py --fixture

  # Equivalent explicit form:
  python3 mcp_probe.py -- python3 ../fixtures/urukai_mcp_fixture.py

Exit codes: 0 pass, 1 fail, 2 usage error.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import threading
import time
from queue import Empty, Queue
from typing import Any

HERE = os.path.dirname(os.path.abspath(__file__))
FIXTURE = os.path.join(HERE, "..", "fixtures", "urukai_mcp_fixture.py")

EXPECTED_TOOLS = [
    "urukai_start",
    "urukai_status",
    "urukai_pause",
    "urukai_resume",
    "urukai_cancel",
    "urukai_result",
]

DEPTH_VALUES = ["low", "medium", "high", "extra-high", "max"]


class ProbeFailure(Exception):
    pass


class StdioMcpClient:
    """Minimal newline-delimited JSON-RPC client over a child process's stdio."""

    def __init__(self, cmd: list[str], timeout: float = 15.0) -> None:
        self.cmd = cmd
        self.timeout = timeout
        self.proc: subprocess.Popen | None = None
        self._q: Queue = Queue()
        self._reader: threading.Thread | None = None
        self._next_id = 0

    def __enter__(self) -> "StdioMcpClient":
        self.proc = subprocess.Popen(
            self.cmd,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            bufsize=1,
        )
        self._reader = threading.Thread(target=self._pump, daemon=True)
        self._reader.start()
        return self

    def __exit__(self, *_exc: Any) -> None:
        if self.proc is None:
            return
        try:
            if self.proc.stdin:
                self.proc.stdin.close()
        except Exception:
            pass
        try:
            self.proc.wait(timeout=5)
        except Exception:
            self.proc.kill()

    def _pump(self) -> None:
        assert self.proc is not None and self.proc.stdout is not None
        for line in self.proc.stdout:
            line = line.strip()
            if not line:
                continue
            self._q.put(line)

    def request(self, method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        self._next_id += 1
        frame = {"jsonrpc": "2.0", "id": self._next_id, "method": method}
        if params is not None:
            frame["params"] = params
        return self._roundtrip(frame)

    def notify(self, method: str, params: dict[str, Any] | None = None) -> None:
        frame = {"jsonrpc": "2.0", "method": method}
        if params is not None:
            frame["params"] = params
        self._send(frame)

    def _send(self, frame: dict[str, Any]) -> None:
        if self.proc is None or self.proc.stdin is None or self.proc.poll() is not None:
            raise ProbeFailure(f"server process is not running (cmd={self.cmd})")
        try:
            self.proc.stdin.write(json.dumps(frame, separators=(",", ":")) + "\n")
            self.proc.stdin.flush()
        except (BrokenPipeError, ValueError) as exc:
            raise ProbeFailure(f"failed to write to server stdin: {exc}") from exc

    def _roundtrip(self, frame: dict[str, Any]) -> dict[str, Any]:
        self._send(frame)
        deadline = time.monotonic() + self.timeout
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise ProbeFailure(f"timed out after {self.timeout}s waiting for response to id={frame['id']}")
            try:
                line = self._q.get(timeout=remaining)
            except Empty:
                continue
            try:
                msg = json.loads(line)
            except json.JSONDecodeError as exc:
                raise ProbeFailure(f"server sent a non-JSON line: {line[:200]!r}") from exc
            if msg.get("id") == frame["id"]:
                if "error" in msg:
                    return msg  # protocol-level error: caller decides pass/fail
                return msg

    def stderr_tail(self, limit: int = 2000) -> str:
        if self.proc is None or self.proc.stderr is None:
            return ""
        try:
            self.proc.stderr.flush()
        except Exception:
            pass
        # Non-blocking peek is unreliable across platforms; report what we can.
        return f"(stderr captured on failure exit path; exit={self.proc.poll()})"[:limit]


class Probe:
    def __init__(self, cmd: list[str], timeout: float, expect_server_name: str, allow_lifecycle: bool) -> None:
        self.cmd = cmd
        self.timeout = timeout
        self.expect_server_name = expect_server_name
        self.allow_lifecycle = allow_lifecycle
        self.steps: list[dict[str, Any]] = []
        self.client: StdioMcpClient | None = None

    def record(self, name: str, ok: bool, detail: str) -> None:
        self.steps.append({"step": name, "ok": ok, "detail": detail})

    def require(self, name: str, ok: bool, detail: str) -> None:
        self.record(name, ok, detail)
        if not ok:
            raise ProbeFailure(f"{name}: {detail}")

    def run(self) -> list[dict[str, Any]]:
        with StdioMcpClient(self.cmd, self.timeout) as client:
            self.client = client
            self._step_initialize(client)
            tools = self._step_tools_list(client)
            self._step_status_unknown_run(client)
            if self.allow_lifecycle:
                self._step_lifecycle(client, tools)
        return self.steps

    def _step_initialize(self, client: StdioMcpClient) -> None:
        try:
            resp = client.request(
                "initialize",
                {
                    "protocolVersion": "2025-06-18",
                    "capabilities": {},
                    "clientInfo": {"name": "urukai-integration-probe", "version": "0.1.0"},
                },
            )
        except ProbeFailure as exc:
            self.require("initialize", False, str(exc))
            return
        if "error" in resp:
            self.require("initialize", False, f"server rejected initialize: {resp['error']}")
            return
        result = resp.get("result") or {}
        name = (result.get("serverInfo") or {}).get("name")
        version = result.get("protocolVersion")
        self.require(
            "initialize",
            name == self.expect_server_name and bool(version),
            f"serverInfo.name={name!r} protocolVersion={version!r}",
        )
        client.notify("notifications/initialized")

    def _step_tools_list(self, client: StdioMcpClient) -> dict[str, Any]:
        try:
            resp = client.request("tools/list")
        except ProbeFailure as exc:
            self.require("tools/list", False, str(exc))
            return {}
        if "error" in resp:
            self.require("tools/list", False, f"server returned error: {resp['error']}")
            return {}
        tools = (resp.get("result") or {}).get("tools") or []
        by_name = {t.get("name"): t for t in tools}
        missing = [n for n in EXPECTED_TOOLS if n not in by_name]
        extra = sorted(set(by_name) - set(EXPECTED_TOOLS))
        detail = f"{len(tools)} tools; missing={missing}; extra={extra}"
        self.require("tools/list", not missing, detail)
        if missing:
            return by_name

        schema = by_name["urukai_start"].get("inputSchema") or {}
        required = schema.get("required") or []
        depth = (schema.get("properties") or {}).get("depth") or {}
        depth_enum = depth.get("enum") or []
        max_calls = (schema.get("properties") or {}).get("max_calls") or {}
        ok_start = "question" in required and set(depth_enum) == set(DEPTH_VALUES)
        self.require(
            "schema:urukai_start",
            ok_start and max_calls.get("type") == "integer",
            f"required={required} depth.enum={depth_enum} max_calls.type={max_calls.get('type')}",
        )
        for tool in ("urukai_status", "urukai_pause", "urukai_resume", "urukai_cancel", "urukai_result"):
            req = ((by_name[tool].get("inputSchema") or {}).get("required")) or []
            self.require(f"schema:{tool}", "run_id" in req, f"required={req}")
        return by_name

    def _step_status_unknown_run(self, client: StdioMcpClient) -> None:
        try:
            resp = client.request(
                "tools/call",
                {"name": "urukai_status", "arguments": {"run_id": "probe-no-such-run"}},
            )
        except ProbeFailure as exc:
            self.require("tools/call:unknown-run", False, str(exc))
            return
        if "error" in resp:
            # Protocol-level "invalid params" is a valid refusal for a bad run id.
            code = (resp.get("error") or {}).get("code")
            self.require("tools/call:unknown-run", code == -32602, f"protocol error code={code}")
            return
        result = resp.get("result") or {}
        is_err = result.get("isError") is True
        text = " ".join(c.get("text", "") for c in (result.get("content") or []) if isinstance(c, dict))
        ok = is_err and bool(text.strip())
        self.require("tools/call:unknown-run", ok, f"isError={result.get('isError')} text={text[:120]!r}")

    def _step_lifecycle(self, client: StdioMcpClient, _tools: dict[str, Any]) -> None:
        def call(name: str, args: dict[str, Any]) -> dict[str, Any]:
            resp = client.request("tools/call", {"name": name, "arguments": args})
            if "error" in resp:
                raise ProbeFailure(f"{name} -> protocol error {resp['error']}")
            result = resp.get("result") or {}
            if result.get("isError"):
                raise ProbeFailure(f"{name} -> tool error: {result.get('content')}")
            sc = result.get("structuredContent")
            if isinstance(sc, dict):
                return sc
            texts = [c.get("text", "") for c in (result.get("content") or []) if isinstance(c, dict)]
            try:
                return json.loads(texts[0]) if texts else {}
            except (json.JSONDecodeError, IndexError):
                return {"raw": texts}

        try:
            started = call("urukai_start", {"question": "Probe lifecycle question (fixture only)", "depth": "low", "max_calls": 3})
            run_id = started.get("run_id")
            self.require("lifecycle:start", isinstance(run_id, str) and bool(run_id), f"run_id={run_id!r}")
            if not run_id:
                return
            status = call("urukai_status", {"run_id": run_id})
            self.require("lifecycle:status", status.get("status") == "running", f"status={status.get('status')!r}")
            paused = call("urukai_pause", {"run_id": run_id})
            self.require("lifecycle:pause", paused.get("status") == "paused", f"status={paused.get('status')!r}")
            resumed = call("urukai_resume", {"run_id": run_id})
            self.require("lifecycle:resume", resumed.get("status") == "running", f"status={resumed.get('status')!r}")
            cancelled = call("urukai_cancel", {"run_id": run_id})
            self.require("lifecycle:cancel", cancelled.get("status") == "cancelled", f"status={cancelled.get('status')!r}")
            result = call("urukai_result", {"run_id": run_id})
            self.require("lifecycle:result", result.get("result_available") is True, f"status={result.get('status')!r}")
        except ProbeFailure as exc:
            self.record("lifecycle", False, str(exc))

    def failed(self) -> list[dict[str, Any]]:
        return [s for s in self.steps if not s["ok"]]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Probe an Urukai MCP server over stdio (no model calls)")
    parser.add_argument("--urukai", metavar="PATH", help="Path to the urukai executable (adds 'mcp' itself)")
    parser.add_argument("--project", metavar="DIR", help="Project directory passed as --project to the binary")
    parser.add_argument("--fixture", metavar="PATH", nargs="?", const=os.path.abspath(FIXTURE),
                        help="Probe the bundled instrumented fixture instead of a real binary")
    parser.add_argument("--timeout", type=float, default=15.0, help="Per-request timeout in seconds")
    parser.add_argument("--expect-server-name", default="urukai", help="Expected serverInfo.name")
    parser.add_argument("--lifecycle", action="store_true",
                        help="Exercise the full run lifecycle — ONLY valid against the fixture "
                             "(urukai_start on a real server launches a paid research run)")
    parser.add_argument("--json", action="store_true", help="Emit the machine-readable report only")
    parser.add_argument("cmd", nargs="*", help="Explicit server command after -- (overrides --urukai/--fixture)")
    args = parser.parse_args(argv)

    if args.cmd:
        cmd = args.cmd
        lifecycle = args.lifecycle
        if lifecycle and "urukai_mcp_fixture" not in " ".join(cmd):
            print("refusing --lifecycle against a non-fixture target: urukai_start launches paid research runs", file=sys.stderr)
            return 2
    elif args.fixture:
        cmd = [sys.executable, args.fixture]
        lifecycle = args.lifecycle
    elif args.urukai:
        cmd = [args.urukai, "mcp"]
        if args.project:
            cmd = [args.urukai, "--project", os.path.abspath(args.project), "mcp"]
        lifecycle = False  # never start real runs by default
    else:
        parser.error("one of --urukai PATH, --fixture, or an explicit command after -- is required")
        return 2

    probe = Probe(cmd, args.timeout, args.expect_server_name, lifecycle)
    failed: list[dict[str, Any]] = []
    try:
        probe.run()
    except ProbeFailure:
        pass
    finally:
        failed = probe.failed()

    report = {
        "target": cmd,
        "verdict": "PASS" if not failed else "FAIL",
        "steps": probe.steps,
    }
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print(f"target: {' '.join(cmd)}")
        for step in probe.steps:
            mark = "PASS" if step["ok"] else "FAIL"
            print(f"  [{mark}] {step['step']}: {step['detail']}")
        print(f"verdict: {report['verdict']}")
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
