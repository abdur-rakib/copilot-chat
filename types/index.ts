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
