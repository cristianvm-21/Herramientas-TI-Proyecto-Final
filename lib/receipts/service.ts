import "server-only"
import { createClient } from "@/lib/supabase/server"
import { createPrivateClient } from "@/lib/supabase/private"
import { generateReceiptPdf } from "./pdf"
import {
  receiptPath,
  receiptNumber,
  type ReceiptOrder,
  type ReceiptRow,
  type ReceiptLine,
} from "./model"

export class ReceiptError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message)
  }
}

async function authorizedOrder(orderId: string) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      orderId
    )
  )
    throw new ReceiptError(404, "Pedido no disponible.")
  const session = await createClient()
  const {
    data: { user },
    error: authError,
  } = await session.auth.getUser()
  if (authError || !user)
    throw new ReceiptError(401, "Inicia sesión para consultar el comprobante.")
  const { data, error } = await session
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .maybeSingle()
  if (error) throw new ReceiptError(503, "No se pudo consultar el pedido.")
  if (!data) throw new ReceiptError(404, "Pedido no disponible.")
  const order = data as ReceiptOrder
  if (order.user_id !== user.id) {
    const { data: profile, error: profileError } = await session
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle()
    if (profileError || profile?.role !== "admin")
      throw new ReceiptError(404, "Pedido no disponible.")
  }
  return { order, session }
}

export async function ensureReceipt(orderId: string, regenerate = false) {
  // La propiedad o el rol se comprueban con la sesión antes de crear el cliente privado.
  const { order, session } = await authorizedOrder(orderId)
  const { data: lines, error: linesError } = await session
    .from("order_items")
    .select("product_name,quantity,unit_price,subtotal")
    .eq("order_id", orderId)
    .order("created_at")
    .order("id")
  if (linesError || !lines?.length)
    throw new ReceiptError(503, "No se pudo consultar el detalle de la venta.")
  const privateClient = createPrivateClient()
  const { error: insertError } = await privateClient.from("receipts").upsert(
    {
      order_id: order.id,
      subtotal: order.total,
      total: order.total,
      currency: order.currency,
    },
    { onConflict: "order_id", ignoreDuplicates: true }
  )
  if (insertError)
    throw new ReceiptError(503, "No se pudo emitir el comprobante.")
  const { data, error } = await privateClient
    .from("receipts")
    .select("*")
    .eq("order_id", orderId)
    .single()
  if (error || !data)
    throw new ReceiptError(503, "No se pudo recuperar el comprobante.")
  const receipt = data as ReceiptRow
  const path = receiptPath(order, receipt)
  if (receipt.pdf_path && receipt.pdf_path !== path)
    throw new ReceiptError(503, "La ruta del comprobante requiere revisión.")
  const bucket = privateClient.storage.from("receipts")
  const existing = await bucket.download(path)
  if (existing.error || regenerate) {
    const pdf = await generateReceiptPdf(order, lines as ReceiptLine[], receipt)
    // Solo una regeneración explícita sustituye un PDF ya existente.
    const uploaded = await bucket.upload(path, pdf, {
      contentType: "application/pdf",
      upsert: regenerate && !existing.error,
    })
    if (uploaded.error) {
      const recovered = await bucket.download(path)
      if (recovered.error || regenerate)
        throw new ReceiptError(
          503,
          "El pedido está registrado. La generación del comprobante puede reintentarse."
        )
    }
  }
  if (!receipt.pdf_path) {
    const { error: updateError } = await privateClient
      .from("receipts")
      .update({ pdf_path: path })
      .eq("id", receipt.id)
    if (updateError)
      throw new ReceiptError(
        503,
        "El archivo está guardado. Reintenta para completar su registro."
      )
  }
  return { number: receiptNumber(receipt.receipt_number), path }
}

export async function downloadReceipt(orderId: string) {
  const { order, session } = await authorizedOrder(orderId)
  const { data, error } = await session
    .from("receipts")
    .select("*")
    .eq("order_id", orderId)
    .maybeSingle()
  if (error) throw new ReceiptError(503, "No se pudo consultar el comprobante.")
  if (!data?.pdf_path)
    throw new ReceiptError(
      409,
      "El PDF todavía no está disponible. Reintenta su generación."
    )
  const receipt = data as ReceiptRow
  const path = receiptPath(order, receipt)
  if (receipt.pdf_path !== path)
    throw new ReceiptError(503, "Ruta de comprobante inválida.")
  const { data: file, error: fileError } = await createPrivateClient()
    .storage.from("receipts")
    .download(path)
  if (fileError || !file)
    throw new ReceiptError(
      409,
      "El PDF requiere recuperación. Reintenta su generación."
    )
  return {
    bytes: new Uint8Array(await file.arrayBuffer()),
    number: receiptNumber(receipt.receipt_number),
  }
}
