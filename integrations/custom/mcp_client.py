#!/usr/bin/env python3
"""Reusable stdio MCP client for custom agents integrating Urukai.

Custom agents that implement the Model Context Protocol client side can embed
`UrukaiMcpClient` to talk to `urukai mcp` (or the instrumented fixture) with a
few typed methods. Stdlib only; mirrors the wire protocol the big hosts use
(newline-delimited JSON-RPC 2.0 over stdio).

Example:

    from mcp_client import UrukaiMcpClient

    with UrukaiMcpClient(["/path/to/urukai", "mcp"]) as uruk:
        tools = uruk.list_tools()
        run = uruk.start("What is known about X?", depth="high", max_calls=60)
        while True:
            state = uruk.status(run["run_id"])
            if state["status"] in ("completed", "cancelled"):
                break
            time.sleep(10)
        report = uruk.result(run["run_id"])

`start()` launches a real, paid research run against the real binary — only
call it when a run is actually wanted. Against the fixture it is free.
"""

from __future__ import annotations

import json
import subprocess
import threading
import time
from queue import Empty, Queue
from typing import Any


class UrukaiMcpError(RuntimeError):
    pass


class UrukaiMcpClient:
    def __init__(self, cmd: list[str], request_timeout: float = 30.0) -> None:
        self.cmd = cmd
        self.request_timeout = request_timeout
        self._proc: subprocess.Popen | None = None
        self._q: Queue = Queue()
        self._id = 0

    # -- lifecycle ---------------------------------------------------------
    def __enter__(self) -> "UrukaiMcpClient":
        self._proc = subprocess.Popen(
            self.cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.PIPE, text=True, encoding="utf-8", bufsize=1)
        threading.Thread(target=self._pump, daemon=True).start()
        self.initialize()
        return self

    def __exit__(self, *_exc: Any) -> None:
        if self._proc:
            try:
                if self._proc.stdin is not None:
                    self._proc.stdin.close()
                self._proc.wait(timeout=5)
            except Exception:
                self._proc.kill()

    def _pump(self) -> None:
        assert self._proc is not None and self._proc.stdout is not None
        for line in self._proc.stdout:
            line = line.strip()
            if line:
                self._q.put(line)

    # -- protocol ----------------------------------------------------------
    def _call(self, method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        self._id += 1
        frame: dict[str, Any] = {"jsonrpc": "2.0", "id": self._id, "method": method}
        if params is not None:
            frame["params"] = params
        assert self._proc is not None and self._proc.stdin is not None
        self._proc.stdin.write(json.dumps(frame, separators=(",", ":")) + "\n")
        self._proc.stdin.flush()
        deadline = time.monotonic() + self.request_timeout
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise UrukaiMcpError(f"timeout waiting for response to {method}")
            try:
                msg = json.loads(self._q.get(timeout=remaining))
            except Empty:
                continue
            if msg.get("id") == self._id:
                if "error" in msg:
                    raise UrukaiMcpError(f"{method}: {msg['error']}")
                return msg.get("result") or {}

    def initialize(self) -> dict[str, Any]:
        result = self._call("initialize", {
            "protocolVersion": "2025-06-18",
            "capabilities": {},
            "clientInfo": {"name": "custom-agent", "version": "0.0.0"},
        })
        assert self._proc is not None and self._proc.stdin is not None
        self._proc.stdin.write(json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}) + "\n")
        self._proc.stdin.flush()
        return result

    def list_tools(self) -> list[dict[str, Any]]:
        return (self._call("tools/list").get("tools")) or []

    def _call_tool(self, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        result = self._call("tools/call", {"name": name, "arguments": arguments})
        if result.get("isError"):
            text = " ".join(c.get("text", "") for c in result.get("content", [])
                            if isinstance(c, dict))
            raise UrukaiMcpError(text or f"{name} failed")
        sc = result.get("structuredContent")
        if isinstance(sc, dict):
            return sc
        for c in result.get("content", []):
            if isinstance(c, dict) and c.get("type") == "text":
                try:
                    return json.loads(c["text"])
                except (json.JSONDecodeError, KeyError):
                    return {"raw": c.get("text", "")}
        return {}

    # -- urukai tool surface -------------------------------------------------
    def start(self, question: str, depth: str | None = None,
              max_calls: int | None = None) -> dict[str, Any]:
        args: dict[str, Any] = {"question": question}
        if depth is not None:
            args["depth"] = depth
        if max_calls is not None:
            args["max_calls"] = max_calls
        return self._call_tool("urukai_start", args)

    def status(self, run_id: str) -> dict[str, Any]:
        return self._call_tool("urukai_status", {"run_id": run_id})

    def pause(self, run_id: str) -> dict[str, Any]:
        return self._call_tool("urukai_pause", {"run_id": run_id})

    def resume(self, run_id: str) -> dict[str, Any]:
        return self._call_tool("urukai_resume", {"run_id": run_id})

    def cancel(self, run_id: str) -> dict[str, Any]:
        return self._call_tool("urukai_cancel", {"run_id": run_id})

    def result(self, run_id: str) -> dict[str, Any]:
        return self._call_tool("urukai_result", {"run_id": run_id})


def main() -> int:  # demo against the fixture: no model calls, free
    import os
    fixture = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                           "..", "fixtures", "urukai_mcp_fixture.py")
    with UrukaiMcpClient([__import__("sys").executable, fixture]) as uruk:
        print("server:", uruk.initialize.__name__, "ok;",
              len(uruk.list_tools()), "tools")
        print("tools:", sorted(t["name"] for t in uruk.list_tools()))
        print("status(unknown):", end=" ")
        try:
            uruk.status("no-such-run")
        except UrukaiMcpError as exc:
            print("clean tool error:", exc)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
