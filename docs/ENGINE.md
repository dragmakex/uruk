# Engine reference

Operator-level detail for the Urukai engine: how it talks to a model and what
it guarantees. The web app, its API and deployment are covered in
[WEB.md](WEB.md). The full design is in [SPEC.md](SPEC.md).

## Configure a model

Any OpenAI-compatible `/chat/completions` endpoint works. Put the settings in
a `.env` file in the project directory (it is git-ignored) and `uruk serve`
reads them at startup. A variable exported in the shell overrides the file.

```sh
# .env
URUK_PROVIDER_URL=http://localhost:11434/v1   # Ollama; or https://api.openai.com/v1
URUK_MODEL=qwen3.5:9b
URUK_API_KEY_DIR=/home/me/.config/uruk/keys  # optional reloadable pool: one *.key per account
URUK_API_KEY=...                              # optional fallback / single-key configuration
URUK_REASONING_EFFORT=none                    # optional; stops reasoning models thinking at length
URUK_PROVIDER_RPM=14                          # optional; paces request starts (0 disables)
URUK_PROVIDER_TIMEOUT_SECS=1800               # optional; overall completion timeout (>20 s)
```

Without a configured HTTP provider, a run proceeds offline against a stand-in
that performs no analysis. The report says so plainly rather than fabricating
results.

### Key pool

Set `URUK_API_KEY_DIR` to a private directory containing one `<account>.key`
file per account. Urukai sorts the filenames, starts each logical completion
at the next account in round-robin order, and tries each remaining key once
when an account is rejected, rate-limited, or temporarily unavailable. Only
after every key fails does the normal provider wait begin. Request-specific
4xx errors remain terminal.

The directory is re-read at the start of every logical completion, so keys can
be added without a restart. `URUK_API_KEY` remains a compatible fallback and
is appended to the file pool when both settings are present. Key identities,
never key values, may appear in operational logs.

### Pacing

`URUK_PROVIDER_RPM` spaces out request starts: one per `60/RPM` seconds,
shared across all workers using the same account. It does not limit how many
requests are in flight at once. Retries are paced the same way, and a 429
`Retry-After` is honored per account.

Providers are unpaced unless the variable is set. `URUK_PROVIDER_RPM=0`
switches pacing off. One endpoint and account pair gets exactly one schedule
per process: if differently configured handles ever target the same account,
the strictest rate binds them all.

### Timeouts

`URUK_PROVIDER_TIMEOUT_SECS` is the overall deadline for one non-streaming
completion request and defaults to 1,800 seconds (30 minutes). The separate
connection timeout remains 20 seconds, so the configured overall timeout must
be greater than 20 seconds.

The timeout bounds each send, not the logical completion. If it expires,
Urukai enters a visible provider wait and retries with exponential backoff
(1, 2, 4, 8, 16, then 30 seconds, honoring a longer `Retry-After`). The
research clock pauses during recovery. A retry can repeat provider-side
computation and incur unknown cost. Raise the setting when legitimate
completions need longer. Stop cancels both requests and waits.

### Request diagnostics

Incoming API requests and each physical model attempt are recorded in SQLite's
`request_logs`, including errors, retries, timings, and redacted request and
response bodies. See [DIAGNOSTICS.md](DIAGNOSTICS.md) for operator queries,
privacy boundaries, streaming behavior, and capture limits.

## Research concurrency

Configure concurrency before starting the server:

```sh
URUK_WORKERS=4
URUK_TOOL_WORKERS=1
URUK_TOOL_LIMITS=sh=1
```

`URUK_WORKERS` bounds all in-flight tasks (1 to 64). `URUK_TOOL_WORKERS`
bounds the tool lane (1 to 16), and `URUK_TOOL_LIMITS` is an optional
comma-separated list of per-program limits. Zero or malformed limits fail
startup. More workers increase overlap without changing research-round
credits or model calls. Throughput still depends on provider concurrency
and rate limits.

