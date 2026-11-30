import { beforeEach, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { POST } from "@/app/api/assistant/route"

vi.mock("server-only", () => ({}))
const mock = vi.hoisted(() => ({
  user: vi.fn(),
  answer: vi.fn(),
  acquire: vi.fn(),
  release: vi.fn(),
}))
vi.mock("@/lib/auth", () => ({ getCurrentUser: mock.user }))
vi.mock("@/lib/ai/service", () => ({ answerAssistant: mock.answer }))
vi.mock("@/lib/ai/rate-limit", () => ({
  assistantLimiter: { acquire: mock.acquire },
}))

function request(body: unknown, origin = "http://localhost:3000") {
  return new NextRequest("http://localhost:3000/api/assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json", origin },
    body: JSON.stringify(body),
  })
}
const conversation = { messages: [{ role: "user", content: "Mis pedidos" }] }

beforeEach(() => {
  vi.clearAllMocks()
  mock.user.mockResolvedValue(null)
  mock.answer.mockResolvedValue("Debes iniciar sesión")
  mock.acquire.mockReturnValue(mock.release)
})

it("deriva la identidad de la sesión del servidor y rechaza identificadores del cliente", async () => {
  mock.user.mockResolvedValue({ id: "sesion-autenticada" })
  const response = await POST(request(conversation))
  expect(response.status).toBe(200)
  expect(mock.answer).toHaveBeenCalledWith(
    conversation.messages,
    "sesion-autenticada"
  )
  expect(response.headers.get("cache-control")).toBe("no-store")
  expect(response.headers.get("set-cookie")).toContain("HttpOnly")
  expect(mock.release).toHaveBeenCalledOnce()
  expect(
    (await POST(request({ ...conversation, userId: "ajeno" }))).status
  ).toBe(400)
})

it("procesa visitantes sin atribuirles la identidad de otro usuario", async () => {
  const response = await POST(request(conversation))
  expect(response.status).toBe(200)
  expect(mock.answer).toHaveBeenCalledWith(conversation.messages, null)
  expect(await response.json()).toEqual({ message: "Debes iniciar sesión" })
})

it("bloquea orígenes externos y cuerpos excesivos antes de consultar servicios", async () => {
  expect(
    (await POST(request(conversation, "https://sitio-ajeno.test"))).status
  ).toBe(403)
  expect(
    (
      await POST(
        request({ messages: [{ role: "user", content: "a".repeat(22000) }] })
      )
    ).status
  ).toBe(400)
  expect(mock.answer).not.toHaveBeenCalled()
  expect(mock.user).not.toHaveBeenCalled()
})

it("responde 429 con Retry-After sin llamar a OpenAI", async () => {
  mock.acquire.mockReturnValue(null)
  const response = await POST(request(conversation))
  expect(response.status).toBe(429)
  expect(response.headers.get("retry-after")).toBe("60")
  expect(mock.answer).not.toHaveBeenCalled()
})

it("libera el límite incluso con error y oculta detalles internos", async () => {
  mock.answer.mockRejectedValue(new Error("SECRETO_INTERNO"))
  const response = await POST(request(conversation))
  expect(response.status).toBe(503)
  expect(JSON.stringify(await response.json())).not.toContain("SECRETO_INTERNO")
  expect(mock.release).toHaveBeenCalledOnce()
})
