# 💬 Ask Aryan

> A grounded RAG API that answers questions about Aryan Thakur using only his own markdown documents, and refuses when the documents do not cover the question.

[![Deploy](https://github.com/AryanThakur01/ask-aryan/actions/workflows/deploy.yml/badge.svg)](https://github.com/AryanThakur01/ask-aryan/actions/workflows/deploy.yml)
[![License](https://img.shields.io/github/license/AryanThakur01/ask-aryan)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

---

## What it does

A NestJS service that indexes the markdown files in [`knowledge/`](knowledge) into Postgres as embeddings, then retrieves the closest chunks to a visitor's question so an LLM can answer from them and nothing else. A similarity threshold means an off-topic question retrieves nothing, and the API refuses rather than inventing an answer. The chat widget lives in the separate `personal-portfolio` repo and calls this API.

> **Current state: the API is complete.** `GET /api/v1/health` and `POST /api/v1/chat` both work, on top of the knowledge base, the pgvector schema, the `ingest` CLI and the grounding prompt. What remains is the portfolio chat widget, which lives in the separate `personal-portfolio` repo. See the [API reference](docs/api.md).

Built with **NestJS 11**, **Prisma 7** on **Supabase Postgres + pgvector**, **Gemini** (`gemini-embedding-001` at 768 dimensions), and deployed as a single **AWS Lambda** behind a Function URL.

---

## Quick start

The app lives in the [`app/`](app) directory — run all commands from there. You need a Supabase project and a free Gemini API key; [Setup](docs/setup.md) walks through both.

```bash
cd app
yarn install
cp .env.example .env    # fill in DATABASE_URL and GEMINI_API_KEY
yarn db:migrate            # apply the committed migrations, see docs/setup.md#7-run-the-migration
yarn ingest             # embed knowledge/ into Postgres
yarn start:dev
```

The API is then available at `http://localhost:3001/api/v1/health`.

---

## Documentation

| Doc | What's in it |
| --- | --- |
| [Setup](docs/setup.md) | Prerequisites, Supabase and Gemini, environment variables, ingest |
| [Usage](docs/usage.md) | Day-to-day operation: changing facts, reading a dry run, command reference, debugging a wrong answer |
| [API Reference](docs/api.md) | The health and chat endpoints |
| [Architecture](docs/architecture.md) | How retrieval works, design decisions |
| [Deployment](docs/deployment.md) | CI/CD pipeline and how prod is shipped |

---

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). For security issues, see [SECURITY.md](SECURITY.md).

## License

Licensed under the [MIT License](LICENSE).
