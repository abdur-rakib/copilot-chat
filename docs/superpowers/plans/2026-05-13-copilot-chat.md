# Copilot Chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a ChatGPT-style web app powered by GitHub Models API with GitHub OAuth, model switching, dark/light theme, Docker, and full test coverage.

**Architecture:** Next.js 14 App Router with NextAuth.js for GitHub OAuth. Server-side API routes proxy to `models.github.ai` using user's `ghu_` token. localStorage for chat history. Tailwind CSS for styling with `next-themes` for dark/light mode.

**Tech Stack:** Next.js 14, React 18, TypeScript, NextAuth.js, `@github/models` + Vercel AI SDK, Tailwind CSS, Vitest (unit), Playwright (e2e), Docker

---

## Task 1: Project Scaffolding

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `tailwind.config.ts`, `postcss.config.js`, `.env.local.example`, `.gitignore`, `app/layout.tsx`, `app/page.tsx`

- [ ] **Step 1: Initialize Next.js project**

```bash
cd /Users/bs01080/Desktop/aihero/copilot-chat
npx create-next-app@14 . --typescript --tailwind --eslint --app --src=no --import-alias="@/*" --use-npm
```

Accept overwriting existing files if prompted. This scaffolds the Next.js app with TypeScript, Tailwind, ESLint, and App Router.

- [ ] **Step 2: Install core dependencies**

```bash
npm install next-auth@4 @github/models ai next-themes react-markdown remark-gfm react-syntax-highlighter nanoid
npm install -D @types/react-syntax-highlighter vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/jest-dom playwright @playwright/test
```

- [ ] **Step 3: Create `.env.local.example`**

Create `.env.local.example`:
```
# GitHub App credentials (create at https://github.com/settings/apps)
GITHUB_APP_CLIENT_ID=your_client_id
GITHUB_APP_CLIENT_SECRET=your_client_secret

# NextAuth
NEXTAUTH_SECRET=generate_with_openssl_rand_base64_32
NEXTAUTH_URL=http://localhost:3000
```

- [ ] **Step 4: Update `.gitignore`**

Append to `.gitignore`:
```
.env.local
playwright-report/
test-results/
```

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore: scaffold Next.js project with dependencies"
```

---

## Task 2: TypeScript Types

**Files:**
- Create: `types/index.ts`

- [ ] **Step 1: Create shared types**

Create `types/index.ts`:
```typescript
export interface Conversation {
  id: string;
  title: string;
  model: string;
  createdAt: string;
  updatedAt: string;
}

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  model: string;
  timestamp: string;
}

export interface ModelInfo {
  id: string;
  name: string;
  publisher: string;
  summary: string;
}

export interface ChatRequest {
  model: string;
  messages: Array<{
    role: "user" | "assistant" | "system";
    content: string;
  }>;
}
```

- [ ] **Step 2: Commit**

```bash
git add types/
git commit -m "feat: add shared TypeScript types"
```

---

## Task 3: NextAuth Configuration

**Files:**
- Create: `lib/auth.ts`, `app/api/auth/[...nextauth]/route.ts`

- [ ] **Step 1: Create auth config**

Create `lib/auth.ts`:
```typescript
import type { AuthOptions } from "next-auth";
import GitHubProvider from "next-auth/providers/github";

export const authOptions: AuthOptions = {
  providers: [
    GitHubProvider({
      clientId: process.env.GITHUB_APP_CLIENT_ID!,
      clientSecret: process.env.GITHUB_APP_CLIENT_SECRET!,
      authorization: {
        params: {
          scope: "read:user user:email",
        },
      },
    }),
  ],
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async jwt({ token, account, profile }) {
      if (account) {
        token.accessToken = account.access_token;
        token.refreshToken = account.refresh_token;
      }
      if (profile) {
        token.login = (profile as Record<string, unknown>).login as string;
        token.avatarUrl = (profile as Record<string, unknown>).avatar_url as string;
      }
      return token;
    },
    async session({ session, token }) {
      session.user = {
        ...session.user,
        id: token.sub!,
        login: token.login as string,
        avatarUrl: token.avatarUrl as string,
      };
      (session as Record<string, unknown>).accessToken = token.accessToken;
      return session;
    },
  },
  pages: {
    signIn: "/",
  },
};
```

- [ ] **Step 2: Create NextAuth route handler**

Create `app/api/auth/[...nextauth]/route.ts`:
```typescript
import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth";

const handler = NextAuth(authOptions);
export { handler as GET, handler as POST };
```

- [ ] **Step 3: Create NextAuth type augmentation**

Create `types/next-auth.d.ts`:
```typescript
import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      login: string;
      avatarUrl: string;
    } & DefaultSession["user"];
    accessToken?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    accessToken?: string;
    refreshToken?: string;
    login?: string;
    avatarUrl?: string;
  }
}
```

- [ ] **Step 4: Commit**

```bash
git add lib/auth.ts app/api/auth/ types/next-auth.d.ts
git commit -m "feat: add NextAuth GitHub OAuth configuration"
```

---

## Task 4: API Routes

**Files:**
- Create: `app/api/chat/route.ts`, `app/api/models/route.ts`, `lib/github-models.ts`

- [ ] **Step 1: Create GitHub Models client helper**

Create `lib/github-models.ts`:
```typescript
import { createGitHubModels } from "@github/models";

