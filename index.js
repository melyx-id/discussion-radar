'use strict';
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./lib/db');
const { crawlQueue } = require('./lib/queue');

const app = express();
const PORT = process.env.PORT || 3548;
const ADMIN_KEY = process.env.ADMIN_KEY || 'changeme';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── Auth middleware ─────────────────────────────────────────────
function requireAdmin(req, res, next) {
  const key = req.headers['x-admin-key'] || req.query.key;
  if (key !== ADMIN_KEY) return res.status(401).json({ error: 'unauthorized' });
  next();
}

// ─── PUBLIC API ──────────────────────────────────────────────────

// GET /api/topics — list active topics
app.get('/api/topics', async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT id, query, slug, subreddits, thread_count, last_crawled, created_at FROM radar_topics WHERE active = true ORDER BY created_at DESC`
    );
    res.json(rows);
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// GET /api/topics/:id — topic + clusters
app.get('/api/topics/:id', async (req, res) => {
  try {
    const { rows: [topic] } = await db.query(
      `SELECT id, query, slug, subreddits, thread_count, last_crawled, created_at FROM radar_topics WHERE id = $1`,
      [req.params.id]
    );
    if (!topic) return res.status(404).json({ error: 'not found' });

    const { rows: clusters } = await db.query(
      `SELECT id, label, summary, sentiment, heat_score, status, solution, thread_count, last_updated FROM radar_clusters
       WHERE topic_id = $1 ORDER BY heat_score DESC, last_updated DESC`,
      [topic.id]
    );
    res.json({ topic, clusters });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// GET /api/clusters/:id/threads
app.get('/api/clusters/:id/threads', async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT id, reddit_id, title, url, permalink, subreddit, score, num_comments, author, created_utc, fetched_at
       FROM radar_threads WHERE cluster_id = $1 ORDER BY score DESC LIMIT 30`,
      [req.params.id]
    );
    res.json(rows);
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// GET /api/topics/:id/timeline
app.get('/api/topics/:id/timeline', async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT u.id, u.event_type, u.content, u.created_at,
              t.title as thread_title, t.permalink, t.subreddit
       FROM radar_updates u
       LEFT JOIN radar_threads t ON t.id = u.thread_id
       WHERE u.topic_id = $1 ORDER BY u.created_at DESC LIMIT 50`,
      [req.params.id]
    );
    res.json(rows);
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// GET /api/feed/:topicId — smart RSS-style JSON feed
app.get('/api/feed/:topicId', async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT t.title, t.permalink, t.subreddit, t.score, t.num_comments, t.created_utc,
              c.label as cluster_label, c.sentiment
       FROM radar_threads t
       LEFT JOIN radar_clusters c ON c.id = t.cluster_id
       WHERE t.topic_id = $1
       ORDER BY t.score DESC, t.fetched_at DESC LIMIT 40`,
      [req.params.topicId]
    );
    const topic = await db.query(`SELECT query FROM radar_topics WHERE id = $1`, [req.params.topicId]);
    const q = topic.rows[0]?.query || 'radar';

    res.set('Content-Type', 'application/xml; charset=utf-8');
    const items = rows.map(r => `
    <item>
      <title><![CDATA[[${r.cluster_label || r.subreddit}] ${r.title}]]></title>
      <link>${r.permalink}</link>
      <category>${r.sentiment || 'neutral'}</category>
      <pubDate>${new Date(r.created_utc * 1000).toUTCString()}</pubDate>
    </item>`).join('');

    res.send(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Radar: ${q}</title>
    <link>https://radar.mentor.work</link>
    <description>AI-tracked Reddit discussions about ${q}</description>
    ${items}
  </channel>
</rss>`);
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ─── ADMIN API ───────────────────────────────────────────────────

// POST /api/admin/topics — create topic
app.post('/api/admin/topics', requireAdmin, async (req, res) => {
  const { query, subreddits } = req.body;
  if (!query) return res.status(400).json({ error: 'query required' });

  const slug = query.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60);
  try {
    const { rows } = await db.query(
      `INSERT INTO radar_topics (query, slug, subreddits) VALUES ($1, $2, $3) RETURNING *`,
      [query, slug, subreddits || ['all']]
    );
    const topic = rows[0];

    // Trigger first crawl immediately
    await crawlQueue.add('crawl', { topicId: topic.id, query: topic.query, subreddits: topic.subreddits });

    res.json(topic);
  } catch(e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Topic already exists' });
    res.status(500).json({ error: e.message });
  }
});

// DELETE /api/admin/topics/:id
app.delete('/api/admin/topics/:id', requireAdmin, async (req, res) => {
  try {
    await db.query(`UPDATE radar_topics SET active = false WHERE id = $1`, [req.params.id]);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// POST /api/admin/topics/:id/crawl — manual crawl trigger
app.post('/api/admin/topics/:id/crawl', requireAdmin, async (req, res) => {
  try {
    const { rows: [topic] } = await db.query(
      `SELECT * FROM radar_topics WHERE id = $1 AND active = true`, [req.params.id]
    );
    if (!topic) return res.status(404).json({ error: 'not found' });
    const job = await crawlQueue.add('crawl', { topicId: topic.id, query: topic.query, subreddits: topic.subreddits });
    res.json({ ok: true, jobId: job.id });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// GET /api/admin/stats
app.get('/api/admin/stats', requireAdmin, async (req, res) => {
  try {
    const { rows: [stats] } = await db.query(`
      SELECT
        (SELECT COUNT(*) FROM radar_topics WHERE active=true) as topics,
        (SELECT COUNT(*) FROM radar_threads) as threads,
        (SELECT COUNT(*) FROM radar_clusters) as clusters,
        (SELECT COUNT(*) FROM radar_updates) as events,
        (SELECT COUNT(*) FROM radar_threads WHERE embedding IS NOT NULL) as embedded
    `);
    const waiting = await crawlQueue.getWaitingCount();
    const active = await crawlQueue.getActiveCount();
    res.json({ ...stats, queue_waiting: waiting, queue_active: active });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// GET /api/admin/topics — all topics (including inactive)
app.get('/api/admin/topics', requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT id, query, slug, subreddits, active, thread_count, last_crawled, created_at FROM radar_topics ORDER BY created_at DESC`
    );
    res.json(rows);
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// GET /api/admin/topics/:id/threads
app.get('/api/admin/topics/:id/threads', requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT t.id, t.reddit_id, t.title, t.subreddit, t.score, t.num_comments, t.permalink,
              t.cluster_id, c.label as cluster_label, t.fetched_at
       FROM radar_threads t LEFT JOIN radar_clusters c ON c.id = t.cluster_id
       WHERE t.topic_id = $1 ORDER BY t.score DESC LIMIT 100`,
      [req.params.id]
    );
    res.json(rows);
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// Catch-all: serve index.html
app.get('*', (req, res) => {
  if (req.path.startsWith('/admin') || req.hostname.includes('cp.')) {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
  } else {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  }
});

// Scheduled auto-crawl every 2 hours
setInterval(async () => {
  try {
    const { rows } = await db.query(`SELECT id, query, subreddits FROM radar_topics WHERE active = true`);
    for (const t of rows) {
      await crawlQueue.add('crawl', { topicId: t.id, query: t.query, subreddits: t.subreddits });
    }
    console.log(`[scheduler] queued ${rows.length} topics for crawl`);
  } catch(e) { console.error('[scheduler]', e.message); }
}, 2 * 60 * 60 * 1000);

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[radar] API listening on port ${PORT}`);
});
