import type { ChatAuthor } from "./projectChatAssistantTypes";

export function chatAuthorName(author: Pick<ChatAuthor, "kind" | "id" | "name">): string {
  return author.kind === "service" && author.id === "lisno-ai" ? "Latha" : author.name;
}

export function chatMessageBody(author: ChatAuthor, body: string): string {
  return author.kind === "service" && author.id === "lisno-ai" && body === "Lisno AI replied to your message."
    ? "Latha replied to your message."
    : body;
}
