use super::meter::Limits;
use super::*;
use crate::{
    provider::Provider,
    runtime::{ConcurrencyLimits, Scheduler, SchedulerConfig},
    store::ProjectLock,
};
use std::{
    process::{Command, Stdio},
    sync::Arc,
};
use tokio::time::{Duration, sleep};

fn provider() -> Result<HttpProvider> {
    let p = HttpProvider::from_env()?.ok_or_else(|| {
        Error::validation("configure URUK_PROVIDER_URL and URUK_MODEL; no implicit model access")
    })?;
    if p.default_model().trim().is_empty() {
        return Err(Error::validation("empty model name"));
    }
    Ok(p)
}
pub(super) fn route() -> Result<String> {
    let p = provider()?;
    let vars = [
        "URUK_FALLBACK_URL",
        "URUK_FALLBACK_MODEL",
        "URUK_REASONING_EFFORT",
        "URUK_INPUT_DIR",
        "URUK_ALLOW_SEARCH",
        "URUK_WORST_REQUEST_MICRO_USD",
        "URUK_OPENALEX_BASE",
        "URUK_CROSSREF_BASE",
        "URUK_ARXIV_BASE",
    ]
    .map(|key| std::env::var(key).ok());
    Ok(serde_json::to_string(&ContentHash::of_str(
        &json!([p.base_url(), p.default_model(), vars]).to_string(),
    ))?)
}
impl Engine {
    pub(super) async fn check_route(&self, id: &RunId) -> Result<()> {
        let pinned: String = sqlx::query_scalar("SELECT route FROM local_runs WHERE run_id=?")
            .bind(id.as_str())
            .fetch_one(self.store.pool())
            .await?;
        if pinned != route()? {
            return Err(Error::permission(
                "resume with the same authorized model routes and permissions",
            ));
        }
        Ok(())
    }
    pub(super) fn launch(&self, id: &RunId) -> Result<()> {
        let mut command = Command::new(&self.executable);
        command
            .arg("--project")
            .arg(self.store.project_dir())
            .arg("worker")
            .arg(id.as_str())
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            command.process_group(0);
        }
        let mut child = command.spawn()?;
        std::thread::spawn(move || {
            let _ = child.wait();
        });
        Ok(())
    }
    /// A process owns the project while scheduling. Contenders queue without spending calls.
    pub async fn work(&self, id: &RunId) -> Result<()> {
        self.check_route(id).await?;
        let (depth, raw): (String, String) =
            sqlx::query_as("SELECT depth,limits FROM local_runs WHERE run_id=?")
                .bind(id.as_str())
                .fetch_one(self.store.pool())
                .await?;
        let depth: Depth = serde_json::from_str(&depth)?;
        let limits: Limits = serde_json::from_str(&raw)?;
        let _lock = loop {
            let (terminal,paused,first):(bool,bool,bool)=sqlx::query_as("SELECT r.state NOT IN ('running','queued'),l.paused,l.rowid=(SELECT min(x.rowid) FROM local_runs x JOIN runs y ON x.run_id=y.id WHERE x.paused=0 AND y.state IN ('running','queued') AND x.deadline>unixepoch() AND x.route=l.route) FROM local_runs l JOIN runs r ON r.id=l.run_id WHERE l.run_id=?").bind(id.as_str()).fetch_one(self.store.pool()).await?;
            if terminal {
                return Ok(());
            }
            let expired = OffsetDateTime::now_utc().unix_timestamp() >= limits.deadline;
            if expired || (!paused && first) {
                match ProjectLock::acquire(self.store.project_dir()) {
                    Ok(lock) => break lock,
                    Err(Error::Permission(_)) => {}
                    Err(e) => return Err(e),
                }
            }
            sleep(Duration::from_millis(300)).await;
        };
        if self.store.get_run(id).await?.state.is_terminal() {
            return Ok(());
        }
        crate::diagnostics::interrupt_leftovers(&self.store).await?;
        let remaining = limits.deadline - OffsetDateTime::now_utc().unix_timestamp();
        let run = self.drive(id, depth, limits);
        let outcome = if remaining <= 0 {
            None
        } else {
            tokio::time::timeout(Duration::from_secs(remaining as u64), run)
                .await
                .ok()
        };
        match outcome {
            None => {
                self.store.reconcile_interrupted(id).await?;
                self.store.cancel_pending_tasks(id).await?;
                sqlx::query("UPDATE local_runs SET reason='deadline' WHERE run_id=?")
                    .bind(id.as_str())
                    .execute(self.store.pool())
                    .await?;
                self.store
                    .finish_run(
                        id,
                        RunState::BudgetExhausted,
                        StopCondition::BudgetExhausted,
                    )
                    .await?;
            }
            Some(Err(e)) => {
                self.store.reconcile_interrupted(id).await?;
                self.store.cancel_pending_tasks(id).await?;
                self.store
                    .finish_run(id, RunState::Failed, StopCondition::WorkExhausted)
                    .await?;
                return Err(e);
            }
            Some(Ok(())) => {}
        }
        if self.store.get_run(id).await?.state.is_terminal() {
            crate::report::export_run(&self.store, id).await?;
        }
        Ok(())
    }
    async fn drive(&self, id: &RunId, depth: Depth, limits: Limits) -> Result<()> {
        let goal = self.store.current_goal(id).await?;
        let sources = self.store.list_sources(id).await?;
        for input in &goal.inputs {
            if self.store.get_run(id).await?.state == RunState::Cancelled {
                return Ok(());
            }
            if !sources
                .iter()
                .any(|s| matches!(&s.origin, Origin::LocalFile(file) if file==&input.locator))
            {
                crate::tools::ingest_input(&self.store, id, input, &goal.permissions).await?;
            }
        }
        let provider = provider()?.with_meter(Meter {
            pool: self.store.pool().clone(),
            id: id.clone(),
            limits,
        });
        let width = depth.settings().0;
        let scheduler = Scheduler::new(
            self.store.clone(),
            Arc::new(provider),
            SchedulerConfig {
                batch_size: width,
                limits: ConcurrencyLimits::new(width, 1),
                ..Default::default()
            },
        );
        let summary = scheduler.run(id).await?;
        let denied: bool =
            sqlx::query_scalar("SELECT reason IS NOT NULL FROM local_runs WHERE run_id=?")
                .bind(id.as_str())
                .fetch_one(self.store.pool())
                .await?;
        if denied && summary.state != RunState::Cancelled {
            self.store
                .finish_run(
                    id,
                    RunState::BudgetExhausted,
                    StopCondition::BudgetExhausted,
                )
                .await?;
        }
        Ok(())
    }
}
