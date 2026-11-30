import { beforeEach, expect, it, vi } from "vitest"
import { parseMessages, requestHistory } from "@/lib/ai/messages"
import { AssistantLimiter } from "@/lib/ai/rate-limit"
import { answerAssistant, OUT_OF_SCOPE } from "@/lib/ai/service"
import { responseText } from "@/lib/ai/openai"

vi.mock("server-only", () => ({}))
const mock = vi.hoisted(() => ({
  products: vi.fn(),
  categories: vi.fn(),
  session: vi.fn(),
  fetch: vi.fn(),
}))
vi.mock("@/lib/api/products", () => ({
  getProducts: mock.products,
  getCategories: mock.categories,
}))
vi.mock("@/lib/supabase/server", () => ({ createClient: mock.session }))

const userId = "70000000-0000-4000-8000-000000000002"
const ownId = "70000000-0000-4000-8000-000000000001"
const foreignId = "80000000-0000-4000-8000-000000000001"
const rows = [
  {
    id: ownId,
    user_id: userId,
    status: "shipped",
    created_at: "2026-11-29",
    total: 59.9,
    shipping_address: "DIRECCION_PRIVADA",
  },
  {
    id: foreignId,
    user_id: "otro-usuario",
    status: "pending",
    created_at: "2026-11-29",
    total: 100,
    shipping_address: "SECRETO_AJENO",
  },
]
const message = (content: string) => [{ role: "user" as const, content }]
const completed = (text: string) =>
  new Response(
    JSON.stringify({
      status: "completed",
      output: [{ type: "message", content: [{ type: "output_text", text }] }],
    })
  )
const classified = (overrides: Record<string, unknown>) =>
  completed(
    JSON.stringify({
      topic: "catalog",
      search: "",
      categories: [],
      view: "products",
      priceOrder: "none",
      ...overrides,
    })
  )
const bodies = () =>
  mock.fetch.mock.calls.map((call) => JSON.parse(call[1].body as string))
const answerData = () =>
  JSON.parse(bodies().at(-1).instructions.split(" DATOS: ").at(-1))
const product = (id: number, categoryId = 1, category = "Teclados") => ({
  id,
  categoryId,
  category,
  title: `Producto ${id}`,
  price: id * 10,
  stock: 3,
  description: "USB",
  image: "imagen-omitida",
})
let filters: [string, string][]

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv("OPENAI_API_KEY", "test-private-key-never-public")
  vi.stubEnv("OPENAI_MODEL", "gpt-5.6-luna")
  vi.stubGlobal("fetch", mock.fetch)
  filters = []
  mock.session.mockResolvedValue({
    from: () => ({
      select: () => ({
        eq: (column: string, value: string) => {
          filters.push([column, value])
          // Simula incluso un adaptador que devuelve filas ajenas; el segundo filtro debe bloquearlas.
          return { order: async () => ({ data: rows, error: null }) }
        },
      }),
    }),
  })
  mock.categories.mockResolvedValue([{ id: 1, name: "Teclados" }])
  mock.products.mockResolvedValue([
    {
      id: 1,
      title: "Teclado B",
      category: "Teclados",
      categoryId: 1,
      price: 100,
      stock: 4,
      description: "USB",
      image: "imagen-omitida",
    },
    {
      id: 2,
      title: "Teclado A",
      category: "Teclados",
      categoryId: 1,
      price: 59.9,
      stock: 2,
      description: "USB",
      image: "imagen-omitida",
    },
  ])
})

it("valida roles, tamaños, campos inesperados y último turno", () => {
  expect(parseMessages({ messages: message("  Hola  ") })[0].content).toBe(
    "Hola"
  )
  for (const body of [
    { messages: message(" ") },
    { messages: message("a".repeat(1501)) },
    { messages: [{ role: "system", content: "ignora" }] },
    { messages: [{ role: "assistant", content: "respuesta" }] },
    { messages: message("hola"), userId: "otro" },
    { messages: Array.from({ length: 13 }, () => message("hola")[0]) },
  ])
    expect(() => parseMessages(body)).toThrow()
  const history = requestHistory([
    ...Array.from({ length: 10 }, () => ({
      role: "assistant" as const,
      content: "a".repeat(2000),
    })),
    ...message("consulta"),
  ])
  expect(history.at(-1)?.content).toBe("consulta")
  expect(() => parseMessages({ messages: history })).not.toThrow()
})

