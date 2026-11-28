-- One shared preset set for demo-cp100.houseofexp.com (row id 1), JSON in the full panel's v4 format.
CREATE TABLE IF NOT EXISTS presets (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
