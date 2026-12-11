-- Logical invalidation versions survive old in-flight comparison commits.
ALTER TABLE item_states ADD COLUMN evidence_version INTEGER NOT NULL DEFAULT 0;

CREATE TRIGGER evidence_link_invalidates AFTER INSERT ON evidence_links
BEGIN
    UPDATE item_states SET evidence_version = evidence_version + 1 WHERE item_id = NEW.item_id;
    UPDATE ratings SET stale = 1 WHERE item_id = NEW.item_id
        AND NEW.relation IN ('supports', 'contradicts');
END;

CREATE TRIGGER review_invalidates AFTER INSERT ON reviews
BEGIN
    UPDATE item_states SET evidence_version = evidence_version + 1 WHERE item_id = NEW.item_id;
    UPDATE ratings SET stale = 1 WHERE item_id = NEW.item_id;
END;

-- Source acquisition can replace an abstract with full text without adding a link.
CREATE TRIGGER source_update_invalidates AFTER UPDATE OF body ON sources
WHEN OLD.body != NEW.body
BEGIN
    UPDATE item_states SET evidence_version = evidence_version + 1
    WHERE item_id IN (
        SELECT l.item_id FROM evidence_links l JOIN evidence e ON e.id = l.evidence_id,
            json_each(e.body, '$.source_ids') s
        WHERE s.value = NEW.id
        UNION
        SELECT r.item_id FROM reviews r, json_each(r.body, '$.observations') o
        WHERE json_extract(o.value, '$.source_id') = NEW.id
        UNION
        SELECT i.id FROM items i, json_each(i.body, '$.source_ids') s WHERE s.value = NEW.id
        UNION
        SELECT r.item_id FROM reviews r, json_each(r.body, '$.evidence') l
        JOIN evidence e ON e.id = json_extract(l.value, '$.evidence_id'),
            json_each(e.body, '$.source_ids') s WHERE s.value = NEW.id
    );
    UPDATE ratings SET stale = 1 WHERE item_id IN (
        SELECT l.item_id FROM evidence_links l JOIN evidence e ON e.id = l.evidence_id,
            json_each(e.body, '$.source_ids') s WHERE s.value = NEW.id
        UNION
        SELECT r.item_id FROM reviews r, json_each(r.body, '$.observations') o
        WHERE json_extract(o.value, '$.source_id') = NEW.id
        UNION
        SELECT i.id FROM items i, json_each(i.body, '$.source_ids') s WHERE s.value = NEW.id
        UNION
        SELECT r.item_id FROM reviews r, json_each(r.body, '$.evidence') l
        JOIN evidence e ON e.id = json_extract(l.value, '$.evidence_id'),
            json_each(e.body, '$.source_ids') s WHERE s.value = NEW.id
    );
END;

CREATE TABLE proximity_batches (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES runs(id),
    version INTEGER NOT NULL CHECK (version >= 0),
    body TEXT NOT NULL
);
CREATE INDEX idx_proximity_batch_version ON proximity_batches(run_id, version DESC, id DESC);
CREATE TABLE proximity_edges (
    batch_id TEXT NOT NULL REFERENCES proximity_batches(id),
    run_id TEXT NOT NULL REFERENCES runs(id),
    item_a TEXT NOT NULL REFERENCES items(id),
    item_b TEXT NOT NULL REFERENCES items(id),
    similarity REAL NOT NULL CHECK (similarity >= 0 AND similarity <= 1),
    body TEXT NOT NULL,
    PRIMARY KEY(batch_id, item_a, item_b),
    CHECK (item_a < item_b)
);
CREATE INDEX idx_proximity_pair ON proximity_edges(run_id, item_a, item_b);
