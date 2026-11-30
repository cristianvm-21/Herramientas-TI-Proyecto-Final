"use server"

import { ensureReceipt } from "@/lib/receipts/service"
import { createClient } from "@/lib/supabase/server"
import { buildOrderRequest, checkoutError } from "@/lib/checkout/order-request"
import type { ShippingDetails } from "@/lib/checkout/shipping"
import type { CartItem } from "@/types/cart"

export async function refreshCheckout(items: CartItem[]) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { message: "Inicia sesión para continuar." }
  const ids = items.map((i) => i.productId)
  const { data, error } = await supabase
    .from("products")
    .select("id,name,image_url,price,stock,active")
    .in("id", ids)
  if (error || !data)
    return {
      message: "No se pudo actualizar el catálogo. Inténtalo nuevamente.",
    }
  const products = new Map(data.map((p) => [p.id, p]))
  const updated = items.map((item) => {
    const p = products.get(item.productId)
    return {
      ...item,
      title: p?.name ?? item.title,
      image: p?.image_url ?? item.image,
      price: p ? Number(p.price) : item.price,
      stock: p?.active ? p.stock : 0,
    }
  })
  return { items: updated }
}

export async function createOrder(
  requestId: string,
  items: CartItem[],
  shipping: ShippingDetails
) {
  try {
    const request = buildOrderRequest(requestId, items, shipping)
    if (!request)
      return {
        message: "Datos de entrega o cantidades no válidos.",
        retryable: false,
      }
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user)
      return {
        message: "Tu sesión expiró. Inicia sesión nuevamente.",
        retryable: true,
      }
    const { data, error } = await supabase.rpc("create_order", request)
    if (error)
      return {
        message: checkoutError(error.code),
        retryable: !["22023", "P0001", "23505", "PGRST202"].includes(
          error.code
        ),
      }
    if (typeof data !== "string")
      return { message: checkoutError(), retryable: true }
    let receiptPending = false
    try {
      await ensureReceipt(data)
    } catch {
      receiptPending = true
    }
    return { orderId: data, receiptPending }
  } catch {
    return { message: checkoutError(), retryable: true }
  }
}
