# Copilot Chat — Design Spec

A standalone ChatGPT-style web application powered by GitHub Models API with GitHub OAuth sign-in, model switching, and a minimal dark/light UI.

## Stack

- **Framework**: Next.js 14+ (App Router)
- **Auth**: NextAuth.js with GitHub provider
- **AI**: `@github/models` (Vercel AI SDK provider) → `models.github.ai`
- **Styling**: Tailwind CSS + `next-themes` (dark/light toggle)
- **Markdown**: `react-markdown` + `remark-gfm` + `react-syntax-highlighter`
- **Storage**: localStorage (no database)

## Architecture

```
Browser (React)
  ├── NextAuth session (GitHub OAuth)
  ├── localStorage (conversations + messages)
  └── POST /api/chat { model, messages }
        │
        ▼
Next.js API Route (server-side)
  ├── Validates session → extracts ghu_ token
  └── POST models.github.ai/inference/chat/completions
        ├── Authorization: Bearer <ghu_ token>
        ├── model: "openai/gpt-4.1"
        └── stream: true → SSE piped back to client
```

## Authentication

### GitHub App Setup

Register a GitHub App with:
- **Permissions**: `Profile: Read`, `Email: Read`, `Models: Read`
- **Callback URL**: `http://localhost:3000/api/auth/callback/github` (dev), production URL (prod)
- **Webhook**: Disabled

### NextAuth Configuration

- Provider: GitHub (using GitHub App client ID + secret)
- Session strategy: JWT (no database needed)
- Store `access_token` (`ghu_`) in the encrypted JWT — never exposed to client
- Store `refresh_token` (`ghr_`) for token rotation (8h expiry, 6-month refresh)
- Expose only `user.id`, `user.name`, `user.login`, `user.avatar_url`, `user.email` to the client session

### Auth Flow

1. Unauthenticated user sees landing page with "Sign in with GitHub" button
2. NextAuth redirects to GitHub OAuth (`/login/oauth/authorize`)
3. User authorizes → callback → NextAuth creates JWT session
4. Authenticated user sees the chat interface
5. API routes extract `ghu_` token from JWT for GitHub Models API calls

## Layout

ChatGPT-style two-panel layout:

```
┌──────────────┬────────────────────────────────────┐
│   Sidebar    │         Main Chat Area             │
│              │                                    │
│ [+ New Chat] │  ┌──────────────────────────────┐  │
│              │  │  Message list (scrollable)    │  │
│ Conversation │  │                                │  │
│ List         │  │  User: right-aligned bubble    │  │
│  - Chat 1    │  │  AI: left-aligned + avatar     │  │
│  - Chat 2    │  │                                │  │
│  - Chat 3    │  │  Streaming indicator (dots)    │  │
│              │  └──────────────────────────────┘  │
│              │                                    │
│ ─────────── │  ┌──────────────────────────────┐  │
│ Theme Toggle │  │ [Model ▾]  [Type message...]  │  │
│ User Avatar  │  │                      [Send ➤] │  │
│ Sign Out     │  └──────────────────────────────┘  │
└──────────────┴────────────────────────────────────┘
```

### Responsive Behavior

- **Desktop (≥768px)**: Sidebar visible, two-panel layout
- **Mobile (<768px)**: Sidebar hidden by default, hamburger menu to toggle. Full-width chat area.

## Components

### Sidebar (`components/sidebar.tsx`)

- **New Chat button**: Creates a new conversation, navigates to it
- **Conversation list**: Sorted by `updatedAt` desc. Shows title (truncated). Active conversation highlighted.
- **Each conversation item**: Click to switch. Hover shows delete button (with confirmation).
- **Bottom section**: Theme toggle (sun/moon icon), user avatar + name, sign-out link

### Chat Area (`components/chat.tsx`)

- **Message list**: Scrollable container, auto-scrolls to bottom on new messages
- **User messages**: Right-aligned, subtle background, plain text
- **AI messages**: Left-aligned, model icon/avatar, full markdown rendering
- **Streaming**: AI messages render incrementally as SSE chunks arrive. Blinking cursor at end while streaming.
- **Empty state**: When no messages, show centered prompt like "What can I help you with?"

### Message Rendering (`components/message.tsx`)

- Markdown via `react-markdown` with `remark-gfm` (tables, strikethrough, task lists)
- Code blocks: `react-syntax-highlighter` with language detection, copy-to-clipboard button, language label
- Inline code: styled monospace span
- Links: open in new tab

### Input Bar (`components/input-bar.tsx`)

- Textarea (auto-grows, max 6 lines, then scrollable)
- Send button (disabled when empty or streaming)
- Submit on Enter (Shift+Enter for newline)
- Model selector dropdown to the left of the textarea

### Model Selector (`components/model-selector.tsx`)

- Dropdown showing available models grouped by provider
- Fetches model list from `GET /api/models` (server-side proxy to `models.github.ai/catalog/models`, cached 1 hour)
- Shows model name + provider
- Selection persists per conversation (stored in conversation metadata)
- Default model: `openai/gpt-4.1` (included/free on paid plans)

### Theme Toggle (`components/theme-toggle.tsx`)

- `next-themes` provider wrapping the app
- Sun/moon icon button
- Persists preference in localStorage via `next-themes`
- Tailwind `dark:` classes throughout

