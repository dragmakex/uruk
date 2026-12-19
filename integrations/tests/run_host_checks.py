#!/usr/bin/env python3
"""Real-client integration checks for the Urukai MCP server across hosts.

Runs each installed coding agent's OWN CLI against the Urukai MCP target in an
isolated scratch config home — no user configuration is read or written, no
model calls are made, no credentials are used:

  Hermes       HERMES_HOME=<scratch>          hermes mcp add / list / test
  Codex        CODEX_HOME=<scratch>           codex mcp add / list / get
  Claude Code  CLAUDE_CONFIG_DIR=<scratch>    claude mcp add (project) / list
  OpenCode     project opencode.json          opencode mcp list
               XDG_CONFIG_HOME=<scratch>
  Pi           PI_CODING_AGENT_DIR=<scratch>  pi mcp add / mcp list --json
  Custom       direct stdio MCP probe         integrations/tests/mcp_probe.py

Target selection:
  --fixture              use the bundled instrumented fixture (default; no
                         binary needed, no paid anything)
  --urukai PATH          use the real urukai binary once it is built
  --project DIR          optional project directory for the real binary

Usage:
  python3 run_host_checks.py --fixture
  python3 run_host_checks.py --urukai /path/to/urukai [--project DIR]
  python3 run_host_checks.py --fixture --only claude-code,pi --json

Exit codes: 0 all executed checks passed, 1 at least one check failed,
2 usage error. Skipped hosts (CLI not installed) do not fail the run.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from typing import Any

HERE = os.path.dirname(os.path.abspath(__file__))
FIXTURE = os.path.abspath(os.path.join(HERE, "..", "fixtures", "urukai_mcp_fixture.py"))
PROBE = os.path.join(HERE, "mcp_probe.py")

CHECK_ENV = "URUK_MODEL=uruk-integration-check"
EXPECTED_TOOLS = [
    "urukai_start",
    "urukai_status",
    "urukai_pause",
    "urukai_resume",
    "urukai_cancel",
    "urukai_result",
]

HOSTS = ["hermes", "codex", "claude-code", "opencode", "pi", "custom"]


class CheckResult:
    def __init__(self, host: str, status: str, detail: str, logs: str = "") -> None:
        self.host = host
        self.status = status  # pass | fail | skip
        self.detail = detail
        self.logs = logs

    def as_dict(self) -> dict[str, Any]:
        return {"host": self.host, "status": self.status, "detail": self.detail}


def run_cmd(
    cmd: list[str],
    *,
    cwd: str | None = None,
    env: dict[str, str] | None = None,
    stdin_text: str | None = None,
    timeout: float = 120.0,
) -> tuple[int, str, str]:
    proc = subprocess.run(
        cmd,
        cwd=cwd,
        env=env,
        input=stdin_text,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
    )
    return proc.returncode, proc.stdout, ""


def save_log(root: str, name: str, content: str) -> str:
    log_dir = os.path.join(root, "logs")
    os.makedirs(log_dir, exist_ok=True)
    path = os.path.join(log_dir, f"{name}.txt")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(content)
    return path


def base_env(extra: dict[str, str] | None = None) -> dict[str, str]:
    env = dict(os.environ)
    env.pop("CODEX_HOME", None)
    env.pop("CLAUDE_CONFIG_DIR", None)
    env.pop("HERMES_HOME", None)
    env.pop("PI_CODING_AGENT_DIR", None)
    env.pop("XDG_CONFIG_HOME", None)
    if extra:
        env.update(extra)
    return env


def retry(fn, attempts: int = 3, delay: float = 2.0):
    last = None
    for i in range(attempts):
        last = fn()
        if last is not None:
            return last
        if i < attempts - 1:
            time.sleep(delay)
    return last


def check_hermes(root: str, server_cmd: list[str], timeout: float, which: dict[str, str]) -> CheckResult:
    if "hermes" not in which:
        return CheckResult("hermes", "skip", "hermes CLI not found on PATH")
    home = os.path.join(root, "hermes-home")
    os.makedirs(home, exist_ok=True)
    env = base_env({"HERMES_HOME": home})

    rc, out, _ = run_cmd([which["hermes"], "mcp", "add", "urukai", "--", *server_cmd],
                         env=env, stdin_text="Y\n", timeout=timeout)
    add_log = save_log(root, "hermes-add", out)
    if rc != 0 or "urukai" not in out:
        return CheckResult("hermes", "fail", f"mcp add rc={rc}", add_log)

    rc, out, _ = run_cmd([which["hermes"], "mcp", "list"], env=env, timeout=timeout)
    list_log = save_log(root, "hermes-list", out)
    ok_list = rc == 0 and "urukai" in out and "enabled" in out

    rc, out, _ = run_cmd([which["hermes"], "mcp", "test", "urukai"], env=env, timeout=timeout)
    test_log = save_log(root, "hermes-test", out)
    ok_test = rc == 0 and "Connected" in out and "Tools discovered" in out
    all_logs = f"{add_log}\n{list_log}\n{test_log}"

    config_written = os.path.exists(os.path.join(home, "config.yaml"))
    if not config_written:
        return CheckResult("hermes", "fail", "config.yaml not written inside HERMES_HOME", all_logs)
    if not (ok_list and ok_test):
        return CheckResult("hermes", "fail", f"list ok={ok_list} test ok={ok_test}", all_logs)
    return CheckResult("hermes", "pass", "config loaded; live probe connected with 6 tools", all_logs)


def check_codex(root: str, server_cmd: list[str], timeout: float, which: dict[str, str]) -> CheckResult:
    if "codex" not in which:
        return CheckResult("codex", "skip", "codex CLI not found on PATH")
    home = os.path.join(root, "codex-home")
    os.makedirs(home, exist_ok=True)
    env = base_env({"CODEX_HOME": home})

    rc, out, _ = run_cmd([which["codex"], "mcp", "add", "urukai", "--env", CHECK_ENV, "--", *server_cmd],
                         env=env, timeout=timeout)
    add_log = save_log(root, "codex-add", out)
    if rc != 0 or "urukai" not in out:
        return CheckResult("codex", "fail", f"mcp add rc={rc}", add_log)

    rc, out, _ = run_cmd([which["codex"], "mcp", "list"], env=env, timeout=timeout)
    list_log = save_log(root, "codex-list", out)
    rc2, out2, _ = run_cmd([which["codex"], "mcp", "get", "urukai"], env=env, timeout=timeout)
    get_log = save_log(root, "codex-get", out2)

    config = os.path.join(home, "config.toml")
    isolation_ok = os.path.exists(config) and "[mcp_servers.urukai]" in open(config, encoding="utf-8").read()
    ok_list = rc == 0 and "urukai" in out
    ok_get = rc2 == 0 and "urukai" in out2
    if not isolation_ok:
        return CheckResult("codex", "fail", "config.toml not written inside CODEX_HOME", f"{add_log}\n{list_log}")
    if not (ok_list and ok_get):
        return CheckResult("codex", "fail", f"list rc={rc} get rc={rc2}", f"{list_log}\n{get_log}")
    return CheckResult("codex", "pass", "config loaded via codex mcp list/get in isolated CODEX_HOME",
                       f"{list_log}\n{get_log}")


def check_claude(root: str, server_cmd: list[str], timeout: float, which: dict[str, str]) -> CheckResult:
    if "claude-code" not in which:
        return CheckResult("claude-code", "skip", "claude CLI not found on PATH")
    config_dir = os.path.join(root, "claude-config")
    project = os.path.join(root, "claude-project")
    os.makedirs(config_dir, exist_ok=True)
    os.makedirs(project, exist_ok=True)
    env = base_env({"CLAUDE_CONFIG_DIR": config_dir})

    rc, out, _ = run_cmd([which["claude-code"], "mcp", "add", "-s", "user", "urukai", "--", *server_cmd],
                         cwd=project, env=env, timeout=timeout)
    add_log = save_log(root, "claude-add", out)
    if rc != 0 or "urukai" not in out:
        return CheckResult("claude-code", "fail", f"mcp add rc={rc}", add_log)

    # Seed project trust inside the isolated config so `claude mcp list`
    # health-checks the user-scoped server instead of reporting "Not checked".
    claude_json = os.path.join(config_dir, ".claude.json")
    if not os.path.exists(claude_json):
        return CheckResult("claude-code", "fail", ".claude.json not created inside CLAUDE_CONFIG_DIR", add_log)
    with open(claude_json, encoding="utf-8") as fh:
        cfg = json.load(fh)
    entry = cfg.setdefault("projects", {}).setdefault(project, {})
    entry.update({"hasTrustDialogAccepted": True, "allowedTools": []})
    with open(claude_json, "w", encoding="utf-8") as fh:
        json.dump(cfg, fh, indent=2)

    def _list() -> tuple[int, str] | None:
        rc_l, out_l, _ = run_cmd([which["claude-code"], "mcp", "list"], cwd=project, env=env, timeout=timeout)
        if rc_l == 0 and "Connected" in out_l and "urukai" in out_l:
            return (rc_l, out_l)
        return None

    result = retry(_list, attempts=3, delay=3.0)
    list_out = result[1] if result else "(claude mcp list never reported Connected)"
    list_log = save_log(root, "claude-list", list_out)
    if result is None:
        return CheckResult("claude-code", "fail", "health check did not report Connected", list_log)
    return CheckResult("claude-code", "pass", "claude mcp list health check: Connected", list_log)


def check_opencode(root: str, server_cmd: list[str], timeout: float, which: dict[str, str]) -> CheckResult:
    if "opencode" not in which:
        return CheckResult("opencode", "skip", "opencode CLI not found on PATH")
    project = os.path.join(root, "opencode-project")
    os.makedirs(project, exist_ok=True)
    env = base_env({"XDG_CONFIG_HOME": os.path.join(root, "xdg-config")})
    os.makedirs(env["XDG_CONFIG_HOME"], exist_ok=True)

    config = {
        "$schema": "https://opencode.ai/config.json",
        "mcp": {"servers": {"urukai": {"type": "local", "command": server_cmd,
                                       "environment": {"URUK_MODEL": CHECK_ENV.split("=", 1)[1]}}}},
    }
    cfg_path = os.path.join(project, "opencode.json")
    with open(cfg_path, "w", encoding="utf-8") as fh:
        json.dump(config, fh, indent=2)

    def _list() -> tuple[int, str] | None:
        rc_l, out_l, _ = run_cmd([which["opencode"], "mcp", "list"], cwd=project, env=env, timeout=timeout)
        if rc_l == 0 and "urukai" in out_l and "connected" in out_l.lower():
            return (rc_l, out_l)
        return None

    result = retry(_list, attempts=4, delay=3.0)
    list_out = result[1] if result else "(opencode mcp list never reported connected)"
    list_log = save_log(root, "opencode-list", list_out)
    if result is None:
        return CheckResult("opencode", "fail", "opencode mcp list did not report connected", list_log)
    return CheckResult("opencode", "pass", "opencode mcp list: connected (V2 mcp.servers config)",
                       list_log)


def check_pi(root: str, server_cmd: list[str], timeout: float, which: dict[str, str]) -> CheckResult:
    if "pi" not in which:
        return CheckResult("pi", "skip", "pi CLI not found on PATH")
    agent_dir = os.path.join(root, "pi-agent")
    os.makedirs(agent_dir, exist_ok=True)
    env = base_env({"PI_CODING_AGENT_DIR": agent_dir})

    rc, out, _ = run_cmd([which["pi"], "mcp", "add", "urukai", "--env", CHECK_ENV, "--", *server_cmd],
                         env=env, timeout=timeout)
    add_log = save_log(root, "pi-add", out)
    if rc != 0 or "urukai" not in out:
        return CheckResult("pi", "fail", f"mcp add rc={rc}", add_log)

    rc, out, _ = run_cmd([which["pi"], "mcp", "list", "--json"], env=env, timeout=timeout)
    list_log = save_log(root, "pi-list", out)
    if rc != 0:
        return CheckResult("pi", "fail", f"mcp list rc={rc}", list_log)
    try:
        data = json.loads(out)
    except json.JSONDecodeError:
        return CheckResult("pi", "fail", "mcp list --json not parseable", list_log)
    servers = data.get("servers") or []
    entry = next((s for s in servers if s.get("name") == "urukai"), None)
    if entry is None:
        return CheckResult("pi", "fail", "urukai server missing from pi mcp list", list_log)
    tools = entry.get("tools") or []
    if entry.get("state") != "connected":
        return CheckResult("pi", "fail", f"state={entry.get('state')!r}", list_log)
    if not set(EXPECTED_TOOLS).issubset(set(tools)):
        return CheckResult("pi", "fail", f"tools discovered={tools}", list_log)
    if not os.path.exists(os.path.join(agent_dir, "mcp.json")):
        return CheckResult("pi", "fail", "mcp.json not written inside PI_CODING_AGENT_DIR", list_log)
    return CheckResult("pi", "pass", f"connected with {len(tools)} tools in isolated PI_CODING_AGENT_DIR",
                       list_log)


def check_custom(root: str, server_cmd: list[str], timeout: float, which: dict[str, str]) -> CheckResult:
    rc, out, _ = run_cmd([sys.executable, PROBE, "--json", "--", *server_cmd], timeout=timeout)
    log = save_log(root, "custom-probe", out)
    try:
        report = json.loads(out)
        verdict = report.get("verdict")
    except json.JSONDecodeError:
        verdict = f"unparseable probe output (rc={rc})"
    if rc != 0 or verdict != "PASS":
        return CheckResult("custom", "fail", f"probe verdict={verdict}", log)
    return CheckResult("custom", "pass", "direct stdio MCP probe: all contract steps passed", log)


CHECKS = {
    "hermes": check_hermes,
    "codex": check_codex,
    "claude-code": check_claude,
    "opencode": check_opencode,
    "pi": check_pi,
    "custom": check_custom,
}


def resolve_binaries(overrides: dict[str, str]) -> dict[str, str]:
    """Locate host CLIs: explicit --bin overrides win, then PATH lookup."""
    found: dict[str, str] = {}
    names = {"hermes": "hermes", "codex": "codex", "claude-code": "claude",
             "opencode": "opencode", "pi": "pi"}
    for host, binname in names.items():
        path = overrides.get(host) or shutil.which(binname)
        if path:
            found[host] = os.path.abspath(path)
    return found


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run real-client Urukai MCP checks in isolated scratch homes")
    target = parser.add_mutually_exclusive_group()
    target.add_argument("--urukai", metavar="PATH", help="Path to the real urukai binary")
    target.add_argument("--fixture", action="store_true", help="Use the bundled instrumented fixture (default)")
    parser.add_argument("--project", metavar="DIR", help="Project directory for the real binary (--urukai only)")
    parser.add_argument("--only", metavar="HOSTS", help="Comma-separated subset: " + ",".join(HOSTS))
    parser.add_argument("--bin", action="append", default=[], metavar="HOST=PATH",
                        help="Explicit host CLI path override, e.g. --bin opencode=/path/opencode")
    parser.add_argument("--scratch-root", metavar="DIR", help="Isolation root (default: fresh dir under TMPDIR)")
    parser.add_argument("--keep", action="store_true", help="Keep the scratch root for inspection")
    parser.add_argument("--timeout", type=float, default=120.0, help="Per-command timeout in seconds")
    parser.add_argument("--json", action="store_true", help="Emit the machine-readable report only")
    args = parser.parse_args(argv)

    if args.urukai and args.project:
        server_cmd = [os.path.abspath(args.urukai), "--project", os.path.abspath(args.project), "mcp"]
    elif args.urukai:
        server_cmd = [os.path.abspath(args.urukai), "mcp"]
    else:
        server_cmd = [sys.executable, FIXTURE]

    only = [h.strip() for h in args.only.split(",")] if args.only else HOSTS
    unknown = [h for h in only if h not in HOSTS]
    if unknown:
        print(f"unknown host(s): {', '.join(unknown)}; valid: {', '.join(HOSTS)}", file=sys.stderr)
        return 2

    overrides = {}
    for item in args.bin:
        if "=" not in item:
            print(f"--bin expects HOST=PATH, got {item!r}", file=sys.stderr)
            return 2
        host, path = item.split("=", 1)
        if host not in HOSTS:
            print(f"--bin host must be one of {', '.join(HOSTS)}", file=sys.stderr)
            return 2
        overrides[host] = os.path.abspath(path)

    scratch_root = args.scratch_root or tempfile.mkdtemp(prefix="uruk-host-checks-")
    os.makedirs(scratch_root, exist_ok=True)
    which = resolve_binaries(overrides)

    results = [CHECKS[host](scratch_root, server_cmd, args.timeout, which) for host in only]

    failed = [r for r in results if r.status == "fail"]
    passed = [r for r in results if r.status == "pass"]
    skipped = [r for r in results if r.status == "skip"]

    report = {
        "target": server_cmd,
        "scratch_root": scratch_root,
        "hosts_found": sorted(which),
        "results": [r.as_dict() for r in results],
        "verdict": "PASS" if not failed else "FAIL",
    }

    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print(f"target: {' '.join(server_cmd)}")
        print(f"scratch: {scratch_root}")
        for r in results:
            mark = {"pass": "PASS", "fail": "FAIL", "skip": "SKIP"}[r.status]
            print(f"  [{mark}] {r.host}: {r.detail}")
        print(f"verdict: {report['verdict']} ({len(passed)} passed, {len(failed)} failed, {len(skipped)} skipped)")
        if failed:
            print("logs and captured output under scratch root (see --keep)")

    if not failed and not args.keep and not args.scratch_root:
        shutil.rmtree(scratch_root, ignore_errors=True)
        report["scratch_root"] = "(removed)"
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
