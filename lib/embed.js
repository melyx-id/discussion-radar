'use strict';

// TF-IDF based keyword vectors — no external API needed
// Dimension: fixed 200-dim sparse vector over top keywords

const STOP = new Set(['a','an','the','and','or','but','in','on','at','to','for','of','with','by','from','as','is','are','was','were','be','been','being','have','has','had','do','does','did','will','would','could','should','may','might','shall','can','not','no','nor','so','yet','both','either','neither','each','every','all','any','few','more','most','other','some','such','only','own','same','than','too','very','just','because','that','this','these','those','it','its','i','you','he','she','we','they','them','their','our','your','my','his','her','its','what','which','who','when','where','how','get','got','use','used','using','like','make','made','need','want','know','see','look','come','go','thing','people','time','year','way','day','man','woman','new','good','great','first','last','long','little','own','right','big','high','old','large','next']);

function tokenize(text) {
  return text.toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2 && !STOP.has(w));
}

// Build a simple keyword frequency vector
// We use a hash-based approach to create fixed-size vectors
function hashVec(tokens, dim = 200) {
  const vec = new Float32Array(dim);
  const counts = {};
  for (const t of tokens) counts[t] = (counts[t] || 0) + 1;
  for (const [word, count] of Object.entries(counts)) {
    // Simple hash function
    let h = 0;
    for (let i = 0; i < word.length; i++) h = (h * 31 + word.charCodeAt(i)) >>> 0;
    const idx = h % dim;
    vec[idx] += count;
  }
  // L2 normalize
  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  for (let i = 0; i < dim; i++) vec[i] /= norm;
  return Array.from(vec);
}

function embed(text) {
  const tokens = tokenize(text);
  return Promise.resolve(hashVec(tokens));
}

function embedBatch(texts) {
  return Promise.resolve(texts.map(t => hashVec(tokenize(t))));
}

function cosineSim(a, b) {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot; // already normalized
}

module.exports = { embed, embedBatch, cosineSim };
