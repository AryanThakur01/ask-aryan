# FAQ

## Who is Aryan Thakur?

A backend-focused full stack engineer with around 3 years of professional
experience, based in Dehradun, India and working remote-first. He builds
scalable web applications and serverless backends in TypeScript, Node.js,
NestJS, Next.js and React on AWS.

## What is his strongest area?

Backend and infrastructure. Node.js and NestJS services, AWS serverless
(Lambda, SQS, DynamoDB), PostgreSQL data modelling, and Terraform-defined
infrastructure with GitHub Actions CI/CD. He also ships production React
frontends, but the backend is where he goes deepest.

## Has he built distributed or queue-based systems?

Yes. The Notification Fan-out Engine is a webhook delivery system with
at-least-once guarantees: a NestJS API fans requests onto three priority SQS
queues, Lambda workers deliver under a per-queue concurrency cap, retries and
dead-letter queues handle failures, and DynamoDB provides idempotency. See
`projects.md`.

## Does he write infrastructure as code?

Yes. Both his portfolio site and the Notification Fan-out Engine have every AWS
resource defined in Terraform — CDN, certificates, queues, functions, tables and
IAM roles. Deploys run through GitHub Actions using an OIDC role scoped to a
single repo and branch, so no AWS access keys are stored.

## What databases has he used?

PostgreSQL (including schemas, SQL functions and triggers), MongoDB, DynamoDB,
and Supabase Postgres with the pgvector extension.

## Has he worked with AI or RAG systems?

Yes — this chatbot is one. "Ask Aryan" is a retrieval-augmented generation app:
it embeds your question, retrieves the closest chunks of Aryan's documents from
Postgres via pgvector, and streams back an answer grounded only in that
retrieved context.

## What is unusual about how he works?

He thinks in systems before screens, and prefers a clean abstraction that makes
a whole class of bugs impossible over a patch that fixes one. He builds in
operational visibility — live stats endpoints, health panels, deploy metadata —
so a running system can be inspected rather than guessed at.

## How do I get in touch?

Email aryan197297@gmail.com with a short description of the work, the
engagement model you have in mind, and your rough timeline. His base rate is
USD 20 per hour, and rates vary by engagement model.

## Can he start soon?

Yes. Aryan is available now and can start immediately. He has left his previous
role, so there is no notice period to work through, and he can commit up to 40
hours a week.

## What is he not the right person for?

Standalone visual design and branding — he builds interfaces from a design but
does not produce the design itself. Native iOS or Android work in Swift or
Kotlin, since his mobile work is React Native. WordPress, Wix and similar
site-builder platforms. And anything outside software engineering.
