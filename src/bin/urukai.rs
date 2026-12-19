//! Local command line and Model Context Protocol over standard I/O.
use clap::{Parser, Subcommand};
use serde_json::json;
use std::path::PathBuf;
use uruk::{
    Result,
    local::{Engine, Start},
    records::RunId,
};

#[derive(Parser)]
#[command(
    version,
    about = "Urukai: local research for agents. Outputs JSON; no hosted account."
)]
struct Cli {
    #[arg(long, global = true, default_value = ".")]
    project: PathBuf,
    #[command(subcommand)]
    command: Action,
}
#[derive(Subcommand)]
enum Action {
    /// Schedule an autonomous run. Requires explicit model configuration.
    Start(Start),
    /// Inspect a run, its controls and budget usage.
    Status { run_id: String },
    /// Stop new model requests; in-flight work may finish.
    Pause { run_id: String },
    /// Resume a paused or interrupted run, keeping existing limits.
    Resume { run_id: String },
    /// Permanently stop a run.
    Cancel { run_id: String },
    /// Return the report and export directory.
    Result { run_id: String },
    /// List this project's runs, newest first.
    List,
    /// Recover interrupted runs without overriding deliberate pauses.
    Recover,
    /// Serve tools over stdio. Does not listen on the network.
    Mcp,
    #[command(hide = true)]
    Worker { run_id: String },
}
#[tokio::main(worker_threads = 2)]
async fn main() {
    if let Err(e) = dispatch(Cli::parse()).await {
        eprintln!("{}", json!({"error":e.to_string()}));
        std::process::exit(1)
    }
}
async fn dispatch(cli: Cli) -> Result<()> {
    let engine = Engine::open(cli.project, std::env::current_exe()?).await?;
    let (name, id) = match cli.command {
        Action::Mcp => return engine.serve_stdio().await,
        Action::Worker { run_id } => return engine.work(&RunId::from_raw(run_id)).await,
        Action::Start(args) => {
            println!("{}", engine.start(args).await?);
            return Ok(());
        }
        Action::List => ("list", None),
        Action::Recover => ("recover", None),
        Action::Status { run_id } => ("status", Some(run_id)),
        Action::Pause { run_id } => ("pause", Some(run_id)),
        Action::Resume { run_id } => ("resume", Some(run_id)),
        Action::Cancel { run_id } => ("cancel", Some(run_id)),
        Action::Result { run_id } => ("result", Some(run_id)),
    };
    println!(
        "{}",
        engine
            .call(name, id.map_or(json!({}), |id| json!({"run_id":id})))
            .await?
    );
    Ok(())
}
