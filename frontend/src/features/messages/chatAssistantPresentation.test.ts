import { describe, expect, it } from "vitest";
import { chatAuthorName, chatMessageBody } from "./chatAssistantPresentation";
import { LISNO_AI, type ChatAuthor } from "./projectChatAssistantTypes";

describe("assistant display identity", () => {
  it("presents legacy service data with the current name without altering the payload", () => {
    expect(chatAuthorName(LISNO_AI)).toBe("Latha");
    expect(chatMessageBody(LISNO_AI, "Lisno AI replied to your message.")).toBe("Latha replied to your message.");
    expect(LISNO_AI.name).toBe("Lisno AI");
    expect(chatMessageBody(LISNO_AI, "Lisno AI is mentioned in this answer.")).toBe("Lisno AI is mentioned in this answer.");
  });

  it("preserves a human name and text even when the ID matches the service", () => {
    const human = { kind: "human", id: "lisno-ai", name: "Lisno AI", role: "client" } as const;
    expect(chatAuthorName(human)).toBe("Lisno AI");
    expect(chatMessageBody(human, "Lisno AI replied to your message.")).toBe("Lisno AI replied to your message.");
  });

  it("requires the recognized service ID", () => {
    const other = { kind: "service", id: "another-service", name: "Lisno AI" } as unknown as ChatAuthor;
    expect(chatAuthorName(other)).toBe("Lisno AI");
    expect(chatMessageBody(other, "Lisno AI replied to your message.")).toBe("Lisno AI replied to your message.");
  });
});
