# Discussion Radar

> Track, cluster, and analyze discussions intelligently — across Reddit, Hacker News, GitHub Issues, Discord, Forums, and RSS.

**Live demo:** [radar.mentor.work](https://radar.mentor.work)

---

## What it does

Discussion Radar monitors evolving conversations around topics you care about — products, keywords, issues, competitors — and groups related threads into semantic clusters with AI-generated summaries.

```
Topic: "OpenAI rate limits"
  └─ Cluster: API throttling complaints    [heat 9.2] [negative] [23 threads]
       └─ Summary: Users report hitting RPM limits on gpt-4o...
       └─ Solution: Use token batching + exponential backoff
  └─ Cluster: Rate limit increase requests [heat 5.1] [neutral]  [8 threads]
  └─ Cluster: Azure OpenAI as alternative  [heat 3.4] [positive] [4 threads]
```

---

## Features

| Feature | Description |
|---|---|
| **Topic Follow** | Track any keyword, product name, or issue |
| **Semantic Clustering** | Groups related threads using TF-IDF keyword vectors |
| **AI Summaries** | Groq-powered cluster summaries, sentiment, heat score |
| **Timeline** | Chronological feed of new threads per topic |
| **Solution Detection** | Flags clusters where a fix/workaround was found |
| **Smart RSS** | Deduplicated, AI-labeled RSS feed per topic |
| **Auto-crawl** | Topics refresh every 2 hours automatically |
| **Admin Dashboard** | Full control panel at `/admin` |

---

## Sources supported

| Source | Status | Notes |
|---|---|---|
| Reddit | ✅ Live | Via [Arctic Shift API](https://arctic-shift.photon-reddit.com) — no API key needed |
| Hacker News | 🔜 Planned | Algolia HN API |
| GitHub Issues | 🔜 Planned | REST API |
| RSS / Atom | 🔜 Planned | Any feed URL |
| Discord | 🔜 Planned | Webhook-based |
| Forums | 🔜 Planned | Custom scrapers |

---

## Stack

| Layer | Tech |
|---|---|
| Backend | Node.js + Express |
| Queue | BullMQ + Redis |
| Database | PostgreSQL + pgvector |
| Embeddings | TF-IDF keyword vectors (no API needed) |
| AI Summaries | Groq `llama-3.1-8b-instant` (free tier) |
| Frontend | Vanilla JS, no framework |

---

## Quick start

### 1. Requirements

- Node.js 18+
- PostgreSQL 14+ with [pgvector](https://github.com/pgvector/pgvector)
- Redis

### 2. Database setup

```bash
createdb radar_hub
psql radar_hub < sql/schema.sql
```

### 3. Environment

```bash
cp .env.example .env
# Edit .env with your database URL, admin key, and Groq keys
```

### 4. Install & run

```bash
npm install
# Terminal 1: API server
node index.js
# Terminal 2: Background worker
node worker.js
```

### 5. Add your first topic

```bash
curl -X POST http://localhost:3548/api/admin/topics \
  -H "Content-Type: application/json" \
  -H "x-admin-key: your-admin-key" \
  -d '{"query": "your keyword", "subreddits": ["SaaS", "OpenAI"]}'
```

---

## API Reference

### Public

| Method | Path | Description |
|---|---|---|
| GET | `/api/topics` | List active topics |
| GET | `/api/topics/:id` | Topic detail + clusters |
| GET | `/api/clusters/:id/threads` | Threads in a cluster |
| GET | `/api/topics/:id/timeline` | Timeline events |
| GET | `/api/feed/:topicId` | RSS feed for topic |

### Admin (requires `x-admin-key` header)

| Method | Path | Description |
|---|---|---|
| GET | `/api/admin/stats` | System stats + queue |
| GET | `/api/admin/topics` | All topics |
| POST | `/api/admin/topics` | Add topic + trigger crawl |
| DELETE | `/api/admin/topics/:id` | Remove topic |
| POST | `/api/admin/topics/:id/crawl` | Manual crawl trigger |
| GET | `/api/admin/topics/:id/threads` | All threads for topic |

---

## Architecture

```
Browser / RSS client
        │
    Express API (port 3548)
        │
   ┌────┴────┐
   │         │
Public     Admin
routes     routes (x-admin-key)
        │
   BullMQ Queue (Redis)
        │
   Background Worker
        │
   ┌────┼────────┐
   │    │        │
Reddit  Embed  Cluster
Crawler (TF-IDF) Engine
        │
   PostgreSQL + pgvector
        │
   Groq AI Summaries
```

---

## Environment variables

See [.env.example](.env.example) for all options.

Key variables:

- `DATABASE_URL` — PostgreSQL connection string
- `REDIS_URL` — Redis connection string
- `ADMIN_KEY` — Secret key for admin API access
- `GROQ_API_KEY` — Groq API key for AI summaries (free at console.groq.com)

---

## Roadmap

- [ ] Hacker News source
- [ ] GitHub Issues source
- [ ] RSS/Atom feed source
- [ ] Telegram alert bot
- [ ] Email digest
- [ ] Sentiment trend chart
- [ ] Follow author
- [ ] Topic heat history

---

## License

MIT — built by [melyx-id](https://github.com/melyx-id)