export function createModelsClient(accessToken: string) {
  return createGitHubModels({
    apiKey: accessToken,
  });
}
```

- [ ] **Step 2: Create chat streaming API route**

Create `app/api/chat/route.ts`:
```typescript
import { streamText } from "ai";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { createModelsClient } from "@/lib/github-models";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);

  if (!session?.accessToken) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    const { model, messages } = await req.json();

    if (!model || !messages?.length) {
      return new Response("Bad Request: model and messages required", { status: 400 });
    }

    const githubModels = createModelsClient(session.accessToken);

    const result = streamText({
      model: githubModels(model),
      messages,
    });

    return result.toDataStreamResponse();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    const status =
      message.includes("401") ? 401 :
      message.includes("403") ? 403 :
      message.includes("429") ? 429 : 500;

    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }
}
```

- [ ] **Step 3: Create models catalog API route**

Create `app/api/models/route.ts`:
```typescript
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import type { ModelInfo } from "@/types";

export const revalidate = 3600; // Cache for 1 hour

export async function GET() {
  const session = await getServerSession(authOptions);

  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const response = await fetch("https://models.github.ai/catalog/models", {
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        Accept: "application/vnd.github+json",
      },
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `Failed to fetch models: ${response.status}` },
        { status: response.status }
      );
    }

    const data = await response.json();

    const models: ModelInfo[] = (Array.isArray(data) ? data : data.models || [])
      .filter((m: Record<string, unknown>) => {
        const caps = m.capabilities as string[] | undefined;
        return caps?.includes("chat");
      })
      .map((m: Record<string, unknown>) => ({
        id: m.id as string,
        name: m.name as string,
        publisher: m.publisher as string,
        summary: (m.summary as string) || "",
      }))
      .sort((a: ModelInfo, b: ModelInfo) => a.publisher.localeCompare(b.publisher) || a.name.localeCompare(b.name));

    return NextResponse.json({ models });
  } catch {
    return NextResponse.json(
      { error: "Failed to fetch models" },
      { status: 500 }
    );
  }
}
```

- [ ] **Step 4: Commit**

```bash
git add lib/github-models.ts app/api/chat/ app/api/models/
git commit -m "feat: add chat streaming and models catalog API routes"
```

---

## Task 5: localStorage Helpers & Hooks

**Files:**
- Create: `lib/storage.ts`, `hooks/use-conversations.ts`, `hooks/use-messages.ts`

- [ ] **Step 1: Write unit test for storage helpers**

Create `lib/__tests__/storage.test.ts`:
```typescript
import { describe, it, expect, beforeEach, vi } from "vitest";
import { getConversations, saveConversations, getMessages, saveMessages, deleteConversation } from "../storage";
import type { Conversation, Message } from "@/types";

const mockStorage: Record<string, string> = {};

beforeEach(() => {
  Object.keys(mockStorage).forEach((key) => delete mockStorage[key]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => mockStorage[key] ?? null,
    setItem: (key: string, value: string) => { mockStorage[key] = value; },
    removeItem: (key: string) => { delete mockStorage[key]; },
  });
});

