//! Local control plane shared by the library, native bindings, CLI and MCP.
mod meter;
mod protocol;
mod worker;
use crate::{
    Error, Result,
    provider::HttpProvider,
    records::*,
    store::{STATE_DB_RELATIVE, Store, insert_run_and_goal_in_tx},
};
pub(crate) use meter::Meter;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use time::OffsetDateTime;

#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize, clap::ValueEnum)]
#[serde(rename_all = "kebab-case")]
pub enum Depth {
    Low,
    #[default]
    Medium,
    High,
    ExtraHigh,
    Max,
}
impl Depth {
    // Breadth, rounds, debate turns and acquisitions. Never raise a resource ceiling.
    fn settings(self) -> (usize, u32, u32, u32) {
        match self {
            Self::Low => (2, 6, 1, 2),
            Self::Medium => (3, 12, 2, 4),
            Self::High => (4, 24, 3, 8),
            Self::ExtraHigh => (6, 48, 5, 16),
            Self::Max => (8, 128, 8, 32),
        }
    }
}
#[derive(Clone, Debug, Deserialize, Serialize, clap::Args)]
#[serde(deny_unknown_fields)]
pub struct Start {
    #[arg(long)]
    pub question: String,
    #[arg(long, value_enum, default_value = "medium")]
    #[serde(default)]
    pub depth: Depth,
    /// Total logical model calls including review and synthesis.
    #[arg(long)]
    pub max_calls: Option<u32>,
    /// Total physical requests including resends and probes.
    #[arg(long)]
    pub max_requests: Option<u32>,
    /// Conservative total token allowance. See README for accounting assumptions.
    #[arg(long)]
    pub max_tokens: Option<u64>,
    #[arg(long)]
    pub max_micro_usd: Option<u64>,
    #[arg(long)]
    pub deadline_seconds: Option<u32>,
    /// Enable literature discovery; requires host permission.
    #[arg(long)]
    #[serde(default)]
    pub search: bool,
    /// Project-relative documents under the host's input directory.
    #[arg(long = "input")]
    #[serde(default)]
    pub inputs: Vec<String>,
}
impl Start {
    pub fn new(question: impl Into<String>) -> Self {
        Self {
            question: question.into(),
            depth: Depth::default(),
            max_calls: None,
            max_requests: None,
            max_tokens: None,
            max_micro_usd: None,
            deadline_seconds: None,
            search: false,
            inputs: vec![],
        }
    }
}
#[derive(Clone)]
pub struct Engine {
    store: Store,
    executable: PathBuf,
}
impl Engine {
    /// Use a trusted project directory and an explicit path to the urukai worker binary.
    pub async fn open(project: impl AsRef<Path>, executable: impl Into<PathBuf>) -> Result<Self> {
        let path = project.as_ref();
        std::fs::create_dir_all(path)?;
        let root = path.canonicalize()?;
        let state = root.join(".uruk");
        if state.is_symlink() || root.join("runs").is_symlink() {
            return Err(Error::permission(
                "project storage cannot be a symbolic link",
            ));
        }
        let mut dir = std::fs::DirBuilder::new();
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            dir.mode(0o700);
        }
        dir.recursive(true).create(&state)?;
        dir.create(root.join("runs"))?;
        let store = Store::open(root.join(STATE_DB_RELATIVE)).await?;
        sqlx::query(include_str!("control.sql"))
            .execute(store.pool())
            .await?;
        Ok(Self {
            store,
            executable: executable.into(),
        })
    }
    pub fn store(&self) -> &Store {
        &self.store
    }
    pub async fn start(&self, args: Start) -> Result<Value> {
        let question = args.question.trim();
        if question.is_empty() || question.len() > 32768 || args.inputs.len() > 32 {
            return Err(Error::validation(
                "provide a question of 1..32768 bytes and at most 32 documents",
            ));
        }
        if args.search && std::env::var("URUK_ALLOW_SEARCH").as_deref() != Ok("1") {
            return Err(Error::permission(
                "literature search is not enabled by this host",
            ));
        }
        let limits = meter::Limits::new(&args)?;
        let route = worker::route()?;
        let now = OffsetDateTime::now_utc();
        let id = RunId::new();
        let (project_id, name) = self.store.project_identity();
        let (_, rounds, debate, acquisitions) = args.depth.settings();
        let mut permissions = Permissions {
            disclose_to_provider: true,
            ..Default::default()
        };
        if args.search {
            permissions.network = true;
            permissions.allowed_tools = crate::search::DEFAULT_CONNECTOR_TOOLS
                .iter()
                .map(|s| s.to_string())
                .collect();
        }
        let mut inputs = vec![];
        for document in &args.inputs {
            let root = std::env::var_os("URUK_INPUT_DIR").ok_or_else(|| {
                Error::permission("host must set URUK_INPUT_DIR for document access")
            })?;
            let root = PathBuf::from(root).canonicalize()?;
            let file = root.join(document).canonicalize()?;
            if !file.starts_with(&root)
                || !file.is_file()
                || file.metadata()?.len() > 32 * 1024 * 1024
            {
                return Err(Error::permission("not an allowed input file"));
            }
            let locator = file.to_string_lossy().to_string();
            permissions.read_paths.push(locator.clone());
            inputs.push(InputRef {
                locator,
                note: None,
            });
        }
        let goal=Goal{id:GoalId::new(),schema_version:SCHEMA_VERSION,run_id:id.clone(),revision:0,question:question.into(),deliverables:vec!["Compare reviewed hypotheses, cite the available evidence, record objections and unresolved questions.".into()],inputs,scope:None,exclusions:vec![],known_facts:vec![],assumptions:vec![],rubric:Rubric::default(),permissions,budget:Budget{max_model_calls:limits.calls,max_iterations:rounds,reserve_calls_for_output:1,max_debate_turns:debate,max_acquisitions:acquisitions},profile:None,revision_reason:None,created_at:now};
        let run = Run {
            id: id.clone(),
            schema_version: SCHEMA_VERSION,
            project_id,
            goal_id: goal.id.clone(),
            plan_id: None,
            state: RunState::Queued,
            stop_condition: None,
            iterations: 0,
            created_at: now,
            updated_at: now,
        };
        self.store.ensure_project(&run.project_id, &name).await?;
        let mut tx = self.store.begin_write().await?;
        insert_run_and_goal_in_tx(tx.conn(), &run, &goal).await?;
        sqlx::query("INSERT INTO local_runs(run_id,depth,limits,route,deadline) VALUES(?,?,?,?,?)")
            .bind(id.as_str())
            .bind(serde_json::to_string(&args.depth)?)
            .bind(serde_json::to_string(&limits)?)
            .bind(route)
            .bind(limits.deadline)
            .execute(tx.conn())
            .await?;
        tx.commit().await?;
        self.launch(&id)?;
        self.status(&id).await
    }
    pub async fn status(&self, id: &RunId) -> Result<Value> {
        let (depth,limits,paused,sends,tokens,spent,waiting,reason):(String,String,bool,i64,i64,i64,bool,Option<String>)=sqlx::query_as("SELECT depth,limits,paused,sends,token_reserve,spend_reserve,waiting,reason FROM local_runs WHERE run_id=?").bind(id.as_str()).fetch_optional(self.store.pool()).await?.ok_or_else(||Error::NotFound("unknown local run".into()))?;
        let run = self.store.get_run(id).await?;
        let state = if run.state.is_terminal() {
            run.state.as_str()
        } else if paused {
            "paused"
        } else if waiting || self.store.run_timing(id).await?.is_paused() {
            "queued"
        } else {
            run.state.as_str()
        };
        let usage = self.store.budget_usage(id).await?;
        Ok(
            json!({"run_id":id,"state":state,"depth":serde_json::from_str::<Depth>(&depth)?,"iterations":run.iterations,"stop_condition":run.stop_condition,"reason":reason,"usage":usage,"requests":sends,"reserved_token_units":tokens,"reserved_micro_usd":spent,"limits":serde_json::from_str::<Value>(&limits)?}),
        )
    }
    pub async fn call(&self, action: &str, arguments: Value) -> Result<Value> {
        if action == "start" {
            return self.start(serde_json::from_value(arguments)?).await;
        }
        if action == "list" || action == "recover" {
            if arguments != json!({}) {
                return Err(Error::validation("no arguments expected"));
            }
            let ids:Vec<String>=sqlx::query_scalar("SELECT l.run_id FROM local_runs l JOIN runs r ON r.id=l.run_id WHERE ? OR (l.paused=0 AND r.state IN ('queued','running')) ORDER BY l.rowid DESC").bind(action=="list").fetch_all(self.store.pool()).await?;
            let mut rows = vec![];
            for key in ids {
                let id = RunId::from_raw(key);
                if action == "recover" {
                    self.check_route(&id).await?;
                    self.launch(&id)?;
                }
                rows.push(self.status(&id).await?);
            }
            return Ok(json!({"runs":rows}));
        }
        #[derive(Deserialize)]
        #[serde(deny_unknown_fields)]
        struct Target {
            run_id: String,
        }
        let id = RunId::from_raw(serde_json::from_value::<Target>(arguments)?.run_id);
        let mut status = self.status(&id).await?;
        match action {
            "status" => return Ok(status),
            "pause" | "resume" => {
                if action == "resume" {
                    self.check_route(&id).await?;
                }
                let update=sqlx::query("UPDATE local_runs SET paused=? WHERE run_id=? AND run_id IN (SELECT id FROM runs WHERE state IN ('queued','running'))").bind(action=="pause").bind(id.as_str()).execute(self.store.pool()).await?;
                if update.rows_affected() == 0 {
                    return Err(Error::validation("run is already terminal"));
                }
                if action == "resume" {
                    self.launch(&id)?;
                }
            }
            "cancel" => {
                self.store.cancel_run(&id, "cancelled by host").await?;
            }
            "result" => {
                if !self.store.get_run(&id).await?.state.is_terminal() {
                    return Err(Error::validation("run is not terminal; use status"));
                }
                let export = crate::report::export_run(&self.store, &id).await?;
                let text = tokio::fs::read_to_string(export.dir.join("REPORT.md")).await?;
                status["report"] = json!(text);
                status["directory"] = json!(export.dir);
                status["files"] = json!(export.files);
                status["partial"] = json!(export.partial);
                return Ok(status);
            }
            _ => return Err(Error::validation("unknown action")),
        }
        self.status(&id).await
    }
}
