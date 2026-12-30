CREATE TABLE IF NOT EXISTS analyses (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, created TEXT NOT NULL, report TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS recent ON analyses(owner,created DESC);
