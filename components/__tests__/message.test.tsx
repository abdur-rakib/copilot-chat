import React from "react";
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
