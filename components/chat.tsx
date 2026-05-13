"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import type { UIMessage } from "ai";
import { useConversations } from "@/hooks/use-conversations";
import { useMessages } from "@/hooks/use-messages";
import { Sidebar } from "@/components/sidebar";
import { InputBar } from "@/components/input-bar";
import { MessageBubble } from "@/components/message";

const DEFAULT_MODEL = "openai/gpt-4.1";

/** Extract plain text from a UIMessage's parts array. */
function getTextContent(message: UIMessage): string {
  return message.parts
    .filter((p): p is Extract<typeof p, { type: "text" }> => p.type === "text")
    .map((p) => p.text)
    .join("");
}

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
  } = useMessages(activeId);

  const currentModel = activeConversation?.model || DEFAULT_MODEL;

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: { model: currentModel },
      }),
    [currentModel]
  );

  const { messages, sendMessage, status, setMessages } = useChat({
    transport,
    onFinish({ message }) {
      if (activeId) {
        const content = getTextContent(message);
        addMessage("assistant", content, currentModel);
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

  const isStreaming = status === "streaming" || status === "submitted";

  useEffect(() => {
    setMessages(
      savedMessages.map((m) => ({
        id: m.id,
        role: m.role,
        parts: [{ type: "text" as const, text: m.content }],
      }))
    );
  }, [activeId, savedMessages, setMessages]);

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
      sendMessage({ text: content });
    },
    [activeId, currentModel, createConversation, addMessage, updateConversation, sendMessage]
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
              <MessageBubble
                key={message.id}
                role={message.role as "user" | "assistant"}
                content={getTextContent(message)}
              />
            ))}
            {isStreaming && messages[messages.length - 1]?.role === "user" && (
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
          isStreaming={isStreaming}
        />
      </div>
    </div>
  );
}
