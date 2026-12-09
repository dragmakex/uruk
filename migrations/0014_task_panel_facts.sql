-- Live snapshots read each role's task facts from an index instead of
-- decoding every task body on every poll (a long run holds thousands).
--
-- Both columns are virtual: SQLite derives them from `body` whenever a task
-- is written, so every writer keeps them correct without knowing they
-- exist, and a body that is not JSON derives NULL instead of failing the
-- write.
ALTER TABLE tasks ADD COLUMN output_count INTEGER GENERATED ALWAYS AS (
    CASE WHEN json_valid(body) THEN json_array_length(body, '$.output_refs') END
) VIRTUAL;

-- `finished_at` padded to nine fractional digits. RFC 3339 output trims
-- trailing zeros, and unpadded text does not sort in time order
-- ("…05.65Z" sorts after "…05.652Z").
ALTER TABLE tasks ADD COLUMN finished_key TEXT GENERATED ALWAYS AS (
    CASE WHEN json_valid(body) AND json_type(body, '$.finished_at') = 'text' THEN
        substr(json_extract(body, '$.finished_at'), 1, 19) || '.' ||
        substr(rtrim(substr(json_extract(body, '$.finished_at'), 21), 'Z') || '000000000', 1, 9)
    END
) VIRTUAL;

-- Per-role counts, starts and committed records without touching a body.
CREATE INDEX idx_tasks_panel_counts ON tasks(run_id, role, state, attempts, output_count);
-- The most recently finished task of a role is one index seek.
CREATE INDEX idx_tasks_panel_finished ON tasks(run_id, role, finished_key, created_at, id)
WHERE finished_key IS NOT NULL;

-- Usage totals are read for every snapshot and before every dispatch. The
-- ledger had no index on the run, so each read scanned every run's entries.
-- `id` keeps each kind's entries in insertion order for the sums.
CREATE INDEX idx_budget_ledger_usage
ON budget_ledger(run_id, kind, id, model_calls, tokens, tool_executions, cost_usd);

-- A candidate's own matches are read without scanning the run's whole log.
CREATE INDEX idx_matches_item_a ON matches(run_id, item_a);
CREATE INDEX idx_matches_item_b ON matches(run_id, item_b);
