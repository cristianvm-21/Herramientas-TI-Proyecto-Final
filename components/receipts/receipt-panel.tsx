import { createClient } from "@/lib/supabase/server"
import { ReceiptControls } from "./receipt-controls"

export async function ReceiptPanel({ orderId }: { orderId: string }) {
  const session = await createClient()
  const { data, error } = await session
    .from("receipts")
    .select("pdf_path")
    .eq("order_id", orderId)
    .maybeSingle()
  return (
    <ReceiptControls
      orderId={orderId}
      available={!error && Boolean(data?.pdf_path)}
    />
  )
}
