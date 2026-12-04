# API Reference

All routes are prefixed with the global path `api` and URI version `v1` — e.g. `/api/v1/health`. CORS is open (`origin: *`; `GET`, `HEAD`, `POST`, `OPTIONS`) because every endpoint is public, unauthenticated and read-only.

| Endpoint | Status |
| --- | --- |
| `GET /api/v1/health` | Built |
| `POST /api/v1/chat` | **Planned**, not built |

---

## `GET /api/v1/health`

Reports whether the service is up and can reach Postgres. It runs `SELECT 1` through the Prisma client. An unreachable database is reported as `503` rather than thrown, so an uptime check sees a degraded service instead of a stack trace. It also warms a cold Lambda without asking a question.

### Response — `200 OK`

```json
{
  "status": "ok",
  "database": "up",
  "timestamp": "2026-12-04T09:30:00.000Z"
}
```

### Response — `503 Service Unavailable`

```json
{
  "status": "degraded",
  "database": "down",
  "timestamp": "2026-12-04T09:30:00.000Z"
}
```

| Field | Meaning |
| --- | --- |
| `status` | `"ok"` or `"degraded"` |
| `database` | `"up"` or `"down"` |
| `timestamp` | Server time, ISO 8601 |

---

## Planned

> **Not built yet.** Nothing below exists in the code. It is the intended shape, to be built from day 2, and may change.

### `POST /api/v1/chat`

Embeds the question, retrieves the closest chunks from the knowledge base, and streams an answer grounded only in them.

#### Request body

```json
{
  "question": "What has Aryan built with AWS Lambda?"
}
```

| Field | Type | Rules |
| --- | --- | --- |
| `question` | `string` | required, max 500 chars |

#### Response

The answer is streamed as it is generated. The response also carries:

| Field | Meaning |
| --- | --- |
| `sources` | Array of source labels (the knowledge file name, e.g. `resume`) behind the answer, shown as chips in the widget |

When no chunk clears `RETRIEVAL_MIN_SIMILARITY`, the model is not asked to answer. The API returns a refusal message saying it can only answer questions about Aryan, with no sources.

#### Limits

| Limit | Value |
| --- | --- |
| Question length | 500 characters |
| Messages per session | 15 |

Validation failures already have a shape: the global Zod exception filter returns `400` with `{ "statusCode": 400, "message": [<zod issues>], "errors": "Bad Request" }`.

The chat widget in the `personal-portfolio` repo (Vite + React 19) will be the only client.
