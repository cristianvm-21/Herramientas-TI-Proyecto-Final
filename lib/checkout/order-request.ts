import type { CartItem } from "@/types/cart"
import { normalizeOrderRequestItems } from "@/lib/orders/order-creation"
import {
  validateShippingDetails,
  type ShippingDetails,
} from "@/lib/checkout/shipping"

export function buildOrderRequest(
  requestId: string,
  items: CartItem[],
  shipping: ShippingDetails
) {
  const normalized = normalizeOrderRequestItems(
    items.map((i) => ({ productId: i.productId, quantity: i.quantity }))
  )
  const address = validateShippingDetails(shipping)
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      requestId
    ) ||
    !normalized ||
    !address.isValid
  )
    return null
  if (items.some((i) => !Number.isFinite(i.price) || i.price < 0)) return null
  return {
    p_request_id: requestId,
    p_shipping_name: address.values.firstName + " " + address.values.lastName,
    p_shipping_department: address.values.department,
    p_shipping_province: address.values.province,
    p_shipping_district: address.values.district,
    p_shipping_address: address.values.address,
    p_items: normalized
      .sort((a, b) => a.productId - b.productId)
      .map((i) => ({ product_id: i.productId, quantity: i.quantity })),
    p_expected_prices: Object.fromEntries(
      items.map((i) => [i.productId, i.price])
    ),
  }
}

export function checkoutError(code?: string) {
  if (code === "42501" || code === "PGRST301")
    return "Tu sesión expiró. Inicia sesión nuevamente."
  if (code === "P0001")
    return "El precio cambió. Actualiza las condiciones y confirma nuevamente."
  if (code === "22023")
    return "Producto no disponible, stock insuficiente o datos inválidos. Revisa tu carrito."
  if (code === "23505")
    return "La solicitud ya se utilizó con otros datos. Revisa el pedido antes de continuar."
  if (code === "PGRST202")
    return "La base de datos requiere la migración del checkout."
  return "No se pudo confirmar la respuesta. Reintenta con el mismo pedido."
}
