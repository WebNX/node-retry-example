const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { fetchWithRetry, retryAfterMs } = require('./retry');

async function serve(replies) {
  let calls = 0;
  const server = http.createServer((req, res) => {
    const r = replies[Math.min(calls++, replies.length - 1)];
    if (r === 'hang') return;
    res.writeHead(r.status, r.headers);
    res.end('ok');
  });
  await new Promise((done) => server.listen(0, done));
  return { url: `http://127.0.0.1:${server.address().port}`, calls: () => calls,
    stop: () => { server.closeAllConnections(); server.close(); } };
}

test('retries a 503 and then succeeds', async () => {
  const s = await serve([{ status: 503 }, { status: 503 }, { status: 200 }]);
  const res = await fetchWithRetry(s.url, {}, { base: 1 });
  assert.equal(res.status, 200); assert.equal(s.calls(), 3); s.stop();
});

test('does not retry a 400', async () => {
  const s = await serve([{ status: 400 }]);
  const res = await fetchWithRetry(s.url, {}, { base: 1 });
  assert.equal(res.status, 400); assert.equal(s.calls(), 1); s.stop();
});

test('does not repeat a POST without an idempotency key', async () => {
  const s = await serve([{ status: 503 }]);
  await fetchWithRetry(s.url, { method: 'POST', body: 'x' }, { base: 1 });
  assert.equal(s.calls(), 1); s.stop();
});

test('repeats a POST that has an idempotency key', async () => {
  const s = await serve([{ status: 503 }, { status: 201 }]);
  const res = await fetchWithRetry(s.url,
    { method: 'POST', body: 'x', headers: { 'Idempotency-Key': 'order-1' } }, { base: 1 });
  assert.equal(res.status, 201); assert.equal(s.calls(), 2); s.stop();
});

test('retries after a timeout', async () => {
  const s = await serve(['hang', { status: 200 }]);
  const res = await fetchWithRetry(s.url, {}, { base: 1, timeoutMs: 100 });
  assert.equal(res.status, 200); s.stop();
});

test('reads both forms of Retry-After', () => {
  assert.equal(retryAfterMs('2'), 2000);
  const now = Date.parse('2026-12-26T10:00:00Z');
  assert.equal(retryAfterMs('Sat, 26 Dec 2026 10:00:05 GMT', now), 5000);
  assert.equal(retryAfterMs(null), null);
});
