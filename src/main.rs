//! Infrastructure probe for the static site. Never opens project data.
use axum::{Json, Router, routing::get};
use clap::{Parser, Subcommand};
use std::net::SocketAddr;
#[derive(Parser)]
struct Probe {
    #[arg(long, hide = true)]
    project: Option<String>,
    #[command(subcommand)]
    command: Command,
}
#[derive(Subcommand)]
enum Command {
    Serve {
        #[arg(long, default_value = "127.0.0.1:7913")]
        bind: SocketAddr,
    },
}
#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let Command::Serve { bind } = Probe::parse().command;
    anyhow::ensure!(
        bind.ip().is_loopback(),
        "health probe only listens on loopback"
    );
    let listener = tokio::net::TcpListener::bind(bind).await?;
    let app=Router::new().route("/api/health",get(||async {Json(serde_json::json!({"ok":true,"service":"uruk","version":env!("CARGO_PKG_VERSION"),"mode":"static"}))}));
    axum::serve(listener, app).await?;
    Ok(())
}
