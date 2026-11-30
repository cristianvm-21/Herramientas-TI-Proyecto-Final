export type ReceiptRow = {
  id: string
  receipt_number: number | string
  order_id: string
  issued_at: string
  subtotal: number | string
  total: number | string
  currency: "PEN" | "USD"
  pdf_path: string | null
  processing_status: "pending" | "processed" | "failed"
}

export type ReceiptOrder = {
  id: string
  user_id: string
  currency: "PEN" | "USD"
  total: number | string
  shipping_name: string
  shipping_address: string
  shipping_district: string
  shipping_province: string
  shipping_department: string
}

export type ReceiptLine = {
  product_name: string
  quantity: number
  unit_price: number | string
  subtotal: number | string
}

export function receiptNumber(number: number | string) {
  if (typeof number === "number" && !Number.isSafeInteger(number))
    throw new Error("Numeración fuera de rango.")
  const value = BigInt(number)
  if (value < BigInt(1)) throw new Error("Numeración inválida.")
  return "TS-" + value.toString().padStart(6, "0")
}

export function receiptPath(order: ReceiptOrder, receipt: ReceiptRow) {
  if (!/^[0-9a-f-]{36}$/i.test(order.user_id))
    throw new Error("Propietario inválido.")
  return order.user_id + "/" + receiptNumber(receipt.receipt_number) + ".pdf"
}
