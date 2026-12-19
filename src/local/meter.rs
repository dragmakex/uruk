//! Atomic, non-refundable wire reservations. Charge every physical attempt, even after a crash.
use super::*;
use tokio::time::{Duration, sleep};
#[derive(Clone, Debug, Serialize, Deserialize)]
pub(super) struct Limits {
    pub calls: u32,
    pub requests: u32,
    pub tokens: Option<i64>,
    pub micro_usd: Option<i64>,
    pub per_request: i64,
    pub deadline: i64,
    pub output: u32,
}
fn limit(key: &str, requested: Option<u64>, default: u64) -> Result<u64> {
    let host = std::env::var(key)
        .ok()
        .map(|s| s.parse::<u64>())
        .transpose()
        .map_err(|_| Error::validation(format!("invalid {key}")))?
        .unwrap_or(default);
    let value = requested.unwrap_or(host);
    if value == 0 || value > host || host > i64::MAX as u64 {
        return Err(Error::validation(format!("outside host limit: {key}")));
    }
    Ok(value)
}
fn optional(key: &str, user: Option<u64>) -> Result<Option<i64>> {
    if user.is_none() && std::env::var_os(key).is_none() {
        return Ok(None);
    }
    Ok(Some(limit(key, user, i64::MAX as u64)? as i64))
}
impl Limits {
    pub fn new(a: &Start) -> Result<Self> {
        let calls = limit("URUK_MAX_CALLS", a.max_calls.map(u64::from), 200)?;
        let requests = limit(
            "URUK_MAX_REQUESTS",
            a.max_requests.map(u64::from),
            calls.saturating_mul(3),
        )?;
        let seconds = limit("URUK_MAX_SECONDS", a.deadline_seconds.map(u64::from), 86400)?;
        let output = limit("URUK_OUTPUT_TOKENS", None, 4096)?;
        if calls > 100000 || requests > 1000000 || seconds > 31536000 || output > 1048576 {
            return Err(Error::validation("limit exceeds supported range"));
        }
        let tokens = optional("URUK_MAX_TOKENS", a.max_tokens)?;
        let micro_usd = optional("URUK_MAX_MICRO_USD", a.max_micro_usd)?;
        let per_request = if micro_usd.is_some() {
            limit("URUK_WORST_REQUEST_MICRO_USD", None, 0)? as i64
        } else {
            0
        };
        Ok(Self {
            calls: calls as u32,
            requests: requests as u32,
            tokens,
            micro_usd,
            per_request,
            deadline: OffsetDateTime::now_utc().unix_timestamp() + seconds as i64,
            output: output as u32,
        })
    }
}
#[derive(Clone, Debug)]
pub(crate) struct Meter {
    pub(super) pool: sqlx::SqlitePool,
    pub(super) id: RunId,
    pub(super) limits: Limits,
}
impl Meter {
    pub(crate) async fn authorize(&self, request: &Value) -> Result<Value> {
        let mut body = request.clone();
        let l = &self.limits;
        let output = body["max_tokens"]
            .as_u64()
            .unwrap_or(l.output.into())
            .min(l.output.into());
        body["max_tokens"] = json!(output);
        let reserve = serde_json::to_vec(&body)?.len() as i64 + 1024 + output as i64;
        let cap = l.tokens.unwrap_or(i64::MAX);
        let money = l.micro_usd.unwrap_or(i64::MAX);
        loop {
            let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
            let (paused,state,requests,tokens,cost,expired,reason):(bool,String,i64,i64,i64,bool,Option<String>)=sqlx::query_as("SELECT l.paused,r.state,l.sends,l.token_reserve,l.spend_reserve,l.deadline<=unixepoch(),l.reason FROM local_runs l JOIN runs r ON r.id=l.run_id WHERE run_id=?").bind(self.id.as_str()).fetch_one(&mut *tx).await?;
            if state != "running" {
                return Err(Error::Cancelled);
            }
            if paused && !expired {
                tx.rollback().await?;
                sleep(Duration::from_millis(150)).await;
                continue;
            }
            let denied = if expired {
                Some("deadline")
            } else if requests >= i64::from(l.requests) {
                Some("request limit")
            } else if cap - tokens < reserve {
                Some("token reserve")
            } else if money - cost < l.per_request {
                Some("cost reserve")
            } else {
                reason.as_deref()
            };
            if let Some(reason) = denied {
                sqlx::query("UPDATE local_runs SET reason=COALESCE(reason,?) WHERE run_id=?")
                    .bind(reason)
                    .bind(self.id.as_str())
                    .execute(&mut *tx)
                    .await?;
                tx.commit().await?;
                return Err(Error::Budget(reason.into()));
            }
            sqlx::query("UPDATE local_runs SET sends=sends+1,token_reserve=token_reserve+?,spend_reserve=spend_reserve+? WHERE run_id=?").bind(reserve).bind(l.per_request).bind(self.id.as_str()).execute(&mut *tx).await?;
            tx.commit().await?;
            return Ok(body);
        }
    }
}
