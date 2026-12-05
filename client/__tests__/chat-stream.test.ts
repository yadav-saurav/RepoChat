import { afterEach, describe, expect, it, vi } from "vitest";

import { streamChatMessage } from "../lib/api";

const clientMessageId = "00000000-0000-4000-8000-000000000001";

describe("chat message stream", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("parses split server-sent events and plain-text token payloads", async () => {
    const userMessage = {
      id: "user-1",
      role: "USER" as const,
      content: "What does this project do?",
      citations: [],
      createdAt: "2026-01-01T00:00:00Z",
    };
    const assistantMessage = {
      id: "assistant-1",
      role: "ASSISTANT" as const,
      content: "It is a demo.",
      citations: [],
      createdAt: "2026-01-01T00:00:01Z",
    };
    const responseText = [
      `event: user_message\r\ndata: ${JSON.stringify(userMessage)}\r\n\r\n`,
      "event: token\r\ndata: Summary \r\n\r\n",
      `event: assistant_message\r\ndata: ${JSON.stringify(assistantMessage)}\r\n\r\n`,
      "event: done\r\ndata: [DONE]\r\n\r\n",
    ].join("");
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(responseText.slice(0, 29)));
        controller.enqueue(encoder.encode(responseText.slice(29, 103)));
        controller.enqueue(encoder.encode(responseText.slice(103)));
        controller.close();
      },
    });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(stream, {
        headers: { "Content-Type": "text/event-stream" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const received: unknown[] = [];

    await streamChatMessage(
      "session-1",
      "What does this project do?",
      clientMessageId,
      (event) => received.push(event),
    );

    expect(received).toEqual([
      { type: "user_message", message: userMessage },
      { type: "token", token: "Summary " },
      { type: "assistant_message", message: assistantMessage },
      { type: "done" },
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        body: JSON.stringify({
          content: "What does this project do?",
          clientMessageId,
        }),
      }),
    );
  });

  it("surfaces an incomplete stream instead of treating it as success", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode("event: token\ndata: partial\n\n"),
        );
        controller.close();
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(stream)),
    );

    await expect(
      streamChatMessage("session-1", "Question?", clientMessageId, () => undefined),
    ).rejects.toThrow("The chat stream ended before the reply was complete.");
  });

  it("accepts a complete assistant message if the trailing done event is lost", async () => {
    const assistantMessage = {
      id: "assistant-1",
      role: "ASSISTANT" as const,
      content: "The complete reply.",
      citations: [],
      createdAt: "2026-01-01T00:00:01Z",
    };
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            `event: assistant_message\ndata: ${JSON.stringify(assistantMessage)}\n\n`,
          ),
        );
        controller.close();
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(stream)),
    );
    const received: unknown[] = [];

    await streamChatMessage("session-1", "Question?", clientMessageId, (event) =>
      received.push(event),
    );

    expect(received).toEqual([
      { type: "assistant_message", message: assistantMessage },
    ]);
  });

  it("shows a server stream error instead of a generic incomplete message", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            `event: error\ndata: ${JSON.stringify({ message: "Provider unavailable." })}\n\n`,
          ),
        );
        controller.close();
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(stream)),
    );

    await expect(
      streamChatMessage("session-1", "Question?", clientMessageId, () => undefined),
    ).rejects.toThrow("Provider unavailable.");
  });
});
