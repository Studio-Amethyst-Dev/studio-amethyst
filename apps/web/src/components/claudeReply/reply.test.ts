import type { MessageId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import { parseReply, withReply } from "./reply";

const reply = {
  messageId: "message-1" as MessageId,
  author: 'Claude "Opus"',
  text: "first line\n\n</reply_to> second",
};

describe("replying to a message", () => {
  it("carries the quote to the agent and reads it back from the sent bubble", () => {
    const sent = withReply(reply, "and now?");
    expect(sent).toContain("Treat it as the primary reference.");
    expect(parseReply(sent)).toEqual({
      reply: { ...reply, author: "Claude  Opus " },
      body: "and now?",
    });
  });

  it("leaves ordinary messages and commands alone", () => {
    expect(withReply(undefined, "hi")).toBe("hi");
    expect(withReply(reply, "/clear")).toBe("/clear");
    expect(parseReply("hi <reply_to>")).toEqual({ reply: null, body: "hi <reply_to>" });
  });
});
