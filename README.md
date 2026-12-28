# node-retry-example

One file, no dependencies. It wraps Node's built-in `fetch` with the things a call to someone else's API needs: a timeout, a limited number of retries, waits that grow and vary, and respect for `Retry-After`.

It's meant to be read and copied. If you want a maintained library, there are good ones on npm.

```js
const { fetchWithRetry } = require('./retry');

const res = await fetchWithRetry('https://api.example.com/orders/42');
if (!res.ok) throw new Error(`Order lookup failed: ${res.status}`);
const order = await res.json();
```

Needs Node 18 or later. Run the tests with:

```
node --test retry.test.js
```

## What gets retried

| Situation | Retried? | Why |
| :---- | :---- | :---- |
| Timeout or dropped connection | Yes | Usually passes on its own |
| 408, 429, 500, 502, 503, 504 | Yes | The server is busy or restarting |
| 400, 401, 403, 404, 422 | No | The same request will fail the same way |
| POST or PATCH without a key | No | It may already have worked, and you'd do it twice |
| POST with an `Idempotency-Key` header | Yes | The server can recognize the repeat, if it supports the header |

![Which API failures to retry and which to stop and report](images/image-2.png)

The POST rule is the important one. A timeout tells you that you didn't hear back. It doesn't tell you that nothing happened. Retry a "create payment" call blindly and you can charge somebody twice.

## Why the waits are random

If a service goes down for ten seconds, every client notices at the same moment. When they all wait exactly one second and try again, the service comes back to a wall of traffic and falls over once more. Picking a random wait between zero and a growing limit spreads them out.

## Options

| Option | Default | Meaning |
| :---- | :---- | :---- |
| `retries` | 4 | Extra attempts after the first |
| `timeoutMs` | 8000 | Time allowed for each attempt |
| `maxWaitMs` | 30000 | If the server asks for a longer wait than this, give up and return its response |
| `base` | 300 | Starting point for the wait, in milliseconds |

![Five steps of a request with retries, from sending with a timeout to trying again or giving up](images/image-3.png)

## What this doesn't do

There's no circuit breaker. If the other side is down for an hour, each request will still try five times. For background jobs, let the queue own the retries and set `retries` to 0 here, otherwise the two multiply.

A stream can't be sent twice, so pass strings or buffers as the body. The wrapper also sets its own `signal`, so it will replace one that you pass in.

## Who made this

Kept by the team that does [backend development at WebNX](https://webnxglobal.com/services/backend-development/). Found a mistake? Open an issue with a failing test, please.