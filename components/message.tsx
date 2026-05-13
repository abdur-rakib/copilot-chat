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
