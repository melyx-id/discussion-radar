'use strict';
const fetch = require('node-fetch');

// Arctic Shift: public Reddit post archive API
// Docs: https://arctic-shift.photon-reddit.com
const ARCTIC_BASE = 'https://arctic-shift.photon-reddit.com/api';
const DELAY = 2000;

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'RadarMentorWork/1.0' },
    timeout: 15000
  });
  if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + url);
  return res.json();
}

// Search posts by title keyword + optional subreddit
async function searchSubreddit(keyword, subreddit, limit = 25) {
  const params = new URLSearchParams({
    title: keyword,
    subreddit,
    limit: String(limit),
    sort: 'desc'
  });
  const url = `${ARCTIC_BASE}/posts/search?${params}`;
  const data = await fetchJson(url);
  return (data.data || []).map(normalizePost);
}

// Get recent hot posts from a subreddit (no keyword filter)
async function getSubredditPosts(subreddit, keyword, limit = 30) {
  const params = new URLSearchParams({
    subreddit,
    limit: String(limit),
    sort: 'desc'
  });
  const url = `${ARCTIC_BASE}/posts/search?${params}`;
  const data = await fetchJson(url);
  const kw = keyword.toLowerCase();
  return (data.data || [])
    .filter(p => {
      const text = ((p.title || '') + ' ' + (p.selftext || '')).toLowerCase();
      return kw.split(' ').some(word => word.length > 3 && text.includes(word));
    })
    .map(normalizePost);
}

function normalizePost(d) {
  return {
    reddit_id: d.id,
    title: d.title || '',
    url: d.url || '',
    permalink: d.permalink ? 'https://reddit.com' + d.permalink : '',
    subreddit: d.subreddit || '',
    score: d.score || d.ups || 0,
    num_comments: d.num_comments || 0,
    selftext: (d.selftext || '').slice(0, 800),
    author: d.author || '',
    created_utc: d.created_utc || d.created || 0
  };
}

async function searchReddit(query, subreddits, limit = 25) {
  const threads = [];
  const subs = (subreddits && subreddits.length && !subreddits.includes('all'))
    ? subreddits
    : ['OpenAI', 'LocalLLaMA', 'SaaS', 'selfhosted', 'programming'];

  for (const sub of subs.slice(0, 3)) {
    try {
      // Try title search first (more precise)
      const byTitle = await searchSubreddit(query, sub, limit);
      threads.push(...byTitle);
      await sleep(DELAY);

      // If few results, also try keyword filter on recent posts
      if (byTitle.length < 5) {
        const byRecent = await getSubredditPosts(sub, query, 50);
        threads.push(...byRecent);
        await sleep(DELAY);
      }
    } catch(e) {
      console.error('[reddit] error for sub', sub, e.message);
      await sleep(DELAY);
    }
  }

  // Deduplicate
  const seen = new Set();
  return threads.filter(t => {
    if (!t.reddit_id || seen.has(t.reddit_id)) return false;
    seen.add(t.reddit_id);
    return true;
  });
}

module.exports = { searchReddit };
