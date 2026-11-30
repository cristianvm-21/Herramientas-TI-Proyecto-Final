export type ChatMessage = { role: "user" | "assistant"; content: string }
export const MAX_MESSAGE_LENGTH = 1500
export const MAX_MESSAGES = 12

export function assistantPlainText(content: string) {
  return content.replaceAll("**", "")
}

export function parseMessages(body: unknown): ChatMessage[] {
  if (
    !body ||
    typeof body !== "object" ||
    !("messages" in body) ||
    Object.keys(body).some((key) => key !== "messages")
  )
    throw new Error("Solicitud no válida.")
  const messages = body.messages
  if (
    !Array.isArray(messages) ||
    !messages.length ||
    messages.length > MAX_MESSAGES
  ) {
    throw new Error("Conversación no válida.")
  }
  let length = 0
  const result = messages.map((item): ChatMessage => {
    if (
      !item ||
      typeof item !== "object" ||
      (item.role !== "user" && item.role !== "assistant") ||
      typeof item.content !== "string" ||
      !item.content.trim() ||
      item.content.length >
        (item.role === "user" ? MAX_MESSAGE_LENGTH : 6000) ||
      Object.keys(item).some((key) => key !== "role" && key !== "content")
    ) {
      throw new Error("Mensaje no válido.")
    }
    length += item.content.length
    return { role: item.role, content: item.content.trim() }
  })
  if (length > 10000 || result.at(-1)?.role !== "user")
    throw new Error("Conversación no válida.")
  return result
}

export function requestHistory(messages: ChatMessage[]) {
  const result: ChatMessage[] = []
  let length = 0
  for (const message of messages.slice(-MAX_MESSAGES).reverse()) {
    if (length + message.content.length > 9000) break
    length += message.content.length
    result.unshift(message)
  }
  return result
}
