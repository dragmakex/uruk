//! Model request accounting and durable diagnostics.
mod common;
use common::*;
use std::{sync::Arc, time::Duration};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use uruk::provider::{ChatRequest, HttpProvider, Message, MockProvider, ProbeBackoff};

#[tokio::test]
async fn every_model_retry_preserves_response_detail_and_run_correlation() {
    let f = fixture(MockProvider::new()).await;
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let server = tokio::spawn(async move {
        for (status, body) in [(503, "diagnostic upstream overload".to_string()), (200,
            serde_json::json!({"choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}]}).to_string())] {
            let (mut sock, _) = listener.accept().await.unwrap();
            let mut request = Vec::new();
            loop {
                let mut bytes = [0; 8192];
                let n = sock.read(&mut bytes).await.unwrap();
                assert!(n > 0, "client closed before sending its request");
                request.extend_from_slice(&bytes[..n]);
                if let Some(end) = request.windows(4).position(|b| b == b"\r\n\r\n") {
                    let head = String::from_utf8_lossy(&request[..end]);
                    let length = head.lines().find_map(|line| line.to_ascii_lowercase()
                        .strip_prefix("content-length:").map(|v|v.trim().parse::<usize>().unwrap())).unwrap_or(0);
                    if request.len() >= end + 4 + length { break; }
                }
            }
            sock.write_all(format!("HTTP/1.1 {status} OK\r\nx-request-id: upstream-trace\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).as_bytes()).await.unwrap();
        }
    });
    let mut ctx = context(&f, Default::default());
    ctx.provider = Arc::new(
        HttpProvider::new(url, Some("PROVIDER_SECRET".into()), "m")
            .unwrap()
            .with_probe_backoff(ProbeBackoff::new(
                Duration::from_millis(1),
                Duration::from_millis(2),
            )),
    );
    assert_eq!(
        ctx.complete(ChatRequest::new(
            "m",
            vec![Message::user("diagnostic prompt")]
        ))
        .await
        .unwrap()
        .text(),
        "ok"
    );
    server.await.unwrap();
    let rows: Vec<(String, String, i64, String, String, String)> = sqlx::query_as(
        "SELECT logical_id,run_id,status,outcome,request,response FROM request_logs WHERE direction='provider' ORDER BY started_at,id")
        .fetch_all(f.store.pool()).await.expect("each physical attempt must be logged");
    assert_eq!(rows.len(), 2);
    assert_eq!(rows[0].0, rows[1].0);
    assert_eq!(rows[0].1, f.run_id.as_str());
    assert_eq!(rows[0].2, 503);
    assert_eq!(rows[0].3, "retryable");
    assert!(rows[0].5.contains("diagnostic upstream overload"));
    assert!(rows[0].5.contains("upstream-trace"));
    assert!(rows[0].4.contains("diagnostic prompt"));
    assert!(!format!("{rows:?}").contains("PROVIDER_SECRET"));
    assert_eq!(rows[1].3, "success");
    let delay: Option<i64> =
        sqlx::query_scalar("SELECT retry_delay_ms FROM request_logs WHERE outcome='retryable'")
            .fetch_one(f.store.pool())
            .await
            .unwrap();
    assert!(
        delay.is_some(),
        "the actual recovery delay must be persisted"
    );
}

#[tokio::test]
async fn a_cancelled_model_request_keeps_its_started_record_and_unknown_outcome() {
    let f = fixture(MockProvider::new()).await;
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let cancel = tokio_util::sync::CancellationToken::new();
    let mut ctx = context(&f, cancel.clone());
    ctx.provider = Arc::new(HttpProvider::new(url, None, "m").unwrap());
    let call = tokio::spawn(async move {
        ctx.complete(ChatRequest::new("m", vec![Message::user("hi")]))
            .await
    });
    let (_socket, _) = tokio::time::timeout(Duration::from_secs(2), listener.accept())
        .await
        .unwrap()
        .unwrap();
    let started: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM request_logs WHERE direction='provider' AND outcome='in_progress'",
    )
    .fetch_one(f.store.pool())
    .await
    .unwrap();
    assert_eq!(
        started, 1,
        "the audit start must commit before the request goes out"
    );
    cancel.cancel();
    assert!(matches!(call.await.unwrap(), Err(uruk::Error::Cancelled)));
    tokio::time::timeout(Duration::from_secs(2), async {
        loop {
            let outcome: String =
                sqlx::query_scalar("SELECT outcome FROM request_logs WHERE direction='provider'")
                    .fetch_one(f.store.pool())
                    .await
                    .unwrap();
            if outcome == "cancelled" {
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("cancelled attempt must be finalized");
}

#[tokio::test]
async fn a_model_request_is_not_dispatched_if_its_start_cannot_be_logged() {
    let f = fixture(MockProvider::new()).await;
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let mut ctx = context(&f, Default::default());
    ctx.provider = Arc::new(
        HttpProvider::new(
            format!("http://{}", listener.local_addr().unwrap()),
            None,
            "m",
        )
        .unwrap(),
    );
    sqlx::query("DROP TABLE request_logs")
        .execute(f.store.pool())
        .await
        .unwrap();
    assert!(matches!(
        ctx.complete(ChatRequest::new("m", vec![Message::user("hi")]))
            .await,
        Err(uruk::Error::Storage(_))
    ));
    assert!(
        tokio::time::timeout(Duration::from_millis(100), listener.accept())
            .await
            .is_err(),
        "unlogged request reached the provider"
    );
}