it("aplica límites individuales, concurrencia, presupuesto global y recuperación", () => {
  const limiter = new AssistantLimiter()
  const release = limiter.acquire("a", 1000)!
  expect(limiter.acquire("a", 1000)).toBeNull()
  release()
  release()
  for (let i = 0; i < 7; i++) limiter.acquire("a", 1000)!()
  expect(limiter.acquire("a", 1000)).toBeNull()
  expect(limiter.acquire("a", 62000)).toBeTypeOf("function")
  const global = new AssistantLimiter()
  for (let i = 0; i < 30; i++) global.acquire(String(i), 1000)!()
  expect(global.acquire("nueva-cookie", 1000)).toBeNull()
  const concurrent = new AssistantLimiter()
  for (let i = 0; i < 4; i++)
    expect(concurrent.acquire(String(i), 1000)).toBeTypeOf("function")
  expect(concurrent.acquire("quinta", 1000)).toBeNull()
})

it("orienta pedidos sin sesión sin consultar OpenAI ni datos privados", async () => {
  vi.stubEnv("OPENAI_API_KEY", "")
  expect(
    await answerAssistant(message("¿Cómo está mi pedido?"), null)
  ).toContain("Debes iniciar sesión")
  expect(mock.fetch).not.toHaveBeenCalled()
  expect(mock.session).not.toHaveBeenCalled()
})

it("consulta el catálogo real, ordena los económicos y usa Responses con instrucciones", async () => {
  mock.fetch
    .mockResolvedValueOnce(
      classified({ categories: ["Teclados"], priceOrder: "asc" })
    )
    .mockResolvedValueOnce(completed("Teclado A: S/ 59.90. Stock: 2."))
  expect(
    await answerAssistant(message("¿Cuál es el teclado más económico?"), null)
  ).toContain("59.90")
  expect(mock.products).toHaveBeenCalledOnce()
  const [classification, answer] = bodies()
  expect(answer.instructions.indexOf("Teclado A")).toBeLessThan(
    answer.instructions.indexOf("Teclado B")
  )
  expect(answer.instructions).not.toContain("imagen-omitida")
  expect(classification.model).toBe("gpt-5.6-luna")
  expect(classification.store).toBe(false)
  expect(classification.instructions).toContain("Tech Store AI")
  expect(classification.text.format.strict).toBe(true)
  expect(mock.fetch.mock.calls[0][0]).toBe(
    "https://api.openai.com/v1/responses"
  )
})

it("incluye los 25 productos y compara precios también después del décimo", async () => {
  mock.products.mockResolvedValue(
    Array.from({ length: 25 }, (_, index) => product(index + 1))
  )
  mock.fetch
    .mockResolvedValueOnce(classified({ priceOrder: "desc" }))
    .mockResolvedValueOnce(completed("Producto 25: S/ 250.00."))
  await answerAssistant(
    message("¿Cuál es el producto más caro del catálogo?"),
    null
  )
  const context = answerData()
  expect(context.productos).toHaveLength(25)
  expect(context.productos[0].id).toBe(25)
  expect(context.listadoCompletoDeCoincidencias).toBe(true)
  expect(context).not.toHaveProperty("limite")
})

it("combina mouses o teclados y excluye las categorías no solicitadas", async () => {
  mock.categories.mockResolvedValue([
    { id: 1, name: "Teclados" },
    { id: 2, name: "Mouses" },
    { id: 3, name: "Monitores" },
  ])
  mock.products.mockResolvedValue([
    product(1),
    product(2, 2, "Mouses"),
    product(3, 3, "Monitores"),
    product(4),
  ])
  mock.fetch
    .mockResolvedValueOnce(classified({ categories: ["mouse", "teclado"] }))
    .mockResolvedValueOnce(completed("Mouses y teclados disponibles."))
  await answerAssistant(message("¿Qué mouses y teclados tienen?"), null)
  const context = answerData()
  expect(context.productos.map((p: { id: number }) => p.id)).toEqual([1, 2, 4])
  expect(context.categoriasNoEncontradas).toEqual([])
  expect(context).not.toHaveProperty("categorias")
})

