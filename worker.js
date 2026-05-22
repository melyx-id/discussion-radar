'use strict';
require('dotenv').config({ path: '/opt/radar/.env' });
const { Worker } = require('bullmq');
const db = require('./lib/db');
const { searchReddit } = require('./lib/reddit');
const { embed } = require('./lib/embed');
const { clusterThreads } = require('./lib/cluster');
const { connection } = require('./lib/queue');

console.log('[worker] starting radar workers...');

// Crawl worker
const crawlWorker = new Worker('radar-crawl', async (job) => {
  const { topicId, query, subreddits } = job.data;
  console.log(`[crawl] topic ${topicId}: "${query}"`);

  const threads = await searchReddit(query, subreddits, 25);
  let newCount = 0;

  for (const t of threads) {
    const { rows } = await db.query(
      `SELECT id FROM radar_threads WHERE reddit_id = $1`, [t.reddit_id]
    );
    if (rows.length) continue;

    const text = t.title + ' ' + (t.selftext || '');
    let embedding = null;
    try { embedding = await embed(text); } catch(e) { console.error('[embed]', e.message); }

    const { rows: ins } = await db.query(
      `INSERT INTO radar_threads (reddit_id, topic_id, title, url, permalink, subreddit, score, num_comments, selftext, author, created_utc, embedding)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::vector) RETURNING id`,
      [t.reddit_id, topicId, t.title, t.url, t.permalink, t.subreddit, t.score,
       t.num_comments, t.selftext, t.author, t.created_utc,
       embedding ? JSON.stringify(embedding) : null]
    );

    newCount++;

    // Record timeline event
    if (ins.length) {
      await db.query(
        `INSERT INTO radar_updates (topic_id, thread_id, event_type, content)
         VALUES ($1, $2, 'new_thread', $3)`,
        [topicId, ins[0].id, `New thread: ${t.title.slice(0, 100)}`]
      );
    }
  }

  console.log(`[crawl] topic ${topicId}: found ${threads.length}, inserted ${newCount} new`);

  if (newCount > 0) {
    await clusterThreads(topicId);
  }

  return { found: threads.length, inserted: newCount };
}, { connection, concurrency: 1 });

crawlWorker.on('completed', (job, result) => {
  console.log(`[crawl] job ${job.id} done:`, result);
});
crawlWorker.on('failed', (job, err) => {
  console.error(`[crawl] job ${job?.id} failed:`, err.message);
});

console.log('[worker] crawl worker listening');
