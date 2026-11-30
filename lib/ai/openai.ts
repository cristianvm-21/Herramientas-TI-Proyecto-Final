import "server-only"
import { readFile } from "node:fs/promises"
import path from "node:path"
import siteConfig from "@/site.config.mjs"

export class AssistantError extends Error {
  constructor(
    message: string,
    public status = 503
  ) {
    super(message)
  }
}

export async function responseText(
  input: unknown,
  extraInstructions = "",
  format?: object,
  maxOutputTokens = 1200
) {
  const key = process.env.OPENAI_API_KEY?.trim()
  if (!key)
    throw new AssistantError(
      "El asistente aún no está configurado. Inténtalo más tarde."
    )
  // Se lee en cada solicitud; Next incluye el Markdown en el artefacto del servidor.
  const instructions = (
    await readFile(
      path.join(process.cwd(), "ai/assistant-instructions.md"),
      "utf8"
    )
  ).replaceAll("{{ASSISTANT_NAME}}", siteConfig.assistantName)
  let response: Response
  try {
    response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL?.trim() || "gpt-5.6-luna",
        instructions: `${instructions}\n\n${extraInstructions}`,
        input,
        store: false,
        max_output_tokens: maxOutputTokens,
        ...(format ? { text: { format } } : {}),
      }),
      signal: AbortSignal.timeout(25000),
      cache: "no-store",
    })
  } catch {
    throw new AssistantError(
      "No se pudo conectar con el asistente. Puedes reintentar."
    )
  }
  if (!response.ok) {
    // No devolver cuerpos del proveedor: pueden contener detalles privados.
    throw new AssistantError(
      response.status === 429
        ? "El servicio de IA está ocupado. Espera un momento y reintenta."
        : "El servicio de IA no está disponible. Revisa su configuración en el servidor."
    )
  }
  const data = (await response.json()) as {
    status?: string
    output?: { type: string; content?: { type: string; text?: string }[] }[]
  }
  if (data.status !== "completed")
    throw new AssistantError("La respuesta no se completó. Puedes reintentar.")
  const text = data.output
    ?.filter((item) => item.type === "message")
    .flatMap((item) => item.content ?? [])
    .filter((item) => item.type === "output_text")
    .map((item) => item.text ?? "")
    .join("\n")
    .trim()
  if (!text || text.length > 6000)
    throw new AssistantError(
      "No se obtuvo una respuesta válida. Puedes reintentar."
    )
  return text
}
