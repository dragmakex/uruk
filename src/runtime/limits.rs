//! Bounded admission and per-tool concurrency (SPEC §6, §9.1).

use crate::records::Role;
use crate::{Error, Result};
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::{OwnedSemaphorePermit, Semaphore};

/// Global and per-tool concurrency limits.
///
/// "The runtime enforces bounded concurrency and tool-specific limits."
#[derive(Debug, Clone)]
pub struct ConcurrencyLimits {
    global: Arc<Semaphore>,
    per_tool: HashMap<String, Arc<Semaphore>>,
    /// Tool execution is separately limited, since a subprocess is far more
    /// expensive than a model call.
    tools: Arc<Semaphore>,
    global_max: usize,
}

impl Default for ConcurrencyLimits {
    fn default() -> Self {
        Self::new(4, 1)
    }
}

impl ConcurrencyLimits {
    /// Parse server concurrency once at startup, without making scheduler
    /// defaults or tests depend on mutable process-global configuration.
    pub fn from_env() -> Result<Self> {
        fn setting(name: &str) -> Result<Option<String>> {
            match std::env::var(name) {
                Ok(value) => Ok(Some(value)),
                Err(std::env::VarError::NotPresent) => Ok(None),
                Err(_) => Err(Error::validation(format!(
                    "{name} must contain valid UTF-8"
                ))),
            }
        }
        Self::from_settings(
            setting("URUK_WORKERS")?.as_deref(),
            setting("URUK_TOOL_WORKERS")?.as_deref(),
            setting("URUK_TOOL_LIMITS")?.as_deref(),
        )
    }

    /// Validate explicit settings; safety maxima are 64 total workers and
    /// 16 subprocess workers.
    pub fn from_settings(
        workers: Option<&str>,
        tools: Option<&str>,
        per_tool: Option<&str>,
    ) -> Result<Self> {
        fn count(name: &str, value: &str, maximum: usize) -> Result<usize> {
            let value = value.trim();
            let parsed = value
                .parse::<usize>()
                .ok()
                .filter(|_| value.bytes().all(|b| b.is_ascii_digit()));
            match parsed {
                Some(n) if (1..=maximum).contains(&n) => Ok(n),
                _ => Err(Error::validation(format!(
                    "{name} must be an integer from 1 to {maximum}; got {value:?}"
                ))),
            }
        }
        let workers = count("URUK_WORKERS", workers.unwrap_or("4"), 64)?;
        let tools = count("URUK_TOOL_WORKERS", tools.unwrap_or("1"), 16)?;
        let mut limits = Self::new(workers, tools);
        if let Some(value) = per_tool.filter(|value| !value.trim().is_empty()) {
            for (index, entry) in value.split(',').enumerate() {
                if index >= 32 {
                    return Err(Error::validation(
                        "URUK_TOOL_LIMITS supports at most 32 program=limit entries",
                    ));
                }
                let (program, value) = entry.split_once('=').ok_or_else(|| Error::validation(
                    "URUK_TOOL_LIMITS must be comma-separated program=limit entries, for example python3=1,sh=1"))?;
                let program = program.trim();
                if program.is_empty()
                    || program.len() > 256
                    || !program
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b"_./-".contains(&b))
                {
                    return Err(Error::validation(
                        "URUK_TOOL_LIMITS program must be a nonempty executable name or path (letters, digits, _, ., /, -)",
                    ));
                }
                if limits.per_tool.contains_key(program) {
                    return Err(Error::validation(format!(
                        "URUK_TOOL_LIMITS repeats program {program:?}; specify it once"
                    )));
                }
                let limit = count("URUK_TOOL_LIMITS program limit", value, 16)?;
                limits = limits.with_tool_limit(program, limit);
            }
        }
        Ok(limits)
    }

    pub fn new(global: usize, tools: usize) -> Self {
        Self {
            global: Arc::new(Semaphore::new(global.max(1))),
            per_tool: HashMap::new(),
            tools: Arc::new(Semaphore::new(tools.max(1))),
            global_max: global.max(1),
        }
    }

    /// Set a limit for one named tool.
    pub fn with_tool_limit(mut self, tool: &str, limit: usize) -> Self {
        self.per_tool
            .insert(tool.to_string(), Arc::new(Semaphore::new(limit.max(1))));
        self
    }

    pub fn global_max(&self) -> usize {
        self.global_max
    }

    /// Currently available global slots.
    pub fn available(&self) -> usize {
        self.global.available_permits()
    }

    /// Acquire the permits a task needs before it may run.
    ///
    /// Held for the task's whole lifetime, so a cancelled or panicking task
    /// still releases its slot when the guard drops.
    pub async fn acquire(&self, role: Role, tool: Option<&str>) -> Permits {
        // Acquire narrow limits first so tool waiters cannot reserve model slots.
        let tool_permit = if role == Role::Tool {
            let specific = match tool.and_then(|t| self.per_tool.get(t)) {
                Some(sem) => Some(
                    sem.clone()
                        .acquire_owned()
                        .await
                        .expect("semaphore is never closed"),
                ),
                None => None,
            };
            let general = self
                .tools
                .clone()
                .acquire_owned()
                .await
                .expect("semaphore is never closed");
            Some((general, specific))
        } else {
            None
        };

        let global = self
            .global
            .clone()
            .acquire_owned()
            .await
            .expect("semaphore is never closed");

        Permits {
            _global: global,
            _tool: tool_permit,
        }
    }

    /// Acquire immediately, rolling back partial admission if any limit is full.
    pub fn try_acquire(&self, role: Role, tool: Option<&str>) -> Option<Permits> {
        let tool_permit = if role == Role::Tool {
            let specific = match tool.and_then(|name| self.per_tool.get(name)) {
                Some(semaphore) => Some(semaphore.clone().try_acquire_owned().ok()?),
                None => None,
            };
            let general = self.tools.clone().try_acquire_owned().ok()?;
            Some((general, specific))
        } else {
            None
        };
        let global = self.global.clone().try_acquire_owned().ok()?;
        Some(Permits {
            _global: global,
            _tool: tool_permit,
        })
    }
}

