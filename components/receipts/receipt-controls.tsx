"use client"

import { useRef, useState } from "react"
import { Download, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"

export function ReceiptControls({
  orderId,
  available,
}: {
  orderId: string
  available: boolean
}) {
  const [ready, setReady] = useState(available)
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const active = useRef(false)
  const url = "/api/orders/" + encodeURIComponent(orderId) + "/receipt"
  async function retry() {
    if (active.current) return
    active.current = true
    setBusy(true)
    setMessage("")
    try {
      const response = await fetch(url, { method: "POST" })
      const data = await response.json()
      if (!response.ok)
        setMessage(data.message ?? "Inténtalo nuevamente más tarde.")
      if (response.ok) setReady(true)
    } catch {
      setMessage(
        "No se pudo conectar. El pedido sigue registrado y puedes reintentar."
      )
    } finally {
      active.current = false
      setBusy(false)
    }
  }
  async function download() {
    if (active.current) return
    active.current = true
    setBusy(true)
    setMessage("")
    try {
      const response = await fetch(url, { cache: "no-store" })
      if (!response.ok) {
        const data = await response.json()
        setMessage(data.message)
        setReady(false)
        return
      }
      const blob = await response.blob()
      const href = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = href
      link.download =
        response.headers
          .get("Content-Disposition")
          ?.match(/filename="([^"]+)"/)?.[1] ?? "comprobante.pdf"
      link.click()
      setTimeout(() => URL.revokeObjectURL(href), 1000)
    } catch {
      setMessage(
        "No se pudo descargar. Puedes reintentar sin repetir la compra."
      )
    } finally {
      active.current = false
      setBusy(false)
    }
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-col items-start gap-2">
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={() => void retry()}
        >
          <RefreshCw aria-hidden="true" />
          {busy ? "Generando..." : "Generar comprobante"}
        </Button>
        <Button
          type="button"
          variant="default"
          className="bg-[#047857] text-white hover:bg-[#065F46]"
          disabled={!ready || busy}
          onClick={() => void download()}
        >
          <Download aria-hidden="true" />
          Descargar comprobante
        </Button>
      </div>
      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
    </div>
  )
}
