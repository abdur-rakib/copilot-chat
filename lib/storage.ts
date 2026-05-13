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
