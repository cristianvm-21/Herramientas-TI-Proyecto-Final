import { beforeEach, expect, it, vi } from "vitest"
import { requireAdmin, requireUser } from "@/lib/auth"
import { getOrderDetailsForUser } from "@/lib/supabase/orders"

const mock = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
}))
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error("redirect:" + path)
  },
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mock.getUser },
    from: mock.from,
  }),
}))
beforeEach(() => {
  vi.clearAllMocks()
  mock.getUser.mockResolvedValue({ data: { user: { id: "buyer" } } })
  const query = {
    select: () => query,
    eq: mock.eq,
    maybeSingle: mock.maybeSingle,
  }
  mock.eq.mockReturnValue(query)
  mock.from.mockReturnValue(query)
})
it("redirige al visitante anónimo al acceso con retorno al checkout", async () => {
  mock.getUser.mockResolvedValue({ data: { user: null } })
  await expect(requireUser("/checkout")).rejects.toThrow(
    "redirect:/login?next=%2Fcheckout"
  )
})
it("rechaza el acceso administrativo del cliente", async () => {
  mock.maybeSingle.mockResolvedValue({ data: { role: "customer" } })
  await expect(requireAdmin()).rejects.toThrow("redirect:/")
})
it("permite el administrador autorizado", async () => {
  mock.maybeSingle.mockResolvedValue({ data: { role: "admin" } })
  await expect(requireAdmin()).resolves.toEqual({ id: "buyer" })
})
it("restringe el detalle por usuario y devuelve null para un pedido ajeno", async () => {
  mock.maybeSingle.mockResolvedValue({ data: null, error: null })
  await expect(
    getOrderDetailsForUser("buyer", "foreign-order")
  ).resolves.toBeNull()
  expect(mock.eq).toHaveBeenCalledWith("user_id", "buyer")
  expect(mock.eq).toHaveBeenCalledWith("id", "foreign-order")
})
