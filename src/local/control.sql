-- Only local projects own autonomous jobs. No web service opens this database.
CREATE TABLE IF NOT EXISTS local_runs (
    run_id TEXT PRIMARY KEY REFERENCES runs(id),
    depth TEXT NOT NULL,
    limits TEXT NOT NULL,
    route TEXT NOT NULL,
    deadline INTEGER NOT NULL,
    paused INTEGER NOT NULL DEFAULT 0,
    waiting INTEGER NOT NULL DEFAULT 0,
    sends INTEGER NOT NULL DEFAULT 0,
    token_reserve INTEGER NOT NULL DEFAULT 0,
    spend_reserve INTEGER NOT NULL DEFAULT 0,
    reason TEXT
) STRICT;