The Supervisor uses seeded, outcome-informed weighted sampling. Generation
combines literature exploration, simulated debate, assumption-led reasoning
and research expansion. Evolution selects leading candidates for feasibility,
analogy, grounding, combination, simplification and divergent exploration.
Meta-review feedback reaches these strategies without forcing every proposal
to resemble earlier winners.

Initial screening uses no external tools. Only an explicit pass permits full
review and ranking; rejection is a workflow decision, not scientific refutation.
Full review performs a hypothesis-specific literature search when granted and
waits for acquisitions to settle. Search failures and unavailable material are
disclosed. A repairable flaw does not invalidate the central hypothesis.

Computational checks stay queued when busy and do not consume model-round
credits. Zero-call source acquisitions also finish outside model-round credits.
The finite accepted backlog drains after model work ends, unless cancelled or
blocked by failed prerequisites. Reports disclose unfinished checks.

## What the design protects

- **Item content is immutable.** Revision and evolution create linked
  children. A child inherits neither its parent's rating nor its support.
- **Evidence carries an explicit relation.** Each evidence link records
  whether it supports, contradicts, is inconclusive for, or is only context
  for one item. Agent critique is stored as a review, never as evidence.
- **Evidence is consumed, never assumed.** An allowlisted execution records an
  experiment and evidence linked as `context`. A later review decides how it
  bears on the claim.
- **Elo is relative prioritisation within one rubric cohort**, never a
  probability. A different rubric belongs to a different run and cohort. New
  supporting or contradicting evidence marks rankings stale and schedules a
  refresh comparison.
- **Judges see substantive reviews, never numeric scores, Elo, or credits**,
  and presentation order is shuffled and mapped back to stable IDs.
- **Judgements are reconstructable.** Each match retains its exact candidate,
  review, evidence and source-provenance snapshot. A match cannot clear a
  newer evidence invalidation or change ratings for an inactive candidate.
- **Proximity has a logical version.** Pair similarities use the newest
  enqueued assessment, while clustering uses one coherent partition rather
  than merging overlapping historical partitions.
- **Debates stop at their turn cap** (10 max, 5 by default) without
  fabricating a winner.
- **Crash safety.** A task's records, outcome, and budget settlement commit in
  one transaction, so a kill before commit leaves nothing to duplicate and a
  replay after commit changes nothing. Interrupted external effects become
  `uncertain` rather than being retried blindly. Writes use `BEGIN IMMEDIATE`,
  so a concurrent control write (a stop request) during a run queues instead
  of failing.
- **Execution is contained or unavailable.** Approved programs run under macOS
  `sandbox-exec` or Linux bubblewrap with no network and writes confined to a
  task workspace. Inputs must lie within the run's readable paths.
- **Sources say what was read.** A PDF is full text only when its pages
  yielded text. A scanned PDF, a failed fetch, or a URL supplied without the
  network permission is recorded as such, with the reason, and the report
  repeats it. Retrieved pages and PDFs are untrusted data, fenced in prompts.

### Failed work is charged; waiting is not

Every logical model call is settled, and a cancelled task keeps its labelled
partial artifacts.

A transient provider failure never fails the work. That covers a connect,
send, or response transport error, including completion timeouts, and a 408,
425, 429, or 5xx. The provider adapter waits for the upstream to recover,
bounded only by a stop request. All callers of one upstream wait behind one
process-wide availability gate: one half-open probe at a time, exponential
backoff capped at 30 s, any `Retry-After` honored in full. An outage therefore
never turns into a retry stampede.

A permanent refusal (another 4xx, an unparseable reply, a bad request) is
terminal for that work at once, recorded as a typed provider failure.

One completion is one logical model call. It is claimed in the budget ledger
before its first send and, past the task's own reservation, leased from the
run's remaining headroom in the same transaction. Sends repeated after a
transient failure are audited as `resend` ledger rows but claim nothing, so an
outage can exhaust neither `max_model_calls` nor the output reserve. A crash
mid-call is charged on recovery as that one call, at unknown cost. Provider
waits are persisted, so a restart resumes the same logical call without
consuming extra model-call capacity.