describe("storage", () => {
  const conv: Conversation = {
    id: "conv-1",
    title: "Test Chat",
    model: "openai/gpt-4.1",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };

  const msg: Message = {
    id: "msg-1",
    role: "user",
    content: "Hello",
    model: "",
    timestamp: "2026-01-01T00:00:00Z",
  };

  it("returns empty array when no conversations exist", () => {
    expect(getConversations()).toEqual([]);
  });

  it("saves and retrieves conversations", () => {
    saveConversations([conv]);
    expect(getConversations()).toEqual([conv]);
  });

  it("saves and retrieves messages for a conversation", () => {
    saveMessages("conv-1", [msg]);
    expect(getMessages("conv-1")).toEqual([msg]);
  });

  it("deletes a conversation and its messages", () => {
    saveConversations([conv]);
    saveMessages("conv-1", [msg]);
    deleteConversation("conv-1");
    expect(getConversations()).toEqual([]);
    expect(getMessages("conv-1")).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Add to `package.json` scripts: `"test": "vitest run", "test:watch": "vitest"`

Create `vitest.config.ts`:
```typescript
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: [],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
});
```

Run: `npm test -- lib/__tests__/storage.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement storage helpers**

Create `lib/storage.ts`:
```typescript
import type { Conversation, Message } from "@/types";

const CONVERSATIONS_KEY = "copilot-chat:conversations";
const MESSAGES_KEY_PREFIX = "copilot-chat:messages:";

export function getConversations(): Conversation[] {
  if (typeof window === "undefined") return [];
  const data = localStorage.getItem(CONVERSATIONS_KEY);
  return data ? JSON.parse(data) : [];
}

export function saveConversations(conversations: Conversation[]): void {
  localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(conversations));
}

export function getMessages(conversationId: string): Message[] {
  if (typeof window === "undefined") return [];
  const data = localStorage.getItem(`${MESSAGES_KEY_PREFIX}${conversationId}`);
  return data ? JSON.parse(data) : [];
}

export function saveMessages(conversationId: string, messages: Message[]): void {
  localStorage.setItem(`${MESSAGES_KEY_PREFIX}${conversationId}`, JSON.stringify(messages));
}

export function deleteConversation(conversationId: string): void {
  const conversations = getConversations().filter((c) => c.id !== conversationId);
  saveConversations(conversations);
  localStorage.removeItem(`${MESSAGES_KEY_PREFIX}${conversationId}`);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- lib/__tests__/storage.test.ts`
Expected: PASS (all 4 tests)

- [ ] **Step 5: Create useConversations hook**

Create `hooks/use-conversations.ts`:
```typescript
"use client";

import { useState, useCallback, useEffect } from "react";
import { nanoid } from "nanoid";
import type { Conversation } from "@/types";
import { getConversations, saveConversations, deleteConversation as removeConversation } from "@/lib/storage";

const DEFAULT_MODEL = "openai/gpt-4.1";

export function useConversations() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    setConversations(getConversations());
  }, []);

  const createConversation = useCallback((model?: string) => {
    const conversation: Conversation = {
      id: nanoid(),
      title: "New Chat",
      model: model || DEFAULT_MODEL,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const updated = [conversation, ...conversations];
    setConversations(updated);
    saveConversations(updated);
    setActiveId(conversation.id);
    return conversation;
  }, [conversations]);

  const updateConversation = useCallback(
    (id: string, updates: Partial<Pick<Conversation, "title" | "model" | "updatedAt">>) => {
      const updated = conversations.map((c) =>
        c.id === id ? { ...c, ...updates, updatedAt: new Date().toISOString() } : c
      );
      setConversations(updated);
      saveConversations(updated);
    },
    [conversations]
  );

  const deleteConversation = useCallback(
    (id: string) => {
      removeConversation(id);
      const updated = conversations.filter((c) => c.id !== id);
      setConversations(updated);
      if (activeId === id) {
        setActiveId(updated.length > 0 ? updated[0].id : null);
      }
    },
    [conversations, activeId]
  );

  const activeConversation = conversations.find((c) => c.id === activeId) ?? null;

  return {
    conversations,
    activeId,
    activeConversation,
    setActiveId,
    createConversation,
    updateConversation,
    deleteConversation,
  };
}
```

- [ ] **Step 6: Create useMessages hook**

Create `hooks/use-messages.ts`:
```typescript
"use client";

import { useState, useCallback, useEffect } from "react";
import { nanoid } from "nanoid";
import type { Message } from "@/types";
import { getMessages, saveMessages } from "@/lib/storage";

export function useMessages(conversationId: string | null) {
  const [messages, setMessages] = useState<Message[]>([]);

  useEffect(() => {
    if (conversationId) {
      setMessages(getMessages(conversationId));
    } else {
      setMessages([]);
    }
  }, [conversationId]);

  const addMessage = useCallback(
    (role: "user" | "assistant", content: string, model: string) => {
      if (!conversationId) return null;
      const message: Message = {
        id: nanoid(),
        role,
        content,
        model,
        timestamp: new Date().toISOString(),
      };
      const updated = [...messages, message];
      setMessages(updated);
      saveMessages(conversationId, updated);
      return message;
    },
    [conversationId, messages]
  );

  const updateLastAssistantMessage = useCallback(
    (content: string) => {
      if (!conversationId) return;
      const updated = [...messages];
      const lastIdx = updated.findLastIndex((m) => m.role === "assistant");
      if (lastIdx !== -1) {
        updated[lastIdx] = { ...updated[lastIdx], content };
        setMessages(updated);
        saveMessages(conversationId, updated);
      }
    },
    [conversationId, messages]
  );

  return { messages, addMessage, updateLastAssistantMessage, setMessages };
}
```

- [ ] **Step 7: Commit**

```bash
git add lib/storage.ts lib/__tests__/ hooks/ vitest.config.ts package.json
git commit -m "feat: add localStorage helpers and conversation/message hooks"
```

---

## Task 6: Theme Provider & Layout

**Files:**
- Create: `components/providers.tsx`, `components/theme-toggle.tsx`
- Modify: `app/layout.tsx`

- [ ] **Step 1: Create providers wrapper**

Create `components/providers.tsx`:
```typescript
"use client";

import { SessionProvider } from "next-auth/react";
import { ThemeProvider } from "next-themes";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
        {children}
      </ThemeProvider>
    </SessionProvider>
  );
}
```

- [ ] **Step 2: Create theme toggle component**

Create `components/theme-toggle.tsx`:
```typescript
"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  if (!mounted) return <div className="w-9 h-9" />;

  return (
    <button
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      className="p-2 rounded-lg hover:bg-slate-700 dark:hover:bg-slate-700 hover:bg-gray-200 transition-colors"
      aria-label="Toggle theme"
    >
      {theme === "dark" ? (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5 text-yellow-400">
          <path d="M12 2.25a.75.75 0 01.75.75v2.25a.75.75 0 01-1.5 0V3a.75.75 0 01.75-.75zM7.5 12a4.5 4.5 0 119 0 4.5 4.5 0 01-9 0zM18.894 6.166a.75.75 0 00-1.06-1.06l-1.591 1.59a.75.75 0 101.06 1.061l1.591-1.59zM21.75 12a.75.75 0 01-.75.75h-2.25a.75.75 0 010-1.5H21a.75.75 0 01.75.75zM17.834 18.894a.75.75 0 001.06-1.06l-1.59-1.591a.75.75 0 10-1.061 1.06l1.59 1.591zM12 18a.75.75 0 01.75.75V21a.75.75 0 01-1.5 0v-2.25A.75.75 0 0112 18zM7.758 17.303a.75.75 0 00-1.061-1.06l-1.591 1.59a.75.75 0 001.06 1.061l1.591-1.59zM6 12a.75.75 0 01-.75.75H3a.75.75 0 010-1.5h2.25A.75.75 0 016 12zM6.697 7.757a.75.75 0 001.06-1.06l-1.59-1.591a.75.75 0 00-1.061 1.06l1.59 1.591z" />
        </svg>
      ) : (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5 text-slate-600">
          <path fillRule="evenodd" d="M9.528 1.718a.75.75 0 01.162.819A8.97 8.97 0 009 6a9 9 0 009 9 8.97 8.97 0 003.463-.69.75.75 0 01.981.98 10.503 10.503 0 01-9.694 6.46c-5.799 0-10.5-4.701-10.5-10.5 0-4.368 2.667-8.112 6.46-9.694a.75.75 0 01.818.162z" clipRule="evenodd" />
        </svg>
      )}
    </button>
  );
}
```

- [ ] **Step 3: Update root layout**

Replace `app/layout.tsx`:
```typescript
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Copilot Chat",
  description: "AI chat powered by GitHub Models",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.className} bg-white dark:bg-slate-950 text-gray-900 dark:text-slate-100`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git add components/providers.tsx components/theme-toggle.tsx app/layout.tsx
git commit -m "feat: add theme provider, toggle, and root layout"
```