/// Held for a task's lifetime; releases its slots on drop.
#[derive(Debug)]
pub struct Permits {
    _global: OwnedSemaphorePermit,
    _tool: Option<(OwnedSemaphorePermit, Option<OwnedSemaphorePermit>)>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::{future::Future, pin::Pin, task::Poll};

    async fn poll_once<F: Future>(mut future: Pin<&mut F>) -> Poll<F::Output> {
        std::future::poll_fn(|cx| Poll::Ready(future.as_mut().poll(cx))).await
    }

    #[tokio::test]
    async fn global_limit_bounds_concurrency() {
        let limits = ConcurrencyLimits::new(2, 1);
        let peak = Arc::new(AtomicUsize::new(0));
        let live = Arc::new(AtomicUsize::new(0));

        let mut handles = Vec::new();
        for _ in 0..8 {
            let (limits, peak, live) = (limits.clone(), peak.clone(), live.clone());
            handles.push(tokio::spawn(async move {
                let _permit = limits.acquire(Role::Reflection, None).await;
                let now = live.fetch_add(1, Ordering::SeqCst) + 1;
                peak.fetch_max(now, Ordering::SeqCst);
                tokio::time::sleep(std::time::Duration::from_millis(10)).await;
                live.fetch_sub(1, Ordering::SeqCst);
            }));
        }
        for h in handles {
            h.await.unwrap();
        }
        assert!(peak.load(Ordering::SeqCst) <= 2, "global limit exceeded");
    }

    #[tokio::test]
    async fn tool_limit_is_separate_from_global() {
        let limits = ConcurrencyLimits::new(4, 1);
        let peak = Arc::new(AtomicUsize::new(0));
        let live = Arc::new(AtomicUsize::new(0));

        let mut handles = Vec::new();
        for _ in 0..4 {
            let (limits, peak, live) = (limits.clone(), peak.clone(), live.clone());
            handles.push(tokio::spawn(async move {
                let _permit = limits.acquire(Role::Tool, Some("shell")).await;
                let now = live.fetch_add(1, Ordering::SeqCst) + 1;
                peak.fetch_max(now, Ordering::SeqCst);
                tokio::time::sleep(std::time::Duration::from_millis(10)).await;
                live.fetch_sub(1, Ordering::SeqCst);
            }));
        }
        for h in handles {
            h.await.unwrap();
        }
        assert_eq!(peak.load(Ordering::SeqCst), 1, "tool limit must be 1");
    }

    #[tokio::test]
    async fn unrelated_work_progresses_while_a_tool_runs() {
        let limits = ConcurrencyLimits::new(4, 1);
        let tool_permit = limits.acquire(Role::Tool, None).await;

        // A model task must not be blocked by the tool's slot being taken.
        let acquired = tokio::time::timeout(
            std::time::Duration::from_millis(200),
            limits.acquire(Role::Reflection, None),
        )
        .await;
        assert!(
            acquired.is_ok(),
            "unrelated work was blocked by a tool task"
        );
        drop(tool_permit);
    }

