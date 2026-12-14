# ⚓ CrewChat

An internal team chat app for employees: channels with real-time messaging, a company-wide announcements channel, and an AI **"Catch me up"** button that summarizes what you missed.

This repo is a hands-on DevOps project. The application code came first; the platform around it (containers, CI/CD, Kubernetes, Terraform, GitOps) is being added step by step, following the roadmap below.

![CrewChat screenshot](docs/screenshot.png)

## Features

- **Channels + real-time chat:** `#general`, `#ops`, `#random`, plus any channel you create. Messages appear instantly for everyone in the channel (Socket.IO).
- **Announcements:** a read-only `📢 announcements` channel. Only someone with the admin token can post there.
- **AI catch-up summary:** summarizes a channel's recent messages. The provider is swappable with one setting:

  | `SUMMARY_PROVIDER` | Cost | What it does |
  |---|---|---|
  | `mock` (default) | Free | Built-in summary: picks the most important messages by keywords, mentions and length. No AI model. |
  | `ollama` | Free | Runs an open-source model locally with [Ollama](https://ollama.com). |
  | `bedrock` | Paid per request | AWS Bedrock. Code is ready but only runs if you turn it on. |

## Architecture

```mermaid
flowchart LR
    browser[Browser] -- HTTP API --> app[CrewChat app<br/>Node.js + Express]
    browser <-- WebSocket --> app
    app --> pg[(Postgres<br/>channels + messages)]
    app <--> redis[(Redis<br/>pub/sub between app copies)]
    app -. catch me up .-> ai{{Summary provider<br/>mock / Ollama / Bedrock}}
```

- **Postgres** stores channels and messages. Without `DATABASE_URL`, the app uses an in-memory store (handy for development; data is lost on restart).
- **Redis** is only needed when you run **more than one copy** of the app. Each browser stays connected to one copy, so Redis relays new messages between copies so everyone sees them.
- All configuration comes from environment variables (see `.env.example`), so the same build runs on a laptop, in CI and in Kubernetes.

## Run it locally (no Docker yet)

Requires Node.js 22+.

```bash
npm install
npm test                         # 40+ tests: API, real-time, AI providers
ADMIN_TOKEN=change-me npm start  # http://localhost:3000
```

Open two browser windows side by side, sign in with different names, and chat: messages appear live in both.

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/healthz` | Liveness probe |
| GET | `/readyz` | Readiness probe (checks the database) |
| GET | `/api/info` | Version, store and summary provider in use |
| GET | `/api/channels` | List channels |
| POST | `/api/channels` | Create a channel `{ name, description }` |
| GET | `/api/channels/:id/messages?limit=50` | Recent messages |
| POST | `/api/channels/:id/messages` | Post `{ author, body }` (announcements need the `x-admin-token` header) |
| POST | `/api/channels/:id/summary` | AI catch-up summary |

## Security notes

- User text is always rendered as text, never as HTML (prevents cross-site scripting).
- Security headers and a Content Security Policy via Helmet.
- Input validation and size limits on every field; rate limits on posting and summaries.
- The admin token is compared in constant time.
- The AI prompt marks chat messages as data, not instructions (basic prompt-injection hygiene).
- Sign-in is a display name only. A real deployment would put SSO in front of it (e.g. an OIDC proxy).

## DevOps roadmap

| # | Lesson | Tools | Status |
|---|---|---|---|
| 0 | Put the project on GitHub and run it locally | Git, GitHub, Node.js | ⬜ |
| 1 | Containerize the app | Docker (multi-stage, non-root) | ⬜ |
| 2 | Run the full stack locally: 2 app copies + Postgres + Redis | Docker Compose | ⬜ |
| 3 | Continuous integration: tests against real Postgres, build, security scan | GitHub Actions, Trivy | ⬜ |
| 4 | Publish the image and protect the repo | GHCR, Dependabot, CODEOWNERS, branch protection | ⬜ |
| 5 | Deploy to Kubernetes | Kustomize, StatefulSet, probes, HPA, Secrets | ⬜ |
| 6 | Create the cluster with code | Terraform, kind, Helm | ⬜ |
| 7 | GitOps: merge to main, Argo CD deploys it | Argo CD | ⬜ |
| 8 | Switch the AI summary to a free local model | Ollama | ⬜ |
