import { beforeEach, describe, expect, it, vi } from "vitest"
import { buildOrderRequest, checkoutError } from "@/lib/checkout/order-request"
import { formatCurrency } from "@/lib/formatters"
import { useCartStore } from "@/stores/cart-store"
import { createOrder } from "@/app/checkout/order-actions"

vi.mock("@/lib/receipts/service", () => ({ ensureReceipt: mocks.receipt }))
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  getUser: vi.fn(),
  receipt: vi.fn(),
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: mocks.rpc,
    auth: { getUser: mocks.getUser },
  }),
}))
const shipping = {
  firstName: "Ana",
  lastName: "Pérez",
  department: "Lima",
  province: "Lima",
  district: "Lince",
  address: "Calle de prueba 1",
}
const items = [
  {
    productId: 1,
    title: "Equipo",
    image: "https://example.test/image",
    price: 150,
    stock: 3,
    quantity: 2,
  },
]
const id = "01234567-1234-4234-8234-012345678901"

describe("checkout", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getUser.mockResolvedValue({ data: { user: { id: "customer" } } })
    mocks.rpc.mockResolvedValue({ data: "order-1", error: null })
    mocks.receipt.mockResolvedValue({})
    useCartStore.setState({ items: [] })
  })
  it("conserva el éxito de la compra si falla el comprobante", async () => {
    mocks.receipt.mockRejectedValueOnce(new Error("storage offline"))
    await expect(createOrder(id, items, shipping)).resolves.toMatchObject({
      orderId: "order-1",
      receiptPending: true,
    })
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
  })
  it("envía solo IDs y cantidades en p_items y compara el precio aceptado", async () => {
    await expect(createOrder(id, items, shipping)).resolves.toMatchObject({
      orderId: "order-1",
    })
    expect(mocks.rpc).toHaveBeenCalledWith(
      "create_order",
      expect.objectContaining({
        p_request_id: id,
        p_items: [{ product_id: 1, quantity: 2 }],
        p_expected_prices: { "1": 150 },
      })
    )
    expect(mocks.rpc.mock.calls[0][1]).not.toHaveProperty("p_total")
  })
  it("mantiene la clave en un reintento de conexión", async () => {
    mocks.rpc.mockRejectedValueOnce(new Error("network"))
    await expect(createOrder(id, items, shipping)).resolves.toMatchObject({
      retryable: true,
    })
    await createOrder(id, items, shipping)
    expect(mocks.rpc.mock.calls.map((c) => c[1].p_request_id)).toEqual([id, id])
  })
  it("rechaza sesiones expiradas antes de la RPC", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } })
    expect((await createOrder(id, items, shipping)).message).toContain("sesión")
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
  it.each(["22023", "23505", "P0001", "PGRST202"])(
    "explica el error %s",
    async (code) => {
      mocks.rpc.mockResolvedValue({ error: { code }, data: null })
      expect(await createOrder(id, items, shipping)).toMatchObject({
        message: checkoutError(code),
        retryable: false,
      })
    }
  )
  it("rechaza fracciones y datos de entrega incompletos", () => {
    expect(
      buildOrderRequest(id, [{ ...items[0], quantity: 1.5 }], shipping)
    ).toBeNull()
    expect(
      buildOrderRequest(id, items, { ...shipping, address: "" })
    ).toBeNull()
  })
  it("limita adiciones acumuladas al stock conocido", () => {
    useCartStore.getState().addItem(items[0], 2)
    useCartStore.getState().addItem(items[0], 2)
    expect(useCartStore.getState().items[0].quantity).toBe(2)
    useCartStore.getState().increaseQuantity(1)
    useCartStore.getState().increaseQuantity(1)
    expect(useCartStore.getState().items[0].quantity).toBe(3)
  })
  it("formatea la moneda persistida PEN y el histórico USD", () => {
    expect(formatCurrency(150, "PEN")).toMatch(/S\/.*150/)
    expect(formatCurrency(150, "USD")).not.toContain("S/")
  })
})
