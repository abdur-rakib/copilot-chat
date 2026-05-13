# Copilot Chat

A ChatGPT-style AI chat application powered by [GitHub Models API](https://docs.github.com/en/github-models) with GitHub OAuth sign-in, multi-model switching, and a minimal dark/light UI.

![Next.js](https://img.shields.io/badge/Next.js-14-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-3-38bdf8?logo=tailwindcss)
![License](https://img.shields.io/badge/License-MIT-green)

## Features

- **GitHub Sign-In** — OAuth via GitHub App; Copilot subscription grants model access
- **Multi-Model Chat** — Switch between 40+ models (OpenAI, Anthropic, Meta, Mistral, xAI, etc.)
- **Streaming Responses** — Real-time SSE streaming with incremental rendering
- **Markdown & Code** — Full GFM rendering, syntax-highlighted code blocks with copy button
- **Dark/Light Theme** — Toggle with persistence
- **Conversation History** — Stored locally in the browser (localStorage)
- **Responsive** — Works on desktop and mobile

## Prerequisites

- [Node.js](https://nodejs.org/) 20+
- A [GitHub App](https://github.com/settings/apps) with:
  - **Permissions**: Profile (Read), Email (Read), Models (Read)
  - **Callback URL**: `http://localhost:3000/api/auth/callback/github`
  - **Webhook**: Disabled
- A [GitHub Copilot](https://github.com/features/copilot) subscription (for model access)

## Quick Start

```bash
# Clone
git clone https://github.com/your-username/copilot-chat.git
cd copilot-chat

# Install
make install
# or: npm install

# Configure
cp .env.local.example .env.local
# Edit .env.local with your GitHub App credentials:
#   GITHUB_APP_CLIENT_ID=...
#   GITHUB_APP_CLIENT_SECRET=...
#   NEXTAUTH_SECRET=$(openssl rand -base64 32)

# Run
make dev
# or: npm run dev
```

Open [http://localhost:3000](http://localhost:3000), sign in with GitHub, and start chatting.

## Docker

```bash
# Build and start
make docker-build
make docker-up

# View logs
make docker-logs

# Stop
make docker-down
```

Or directly:

```bash
docker compose up -d --build
```

## Available Commands

| Command | Description |
|---------|-------------|
| `make install` | Install dependencies |
| `make dev` | Start dev server |
| `make build` | Production build |
| `make start` | Start production server |
| `make lint` | Run ESLint |
| `make test` | Run unit tests |
| `make test-unit` | Run unit tests |
| `make test-unit-watch` | Run unit tests (watch mode) |
| `make test-e2e` | Run Playwright e2e tests |
| `make test-e2e-ui` | Run e2e tests with UI |
| `make docker-build` | Build Docker image |
| `make docker-up` | Start Docker Compose |
| `make docker-down` | Stop Docker Compose |
| `make clean` | Remove build artifacts |

## Architecture

```
Browser (React + Tailwind)
├── NextAuth session (GitHub OAuth)
├── localStorage (conversations + messages)
└── POST /api/chat ──▶ Next.js API Route ──▶ models.github.ai
                        (server-side)         (GitHub Models API)
```

- **Auth**: NextAuth.js with GitHub provider. JWT session stores ghu_ token server-side.
- **Chat**: Vercel AI SDK (ai + @github/models) handles streaming.
- **Models**: Fetched from GitHub Models catalog API, grouped by provider.
- **Storage**: All chat history in localStorage — no database required.

## Project Structure

```
├── app/
│   ├── layout.tsx                 # Root layout with providers
│   ├── page.tsx                   # Landing page / auth redirect
│   ├── chat/page.tsx              # Main chat interface
│   └── api/
│       ├── auth/[...nextauth]/    # GitHub OAuth handler
│       ├── chat/route.ts          # Streaming chat endpoint
│       └── models/route.ts        # Model catalog proxy
├── components/
│   ├── chat.tsx                   # Chat orchestration
│   ├── sidebar.tsx                # Conversation list
│   ├── message.tsx                # Markdown message renderer
│   ├── input-bar.tsx              # Message input + model selector
│   ├── model-selector.tsx         # Model dropdown
│   ├── theme-toggle.tsx           # Dark/light toggle
│   ├── landing.tsx                # Sign-in page
│   └── providers.tsx              # NextAuth + Theme wrapper
├── lib/
│   ├── auth.ts                    # NextAuth config
│   ├── github-models.ts           # Models client factory
│   └── storage.ts                 # localStorage CRUD
├── hooks/
│   ├── use-conversations.ts       # Conversation state
│   └── use-messages.ts            # Message state
├── types/                         # TypeScript interfaces
├── Dockerfile                     # Multi-stage production build
├── docker-compose.yml
└── Makefile
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 14 (App Router) |
| Language | TypeScript 5 |
| Auth | NextAuth.js + GitHub OAuth |
| AI | Vercel AI SDK + @github/models |
| Styling | Tailwind CSS + next-themes |
| Markdown | react-markdown + remark-gfm |
| Code Highlighting | react-syntax-highlighter |
| Unit Tests | Vitest + Testing Library |
| E2E Tests | Playwright |
| Container | Docker + Docker Compose |

## License

MIT
