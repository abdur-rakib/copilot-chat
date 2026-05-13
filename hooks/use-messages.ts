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
