PRAGMA foreign_keys=ON;
PRAGMA journal_mode=WAL;
PRAGMA synchronous=FULL;
PRAGMA busy_timeout=5000;

CREATE TABLE IF NOT EXISTS nominees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cat TEXT NOT NULL,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 60),
  photo TEXT NOT NULL DEFAULT '',
  UNIQUE(cat, name),
  UNIQUE(id, cat)
) STRICT;

CREATE TABLE IF NOT EXISTS ballots (
  voter TEXT PRIMARY KEY,
  voter_name TEXT NOT NULL CHECK(length(trim(voter_name)) BETWEEN 1 AND 60),
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE TABLE IF NOT EXISTS votes (
  voter TEXT NOT NULL REFERENCES ballots(voter),
  cat TEXT NOT NULL,
  nominee INTEGER NOT NULL,
  PRIMARY KEY(voter,cat),
  FOREIGN KEY(nominee,cat) REFERENCES nominees(id,cat)
) STRICT;
CREATE INDEX IF NOT EXISTS votes_nominee ON votes(nominee);
PRAGMA temp_store=MEMORY;

-- A private name can be saved before a photo is nominated.
CREATE TABLE IF NOT EXISTS portraits (
  photo TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '' CHECK(length(name)<=60)
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS nominee_portrait ON nominees(cat,photo)
  WHERE photo <> '' AND photo NOT LIKE 'data:%';
