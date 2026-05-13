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