---

## Task 7: Landing Page

**Files:**
- Create: `components/landing.tsx`
- Modify: `app/page.tsx`

- [ ] **Step 1: Create landing component**

Create `components/landing.tsx`:
```typescript
"use client";

import { signIn } from "next-auth/react";

export function Landing() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 dark:bg-slate-950">
      <div className="text-center space-y-8">
        <div className="space-y-2">
          <h1 className="text-4xl font-bold tracking-tight">Copilot Chat</h1>
          <p className="text-lg text-gray-500 dark:text-slate-400">
            AI chat powered by GitHub Models
          </p>
        </div>
        <button
          onClick={() => signIn("github", { callbackUrl: "/chat" })}
          className="inline-flex items-center gap-3 px-6 py-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-medium hover:bg-slate-800 dark:hover:bg-gray-100 transition-colors"
        >
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
            <path fillRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" clipRule="evenodd" />
          </svg>
          Sign in with GitHub
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Update root page**

Replace `app/page.tsx`:
```typescript
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { Landing } from "@/components/landing";

export default async function Home() {
  const session = await getServerSession(authOptions);

  if (session) {
    redirect("/chat");
  }

  return <Landing />;
}
```

- [ ] **Step 3: Commit**

```bash
git add components/landing.tsx app/page.tsx
git commit -m "feat: add landing page with GitHub sign-in"
```

---

## Task 8: Model Selector Component

**Files:**
- Create: `components/model-selector.tsx`

- [ ] **Step 1: Create model selector**

Create `components/model-selector.tsx`:
```typescript
"use client";

import { useState, useEffect, useRef } from "react";
import type { ModelInfo } from "@/types";

interface ModelSelectorProps {
  selectedModel: string;
  onModelChange: (model: string) => void;
}