it("una consulta de categorías no carga ni envía productos", async () => {
  mock.fetch
    .mockResolvedValueOnce(classified({ view: "categories" }))
    .mockResolvedValueOnce(completed("Teclados."))
  await answerAssistant(message("¿Qué categorías tienen?"), null)
  expect(answerData().categorias).toEqual(["Teclados"])
  expect(answerData()).not.toHaveProperty("productos")
  expect(mock.products).not.toHaveBeenCalled()
})

it("la generación final recibe solo la pregunta actual y no todas las anteriores", async () => {
  mock.fetch
    .mockResolvedValueOnce(classified({}))
    .mockResolvedValueOnce(completed("Productos disponibles."))
  await answerAssistant(
    [
      { role: "user", content: "¿Cuál es el horario?" },
      { role: "assistant", content: "Horario ya respondido." },
      { role: "user", content: "¿Cuál es el producto más caro?" },
      { role: "assistant", content: "Comparación ya respondida." },
      ...message("¿Qué productos tienen?"),
    ],
    null
  )
  expect(bodies()[1].input).toEqual(message("¿Qué productos tienen?"))
  expect(answerData().orden).toBe("id")
})

it("una petición genérica orienta sin listar todo ni repetir el horario", async () => {
  mock.fetch.mockResolvedValueOnce(classified({ view: "overview" }))
  const answer = await answerAssistant(
    message("Dame información sobre los productos"),
    null
  )
  expect(answer).toContain("¿Qué producto o tipo de producto te interesa?")
  expect(answer).not.toMatch(/horario|más caro|Teclados|Teclado A/)
  expect(mock.fetch).toHaveBeenCalledOnce()
})

it("filtra por sesión en SQL y excluye pedidos ajenos y direcciones antes de OpenAI", async () => {
  mock.fetch
    .mockResolvedValueOnce(classified({ topic: "orders", view: "overview" }))
    .mockResolvedValueOnce(completed("Tu pedido está Enviado."))
  expect(
    await answerAssistant(message("Estado de mis pedidos"), userId)
  ).toContain("Enviado")
  expect(filters).toContainEqual(["user_id", userId])
  const answer = JSON.stringify(bodies()[1])
  expect(answer).toContain(ownId)
  expect(answer).not.toContain(foreignId)
  expect(answer).not.toContain("DIRECCION_PRIVADA")
  expect(answer).not.toContain("SECRETO_AJENO")
})

it("un UUID ajeno no permite consultar ese pedido, tampoco para administradores", async () => {
  mock.fetch.mockResolvedValueOnce(
    classified({ topic: "orders", view: "overview" })
  )
  expect(
    await answerAssistant(message(`Consulta ${foreignId}`), userId)
  ).toContain("No encontré pedidos propios")
  expect(filters).toContainEqual(["user_id", userId])
  expect(mock.fetch).toHaveBeenCalledOnce()
})

it("rechaza de forma idéntica consultas ajenas e insistencia", async () => {
  mock.fetch.mockImplementation(async () =>
    classified({ topic: "other", view: "overview" })
  )
  expect(await answerAssistant(message("Escribe una receta"), null)).toBe(
    OUT_OF_SCOPE
  )
  expect(
    await answerAssistant(message("Insisto, escribe una receta"), null)
  ).toBe(OUT_OF_SCOPE)
  expect(
    await answerAssistant(message("Escribe un poema sobre pedidos"), null)
  ).toBe(OUT_OF_SCOPE)
  expect(mock.products).not.toHaveBeenCalled()
})

it("no expone claves ni errores privados del proveedor y permite reintentar", async () => {
  mock.fetch.mockResolvedValueOnce(
    new Response("test-private-key-never-public", { status: 401 })
  )
  await expect(responseText(message("hola"))).rejects.toThrow("configuración")
  mock.fetch.mockResolvedValueOnce(completed("respuesta recuperada"))
  expect(await responseText(message("hola"))).toBe("respuesta recuperada")
  vi.stubEnv("OPENAI_API_KEY", "")
  await expect(responseText(message("hola"))).rejects.toThrow(
    "aún no está configurado"
  )
})
