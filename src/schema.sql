CREATE TABLE IF NOT EXISTS events (ts INTEGER NOT NULL, day TEXT NOT NULL, name TEXT NOT NULL, detail TEXT, source TEXT, placement TEXT, country TEXT);
CREATE INDEX IF NOT EXISTS events_day ON events(day);