export function ModelSelector({ selectedModel, onModelChange }: ModelSelectorProps) {
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/models")
      .then((res) => res.json())
      .then((data) => {
        setModels(data.models || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedName = models.find((m) => m.id === selectedModel)?.name || selectedModel.split("/").pop() || "Select model";

  const grouped = models.reduce<Record<string, ModelInfo[]>>((acc, m) => {
    (acc[m.publisher] ??= []).push(m);
    return acc;
  }, {});

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        disabled={loading}
        className="flex items-center gap-1 px-3 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors"
      >
        <span className="truncate max-w-[150px]">{loading ? "Loading..." : selectedName}</span>
        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute bottom-full mb-2 left-0 w-72 max-h-80 overflow-y-auto rounded-lg border border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-800 shadow-lg z-50">
          {Object.entries(grouped).map(([publisher, publisherModels]) => (
            <div key={publisher}>
              <div className="px-3 py-1.5 text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wider bg-gray-50 dark:bg-slate-900 sticky top-0">
                {publisher}
              </div>
              {publisherModels.map((m) => (
                <button
                  key={m.id}
                  onClick={() => { onModelChange(m.id); setIsOpen(false); }}
                  className={`w-full text-left px-3 py-2 text-sm hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors ${
                    m.id === selectedModel ? "bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400" : ""
                  }`}
                >
                  {m.name}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add components/model-selector.tsx
git commit -m "feat: add model selector dropdown component"
```

---

## Task 9: Message Component

**Files:**
- Create: `components/message.tsx`

- [ ] **Step 1: Create message renderer**

Create `components/message.tsx`:
```typescript
"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";
import { useState } from "react";

interface MessageProps {
  role: "user" | "assistant";
  content: string;
}

function CopyButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      onClick={() => {
        navigator.clipboard.writeText(code);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
      className="absolute top-2 right-2 px-2 py-1 text-xs rounded bg-slate-700 hover:bg-slate-600 text-slate-300 transition-colors"
    >
      {copied ? "Copied!" : "Copy"}
    </button>
  );
}

export function MessageBubble({ role, content }: MessageProps) {
  if (role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] px-4 py-2.5 rounded-2xl bg-indigo-600 dark:bg-indigo-600 text-white rounded-br-md">
          <p className="whitespace-pre-wrap">{content}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div className="max-w-[80%] px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-bl-md">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            code({ className, children, ...props }) {
              const match = /language-(\w+)/.exec(className || "");
              const codeString = String(children).replace(/\n$/, "");

              if (match) {
                return (
                  <div className="relative my-3 rounded-lg overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-1.5 bg-slate-800 text-xs text-slate-400">
                      <span>{match[1]}</span>
                    </div>
                    <CopyButton code={codeString} />
                    <SyntaxHighlighter
                      style={oneDark}
                      language={match[1]}
                      PreTag="div"
                      customStyle={{ margin: 0, borderRadius: 0 }}
                    >
                      {codeString}
                    </SyntaxHighlighter>
                  </div>
                );
              }

              return (
                <code className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-slate-700 text-sm font-mono" {...props}>
                  {children}
                </code>
              );
            },
            a({ href, children }) {
              return (
                <a href={href} target="_blank" rel="noopener noreferrer" className="text-indigo-600 dark:text-indigo-400 underline">
                  {children}
                </a>
              );
            },
            p({ children }) {
              return <p className="mb-2 last:mb-0 leading-relaxed">{children}</p>;
            },
            ul({ children }) {
              return <ul className="list-disc pl-6 mb-2 space-y-1">{children}</ul>;
            },
            ol({ children }) {
              return <ol className="list-decimal pl-6 mb-2 space-y-1">{children}</ol>;
            },
            table({ children }) {
              return (
                <div className="overflow-x-auto my-2">
                  <table className="min-w-full border border-gray-300 dark:border-slate-600 text-sm">{children}</table>
                </div>
              );
            },
            th({ children }) {
              return <th className="border border-gray-300 dark:border-slate-600 px-3 py-1.5 bg-gray-50 dark:bg-slate-700 font-semibold text-left">{children}</th>;
            },
            td({ children }) {
              return <td className="border border-gray-300 dark:border-slate-600 px-3 py-1.5">{children}</td>;
            },
          }}
        >
          {content}
        </ReactMarkdown>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add components/message.tsx
git commit -m "feat: add message bubble with markdown and syntax highlighting"
```

---

## Task 10: Input Bar Component

**Files:**
- Create: `components/input-bar.tsx`

- [ ] **Step 1: Create input bar**

Create `components/input-bar.tsx`:
```typescript
"use client";

import { useState, useRef, useCallback, type KeyboardEvent } from "react";
import { ModelSelector } from "@/components/model-selector";

interface InputBarProps {
  selectedModel: string;
  onModelChange: (model: string) => void;
  onSend: (content: string) => void;
  isStreaming: boolean;
}

export function InputBar({ selectedModel, onModelChange, onSend, isStreaming }: InputBarProps) {
  const [input, setInput] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const adjustHeight = useCallback(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = "auto";
      textarea.style.height = `${Math.min(textarea.scrollHeight, 150)}px`;
    }
  }, []);

  const handleSend = useCallback(() => {
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    onSend(trimmed);
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  }, [input, isStreaming, onSend]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  return (
    <div className="border-t border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
      <div className="max-w-3xl mx-auto flex items-end gap-3">
        <ModelSelector selectedModel={selectedModel} onModelChange={onModelChange} />
        <div className="flex-1 relative">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => { setInput(e.target.value); adjustHeight(); }}
            onKeyDown={handleKeyDown}
            placeholder="Type a message..."
            rows={1}
            className="w-full resize-none rounded-xl border border-gray-300 dark:border-slate-600 bg-gray-50 dark:bg-slate-800 px-4 py-2.5 pr-12 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-indigo-400 placeholder-gray-400 dark:placeholder-slate-500"
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || isStreaming}
            className="absolute right-2 bottom-1.5 p-1.5 rounded-lg bg-indigo-600 text-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-indigo-700 transition-colors"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
              <path d="M3.478 2.405a.75.75 0 00-.926.94l2.432 7.905H13.5a.75.75 0 010 1.5H4.984l-2.432 7.905a.75.75 0 00.926.94 60.519 60.519 0 0018.445-8.986.75.75 0 000-1.218A60.517 60.517 0 003.478 2.405z" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add components/input-bar.tsx
git commit -m "feat: add input bar with auto-grow textarea and model selector"
```

---

## Task 11: Sidebar Component

**Files:**
- Create: `components/sidebar.tsx`

- [ ] **Step 1: Create sidebar**

Create `components/sidebar.tsx`:
```typescript
"use client";

import { signOut, useSession } from "next-auth/react";
import { ThemeToggle } from "@/components/theme-toggle";
import type { Conversation } from "@/types";

interface SidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  isOpen: boolean;
  onClose: () => void;
}

export function Sidebar({ conversations, activeId, onSelect, onNew, onDelete, isOpen, onClose }: SidebarProps) {
  const { data: session } = useSession();

  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 md:hidden" onClick={onClose} />
      )}

      <aside
        className={`fixed md:static inset-y-0 left-0 z-50 w-64 flex flex-col bg-gray-100 dark:bg-slate-800 border-r border-gray-200 dark:border-slate-700 transform transition-transform duration-200 ${
          isOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        {/* New chat button */}
        <div className="p-3">
          <button
            onClick={() => { onNew(); onClose(); }}
            className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg border border-gray-300 dark:border-slate-600 hover:bg-gray-200 dark:hover:bg-slate-700 transition-colors text-sm font-medium"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
              <path fillRule="evenodd" d="M12 3.75a.75.75 0 01.75.75v6.75h6.75a.75.75 0 010 1.5h-6.75v6.75a.75.75 0 01-1.5 0v-6.75H4.5a.75.75 0 010-1.5h6.75V4.5a.75.75 0 01.75-.75z" clipRule="evenodd" />
            </svg>
            New Chat
          </button>
        </div>

        {/* Conversation list */}
        <div className="flex-1 overflow-y-auto px-2 space-y-0.5">
          {conversations.map((conv) => (
            <div
              key={conv.id}
              className={`group flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer text-sm transition-colors ${
                conv.id === activeId
                  ? "bg-gray-200 dark:bg-slate-700"
                  : "hover:bg-gray-200 dark:hover:bg-slate-700"
              }`}
              onClick={() => { onSelect(conv.id); onClose(); }}
            >
              <span className="flex-1 truncate">{conv.title}</span>
              <button
                onClick={(e) => { e.stopPropagation(); onDelete(conv.id); }}
                className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-gray-300 dark:hover:bg-slate-600 transition-all"
                aria-label="Delete conversation"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5">
                  <path fillRule="evenodd" d="M8.75 1A2.75 2.75 0 006 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 10.23 1.482l.149-.022.841 10.518A2.75 2.75 0 007.596 19h4.807a2.75 2.75 0 002.742-2.53l.841-10.52.149.023a.75.75 0 00.23-1.482A41.03 41.03 0 0014 4.193V3.75A2.75 2.75 0 0011.25 1h-2.5zM10 4c.84 0 1.673.025 2.5.075V3.75c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4zM8.58 7.72a.75.75 0 01.78.72l.5 6a.75.75 0 01-1.49.12l-.5-6a.75.75 0 01.71-.84zm3.62.72a.75.75 0 00-1.49-.12l-.5 6a.75.75 0 101.49.12l.5-6z" clipRule="evenodd" />
                </svg>
              </button>
            </div>
          ))}
        </div>

        {/* Bottom section */}
        <div className="border-t border-gray-200 dark:border-slate-700 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <ThemeToggle />
            {session?.user && (
              <div className="flex items-center gap-2">
                {session.user.image && (
                  <img src={session.user.image} alt="" className="w-7 h-7 rounded-full" />
                )}
                <span className="text-xs text-gray-600 dark:text-slate-400 truncate max-w-[100px]">
                  {session.user.name || session.user.email}
                </span>
              </div>
            )}
          </div>
          <button
            onClick={() => signOut({ callbackUrl: "/" })}
            className="w-full text-left px-3 py-1.5 text-xs text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-300 transition-colors"
          >
            Sign out
          </button>
        </div>
      </aside>
    </>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add components/sidebar.tsx
git commit -m "feat: add sidebar with conversation list, theme toggle, and user info"
```

---

## Task 12: Chat Page (Main Assembly)

**Files:**
- Create: `app/chat/page.tsx`, `components/chat.tsx`

- [ ] **Step 1: Create chat orchestration component**

Create `components/chat.tsx`:
```typescript
"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useChat } from "ai/react";
import { useConversations } from "@/hooks/use-conversations";
import { useMessages } from "@/hooks/use-messages";
import { Sidebar } from "@/components/sidebar";
import { InputBar } from "@/components/input-bar";
import { MessageBubble } from "@/components/message";

const DEFAULT_MODEL = "openai/gpt-4.1";

export function Chat() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const {
    conversations,
    activeId,
    activeConversation,
    setActiveId,
    createConversation,
    updateConversation,
    deleteConversation,
  } = useConversations();

  const {
    messages: savedMessages,
    addMessage,
    setMessages: setSavedMessages,
  } = useMessages(activeId);

  const currentModel = activeConversation?.model || DEFAULT_MODEL;

  const { messages, input, setInput, append, isLoading, setMessages } = useChat({
    api: "/api/chat",
    body: { model: currentModel },
    onFinish(message) {
      if (activeId) {
        addMessage("assistant", message.content, currentModel);
        // Update title if first message
        if (savedMessages.length <= 1 && activeConversation?.title === "New Chat") {
          const firstUserMsg = savedMessages.find((m) => m.role === "user");
          if (firstUserMsg) {
            updateConversation(activeId, {
              title: firstUserMsg.content.slice(0, 50) + (firstUserMsg.content.length > 50 ? "..." : ""),
            });
          }
        }
      }
    },
  });

  // Sync saved messages to chat when switching conversations
  useEffect(() => {
    setMessages(
      savedMessages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
      }))
    );
  }, [activeId, savedMessages, setMessages]);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = useCallback(
    (content: string) => {
      let convId = activeId;
      if (!convId) {
        const newConv = createConversation(currentModel);
        convId = newConv.id;
      }
      addMessage("user", content, "");
      updateConversation(convId!, {});
      append({ role: "user", content });
    },
    [activeId, currentModel, createConversation, addMessage, updateConversation, append]
  );

  const handleModelChange = useCallback(
    (model: string) => {
      if (activeId) {
        updateConversation(activeId, { model });
      }
    },
    [activeId, updateConversation]
  );

  const handleNewChat = useCallback(() => {
    createConversation(currentModel);
    setMessages([]);
  }, [createConversation, currentModel, setMessages]);

  return (
    <div className="flex h-screen">
      <Sidebar
        conversations={conversations}
        activeId={activeId}
        onSelect={setActiveId}
        onNew={handleNewChat}
        onDelete={deleteConversation}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile header */}
        <div className="md:hidden flex items-center gap-3 p-3 border-b border-gray-200 dark:border-slate-700">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-1.5 rounded-lg hover:bg-gray-200 dark:hover:bg-slate-700"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
              <path fillRule="evenodd" d="M3 6.75A.75.75 0 013.75 6h16.5a.75.75 0 010 1.5H3.75A.75.75 0 013 6.75zM3 12a.75.75 0 01.75-.75h16.5a.75.75 0 010 1.5H3.75A.75.75 0 013 12zm0 5.25a.75.75 0 01.75-.75h16.5a.75.75 0 010 1.5H3.75a.75.75 0 01-.75-.75z" clipRule="evenodd" />
            </svg>
          </button>
          <span className="text-sm font-medium truncate">
            {activeConversation?.title || "Copilot Chat"}
          </span>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4">
          <div className="max-w-3xl mx-auto space-y-4">
            {messages.length === 0 && (
              <div className="flex items-center justify-center h-full min-h-[50vh]">
                <div className="text-center space-y-2">
                  <h2 className="text-2xl font-semibold text-gray-400 dark:text-slate-500">
                    What can I help you with?
                  </h2>
                </div>
              </div>
            )}
            {messages.map((message) => (
              <MessageBubble key={message.id} role={message.role as "user" | "assistant"} content={message.content} />
            ))}
            {isLoading && messages[messages.length - 1]?.role === "user" && (
              <div className="flex justify-start">
                <div className="px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-bl-md">
                  <div className="flex space-x-1">
                    <div className="w-2 h-2 rounded-full bg-gray-400 dark:bg-slate-500 animate-bounce" style={{ animationDelay: "0ms" }} />
                    <div className="w-2 h-2 rounded-full bg-gray-400 dark:bg-slate-500 animate-bounce" style={{ animationDelay: "150ms" }} />
                    <div className="w-2 h-2 rounded-full bg-gray-400 dark:bg-slate-500 animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Input */}
        <InputBar
          selectedModel={currentModel}
          onModelChange={handleModelChange}
          onSend={handleSend}
          isStreaming={isLoading}
        />
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create chat page**

Create `app/chat/page.tsx`:
```typescript
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { Chat } from "@/components/chat";

export default async function ChatPage() {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect("/");
  }

  return <Chat />;
}
```

- [ ] **Step 3: Commit**

```bash
git add components/chat.tsx app/chat/
git commit -m "feat: add main chat page with streaming, sidebar, and model switching"
```

---

## Task 13: Docker & Docker Compose

**Files:**
- Create: `Dockerfile`, `docker-compose.yml`, `.dockerignore`

- [ ] **Step 1: Create Dockerfile**

Create `Dockerfile`:
```dockerfile
FROM node:20-alpine AS base

# Install deps
FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# Build
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# Production
FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
CMD ["node", "server.js"]
```

- [ ] **Step 2: Create .dockerignore**

Create `.dockerignore`:
```
node_modules
.next
.git
.gitignore
*.md
docs/
playwright-report/
test-results/
.env.local
```

- [ ] **Step 3: Update next.config for standalone output**

Replace `next.config.ts`:
```typescript
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
    ],
  },
};

export default nextConfig;
```

- [ ] **Step 4: Create docker-compose.yml**

Create `docker-compose.yml`:
```yaml
services:
  app:
    build:
      context: .
      dockerfile: Dockerfile
    ports:
      - "3000:3000"
    env_file:
      - .env.local
    environment:
      - NEXTAUTH_URL=http://localhost:3000
    restart: unless-stopped
```

- [ ] **Step 5: Commit**

```bash
git add Dockerfile .dockerignore docker-compose.yml next.config.ts
git commit -m "feat: add Docker and docker-compose configuration"
```

---

## Task 14: Makefile

**Files:**
- Create: `Makefile`

- [ ] **Step 1: Create Makefile**

Create `Makefile`:
```makefile
.PHONY: help install dev build start lint test test-unit test-e2e docker-build docker-up docker-down clean

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-20s\033[0m %s\n", $$1, $$2}'

install: ## Install dependencies
	npm install

dev: ## Start development server
	npm run dev

build: ## Build for production
	npm run build

start: ## Start production server
	npm start

lint: ## Run linter
	npm run lint

test: test-unit ## Run all tests

test-unit: ## Run unit tests
	npm run test

test-unit-watch: ## Run unit tests in watch mode
	npm run test:watch

test-e2e: ## Run end-to-end tests
	npx playwright test

test-e2e-ui: ## Run e2e tests with UI
	npx playwright test --ui

docker-build: ## Build Docker image
	docker compose build

docker-up: ## Start with Docker Compose
	docker compose up -d

docker-down: ## Stop Docker Compose
	docker compose down

docker-logs: ## View Docker logs
	docker compose logs -f

clean: ## Remove build artifacts
	rm -rf .next node_modules playwright-report test-results
```

- [ ] **Step 2: Commit**

```bash
git add Makefile
git commit -m "feat: add Makefile with dev, build, test, and Docker targets"
```

---

## Task 15: README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Create enriched README**

Create `README.md`:
```markdown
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

- **Auth**: NextAuth.js with GitHub provider. JWT session stores `ghu_` token server-side.
- **Chat**: Vercel AI SDK (`ai` + `@github/models`) handles streaming.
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
```

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: add comprehensive README"
```

---

## Task 16: Unit Tests

**Files:**
- Create: `components/__tests__/message.test.tsx`, `components/__tests__/theme-toggle.test.tsx`, `app/api/__tests__/models.test.ts`

- [ ] **Step 1: Create test setup**

Create `test/setup.ts`:
```typescript
import "@testing-library/jest-dom/vitest";
```

Update `vitest.config.ts` — change setupFiles:
```typescript
setupFiles: ["./test/setup.ts"],
```

- [ ] **Step 2: Write message component test**

Create `components/__tests__/message.test.tsx`:
```typescript
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MessageBubble } from "../message";

describe("MessageBubble", () => {
  it("renders user message as plain text", () => {
    render(<MessageBubble role="user" content="Hello world" />);
    expect(screen.getByText("Hello world")).toBeInTheDocument();
  });

  it("renders assistant message with markdown", () => {
    render(<MessageBubble role="assistant" content="**bold text**" />);
    const bold = screen.getByText("bold text");
    expect(bold.tagName).toBe("STRONG");
  });

  it("renders inline code in assistant message", () => {
    render(<MessageBubble role="assistant" content="Use `console.log`" />);
    expect(screen.getByText("console.log")).toBeInTheDocument();
  });

  it("applies different styles for user vs assistant", () => {
    const { container: userContainer } = render(<MessageBubble role="user" content="User msg" />);
    expect(userContainer.querySelector(".justify-end")).toBeTruthy();

    const { container: aiContainer } = render(<MessageBubble role="assistant" content="AI msg" />);
    expect(aiContainer.querySelector(".justify-start")).toBeTruthy();
  });
});
```

- [ ] **Step 3: Write theme toggle test**

Create `components/__tests__/theme-toggle.test.tsx`:
```typescript
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ThemeToggle } from "../theme-toggle";

const mockSetTheme = vi.fn();
let mockTheme = "dark";

vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: mockTheme, setTheme: mockSetTheme }),
}));

describe("ThemeToggle", () => {
  it("renders toggle button", () => {
    render(<ThemeToggle />);
    expect(screen.getByRole("button", { name: /toggle theme/i })).toBeInTheDocument();
  });

  it("calls setTheme with light when currently dark", () => {
    mockTheme = "dark";
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole("button", { name: /toggle theme/i }));
    expect(mockSetTheme).toHaveBeenCalledWith("light");
  });

  it("calls setTheme with dark when currently light", () => {
    mockTheme = "light";
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole("button", { name: /toggle theme/i }));
    expect(mockSetTheme).toHaveBeenCalledWith("dark");
  });
});
```

- [ ] **Step 4: Run unit tests**

Run: `npm test`
Expected: All tests pass

- [ ] **Step 5: Commit**

```bash
git add test/ components/__tests__/ vitest.config.ts
git commit -m "test: add unit tests for storage, message, and theme toggle"
```

---

## Task 17: E2E Tests

**Files:**
- Create: `playwright.config.ts`, `e2e/landing.spec.ts`, `e2e/auth.spec.ts`

- [ ] **Step 1: Create Playwright config**

Create `playwright.config.ts`:
```typescript
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "html",
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
  },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
});
```

- [ ] **Step 2: Install Playwright browsers**

```bash
npx playwright install --with-deps chromium
```

- [ ] **Step 3: Write landing page e2e test**

Create `e2e/landing.spec.ts`:
```typescript
import { test, expect } from "@playwright/test";

test.describe("Landing page", () => {
  test("shows sign-in button when not authenticated", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /copilot chat/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /sign in with github/i })).toBeVisible();
  });

  test("has correct page title", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/copilot chat/i);
  });

  test("sign-in button redirects to GitHub OAuth", async ({ page }) => {
    await page.goto("/");
    const [popup] = await Promise.all([
      page.waitForEvent("popup").catch(() => null),
      page.getByRole("button", { name: /sign in with github/i }).click(),
    ]);
    // NextAuth will redirect to GitHub or its own sign-in page
    const url = popup ? popup.url() : page.url();
    expect(url).toMatch(/github\.com\/login|\/api\/auth/);
  });
});
```

- [ ] **Step 4: Write auth redirect e2e test**

Create `e2e/auth.spec.ts`:
```typescript
import { test, expect } from "@playwright/test";

test.describe("Auth redirects", () => {
  test("redirects /chat to landing when not authenticated", async ({ page }) => {
    await page.goto("/chat");
    // Should redirect to landing page
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("button", { name: /sign in with github/i })).toBeVisible();
  });
});
```

- [ ] **Step 5: Add e2e script to package.json**

Add to package.json scripts: `"test:e2e": "playwright test"`

- [ ] **Step 6: Commit**

```bash
git add playwright.config.ts e2e/ package.json
git commit -m "test: add Playwright e2e tests for landing and auth redirects"
```

---

## Task 18: Final Integration & Verification

- [ ] **Step 1: Run linter**

```bash
npm run lint
```

Fix any lint errors that appear.

- [ ] **Step 2: Run all unit tests**

```bash
npm test
```

Expected: All tests pass.

- [ ] **Step 3: Build production**

```bash
npm run build
```

Expected: Build succeeds with no errors.

- [ ] **Step 4: Docker build test**

```bash
docker compose build
```

Expected: Multi-stage build completes successfully.

- [ ] **Step 5: Final commit**

```bash
git add -A
git commit -m "chore: final integration — lint, build, and Docker verified"
```
