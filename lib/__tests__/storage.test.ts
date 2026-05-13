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
