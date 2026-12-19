//! Acceptance tests for the web-only command surface.
//!
//! The local CLI is the only frontend. Research operations (starting and
//! stopping runs, reports) are `urukai` subcommands over `src/local`.
//! These tests run the compiled binary itself, so they pin the contract a
//! user actually sees, not an internal parser type.

use std::io::Read as _;
use std::net::{TcpListener, TcpStream};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

fn urukai() -> Command {
    Command::new(env!("CARGO_BIN_EXE_urukai"))
}

/// The static distribution site's health-only probe binary.
fn health_probe() -> Command {
    Command::new(env!("CARGO_BIN_EXE_uruk"))
}

/// Every command surface the web-only product removed. The names that never
/// existed (`list`, `inspect`, `export`, `search`, `passage`) are pinned
/// alongside the removed ones so none of them can quietly appear later.
const REMOVED_COMMANDS: &[&str] = &[
    "run", "inspect", "stop", "revise", "feedback", "approve", "deny", "export", "search",
    "passage", "passages", "report", "prompts",
];

#[test]
fn help_offers_the_local_surface_and_no_removed_command() {
    let out = urukai().arg("--help").output().expect("run urukai --help");
    assert!(out.status.success(), "--help must succeed");
    let help = String::from_utf8(out.stdout).expect("utf-8 help text");

    for offered in [
        "start", "status", "pause", "resume", "cancel", "result", "list", "recover", "mcp",
    ] {
        let as_subcommand = format!("\n  {offered}");
        assert!(
            help.contains(&as_subcommand),
            "help must offer `{offered}`:\n{help}"
        );
    }
    for removed in REMOVED_COMMANDS {
        let as_subcommand = format!("\n  {removed}");
        assert!(
            !help.contains(&as_subcommand),
            "help must not offer `{removed}`:\n{help}"
        );
    }
}

#[test]
fn removed_commands_fail_to_parse_and_touch_no_state() {
    for removed in REMOVED_COMMANDS {
        let dir = tempfile::tempdir().expect("tempdir");
        let out = urukai()
            .args(["--project", dir.path().to_str().expect("utf-8 path")])
            .arg(removed)
            .output()
            .unwrap_or_else(|e| panic!("spawn uruk {removed}: {e}"));

        assert_eq!(
            out.status.code(),
            Some(2),
            "`uruk {removed}` must fail at parse time (clap exit code 2)"
        );
        let stderr = String::from_utf8_lossy(&out.stderr);
        assert!(
            stderr.contains("unrecognized subcommand"),
            "`uruk {removed}` must be unrecognized, got:\n{stderr}"
        );
        assert!(
            !dir.path().join(".uruk").exists(),
            "`uruk {removed}` must not create project state"
        );
    }
}

#[test]
fn no_command_is_a_usage_error() {
    let out = urukai().output().expect("run uruk");
    assert_eq!(out.status.code(), Some(2), "bare `uruk` must print usage");
    let stderr = String::from_utf8_lossy(&out.stderr);
    assert!(stderr.contains("Usage"), "expected usage text:\n{stderr}");
}
#[test]
fn serve_starts_and_answers_health() {
    // Reserve a free port, then hand it to the server. The tiny window
    // between drop and bind is acceptable for a local test.
    let port = TcpListener::bind("127.0.0.1:0")
        .expect("probe a free port")
        .local_addr()
        .expect("probe addr")
        .port();
    let bind = format!("127.0.0.1:{port}");

    let child = health_probe()
        .args(["serve", "--bind", &bind])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .expect("spawn the health probe");
    let _guard = child;

    let response =
        get_health(&bind, Duration::from_secs(30)).expect("serve must answer /api/health");
    assert!(
        response.contains("200 OK"),
        "expected HTTP 200, got:\n{response}"
    );
    assert!(
        response.contains("\"service\":\"uruk\""),
        "expected the uruk health body, got:\n{response}"
    );
}

/// Poll `GET /api/health` until the server answers or the deadline passes.
fn get_health(addr: &str, timeout: Duration) -> Option<String> {
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if let Ok(mut stream) = TcpStream::connect(addr) {
            let request =
                format!("GET /api/health HTTP/1.1\r\nHost: {addr}\r\nConnection: close\r\n\r\n");
            if std::io::Write::write_all(&mut stream, request.as_bytes()).is_ok() {
                let mut response = String::new();
                if stream.read_to_string(&mut response).is_ok() && !response.is_empty() {
                    return Some(response);
                }
            }
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    None
}