Work that depended on a failed task is closed with it instead of waiting as
queued, and a finished run holds no open work.

### Web runs execute one at a time, taking turns

A run started over the API takes a place on a durable queue in the transaction
that creates it (a dedicated sequence in SQLite, never a timestamp). Within
one browser, runs execute in the order they were started. Between browsers,
the least recently served browser goes next: `A1 A2 A3 B1 C1 B2` executes as
`A1 B1 C1 A2 B2 A3`. The global turn and each browser's last-served turn are
persisted, so a restart continues the turn order.

One dispatcher in the serve process executes the fair head and only that, so a
head waiting for the provider is never overtaken. Stop works on a queued run
(it leaves the queue at once) and on a waiting head (the wait ends promptly).
A restart resumes the interrupted head first, then the rest in order.

The API and the console show the queue position and the provider wait as what
they are, never as failure. A queued run is also told, as a single yes or no,
when the run being executed is waiting for the provider and when the provider
is back. Its place is kept and its budget has not started. It is never told
which run that is, whose, or since when.

### Search disclosure is explicit opt-in and auditable

Only the per-run search grants (`search:openalex`, `search:crossref`,
`search:arxiv` on top of the network permission) enable connectors. The
network permission alone keeps URL-fetch-only behavior and sends zero
connector traffic.

With search enabled, query text, year filters, and the configured contact
email (`URUK_CONTACT_EMAIL`, polite pools) are transmitted to the enabled
operators (OurResearch, Crossref, arXiv/Cornell). Source contents and the goal
record are never transmitted. Every transmitted query is persisted verbatim in
a `SearchRecord` and printed in REPORT.md.

Acquisition fetches only URLs a connector designates as legal open-access
locations. Paywalled works are recorded as abstract-only or unavailable, never
bypassed.

## Literature search

Every ingested source with a text artifact is chunked into passages and
indexed in SQLite FTS5 inside `.uruk/state.sqlite`. Prompts ground in ranked
passages, and `GET /api/runs/{id}/passages` queries the index offline. This
needs no network at all.

With the network and search permissions granted, discovery federates OpenAlex,
Crossref, and arXiv. These are freely accessible public APIs; Urukai runs none
of their code. Discovery deduplicates by DOI, arXiv ID, PMID, and title
fingerprint, fuses rankings with Reciprocal Rank Fusion, and acquires
open-access full text through the ordinary ingestion pipeline.

Resolution is local, from the discovery data already in hand: the arXiv PDF
when the work has an arXiv ID, else OpenAlex's designated `best_oa_location`
(PDF, then landing page), else its `oa_url`. No resolver API is called.

Every query, connector, result count, acquisition, and failure lands in the
report's "Search coverage" section. Each work's per-connector ranks and
raw-response hashes ride in its own record, and `works.jsonl` lists everything
found, not just everything read. Query planning, identity resolution and
reranking are detailed in [LITERATURE.md](LITERATURE.md).

## Verification runs

After a review links an original computation as support for an active claim,
the Supervisor schedules one contained replay within the run's existing budget
and limits. The replay uses the stored typed program, argv, input paths, seed,
timeout, and capture limit. It never parses the human-readable command. It
records a new experiment and fresh output artifacts linked to the original
experiment, leaving the original intact.

The persisted `reproduction.verdict` is:

- `reproduced`: complete, successful stdout has the same content hash with
  matching recorded recipe, input hashes, platform, and top-level program
  hash.
- `not_reproduced`: complete, successful stdout differs with those recorded
  fingerprints unchanged.
- `inconclusive`: inputs or environment changed, execution failed, output is
  incomplete, containment is unavailable, or a legacy record lacks the recipe
  or baseline artifacts required for a comparison.

The verdict is included in the report and `research.jsonl`. It measures
byte-exact replay, not scientific equivalence or independent replication. It
neither promotes nor refutes a claim automatically. Program fingerprints cover
the top-level binary, not every library or helper program. The sandbox blocks
network and outside writes but does not isolate all host reads. Analyses must
supply their code and data as declared inputs for meaningful replay.
