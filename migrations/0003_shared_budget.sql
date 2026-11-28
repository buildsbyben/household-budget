-- One authenticated household budget per installation; no user-supplied household IDs.
CREATE TABLE household_budget (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL CHECK (version > 0),
  document TEXT NOT NULL CHECK (json_valid(document)),
  operation_id TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  updated_by TEXT NOT NULL REFERENCES user(id),
  updated_at INTEGER NOT NULL
);
CREATE TABLE budget_revision (
  version INTEGER PRIMARY KEY,
  document TEXT NOT NULL CHECK (json_valid(document)),
  operation_id TEXT NOT NULL UNIQUE,
  content_hash TEXT NOT NULL,
  updated_by TEXT NOT NULL REFERENCES user(id),
  updated_at INTEGER NOT NULL
);
-- Current snapshot + revision + bounded retention commit in the same SQL statement.
CREATE TRIGGER budget_insert_revision AFTER INSERT ON household_budget BEGIN
  INSERT INTO budget_revision VALUES (NEW.version, NEW.document, NEW.operation_id, NEW.content_hash, NEW.updated_by, NEW.updated_at);
END;
CREATE TRIGGER budget_update_revision AFTER UPDATE ON household_budget BEGIN
  INSERT INTO budget_revision VALUES (NEW.version, NEW.document, NEW.operation_id, NEW.content_hash, NEW.updated_by, NEW.updated_at);
  DELETE FROM budget_revision WHERE version <= NEW.version - 50;
END;
