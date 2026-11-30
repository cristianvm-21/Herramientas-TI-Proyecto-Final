import { NextRequest, NextResponse } from "next/server"
import { createHash, randomUUID } from "node:crypto"
import { getCurrentUser } from "@/lib/auth"
import { parseMessages } from "@/lib/ai/messages"
import { assistantLimiter } from "@/lib/ai/rate-limit"
import { answerAssistant } from "@/lib/ai/service"
import { AssistantError } from "@/lib/ai/openai"
import { hasSameOrigin } from "@/lib/http/origin"

export const runtime = "nodejs"

async function readBody(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    throw new Error("Se requiere JSON.")
  if (Number(request.headers.get("content-length")) > 20000)
    throw new Error("Solicitud demasiado grande.")
  const reader = request.body?.getReader()
  if (!reader) throw new Error("Solicitud vacía.")
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > 20000) {
        await reader.cancel()
        throw new Error("Solicitud demasiado grande.")
      }
      chunks.push(value)
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown
  } finally {
    reader.releaseLock()
  }
}

export async function POST(request: NextRequest) {
  const json = (body: object, status = 200) =>
    NextResponse.json(body, {
      status,
      headers: {
        "Cache-Control": "no-store",
        ...(status === 429 ? { "Retry-After": "60" } : {}),
      },
    })
  const origin = request.headers.get("origin")
  if (origin && !hasSameOrigin(request))
    return json({ error: "Origen no permitido." }, 403)
  let messages
  try {
    messages = parseMessages(await readBody(request))
  } catch {
    return json(
      {
        error:
          "Envía una conversación válida con mensajes de hasta 1500 caracteres.",
      },
      400
    )
  }
  let release: (() => void) | null = null
  const cookie = request.cookies.get("tech-store-ai-visitor")?.value
  const visitor =
    cookie && /^[0-9a-f-]{36}$/.test(cookie) ? cookie : randomUUID()
  const withVisitor = (result: NextResponse) => {
    result.cookies.set("tech-store-ai-visitor", visitor, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 86400,
    })
    return result
  }
  try {
    const user = await getCurrentUser()
    const identity = createHash("sha256")
      .update(user ? `user:${user.id}` : `visitor:${visitor}`)
      .digest("hex")
    release = assistantLimiter.acquire(identity)
    if (!release)
      return withVisitor(
        json(
          {
            error:
              "Has alcanzado el límite de solicitudes o ya hay una en curso. Espera un minuto y reintenta.",
          },
          429
        )
      )
    const answer = await answerAssistant(messages, user?.id ?? null)
    return withVisitor(json({ message: answer }))
  } catch (error) {
    return withVisitor(
      json(
        {
          error:
            error instanceof AssistantError
              ? error.message
              : "No se pudo consultar la tienda. Puedes reintentar.",
        },
        error instanceof AssistantError ? error.status : 503
      )
    )
  } finally {
    release?.()
  }
}
