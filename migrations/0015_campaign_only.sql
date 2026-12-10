-- Every run is a campaign; goals no longer record a mode.
UPDATE goals
SET body = json_remove(body, '$.mode')
WHERE json_type(body, '$.mode') IS NOT NULL;

-- The deliverable-satisfied stop belonged only to the removed bounded runs.
-- Those runs stopped because no permitted work remained.
UPDATE runs
SET stop_condition = 'work_exhausted'
WHERE stop_condition = 'deliverable_satisfied';

-- Plans created before this migration may carry the removed stop condition.
UPDATE plans
SET body = json_set(
    body,
    '$.stopping_conditions',
    json(COALESCE(
        (
            SELECT json_group_array(value)
            FROM json_each(plans.body, '$.stopping_conditions')
            WHERE value <> 'deliverable_satisfied'
        ),
        '[]'
    ))
)
WHERE EXISTS (
    SELECT 1
    FROM json_each(plans.body, '$.stopping_conditions')
    WHERE value = 'deliverable_satisfied'
);
