-- discussion-radar schema
-- PostgreSQL 14+ with pgvector extension

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE radar_topics (
  id          SERIAL PRIMARY KEY,
  query       TEXT NOT NULL,
  slug        TEXT UNIQUE,
  subreddits  TEXT[] DEFAULT ARRAY['all'],
  active      BOOLEAN DEFAULT true,
  thread_count INTEGER DEFAULT 0,
  last_crawled TIMESTAMPTZ,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE radar_threads (
  id           SERIAL PRIMARY KEY,
  reddit_id    TEXT UNIQUE NOT NULL,
  topic_id     INTEGER REFERENCES radar_topics(id) ON DELETE CASCADE,
  cluster_id   INTEGER,
  title        TEXT NOT NULL,
  url          TEXT,
  permalink    TEXT,
  subreddit    TEXT,
  score        INTEGER DEFAULT 0,
  num_comments INTEGER DEFAULT 0,
  selftext     TEXT,
  author       TEXT,
  created_utc  BIGINT,
  embedding    vector(200),
  fetched_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE radar_clusters (
  id           SERIAL PRIMARY KEY,
  topic_id     INTEGER REFERENCES radar_topics(id) ON DELETE CASCADE,
  label        TEXT,
  summary      TEXT,
  sentiment    TEXT DEFAULT 'neutral',
  heat_score   FLOAT DEFAULT 0,
  status       TEXT DEFAULT 'open',
  solution     TEXT,
  thread_count INTEGER DEFAULT 0,
  last_updated TIMESTAMPTZ DEFAULT NOW(),
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE radar_updates (
  id         SERIAL PRIMARY KEY,
  topic_id   INTEGER REFERENCES radar_topics(id) ON DELETE CASCADE,
  cluster_id INTEGER REFERENCES radar_clusters(id) ON DELETE CASCADE,
  thread_id  INTEGER REFERENCES radar_threads(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  content    TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE radar_threads ADD CONSTRAINT fk_cluster
  FOREIGN KEY (cluster_id) REFERENCES radar_clusters(id) ON DELETE SET NULL;

CREATE INDEX idx_threads_topic   ON radar_threads(topic_id);
CREATE INDEX idx_threads_cluster ON radar_threads(cluster_id);
CREATE INDEX idx_clusters_topic  ON radar_clusters(topic_id);
CREATE INDEX idx_updates_topic   ON radar_updates(topic_id);
