# Projects

## Notification Fan-out Engine

A self-hosted webhook fan-out delivery system on AWS with at-least-once
delivery guarantees. One dispatch explodes into N deliveries through SQS,
processed by Lambda workers, with automatic retries and a dead-letter queue for
messages that keep failing.

- A NestJS API validates incoming requests with Zod and fans them onto three
  priority SQS queues (high, medium, low), each with its own dead-letter queue.
- Lambda workers deliver to webhooks under a per-queue concurrency cap, with
  DynamoDB-backed idempotency so a redelivered message is not sent twice.
- Every queue, function, table and IAM role is defined in Terraform.
- The API also exposes live queue-depth stats (backlog, in-flight, delayed and
  dead-letter counts per priority).
- Deployed as a single AWS Lambda behind a Function URL, so there is no idle
  cost and no API Gateway in front of it.

Live demo: https://www.aryanthakur.dev/notification-fan-out-engine — you can
dispatch a fan-out at a webhook.site URL, inject failures, and watch retries and
dead-lettering happen live.

Repo: https://github.com/AryanThakur01/notification-engine

Stack: NestJS, TypeScript, Zod, AWS SQS, AWS Lambda, DynamoDB, Terraform.

## Personal Portfolio (aryanthakur.dev)

A React + TypeScript site served from S3 through CloudFront, with Route 53 and
ACM handling DNS and TLS.

- Every AWS resource is defined in Terraform, from the CDN and certificate down
  to the IAM roles.
- GitHub Actions deploys through an OIDC role scoped to a single repo and
  branch, so no AWS access keys are stored anywhere.
- Includes live interactive panels: a system-health readout, a CI/CD feed from
  the GitHub API, and an architecture graph.

Live: https://www.aryanthakur.dev
Repo: https://github.com/AryanThakur01/personal-portfolio

Stack: React 19, TypeScript, Vite, Tailwind CSS, TanStack Router, S3,
CloudFront, Route 53, ACM, Terraform, GitHub Actions.

## Ask Aryan (this chatbot)

The assistant answering these questions. A retrieval-augmented generation (RAG)
bot that answers questions about Aryan using only his own documents.

- A NestJS API on AWS Lambda embeds the question, retrieves the closest chunks
  from Supabase Postgres with pgvector, and streams a grounded answer back.
- Knowledge is ingested by a local-only CLI script, so there is no public upload
  path in production.
- The chat widget is embedded in the portfolio site.

Stack: NestJS, TypeScript, AWS Lambda, Supabase Postgres, pgvector,
Gemini embeddings, React.
