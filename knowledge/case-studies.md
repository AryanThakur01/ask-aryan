# Production systems

## Venue discovery and ticketing platform

Aryan Thakur built this system at Blinker Technology, where he worked as a Software Engineer from June 2024 to December 2026. It is a consumer platform for discovering venues and events and buying tickets. It has several surfaces over one backend: a React Native mobile app on iOS and Android, a merchant-facing dashboard, a public marketing website, and a ticketing web app.

### Venue and ticketing platform: backend and integrations

- Backend: Node.js, Express and TypeScript, with Prisma against PostgreSQL on RDS, Redis for caching and rate limiting, BullMQ for background jobs and Socket.IO for real-time.
- Payments through Stripe and Airwallex; messaging through Stream Chat; SMS and voice through Twilio; transactional email through SendGrid and Resend; push and auth through Firebase.
- Features include QR-code ticketing and event check-in flows, and venue discovery with Mapbox and marker clustering.

### Venue and ticketing platform: media and frontends

- Media pipeline: images processed with Sharp and video transcoded with ffmpeg, served from S3 behind CloudFront. A Lambda@Edge function resizes images at the edge.
- Merchant dashboard: React, TanStack Router, TanStack Query, Radix UI and Tailwind.
- Ticketing web app: TanStack Start with Sanity as the CMS.
- Marketing site: Next.js with next-intl for multiple languages.

### Venue and ticketing platform: infrastructure and observability

- All infrastructure is defined in Terraform (EC2, RDS, ECR, S3, CloudFront, Lambda, Lambda@Edge, Secrets Manager) and applied separately per environment: dev, staging and prod.
- Container logs are shipped from EC2 to CloudWatch through the Docker awslogs driver.
- A metric filter counts error-level JSON log lines into an error-count metric. An alarm fires on a spike within a five-minute window and publishes to SNS, which reaches Slack through AWS Chatbot.
- RDS CPU and connection alarms exist per environment, plus a budget alarm.

## AI-assisted resume and careers product

Aryan Thakur built this at Blinker Technology, where he worked as a Software Engineer from June 2024 to December 2026. It is a subscription web product that helps people build and improve resumes, with a university-facing side.

### Resume product: stack and AI features

- Backend: Node.js, Express and TypeScript, with MongoDB and Mongoose, deployed with pm2.
- LLM features are built against both the Anthropic Claude SDK and the OpenAI SDK. AWS Polly provides text to speech.
- Billing uses Stripe subscriptions.

### Resume product: documents, auth and frontend

- Document pipeline: it parses uploaded resumes (PDF via pdfjs-dist, Word via mammoth), generates formatted PDFs with pdfmake, and exports to docx and xlsx.
- Authentication covers email and password, Google OAuth, and enterprise SAML SSO and OpenID Connect for institutional sign-in.
- Frontend: Next.js with next-intl, Redux Toolkit, TanStack Query and TanStack Table, a TipTap-based rich-text editor, Radix UI and Tailwind, and Mixpanel analytics. Content is served from a self-hosted Strapi CMS.

### Resume product: security practice

At Blinker Technology, Aryan ran recurring security review work on this resume product. That meant a repeatable security checklist, scheduled verification passes, and remediation against third-party penetration-test findings.

## University careers event platform

Aryan Thakur built this at Blinker Technology, where he worked as a Software Engineer from June 2024 to December 2026. It is a multi-tenant platform where universities run programmes of events with credit rules, and students register from their phones.

### Careers event platform: tenancy, registration and operations

- Multi-tenant by subdomain: each university gets its own subdomain off one deployment.
- Students sign in with a password, Google, or their university's SSO.
- Programmes carry credit rules that constrain which events a student may take. Registration grants either a seat or a waitlist place, and the waitlist promotes automatically.
- Event-day operations cover check-in windows, arrival tracking, late arrivals and walk-ins.

### Careers event platform: architecture and developer experience

- Three applications share one API: a student and university-admin web app, a super-admin dashboard, and the API itself. They live in a pnpm monorepo on Node 22.
- Storage is MongoDB.
- Local development can run against an in-memory MongoDB replica set with seeded demo data, so a new developer needs no database installed.

## Internal MCP server for AI agents

Aryan Thakur built this at Blinker Technology, where he worked as a Software Engineer from June 2024 to December 2026. It is a Model Context Protocol server that gives AI coding agents (Claude Code, Cursor, Claude Desktop) live read-only access to the team's own systems, so an answer about a ticket or a pull request is current rather than guessed.

### MCP server: tools and transport

- Transport is MCP over Streamable HTTP, so every client connects the same way.
- Jira tool: fetch one ticket by key, or search across summaries, descriptions and comments.
- GitHub tool: fetch one pull request by number with its checks, changed files and reviews, or run a filtered search.

### MCP server: access design and stack

- Jira is read through Jira REST v3 using a read-only service account. GitHub is read through GitHub REST v3 using a read-only GitHub App installation.
- Authenticating as a GitHub App rather than with a personal token means access belongs to the installation, not to a person. It does not change when someone's own access changes, it cannot reach a repository the App is not installed on, and its token expires in an hour.
- Built in TypeScript with the MCP SDK, Express, Prisma and Zod, tested with Vitest, with Google Generative AI for model calls.