    #[tokio::test]
    async fn saturated_tool_waiters_do_not_block_model_work() {
        let limits = ConcurrencyLimits::new(2, 1);
        let held = limits.acquire(Role::Tool, None).await;
        let mut waiter = Box::pin(limits.acquire(Role::Tool, None));
        assert!(poll_once(waiter.as_mut()).await.is_pending());

        let mut model = Box::pin(limits.acquire(Role::Reflection, None));
        let Poll::Ready(model_permit) = poll_once(model.as_mut()).await else {
            panic!("tool-slot waiter consumed the remaining global slot");
        };
        assert_eq!(limits.available(), 0);
        drop(model_permit);
        drop(held);
        assert!(poll_once(waiter.as_mut()).await.is_ready());
    }

    #[tokio::test]
    async fn per_program_waiters_leave_general_and_global_slots_available() {
        let limits = ConcurrencyLimits::new(3, 2).with_tool_limit("shell", 1);
        let held = limits.acquire(Role::Tool, Some("shell")).await;
        let mut waiter = Box::pin(limits.acquire(Role::Tool, Some("shell")));
        assert!(poll_once(waiter.as_mut()).await.is_pending());
        assert_eq!(limits.available(), 2);
        assert_eq!(limits.tools.available_permits(), 1);

        let mut other = Box::pin(limits.acquire(Role::Tool, Some("search")));
        let Poll::Ready(other_permit) = poll_once(other.as_mut()).await else {
            panic!("per-program waiter blocked a different tool");
        };
        let mut model = Box::pin(limits.acquire(Role::Reflection, None));
        assert!(poll_once(model.as_mut()).await.is_ready());
        drop(other_permit);
        drop(held);
        assert!(poll_once(waiter.as_mut()).await.is_ready());
    }

    #[tokio::test]
    async fn cancelling_general_waiter_releases_specific_permit() {
        let limits = ConcurrencyLimits::new(2, 1).with_tool_limit("shell", 1);
        let held = limits.acquire(Role::Tool, None).await;
        let mut waiter = Box::pin(limits.acquire(Role::Tool, Some("shell")));
        assert!(poll_once(waiter.as_mut()).await.is_pending());
        assert_eq!(limits.per_tool["shell"].available_permits(), 0);

        drop(waiter);
        assert_eq!(limits.per_tool["shell"].available_permits(), 1);
        assert_eq!(limits.available(), 1);
        drop(held);
        let mut next = Box::pin(limits.acquire(Role::Tool, Some("shell")));
        assert!(poll_once(next.as_mut()).await.is_ready());
    }

    #[tokio::test]
    async fn cancelling_global_waiter_releases_all_tool_permits() {
        let limits = ConcurrencyLimits::new(1, 1).with_tool_limit("shell", 1);
        let held = limits.acquire(Role::Reflection, None).await;
        let mut waiter = Box::pin(limits.acquire(Role::Tool, Some("shell")));
        assert!(poll_once(waiter.as_mut()).await.is_pending());
        assert_eq!(limits.per_tool["shell"].available_permits(), 0);
        assert_eq!(limits.tools.available_permits(), 0);

        drop(waiter);
        assert_eq!(limits.per_tool["shell"].available_permits(), 1);
        assert_eq!(limits.tools.available_permits(), 1);
        drop(held);
        let mut next = Box::pin(limits.acquire(Role::Tool, Some("shell")));
        let Poll::Ready(permit) = poll_once(next.as_mut()).await else {
            panic!("cancelled waiter leaked permits");
        };
        assert_eq!(limits.available(), 0);
        drop(permit);
        assert_eq!(limits.available(), 1);
        assert_eq!(limits.tools.available_permits(), 1);
        assert_eq!(limits.per_tool["shell"].available_permits(), 1);
    }
}

#[cfg(test)]
mod try_acquire_tests {
    use super::*;

    #[test]
    fn failed_admission_releases_specific_and_general_permits() {
        let limits = ConcurrencyLimits::new(1, 1).with_tool_limit("shell", 1);
        let model = limits.try_acquire(Role::Reflection, None).unwrap();
        assert!(limits.try_acquire(Role::Tool, Some("shell")).is_none());
        assert_eq!(limits.tools.available_permits(), 1);
        assert_eq!(limits.per_tool["shell"].available_permits(), 1);
        drop(model);

        let other = limits.try_acquire(Role::Tool, None).unwrap();
        assert!(limits.try_acquire(Role::Tool, Some("shell")).is_none());
        assert_eq!(limits.per_tool["shell"].available_permits(), 1);
        drop(other);

        let shell = limits.try_acquire(Role::Tool, Some("shell")).unwrap();
        assert!(limits.try_acquire(Role::Tool, Some("shell")).is_none());
        drop(shell);
        assert_eq!(limits.available(), 1);
        assert_eq!(limits.tools.available_permits(), 1);
        assert_eq!(limits.per_tool["shell"].available_permits(), 1);
    }
}
