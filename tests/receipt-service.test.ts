import { beforeEach, expect, it, vi } from "vitest"
import { ensureReceipt, downloadReceipt } from "@/lib/receipts/service"
import { exampleOrder, exampleLines, exampleReceipt } from "./fixtures/receipt"

vi.mock("server-only", () => ({}))
const mock = vi.hoisted(() => ({ session: vi.fn(), privileged: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: mock.session }))
vi.mock("@/lib/supabase/private", () => ({
  createPrivateClient: mock.privileged,
}))

let receipt: typeof exampleReceipt | null
let files: Map<string, Uint8Array>
let failUpload: boolean
let failUpdate: boolean
let userId: string | null
let role: string
let issueCount: number
beforeEach(() => {
  vi.clearAllMocks()
  receipt = null
  files = new Map()
  failUpload = false
  failUpdate = false
  userId = exampleOrder.user_id
  role = "customer"
  issueCount = 0
  const sessionQuery = (table: string) => {
    const query = {
      select: () => query,
      eq: () => query,
      order: () => query,
      maybeSingle: async () => ({
        data:
          table === "orders"
            ? exampleOrder
            : table === "profiles"
              ? { role }
              : receipt,
        error: null,
      }),
      then: (resolve: (v: unknown) => unknown) =>
        Promise.resolve({ data: exampleLines, error: null }).then(resolve),
    }
    return query
  }
  mock.session.mockImplementation(async () => ({
    auth: {
      getUser: async () => ({
        data: { user: userId ? { id: userId } : null },
        error: null,
      }),
    },
    from: sessionQuery,
  }))
  mock.privileged.mockImplementation(() => ({
    from: () => ({
      upsert: async () => {
        if (!receipt) {
          receipt = { ...exampleReceipt }
          issueCount++
        }
        return { error: null }
      },
      select: () => ({
        eq: () => ({ single: async () => ({ data: receipt, error: null }) }),
      }),
      update: ({ pdf_path }: { pdf_path: string }) => ({
        eq: async () => {
          if (!failUpdate && receipt) receipt.pdf_path = pdf_path
          return { error: failUpdate ? { message: "update failed" } : null }
        },
      }),
    }),
    storage: {
      from: () => ({
        download: async (path: string) =>
          files.has(path)
            ? { data: new Blob([Buffer.from(files.get(path)!)]), error: null }
            : { data: null, error: { message: "missing" } },
        upload: async (
          path: string,
          bytes: Uint8Array,
          options?: { upsert?: boolean }
        ) => {
          if (failUpload) return { error: { message: "unavailable" } }
          if (files.has(path) && !options?.upsert)
            return { error: { message: "exists" } }
          files.set(path, bytes)
          return { error: null }
        },
      }),
    },
  }))
})
it("emite una vez y reutiliza número, archivo y estado administrativo", async () => {
  const first = await ensureReceipt(exampleOrder.id)
  expect(await ensureReceipt(exampleOrder.id)).toEqual(first)
  expect(issueCount).toBe(1)
  expect(files.size).toBe(1)
  expect(receipt!.processing_status).toBe("pending")
  const downloaded = await downloadReceipt(exampleOrder.id)
  expect(Buffer.from(downloaded.bytes).subarray(0, 4).toString()).toBe("%PDF")
})
it("regenera explícitamente el PDF sin renumerar ni cambiar el estado administrativo", async () => {
  const first = await ensureReceipt(exampleOrder.id)
  receipt!.processing_status = "processed"
  files.set(first.path, new Uint8Array([1, 2, 3]))
  expect(await ensureReceipt(exampleOrder.id, true)).toEqual(first)
  expect(Buffer.from(files.get(first.path)!).subarray(0, 4).toString()).toBe(
    "%PDF"
  )
  expect(issueCount).toBe(1)
  expect(receipt!.processing_status).toBe("processed")
})
it("reutiliza un único objeto durante dos generaciones simultáneas", async () => {
  const [first, second] = await Promise.all([
    ensureReceipt(exampleOrder.id),
    ensureReceipt(exampleOrder.id),
  ])
  expect(first).toEqual(second)
  expect(files.size).toBe(1)
  expect(issueCount).toBe(1)
})
it("permite recuperarse de un error de Storage sin renumerar", async () => {
  failUpload = true
  await expect(ensureReceipt(exampleOrder.id)).rejects.toThrow("reintentarse")
  failUpload = false
  expect((await ensureReceipt(exampleOrder.id)).number).toBe("TS-000001")
  expect(issueCount).toBe(1)
})
it("recupera un archivo guardado si falló actualizar pdf_path", async () => {
  failUpdate = true
  await expect(ensureReceipt(exampleOrder.id)).rejects.toThrow("guardado")
  failUpdate = false
  await ensureReceipt(exampleOrder.id)
  expect(issueCount).toBe(1)
  expect(files.size).toBe(1)
})
it("rechaza visitantes antes de crear el cliente privado", async () => {
  userId = null
  await expect(ensureReceipt(exampleOrder.id)).rejects.toMatchObject({
    status: 401,
  })
  expect(mock.privileged).not.toHaveBeenCalled()
})
it("rechaza pedidos ajenos incluso si una consulta devuelve la fila", async () => {
  userId = "70000000-0000-4000-8000-000000000099"
  await expect(ensureReceipt(exampleOrder.id)).rejects.toMatchObject({
    status: 404,
  })
  await expect(downloadReceipt(exampleOrder.id)).rejects.toMatchObject({
    status: 404,
  })
  expect(mock.privileged).not.toHaveBeenCalled()
})
it("permite la recuperación administrativa autorizada", async () => {
  userId = "70000000-0000-4000-8000-000000000099"
  role = "admin"
  await expect(ensureReceipt(exampleOrder.id)).resolves.toMatchObject({
    number: "TS-000001",
  })
})
it("informa si el PDF aún falta sin generar otro desde GET", async () => {
  await expect(downloadReceipt(exampleOrder.id)).rejects.toMatchObject({
    status: 409,
  })
  expect(issueCount).toBe(0)
})
it("conserva el estado de automatización durante la recuperación del PDF", async () => {
  await ensureReceipt(exampleOrder.id)
  receipt!.processing_status = "processed"
  files.clear()
  await ensureReceipt(exampleOrder.id)
  expect(receipt!.processing_status).toBe("processed")
  expect(issueCount).toBe(1)
})
