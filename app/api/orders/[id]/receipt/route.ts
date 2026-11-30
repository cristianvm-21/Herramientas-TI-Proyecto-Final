import {
  downloadReceipt,
  ensureReceipt,
  ReceiptError,
} from "@/lib/receipts/service"
import { hasSameOrigin } from "@/lib/http/origin"

export const runtime = "nodejs"

function failure(error: unknown) {
  return Response.json(
    {
      message:
        error instanceof ReceiptError
          ? error.message
          : "El comprobante puede reintentarse más tarde.",
    },
    {
      status: error instanceof ReceiptError ? error.status : 503,
      headers: { "Cache-Control": "private, no-store" },
    }
  )
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const { bytes, number } = await downloadReceipt(id)
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="' + number + '.pdf"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch (error) {
    return failure(error)
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!hasSameOrigin(request))
    return Response.json({ message: "Origen no permitido." }, { status: 403 })
  try {
    const { id } = await params
    const receipt = await ensureReceipt(id, true)
    return Response.json(
      { message: "Comprobante disponible.", number: receipt.number },
      { headers: { "Cache-Control": "private, no-store" } }
    )
  } catch (error) {
    return failure(error)
  }
}
