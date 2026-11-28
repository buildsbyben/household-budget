-- Weekly checkpoints + finalized months are independent of short-term retry/undo revisions.
-- Explicit backup UPSERTs are required: the outer household CAS UPSERT overrides
-- an inner INSERT OR REPLACE conflict policy on repeated weekly keys.
ALTER TABLE household_budget ADD COLUMN backup_day TEXT NOT NULL DEFAULT '';
ALTER TABLE household_budget ADD COLUMN backup_week TEXT NOT NULL DEFAULT '';
CREATE TABLE budget_backup (
  kind TEXT NOT NULL CHECK(kind IN ('weekly', 'monthly')),
  period TEXT NOT NULL,
  slot TEXT NOT NULL,
  version INTEGER NOT NULL,
  document TEXT NOT NULL CHECK(json_valid(document)),
  updated_by TEXT NOT NULL REFERENCES user(id),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(kind, period, slot)
);
-- Seed preserved closed-month data from the current document, not invented historical saves.
INSERT INTO budget_backup
  SELECT 'monthly', closed.key, 'final', b.version, b.document, b.updated_by, b.updated_at
  FROM household_budget b, json_each(b.document, '$.monthClosures') closed
  ORDER BY closed.key DESC LIMIT 24;
DROP TRIGGER budget_insert_revision;
DROP TRIGGER budget_update_revision;
CREATE TRIGGER budget_insert_revision AFTER INSERT ON household_budget BEGIN

  INSERT INTO budget_revision VALUES (NEW.version, NEW.document, NEW.operation_id, NEW.content_hash, NEW.updated_by, NEW.updated_at);
  INSERT INTO budget_backup(kind, period, slot, version, document, updated_by, updated_at)
    SELECT 'weekly', json_extract(NEW.document, '$.activeMonth'), NEW.backup_week, NEW.version, NEW.document, NEW.updated_by, NEW.updated_at
    WHERE json_type(NEW.document, '$.activeMonth') = 'text' AND NEW.backup_week <> '' ON CONFLICT(kind, period, slot) DO UPDATE SET version = excluded.version, document = excluded.document, updated_by = excluded.updated_by, updated_at = excluded.updated_at;

  INSERT INTO budget_backup(kind, period, slot, version, document, updated_by, updated_at)
    SELECT 'monthly', closed.key, 'final', NEW.version, NEW.document, NEW.updated_by, NEW.updated_at
    FROM json_each(NEW.document, '$.monthClosures') closed WHERE 1 ON CONFLICT(kind, period, slot) DO UPDATE SET version = excluded.version, document = excluded.document, updated_by = excluded.updated_by, updated_at = excluded.updated_at;

  DELETE FROM budget_backup WHERE kind = 'weekly' AND
    (period <> COALESCE(json_extract(NEW.document, '$.activeMonth'), '') OR slot NOT IN
      (SELECT slot FROM budget_backup WHERE kind = 'weekly' ORDER BY slot DESC LIMIT 6));
  DELETE FROM budget_backup WHERE kind = 'monthly' AND period < substr(date(CASE WHEN NEW.backup_day = '' THEN date(NEW.updated_at / 1000, 'unixepoch') ELSE NEW.backup_day END, 'start of month', '-23 months'), 1, 7);
  DELETE FROM budget_backup WHERE kind = 'monthly' AND period NOT IN (SELECT period FROM budget_backup WHERE kind = 'monthly' ORDER BY period DESC LIMIT 24);
  DELETE FROM budget_revision WHERE version <= NEW.version - 10;
END;
CREATE TRIGGER budget_update_revision AFTER UPDATE ON household_budget BEGIN

  INSERT INTO budget_revision VALUES (NEW.version, NEW.document, NEW.operation_id, NEW.content_hash, NEW.updated_by, NEW.updated_at);
  INSERT INTO budget_backup(kind, period, slot, version, document, updated_by, updated_at)
    SELECT 'weekly', json_extract(NEW.document, '$.activeMonth'), NEW.backup_week, NEW.version, NEW.document, NEW.updated_by, NEW.updated_at
    WHERE json_type(NEW.document, '$.activeMonth') = 'text' AND NEW.backup_week <> '' ON CONFLICT(kind, period, slot) DO UPDATE SET version = excluded.version, document = excluded.document, updated_by = excluded.updated_by, updated_at = excluded.updated_at;

  INSERT INTO budget_backup(kind, period, slot, version, document, updated_by, updated_at)
    SELECT 'monthly', closed.key, 'final', NEW.version, NEW.document, NEW.updated_by, NEW.updated_at
    FROM json_each(NEW.document, '$.monthClosures') closed
    LEFT JOIN json_each(OLD.document, '$.monthClosures') previous ON previous.key = closed.key
    WHERE previous.value IS NULL OR previous.value <> closed.value ON CONFLICT(kind, period, slot) DO UPDATE SET version = excluded.version, document = excluded.document, updated_by = excluded.updated_by, updated_at = excluded.updated_at;

  DELETE FROM budget_backup WHERE kind = 'weekly' AND
    (period <> COALESCE(json_extract(NEW.document, '$.activeMonth'), '') OR slot NOT IN
      (SELECT slot FROM budget_backup WHERE kind = 'weekly' ORDER BY slot DESC LIMIT 6));
  DELETE FROM budget_backup WHERE kind = 'monthly' AND period < substr(date(CASE WHEN NEW.backup_day = '' THEN date(NEW.updated_at / 1000, 'unixepoch') ELSE NEW.backup_day END, 'start of month', '-23 months'), 1, 7);
  DELETE FROM budget_backup WHERE kind = 'monthly' AND period NOT IN (SELECT period FROM budget_backup WHERE kind = 'monthly' ORDER BY period DESC LIMIT 24);
  DELETE FROM budget_revision WHERE version <= NEW.version - 10;
END;
