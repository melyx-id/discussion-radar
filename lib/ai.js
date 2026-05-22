'use strict';
const fetch = require('node-fetch');
require('dotenv').config();

const GROQ_KEYS = [
  process.env.GROQ_API_KEY,
  process.env.GROQ_API_KEY_2,
  process.env.GROQ_API_KEY_3
].filter(Boolean);
let gki = 0;

async function groqChat(messages, maxTokens = 400) {
  for (let i = 0; i < GROQ_KEYS.length; i++) {
    const key = GROQ_KEYS[gki++ % GROQ_KEYS.length];
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'llama-3.1-8b-instant', messages, max_tokens: maxTokens, temperature: 0.1 }),
        timeout: 20000
      });
      const data = await res.json();
      if (res.status === 429) continue;
      if (!res.ok) throw new Error('Groq ' + res.status);
      return data.choices[0].message.content;
    } catch(e) {
      if (i === GROQ_KEYS.length - 1) throw e;
    }
  }
}

function parseJson(raw) {
  if (!raw) return null;
  // Find first complete JSON object
  let depth = 0, start = -1;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '{') { if (start === -1) start = i; depth++; }
    else if (raw[i] === '}') {
      depth--;
      if (depth === 0 && start !== -1) {
        try { return JSON.parse(raw.slice(start, i + 1)); } catch { start = -1; depth = 0; }
      }
    }
  }
  return null;
}

async function summarizeCluster(threads) {
  if (!threads.length) return null;
  const lines = threads.slice(0, 8).map(t =>
    `- r/${t.subreddit}: "${t.title.slice(0, 80)}"${t.selftext ? ' | ' + t.selftext.slice(0, 80) : ''}`
  ).join('\n');

  // Very explicit system + user prompt
  const sys = `You are a JSON API. You MUST respond with ONLY a single JSON object. No explanation, no markdown, no code block. Just the raw JSON object starting with { and ending with }.`;
  const user = `Given these Reddit posts about the same topic, output this exact JSON structure:
{"label":"4-word topic name","summary":"One or two sentences describing the overall discussion.","sentiment":"negative","heat_score":6,"status":"open","solution":null,"workaround":null}

Replace each field value with the actual analysis. sentiment must be one of: positive, negative, neutral, mixed.

Posts:
${lines}`;

  try {
    const raw = await groqChat([
      { role: 'system', content: sys },
      { role: 'user', content: user }
    ], 250);
    const parsed = parseJson(raw);
    if (!parsed || !parsed.label) {
      console.error('[ai] bad response:', raw?.slice(0, 80));
      return null;
    }
    return parsed;
  } catch(e) {
    console.error('[ai] error:', e.message);
    return null;
  }
}

module.exports = { summarizeCluster };