## API Routes

### `POST /api/chat`

```typescript
Request: {
  model: string;           // e.g., "openai/gpt-4.1"
  messages: Array<{
    role: "user" | "assistant" | "system";
    content: string;
  }>;
}

Response: ReadableStream (SSE)
  - Uses Vercel AI SDK's streamText() with @github/models provider
  - Authorization: user's ghu_ token from NextAuth JWT
```

### `GET /api/models`

```typescript
Response: {
  models: Array<{
    id: string;            // e.g., "openai/gpt-4.1"
    name: string;          // e.g., "GPT-4.1"
    publisher: string;     // e.g., "openai"
    summary: string;
  }>;
}

- Proxies GET models.github.ai/catalog/models
- Filters to chat-capable models only
- Cached server-side (revalidate: 3600)
```

## Data Model (localStorage)

### Conversations

```typescript
interface Conversation {
  id: string;              // nanoid
  title: string;           // Auto-generated from first message (first 50 chars)
  model: string;           // Selected model ID
  createdAt: string;       // ISO timestamp
  updatedAt: string;       // ISO timestamp
}
// Key: "copilot-chat:conversations"
// Value: Conversation[]
```

### Messages

```typescript
interface Message {
  id: string;              // nanoid
  role: "user" | "assistant";
  content: string;
  model: string;           // Model that generated this (for assistant messages)
  timestamp: string;       // ISO timestamp
}
// Key: "copilot-chat:messages:{conversationId}"
// Value: Message[]
```

### Title Generation

- After the first assistant response completes, use the first 50 characters of the user's first message as the title
- No separate LLM call for title generation (keeps it simple)

## Error Handling

| Error | User Experience |
|-------|----------------|
| 401 Unauthorized | Redirect to sign-in page |
| 403 Forbidden | "Your GitHub account doesn't have access to GitHub Models. You need a Copilot subscription." |
| 429 Rate Limited | Toast: "Rate limit reached. Please wait and try again." Disable send button temporarily. |
| Network error | Toast: "Connection lost. Retrying..." Auto-retry with exponential backoff (3 attempts). |
| Stream interrupted | Show partial response with "(response interrupted)" suffix. Allow retry via button. |
| Model unavailable | Toast: "This model is currently unavailable. Try another model." |

## Theme Design

### Dark Mode (default)
- Background: slate-900/950
- Sidebar: slate-800
- Message bubbles: User = indigo-600/700, AI = slate-800
- Text: slate-100
- Borders: slate-700
- Accents: indigo-500

### Light Mode
- Background: white/gray-50
- Sidebar: gray-100
- Message bubbles: User = indigo-100, AI = white with border
- Text: gray-900
- Borders: gray-200
- Accents: indigo-600

## File Structure

```
copilot-chat/
├── app/
│   ├── layout.tsx              # Root layout: providers (NextAuth, Theme)
│   ├── page.tsx                # Landing page (unauthenticated) / redirect to chat
│   ├── chat/
│   │   └── page.tsx            # Main chat page (authenticated)
│   └── api/
│       ├── auth/[...nextauth]/
│       │   └── route.ts        # NextAuth handler
│       ├── chat/
│       │   └── route.ts        # Chat completions streaming endpoint
│       └── models/
│           └── route.ts        # Model catalog proxy
├── components/
│   ├── sidebar.tsx
│   ├── chat.tsx
│   ├── message.tsx
│   ├── input-bar.tsx
│   ├── model-selector.tsx
│   ├── theme-toggle.tsx
│   └── landing.tsx             # Sign-in landing page component
├── lib/
│   ├── auth.ts                 # NextAuth config
│   ├── github-models.ts        # GitHub Models client setup
│   └── storage.ts              # localStorage helpers (conversations, messages)
├── hooks/
│   ├── use-conversations.ts    # CRUD for conversations in localStorage
│   ├── use-messages.ts         # CRUD for messages in localStorage
│   └── use-chat-stream.ts     # SSE streaming hook
├── types/
│   └── index.ts                # Shared TypeScript types
├── public/
│   └── ...                     # Static assets
├── tailwind.config.ts
├── next.config.ts
├── package.json
└── .env.local                  # GITHUB_APP_CLIENT_ID, GITHUB_APP_CLIENT_SECRET, NEXTAUTH_SECRET
```

## Dependencies

```json
{
  "dependencies": {
    "next": "^14.2",
    "react": "^18.3",
    "react-dom": "^18.3",
    "next-auth": "^4.24",
    "@github/models": "latest",
    "ai": "^4.0",
    "next-themes": "^0.4",
    "react-markdown": "^9.0",
    "remark-gfm": "^4.0",
    "react-syntax-highlighter": "^15.6",
    "nanoid": "^5.0"
  },
  "devDependencies": {
    "typescript": "^5.5",
    "tailwindcss": "^3.4",
    "postcss": "^8.4",
    "autoprefixer": "^10.4",
    "@types/react": "^18.3",
    "@types/react-syntax-highlighter": "^15.5"
  }
}
```

## Future Expansion (Not in v1)

- Copilot Extension (agent in GitHub Copilot Chat)
- Database-backed history (cross-device sync)
- File upload / image input (multimodal models)
- System prompt customization per conversation
- Conversation export (JSON/Markdown)
- Keyboard shortcuts
