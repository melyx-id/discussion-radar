'use strict';
const db = require('./db');
const { cosineSim } = require('./embed');
const { summarizeCluster } = require('./ai');

const SIMILARITY_THRESHOLD = 0.25; // keyword-based vectors need lower threshold

async function clusterThreads(topicId) {
  const { rows: threads } = await db.query(
    `SELECT id, title, selftext, subreddit, score, embedding::text as emb
     FROM radar_threads
     WHERE topic_id = $1 AND embedding IS NOT NULL
     ORDER BY score DESC, created_utc DESC`,
    [topicId]
  );

  if (!threads.length) return;

  // Parse embeddings
  const items = threads.map(t => ({
    ...t,
    vec: JSON.parse(t.emb)
  }));

  // In-memory greedy clustering
  // clusters: [{center: vec, ids: [threadId]}]
  const clusters = [];

  for (const item of items) {
    let bestIdx = -1;
    let bestSim = SIMILARITY_THRESHOLD;

    for (let i = 0; i < clusters.length; i++) {
      const sim = cosineSim(item.vec, clusters[i].center);
      if (sim > bestSim) { bestSim = sim; bestIdx = i; }
    }

    if (bestIdx === -1) {
      // New cluster
      clusters.push({ center: item.vec.slice(), ids: [item.id], title: item.title });
    } else {
      // Add to existing cluster, update center (moving average)
      const c = clusters[bestIdx];
      const n = c.ids.length;
      for (let i = 0; i < c.center.length; i++) {
        c.center[i] = (c.center[i] * n + item.vec[i]) / (n + 1);
      }
      c.ids.push(item.id);
    }
  }

  // Clear old cluster assignments for this topic
  await db.query(`UPDATE radar_threads SET cluster_id = NULL WHERE topic_id = $1`, [topicId]);
  await db.query(`DELETE FROM radar_clusters WHERE topic_id = $1`, [topicId]);

  // Create new clusters
  for (const c of clusters) {
    const heatScore = Math.min(c.ids.length * 1.5, 10);
    const { rows } = await db.query(
      `INSERT INTO radar_clusters (topic_id, label, heat_score, thread_count)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [topicId, c.title.slice(0, 60), heatScore, c.ids.length]
    );
    const clusterId = rows[0].id;

    // Assign threads
    for (const tid of c.ids) {
      await db.query(`UPDATE radar_threads SET cluster_id = $1 WHERE id = $2`, [clusterId, tid]);
    }
  }

  // Generate AI summaries per cluster
  const { rows: dbClusters } = await db.query(
    `SELECT id, thread_count FROM radar_clusters WHERE topic_id = $1`, [topicId]
  );

  for (const c of dbClusters) {
    const { rows: cThreads } = await db.query(
      `SELECT title, selftext, subreddit, score FROM radar_threads WHERE cluster_id = $1 ORDER BY score DESC LIMIT 12`,
      [c.id]
    );

    const totalScore = cThreads.reduce((s, t) => s + t.score, 0);
    const heatScore = Math.min(totalScore / 30, 10);

    const summary = await summarizeCluster(cThreads);
    if (summary) {
      await db.query(
        `UPDATE radar_clusters SET
          label = COALESCE($1, label), summary = $2, sentiment = $3,
          heat_score = $4, status = $5, solution = $6, last_updated = NOW()
         WHERE id = $7`,
        [summary.label, summary.summary, summary.sentiment,
         heatScore, summary.status || 'open', summary.solution, c.id]
      );
    } else {
      await db.query(
        `UPDATE radar_clusters SET heat_score = $1, last_updated = NOW() WHERE id = $2`,
        [heatScore, c.id]
      );
    }
  }

  // Update topic stats
  await db.query(
    `UPDATE radar_topics SET thread_count = (SELECT COUNT(*) FROM radar_threads WHERE topic_id = $1), last_crawled = NOW() WHERE id = $1`,
    [topicId]
  );

  console.log(`[cluster] topic ${topicId}: created ${clusters.length} clusters from ${items.length} threads`);
}

module.exports = { clusterThreads };
