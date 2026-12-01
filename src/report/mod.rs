//! Deterministic export of a run (SPEC §11, §9.1).
//!
//! "Reports do not require a model call." Everything here is derived from
//! persisted records, so budget exhaustion or a crash still permits a clearly
//! labelled partial report.

use crate::Result;
use crate::records::{RunId, Source};
use crate::store::Store;

mod citations;
mod export;
mod findings;
mod paper;
mod pdf;
mod reading;

pub use citations::{CitationOrigin, CitationRecord, CitationResolution, collect_citations};
pub use export::{Export, REPORT_SECTIONS, REPORT_TEMPLATE_VERSION, export_run};
pub use pdf::render_report_pdf;
/// Build both paper-report shapes for one recorded source: a concise
/// human report and a full-detail agent report. Deterministic, no model call.
pub async fn build_paper_report(
    store: &Store,
    run_id: &RunId,
    source: &Source,
) -> Result<paper::PaperReport> {
    paper::build(store, run_id, source).await
}
