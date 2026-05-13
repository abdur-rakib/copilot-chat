# Building a Chat System with GitHub Copilot: GitHub Sign-In & Model Switching

## Executive Summary

GitHub provides two distinct but complementary paths for building an AI-powered chat system with GitHub authentication and model selection: **(1) Copilot Extensions** — custom agents that plug into GitHub Copilot Chat via `@mentions`, and **(2) GitHub Models API** — a standalone REST API at `https://models.github.ai` that supports 40+ LLMs and is fully OpenAI-compatible. Both paths support GitHub OAuth sign-in and programmatic model switching. The GitHub Models API is the better fit for a standalone custom chat web application, while Copilot Extensions are ideal if you want your agent to live inside the existing Copilot Chat UI. This report covers complete documentation, authentication flows, model selection mechanics, architecture patterns, and production code examples for both approaches.

---

## Table of Contents

1. [Two Approaches: Copilot Extensions vs. GitHub Models API](#1-two-approaches)
2. [GitHub OAuth Sign-In ("Sign in with GitHub")](#2-github-oauth-sign-in)
3. [Approach A: Copilot Extensions — Custom Chat Agent](#3-copilot-extensions)
4. [Approach B: GitHub Models API — Standalone Chat App](#4-github-models-api)
5. [Model Selection & Switching](#5-model-selection--switching)
6. [Architecture Diagrams](#6-architecture-diagrams)
7. [Rate Limits & Billing](#7-rate-limits--billing)
8. [GitHub Spark (Alternative: No-Code Chat App)](#8-github-spark)
9. [Key Repositories Summary](#9-key-repositories-summary)
10. [Confidence Assessment](#10-confidence-assessment)

---

## 1. Two Approaches

| Aspect | Copilot Extensions | GitHub Models API |
|--------|-------------------|-------------------|
| **What it is** | A GitHub App that plugs into Copilot Chat as a custom `@agent` | A REST API for direct LLM inference |
| **Chat UI** | Uses GitHub's built-in Copilot Chat (github.com, VS Code, JetBrains, etc.) | You build your own chat UI |
| **Auth** | GitHub Copilot platform injects user token automatically via `X-GitHub-Token` | You implement GitHub OAuth yourself |
| **Model selection** | Pass `model` param to `api.githubcopilot.com/chat/completions` | Pass `model` param to `models.github.ai/inference/chat/completions` |
| **LLM endpoint** | `https://api.githubcopilot.com/chat/completions`[^1] | `https://models.github.ai/inference/chat/completions`[^2] |
| **Best for** | Extending Copilot Chat with custom tools/knowledge | Building a fully custom chat application |
| **Effort** | Medium — build an HTTP server, register a GitHub App | Medium — build a full-stack web app with OAuth |

---

## 2. GitHub OAuth Sign-In

### Recommended: Use a GitHub App (not OAuth App)

GitHub Apps provide fine-grained permissions, short-lived tokens (8h), and refresh tokens (6 months), while OAuth Apps use long-lived tokens with coarse scopes[^3].

### Complete OAuth Web Application Flow

**Step 1 — Redirect user to GitHub:**
```
GET https://github.com/login/oauth/authorize
  ?client_id=YOUR_CLIENT_ID
  &redirect_uri=https://yourchat.app/auth/callback
  &scope=read:user user:email
  &state=RANDOM_CSRF_TOKEN
  &code_challenge=BASE64URL_SHA256_OF_VERIFIER
  &code_challenge_method=S256
```
PKCE (`code_challenge`) is strongly recommended for all new apps[^4].

**Step 2 — GitHub redirects back with a code:**
```
https://yourchat.app/auth/callback?code=TEMP_CODE&state=YOUR_STATE
```
Always verify the `state` parameter matches to prevent CSRF attacks.

**Step 3 — Exchange code for access token (server-side):**
```bash
POST https://github.com/login/oauth/access_token
Content-Type: application/x-www-form-urlencoded

client_id=YOUR_ID&client_secret=YOUR_SECRET&code=TEMP_CODE&code_verifier=PKCE_VERIFIER
```

Response:
```json
{
  "access_token": "ghu_16C7e42F292c6912E7710c838347Ae178B4a",
  "token_type": "bearer",
  "scope": "read:user,user:email",
  "refresh_token": "ghr_xxxxxxxxxxxx",
  "refresh_token_expires_in": 15897600
}
```
OAuth App tokens start with `gho_`; GitHub App user tokens start with `ghu_`[^4].

**Step 4 — Fetch user identity:**
```bash
curl -H "Authorization: Bearer ghu_ACCESS_TOKEN" \
     https://api.github.com/user
```
Returns: `id` (numeric, immutable — use as DB primary key), `login` (display name), `avatar_url`, `name`, `email`[^5].

> ⚠️ **Critical**: Use `user.id` (numeric, immutable) as your database primary key — NOT `login`, which can change[^5].

**Step 5 — Fetch email if private:**
```bash
curl -H "Authorization: Bearer ghu_ACCESS_TOKEN" \
     https://api.github.com/user/emails
```
Requires `user:email` scope. Look for `primary: true, verified: true`[^6].

### Required OAuth Scopes

| Scope | Purpose | Needed? |
|-------|---------|---------|
| `read:user` | Read user profile (login, name, avatar) | ✅ Yes |
| `user:email` | Read private email addresses | ✅ Yes |
| `models:read` | Access GitHub Models API | ✅ Yes (for Approach B) |

For GitHub Apps, set permissions in the app settings UI: **Profile: Read** and **Models: Read**[^3].

### Security Best Practices

- Always use the `state` parameter (CSRF protection)[^4]
- Always use PKCE (`code_challenge` + `S256`)[^4]
- Store `client_secret` server-side only — never in browser code
- Re-validate user identity on every sign-in (call `GET /user` each time)
- Use `127.0.0.1` (not `localhost`) for local development redirect URIs[^4]

---

## 3. Copilot Extensions — Custom Chat Agent

### Overview

Copilot Extensions are GitHub Apps that integrate directly into Copilot Chat. Users invoke them with `@your-extension-name` in any Copilot Chat surface (github.com, VS Code, JetBrains, etc.)[^7].

> ⚠️ **Documentation status**: As of mid-2025, GitHub has reorganized the Copilot Extensions docs. The old `building-copilot-extensions` paths now redirect to MCP content. The authoritative reference is the [`copilot-extensions` GitHub organization](https://github.com/copilot-extensions)[^7].

### Two Extension Types

| Feature | Agents | Skillsets |
|---------|--------|-----------|
| Max endpoints | Unlimited | 5 |
| AI logic | You control the LLM calls | GitHub Copilot handles AI |
| Model selection | Any model you choose | Copilot's default |
| Complexity | Higher | Lower |
| Best for | Custom chat with model switching | Simple API wrappers |

For a chat system with model switching, **Agent type is required**[^8].

### How It Works (Request Flow)

```
USER types "@your-agent explain this code"
         │
         ▼
GITHUB COPILOT PLATFORM
  • Authenticates user (GitHub OAuth, automatic)
  • Issues X-GitHub-Token (per-request user token)
  • Signs request body with ECDSA private key
  • POST to your agent URL with:
      Headers: X-GitHub-Token, Github-Public-Key-Signature
      Body: { "messages": [...], "copilot_thread_id": "..." }
         │
         ▼
YOUR AGENT SERVER
  1. Verify ECDSA signature
  2. Extract X-GitHub-Token
  3. Call GET /user for identity (optional)
  4. Augment messages (system prompts, RAG context)
  5. POST https://api.githubcopilot.com/chat/completions
     { "model": "gpt-4o", "messages": [...], "stream": true }
         │
         ▼
  6. Pipe SSE stream back → User sees response in Copilot Chat
```

### Complete Minimal Agent (Node.js)

The simplest possible agent — the "Hello World" of Copilot Extensions[^9]:

```js
// copilot-extensions/blackbeard-extension:index.js (47 lines)
import { Octokit } from "@octokit/core";
import express from "express";
import { Readable } from "node:stream";

const app = express();

app.post("/", express.json(), async (req, res) => {
  // 1. Extract the user's Copilot token (injected by GitHub)
  const tokenForUser = req.get("X-GitHub-Token");

  // 2. Identify the user via GitHub API
  const octokit = new Octokit({ auth: tokenForUser });
  const user = await octokit.request("GET /user");

  // 3. Customize the conversation
  const messages = req.body.messages;
  messages.unshift({
    role: "system",
    content: `You are a helpful assistant. The user is @${user.data.login}`,
  });

  // 4. Call Copilot's LLM API with model selection
  const copilotLLMResponse = await fetch(
    "https://api.githubcopilot.com/chat/completions",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${tokenForUser}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o",    // ← MODEL SELECTION
        messages,
        stream: true,
      }),
    }
  );

  // 5. Pipe SSE stream directly back to Copilot Chat
  Readable.from(copilotLLMResponse.body).pipe(res);
});

app.listen(Number(process.env.PORT || "3000"));
```

**Dependencies**: `@octokit/core`, `express`[^9].

### Request Signature Verification

Every incoming request must be verified against GitHub's ECDSA public key[^10]:

```js
import { verifyAndParseRequest } from "@copilot-extensions/preview-sdk";

const { isValidRequest, payload } = await verifyAndParseRequest(
  body,
  request.headers["x-github-public-key-signature"],
  request.headers["x-github-public-key-identifier"],
  { token: tokenForUser }
);
if (!isValidRequest) throw new Error("Request could not be verified");
```

The SDK fetches keys from `https://api.github.com/meta/public_keys/copilot_api` automatically[^11].

### Incoming Payload Shape

```typescript
interface CopilotRequestPayload {
  copilot_thread_id: string;
  messages: CopilotMessage[];
  stop: any;
  top_p: number;
  temperature: number;
  max_tokens: number;
  presence_penalty: number;
  frequency_penalty: number;
  copilot_skills: any[];
  agent: string;
}

interface CopilotMessage {
  role: "system" | "user" | "assistant";
  content: string;
  copilot_references?: MessageCopilotReference[];
  copilot_confirmations?: MessageCopilotConfirmation[];
  tool_calls?: { function: { arguments: string; name: string }; id: string; type: "function" }[];
}
```
[^12]

### SSE Response Protocol

Your agent responds with Server-Sent Events. The SDK provides helpers[^11]:

| Event | Helper | When |
|-------|--------|------|
| Acknowledge | `createAckEvent()` | Send first — signals generation started |
| Text chunk | `createTextEvent(message)` | Markdown text chunks |
| References | `createReferencesEvent(refs)` | Attach source links |
| Confirmation | `createConfirmationEvent({id, title, message})` | Ask user to confirm an action |
| Error | `createErrorsEvent(errors)` | Report errors |
| Done | `createDoneEvent()` | End stream (always last) |

Wire format (OpenAI-compatible SSE):
```
data: {"id":"chatcmpl-xxx","choices":[{"delta":{"content":"Hello"},"index":0}]}\n\n
data: {"id":"chatcmpl-xxx","choices":[{"delta":{"content":", world"},"index":0}]}\n\n
data: [DONE]\n\n
```

### Setting Up the GitHub App

1. **Create GitHub App**: Settings → Developer Settings → GitHub Apps → New[^13]
   - Name: ≤34 chars (becomes the `@mention` slug)
   - Webhook: Deselect "Active"
2. **Set permissions**: Account Permissions → GitHub Copilot Chat → Read-only[^8]
3. **Configure Copilot tab** (`https://github.com/settings/apps/<app>/agent`)[^8]:
   - Accept the Marketplace Developer Agreement
   - App Type: **Agent**
   - URL: your server's public URL (use ngrok for local dev)
4. **Install**: Go to `https://github.com/apps/<app>` → Install
5. **Test**: Type `@your-app-name` in any Copilot Chat

### Local Development

```bash
# Expose local server via ngrok
ngrok http http://localhost:3000

# Or use the official debug CLI
gh extension install copilot-extensions/gh-debug-cli
gh debug-cli chat
```
[^14]

---

## 4. GitHub Models API — Standalone Chat App

### Overview

The GitHub Models API provides direct LLM inference via a REST API at `https://models.github.ai`. It's fully OpenAI-compatible and supports 40+ models from OpenAI, Anthropic (Claude not yet listed in Models — available via Copilot API), Meta, Mistral, DeepSeek, xAI, and more[^2].

### API Endpoints

```
# Chat completions
POST https://models.github.ai/inference/chat/completions

# Org-attributed (usage tracked to org)
POST https://models.github.ai/orgs/{ORG}/inference/chat/completions

# Embeddings
POST https://models.github.ai/inference/embeddings

# Model catalog (no auth required!)
GET  https://models.github.ai/catalog/models
```
[^2]

### Authentication

A GitHub PAT (fine-grained) with `models:read` scope, OR a GitHub App user access token (`ghu_`) where the app has `Models: Read` permission[^2].

```
Authorization: Bearer <GITHUB_TOKEN>
Content-Type: application/json
X-GitHub-Api-Version: 2026-03-10
```

### Chat Completion Request

```json
{
  "model": "openai/gpt-4.1",
  "messages": [
    { "role": "system", "content": "You are a helpful assistant." },
    { "role": "user", "content": "What is the capital of France?" }
  ],
  "stream": true,
  "temperature": 0.7,
  "max_tokens": 1024,
  "tools": [{ "type": "function", "function": { "name": "...", "parameters": "..." } }],
  "tool_choice": "auto",
  "response_format": { "type": "json_object" }
}
```
[^2]

Model names use `publisher/model_name` format (e.g., `"openai/gpt-4.1"`, `"meta/llama-4-scout-17b-16e-instruct"`, `"xai/grok-3"`)[^15].

### Streaming Response

```
data: {"choices":[{"delta":{"content":"Paris"},"index":0}]}\n\n
data: {"choices":[{"delta":{"content":" is the capital"},"index":0}]}\n\n
data: [DONE]\n\n
```

### Official Vercel AI SDK Provider

The `@github/models` npm package wraps the API for use with Vercel AI SDK[^16]:

```ts
import { githubModels } from '@github/models';
import { generateText, streamText } from 'ai';

// Non-streaming
const result = await generateText({
  model: githubModels('openai/gpt-4.1'),
  prompt: 'Explain async/await in JavaScript.',
});

// Streaming
const stream = await streamText({
  model: githubModels('openai/gpt-4o'),
  messages: conversationHistory,
});
```

With org attribution:
```ts
import { createGitHubModels } from '@github/models';
const githubModels = createGitHubModels({ org: 'my-organization' });
```
[^16]

### OpenAI SDK Direct Usage

The standard `openai` npm package works by changing the `baseURL`[^17]:

```js
import OpenAI from 'openai';

const client = new OpenAI({
  baseURL: "https://models.github.ai/inference",
  apiKey: process.env.GITHUB_TOKEN,
});

const stream = await client.chat.completions.create({
  model: "openai/gpt-4.1",
  messages: [{ role: "user", content: "Hello!" }],
  stream: true,
});

for await (const chunk of stream) {
  process.stdout.write(chunk.choices[0]?.delta?.content || '');
}
```

### Recommended Architecture for Standalone Chat App

**Stack**: Next.js 14+ (App Router) + React + `@github/models` or `openai` SDK + NextAuth.js with GitHub provider

**OAuth → Models API Flow**:
```
1. User clicks "Sign in with GitHub"
2. GitHub App OAuth flow → returns ghu_ token
3. Server stores ghu_ token (encrypted in session/DB)
4. User selects model from dropdown (populated from catalog API)
5. User sends message → Next.js API route:
   POST /api/chat { model: "openai/gpt-4.1", message: "..." }
6. Server uses user's ghu_ token → POST models.github.ai/inference/chat/completions
7. Stream response back to client via SSE
```

**Token management**:

| Approach | Security | Multi-User Rate Limits |
|----------|----------|----------------------|
| **Server-side proxy with user OAuth token** (recommended) | ✅ Token never in browser | ✅ Per-user (fair distribution) |
| **Single server-side PAT** | ⚠️ Centralized | ❌ Shared pool for all users |
| **Client-side token** | ❌ Never do this | — |

GitHub App `ghu_` tokens expire after 8 hours; refresh with `ghr_` token (6-month validity)[^3].

---

## 5. Model Selection & Switching

### Available Models in GitHub Copilot Chat (IDE/Web)

Users can switch models via a dropdown in every Copilot Chat surface[^18]:

**OpenAI**: GPT-4.1, GPT-5 mini, GPT-5.2, GPT-5.3-Codex, GPT-5.4, GPT-5.4 mini, GPT-5.5
**Anthropic**: Claude Haiku 4.5, Claude Sonnet 4.5/4.6, Claude Opus 4.5/4.6/4.7
**Google**: Gemini 2.5 Pro, Gemini 3 Flash, Gemini 3.1 Pro
**xAI**: Grok Code Fast 1
**Microsoft**: Raptor mini, Goldeneye
[^19]

### Available Models in GitHub Models API

40+ models including[^15]:
- **OpenAI**: `openai/gpt-4.1`, `openai/gpt-4o`, `openai/gpt-5`, `openai/o3`, `openai/o4-mini`
- **Meta**: `meta/llama-4-maverick-17b-128e-instruct-fp8`, `meta/llama-3.3-70b-instruct`
- **Mistral**: `mistral-ai/mistral-large-2411`, `mistral-ai/codestral-2501`
- **DeepSeek**: `deepseek/deepseek-r1`, `deepseek/deepseek-v3-0324`
- **xAI**: `xai/grok-3`, `xai/grok-3-mini`
- **Microsoft**: `microsoft/phi-4`, `microsoft/phi-4-mini-instruct`

### Programmatic Model Selection

**Copilot API** — set `"model"` in the request body[^1]:
```json
POST https://api.githubcopilot.com/chat/completions
{ "model": "gpt-4o", "messages": [...], "stream": true }
```

**GitHub Models API** — use `publisher/model_name` format[^2]:
```json
POST https://models.github.ai/inference/chat/completions
{ "model": "openai/gpt-4.1", "messages": [...], "stream": true }
```

### Dynamic Model Catalog for UI Dropdown

Fetch available models (no auth required)[^2]:
```bash
GET https://models.github.ai/catalog/models
```

Returns per model: `id`, `name`, `publisher`, `summary`, `rate_limit_tier`, `capabilities`, `limits.max_input_tokens`, `limits.max_output_tokens`.

### How the `github-models-extension` Implements Model Switching

The official example uses a two-phase approach[^20]:

1. **Routing phase**: GPT-4o with function-calling decides which model the user wants
2. **Execution phase**: The selected model is called with the user's message

```ts
// Phase 1: Tool-calling to determine model choice
const toolCaller = await capiClient.chat.completions.create({
  model: "gpt-4o",
  messages: [...],
  tools: [listModels, describeModel, executeModel, recommendModel],
});

// Phase 2: Execute with the chosen model
const stream = await modelsAPI.inference.chat.completions.create({
  model: functionCallRes.model,   // e.g., "Mistral-large"
  messages: functionCallRes.messages,
  stream: true,
});
```

### Auto Model Selection

Copilot Chat supports an **"Auto"** mode that dynamically picks the best model based on system health, policies, and multiplier costs. Auto gives a 10% discount on premium requests[^21].

### Model Availability by Plan Tier

| Plan | Chat Models | Premium Requests/Month |
|------|-------------|----------------------|
| **Copilot Free** | Limited subset | 50 (all chat uses count) |
| **Copilot Pro** | Premium models | Monthly allowance |
| **Copilot Pro+** | **All models** | Larger allowance |
| **Copilot Business** | Admin-controlled subset | Org-managed |
| **Copilot Enterprise** | Admin-controlled + governance | Enterprise-managed |
[^22]

**Included models** (0× premium multiplier on paid plans): GPT-5 mini, GPT-4.1, GPT-4o[^22].

### BYOK (Bring Your Own Key)

In VS Code, users or org admins can add API keys from Anthropic, AWS Bedrock, Google AI Studio, OpenAI, xAI, etc. to make custom/fine-tuned models available in the model picker[^23].

---

## 6. Architecture Diagrams

### Approach A: Copilot Extension Architecture

```mermaid
graph TD
    U[User in Copilot Chat] -->|"@your-agent hello"| GH[GitHub Copilot Platform]
    GH -->|"POST / + X-GitHub-Token"| AG[Your Agent Server]
    AG -->|"GET /user"| API[GitHub API]
    API -->|"user.login, user.id"| AG
    AG -->|"POST /chat/completions<br/>model: gpt-4o"| CAPI[api.githubcopilot.com]
    CAPI -->|"SSE stream"| AG
    AG -->|"Pipe SSE stream"| GH
    GH -->|"Rendered response"| U

    style GH fill:#2da44e,color:#fff
    style CAPI fill:#0969da,color:#fff
    style AG fill:#8250df,color:#fff
```

### Approach B: Standalone Chat App Architecture

```mermaid
graph TD
    U[User in Browser] -->|"Sign in with GitHub"| APP[Your Next.js App]
    APP -->|"OAuth redirect"| GHO[GitHub OAuth]
    GHO -->|"ghu_ token"| APP
    APP -->|"Store token server-side"| DB[(Database)]

    U -->|"Send message + select model"| APP
    APP -->|"POST /inference/chat/completions<br/>model: openai/gpt-4.1<br/>Bearer: ghu_ token"| MAPI[models.github.ai]
    MAPI -->|"SSE stream"| APP
    APP -->|"Stream to client"| U

    APP -->|"GET /catalog/models"| MAPI

    style GHO fill:#2da44e,color:#fff
    style MAPI fill:#0969da,color:#fff
    style APP fill:#8250df,color:#fff
```

### OAuth Sign-In Flow

```mermaid
sequenceDiagram
    participant U as User
    participant App as Your App
    participant GH as GitHub

    U->>App: Click "Sign in with GitHub"
    App->>GH: GET /login/oauth/authorize?client_id=...&state=...&code_challenge=...
    GH->>U: Show authorization page
    U->>GH: Approve
    GH->>App: Redirect to callback?code=...&state=...
    App->>App: Verify state (CSRF check)
    App->>GH: POST /login/oauth/access_token (code + code_verifier)
    GH->>App: { access_token: "ghu_...", refresh_token: "ghr_..." }
    App->>GH: GET /user (Bearer: ghu_...)
    GH->>App: { id: 1, login: "octocat", avatar_url: "..." }
    App->>U: Signed in as @octocat
```

---

## 7. Rate Limits & Billing

### GitHub Models API Rate Limits (per authenticated user)[^24]

| Model Tier | Plan | Requests/min | Requests/day | Max Input Tokens |
|------------|------|-------------|-------------|-----------------|
| **Low** (GPT-4o-mini, Llama) | Free/Pro | 15 | 150 | 8,000 |
| **Low** | Enterprise | 20 | 450 | 8,000 |
| **High** (GPT-4.1, GPT-4o) | Free/Pro | 10 | 50 | 8,000 |
| **High** | Enterprise | 15 | 150 | 16,000 |
| **Reasoning** (GPT-5, o1, o3) | All | 1–2 | 8–12 | 4,000 |

> **Critical**: Free tier is for prototyping only. 50 RPD on "High" models is too low for production.

### Production Path

- **Paid GitHub Models**: Opt into paid usage — token-based billing (e.g., GPT-4o: ~$0.00001/token unit)[^24]
- **BYOK**: Bring your own Azure/OpenAI API keys to bypass GitHub billing entirely[^23]
- **Per-user OAuth tokens**: Each user authenticated with their own `ghu_` token gets their own rate limit pool — favorable for multi-user apps[^24]

### Copilot Premium Requests

| Model | Multiplier | Meaning |
|-------|-----------|---------|
| GPT-5 mini, GPT-4.1 | 0× | Included (free on paid plans) |
| Most premium models | 1× | 1 premium request per use |
| GPT-5.5 | 7.5× | Promotional (subject to change) |
[^22]

---

## 8. GitHub Spark (Alternative: No-Code Chat App)

GitHub Spark is a no-code platform for building "micro apps" using natural language. It generates TypeScript + React apps with built-in GitHub auth, persistent KV storage, and GitHub Models integration[^25].

**Pros for a chat app**:
- Zero-code AI chatbot (user ↔ AI) is a natural fit
- Built-in GitHub authentication (no OAuth setup needed)
- PWA installable on mobile/desktop
- Codespace escape hatch for advanced customization

**Cons**:
- No real-time WebSocket support (polling only)
- Flat shared KV store (no per-user data isolation without key namespacing)
- No file/image attachments
- Requires Copilot Pro+ or Enterprise[^26]
- Usage limits — high-traffic apps may get unpublished

**Verdict**: Excellent for quick AI chatbot prototypes, but limited for production multi-user chat systems.

---

## 9. Key Repositories Summary

| Repository | Language | Stars | Purpose |
|------------|----------|-------|---------|
| [copilot-extensions/blackbeard-extension](https://github.com/copilot-extensions/blackbeard-extension) | Node.js | ⭐204 | Simplest Copilot Extension agent |
| [copilot-extensions/github-models-extension](https://github.com/copilot-extensions/github-models-extension) | TypeScript | ⭐130 | Model selection via function calling |
| [copilot-extensions/rag-extension](https://github.com/copilot-extensions/rag-extension) | Go | ⭐97 | Full OAuth + RAG pipeline |
| [copilot-extensions/preview-sdk.js](https://github.com/copilot-extensions/preview-sdk.js) | JS/TS | ⭐87 | Official SDK for building extensions |
| [copilot-extensions/skillset-example](https://github.com/copilot-extensions/skillset-example) | Go | ⭐62 | Skillset extension example |
| [copilot-extensions/function-calling-extension](https://github.com/copilot-extensions/function-calling-extension) | Go | ⭐63 | Function calling + confirmations |
| [copilot-extensions/gh-debug-cli](https://github.com/copilot-extensions/gh-debug-cli) | Go | ⭐34 | Local debugging CLI tool |
| [github/models-ai-sdk](https://github.com/github/models-ai-sdk) | TypeScript | ⭐24 | Official Vercel AI SDK provider for GitHub Models |
| [glaucia86/microblog-ai-nextjs](https://github.com/glaucia86/microblog-ai-nextjs) | TypeScript | ⭐112 | Next.js + GitHub Models workshop app |
| [nisalgunawardhana/Github-models-starter-pro](https://github.com/nisalgunawardhana/Github-models-starter-pro) | JavaScript | ⭐26 | Node.js GitHub Models starter kit |

### Key Documentation Pages

| Page | URL |
|------|-----|
| Copilot Docs Home | https://docs.github.com/en/copilot |
| GitHub Models API (Inference) | https://docs.github.com/en/rest/models/inference |
| GitHub Models Prototyping Guide | https://docs.github.com/en/github-models/use-github-models/prototyping-with-ai-models |
| Changing AI Model for Copilot Chat | https://docs.github.com/en/copilot/using-github-copilot/ai-models/changing-the-ai-model-for-copilot-chat |
| Supported AI Models | https://docs.github.com/en/copilot/reference/ai-models/supported-models |
| Model Comparison | https://docs.github.com/en/copilot/reference/ai-models/model-comparison |
| OAuth Apps Authorization | https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps |
| GitHub App User Tokens | https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app |
| MCP for Copilot | https://docs.github.com/en/copilot/how-tos/provide-context/use-mcp/extend-copilot-chat-with-mcp |
| Custom Agents | https://docs.github.com/en/copilot/concepts/agents/cloud-agent/about-custom-agents |
| Copilot Customization Cheat Sheet | https://docs.github.com/en/copilot/reference/customization-cheat-sheet |
| GitHub Spark Tutorial | https://docs.github.com/en/copilot/tutorials/spark/build-apps-with-spark |

---

## 10. Confidence Assessment

### High Confidence ✅
- **GitHub OAuth flow** — well-documented, stable, multiple code examples confirmed
- **GitHub Models API** endpoints, auth, and request format — confirmed via official docs and SDK source
- **Copilot Extensions agent protocol** — confirmed via 3 official example repos with full source code
- **Model selection** via `model` parameter in both APIs — confirmed in working code
- **SSE streaming format** — OpenAI-compatible, confirmed across all example repos

### Medium Confidence ⚠️
- **GitHub App `ghu_` token working with Models API** — documented as supported, but no public end-to-end example repo implements this pattern (all examples use PATs)
- **Copilot Extensions documentation status** — the old docs paths are 404; the feature is in "public preview" but actively used. GitHub may be consolidating toward MCP
- **Exact premium request multipliers** — dynamically rendered in docs (not capturable as static text)
- **GitHub App "Models: Read" permission UI label** — documented but not independently verified in GitHub UI

### Inferred / Uncertain ❓
- **Whether Copilot Extensions will be deprecated** in favor of MCP — no official statement, but documentation reorganization is suggestive
- **`api.githubcopilot.com/models` endpoint** — mentioned in SDK type definitions but no public documentation
- **Rate limits on `api.githubcopilot.com`** for extension agents — not publicly documented (separate from GitHub Models limits)

---

## Footnotes

[^1]: [copilot-extensions/blackbeard-extension:index.js:30-43](https://github.com/copilot-extensions/blackbeard-extension/blob/db71670/index.js#L30-L43) — Copilot API endpoint and usage
[^2]: https://docs.github.com/en/rest/models/inference — GitHub Models API documentation
[^3]: https://docs.github.com/en/apps/creating-github-apps/about-creating-github-apps — GitHub App vs OAuth App comparison
[^4]: https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps — Complete OAuth web application flow
[^5]: https://docs.github.com/en/rest/users/users — GET /user endpoint and response schema
[^6]: https://docs.github.com/en/rest/users/emails — GET /user/emails for private email access
[^7]: https://github.com/copilot-extensions — Official Copilot Extensions organization with all example repos
[^8]: [copilot-extensions/skillset-example:README.md](https://github.com/copilot-extensions/skillset-example) — Extension types and GitHub App Copilot tab configuration
[^9]: [copilot-extensions/blackbeard-extension:index.js](https://github.com/copilot-extensions/blackbeard-extension/blob/db71670/index.js) — Complete minimal agent source
[^10]: [copilot-extensions/rag-extension:main.go:54-100](https://github.com/copilot-extensions/rag-extension/blob/84218f1/main.go#L54-L100) — ECDSA signature verification (Go)
[^11]: [copilot-extensions/preview-sdk.js:README.md](https://github.com/copilot-extensions/preview-sdk.js) — Official SDK documentation
[^12]: [copilot-extensions/preview-sdk.js:index.d.ts:90-145](https://github.com/copilot-extensions/preview-sdk.js/blob/390aca3/index.d.ts#L90-L145) — TypeScript type definitions
[^13]: https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app — GitHub App registration
[^14]: [copilot-extensions/gh-debug-cli:README.md](https://github.com/copilot-extensions/gh-debug-cli) — Local debugging tool
[^15]: [github/models-ai-sdk:src/model-id.ts](https://github.com/github/models-ai-sdk) — Complete model ID list (auto-generated from API)
[^16]: [github/models-ai-sdk:README.md](https://github.com/github/models-ai-sdk) — Official Vercel AI SDK provider
[^17]: [nisalgunawardhana/Github-models-starter-pro:sample-stream.js](https://github.com/nisalgunawardhana/Github-models-starter-pro) — OpenAI SDK direct usage example
[^18]: https://docs.github.com/en/copilot/using-github-copilot/ai-models/changing-the-ai-model-for-copilot-chat — Model switching in Copilot Chat
[^19]: https://docs.github.com/en/copilot/reference/ai-models/model-comparison — Full model comparison table
[^20]: [copilot-extensions/github-models-extension:src/index.ts:68-148](https://github.com/copilot-extensions/github-models-extension/blob/1c6eff1/src/index.ts#L68-L148) — Two-phase model selection
[^21]: https://docs.github.com/en/copilot/concepts/auto-model-selection — Auto model selection details
[^22]: https://docs.github.com/en/copilot/about-github-copilot/subscription-plans-for-github-copilot — Plan comparison and premium requests
[^23]: https://docs.github.com/en/copilot/how-tos/administer-copilot/manage-for-organization/use-your-own-api-keys — BYOK configuration
[^24]: https://docs.github.com/en/github-models/use-github-models/prototyping-with-ai-models — Rate limits and billing
[^25]: https://docs.github.com/en/copilot/tutorials/spark/build-apps-with-spark — GitHub Spark tutorial
[^26]: https://docs.github.com/en/copilot/concepts/copilot-billing/about-billing-for-github-spark — Spark billing (Copilot Pro+ required)
