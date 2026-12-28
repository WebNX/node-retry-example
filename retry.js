'use strict';

const RETRY_STATUS = new Set([408, 429, 500, 502, 503, 504]);
const SAFE_METHODS = new Set(['GET', 'HEAD', 'PUT', 'DELETE', 'OPTIONS']);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Full jitter: a random wait between 0 and the exponential ceiling.
function backoff(attempt, base = 300, cap = 10000) {
  return Math.random() * Math.min(cap, base * 2 ** attempt);
}

// Retry-After can be a number of seconds or an HTTP date.
function retryAfterMs(value, now = Date.now()) {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
}

async function fetchWithRetry(url, options = {}, config = {}) {
  const { retries = 4, timeoutMs = 8000, maxWaitMs = 30000, base = 300 } = config;
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers);
  const canRepeat = SAFE_METHODS.has(method) || headers.has('Idempotency-Key');

  for (let attempt = 0; ; attempt++) {
    let response, error;
    try {
      response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
      if (!RETRY_STATUS.has(response.status)) return response;
    } catch (err) {
      error = err; // timeout or network failure
    }

    if (!canRepeat || attempt >= retries) {
      if (error) throw error;
      return response;
    }

    const asked = response && retryAfterMs(response.headers.get('retry-after'));
    const wait = asked ?? backoff(attempt, base);
    if (response && wait > maxWaitMs) return response;
    if (response) await response.body?.cancel();
    await sleep(wait);
  }
}

module.exports = { fetchWithRetry, retryAfterMs, backoff };
