"use client"

import { CreditCard, LockKeyhole } from "lucide-react"
import { useState, useRef, type FormEvent } from "react"
import { useRouter } from "next/navigation"

import { createOrder, refreshCheckout } from "@/app/checkout/order-actions"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  getEmptyPaymentDetails,
  validatePaymentDetails,
  type PaymentDetails,
  type PaymentField,
} from "@/lib/payment/validation"
import { useCartStore } from "@/stores/cart-store"
import type { ShippingDetails } from "@/lib/checkout/shipping"
import type { CartItem } from "@/types/cart"

type PaymentFormProps = {
  shipping: ShippingDetails
  userId: string
  items: CartItem[]
  isShippingComplete: boolean
}

export function PaymentForm({
  items,
  isShippingComplete,
  shipping,
  userId,
}: PaymentFormProps) {
  const [paymentDetails, setPaymentDetails] = useState<PaymentDetails>(() => ({
    cardholderName: "CLIENTE DE PRUEBA",
    cardNumber: "4242424242424242",
    expirationDate: "12/99",
    cvv: "123",
  }))
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<PaymentField, string>>
  >({})
  const [message, setMessage] = useState<string>()
  const [isProcessing, setIsProcessing] = useState(false)
  const submitting = useRef(false)
  const router = useRouter()
  const isDisabled = !isShippingComplete || isProcessing

  function updateField(field: PaymentField, value: string) {
    setPaymentDetails((current) => ({ ...current, [field]: value }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    setMessage(undefined)
    const validation = validatePaymentDetails(paymentDetails)

    if (!validation.isValid) {
      setFieldErrors(validation.fieldErrors)
      return
    }

    if (!isShippingComplete) {
      setMessage("Completa y guarda los datos de entrega antes de continuar.")
      return
    }

    setFieldErrors({})
    setIsProcessing(true)
    submitting.current = true

    try {
      const fingerprint = JSON.stringify({
        items: items
          .map((i) => ({
            id: i.productId,
            quantity: i.quantity,
            price: i.price,
          }))
          .sort((a, b) => a.id - b.id),
        shipping,
      })
      const key = "tech-store-checkout-" + userId
      const saved = sessionStorage.getItem(key)
      let intent: { fingerprint: string; requestId: string } | null = saved
        ? JSON.parse(saved)
        : null
      if (!intent || intent.fingerprint !== fingerprint) {
        const refreshed = await refreshCheckout(items)
        if (!refreshed.items) {
          setMessage(refreshed.message)
          return
        }
        const updated = refreshed.items
        if (
          JSON.stringify(useCartStore.getState().items) !==
          JSON.stringify(items)
        ) {
          setMessage(
            "El carrito cambió durante la revisión. Vuelve a confirmar."
          )
          return
        }
        useCartStore.setState({ items: updated })
        if (updated.some((i) => i.quantity > i.stock)) {
          setMessage(
            "Stock insuficiente o producto no disponible. Ajusta las cantidades en el carrito."
          )
          return
        }
        if (
          updated.some(
            (i, index) =>
              i.price !== items[index].price ||
              (items[index].stock !== undefined &&
                i.stock !== items[index].stock)
          )
        ) {
          setMessage(
            "Las condiciones cambiaron. Revisa los importes y el stock actualizados y pulsa Confirmar nuevamente para aceptarlos."
          )
          return
        }
        intent = { fingerprint, requestId: crypto.randomUUID() }
        sessionStorage.setItem(key, JSON.stringify(intent))
      }
      const result = await createOrder(intent.requestId, items, shipping)
      if (!result.orderId && !result.retryable) sessionStorage.removeItem(key)

      if (!result.orderId) {
        setMessage(
          result.message ??
            "No se pudo registrar tu pedido. Inténtalo nuevamente."
        )
        return
      }

      setPaymentDetails(getEmptyPaymentDetails())
      sessionStorage.removeItem("tech-store-checkout-" + userId)
      useCartStore.setState((state) => ({
        items: state.items.flatMap((item) => {
          const purchased = items.find((i) => i.productId === item.productId)
          const remaining = item.quantity - (purchased?.quantity ?? 0)
          return remaining > 0 ? [{ ...item, quantity: remaining }] : []
        }),
      }))
      router.push(`/checkout/confirmation/${result.orderId}`)
    } catch {
      setMessage("No se pudo registrar tu pedido. Inténtalo nuevamente.")
    } finally {
      submitting.current = false
      setIsProcessing(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {message && (
        <Alert className="border-destructive/30">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}
      {!isShippingComplete && (
        <Alert className="border-warning/30">
          <AlertDescription>
            Guarda todos los datos de entrega para habilitar el pago simulado.
          </AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <label htmlFor="cardholderName" className="text-sm font-medium">
          Nombre del titular
        </label>
        <Input
          readOnly
          id="cardholderName"
          value={paymentDetails.cardholderName}
          onChange={(event) =>
            updateField("cardholderName", event.target.value)
          }
          autoComplete="off"
          disabled={isDisabled}
          aria-invalid={Boolean(fieldErrors.cardholderName)}
          required
        />
        {fieldErrors.cardholderName && (
          <p className="text-sm text-destructive">
            {fieldErrors.cardholderName}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <label htmlFor="cardNumber" className="text-sm font-medium">
          Número de tarjeta
        </label>
        <div className="relative">
          <CreditCard
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            readOnly
            id="cardNumber"
            value={paymentDetails.cardNumber}
            onChange={(event) => updateField("cardNumber", event.target.value)}
            inputMode="numeric"
            autoComplete="off"
            maxLength={19}
            className="pl-9"
            disabled={isDisabled}
            aria-invalid={Boolean(fieldErrors.cardNumber)}
            required
          />
        </div>
        {fieldErrors.cardNumber && (
          <p className="text-sm text-destructive">{fieldErrors.cardNumber}</p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor="expirationDate" className="text-sm font-medium">
            Vencimiento
          </label>
          <Input
            readOnly
            id="expirationDate"
            value={paymentDetails.expirationDate}
            onChange={(event) =>
              updateField("expirationDate", event.target.value)
            }
            inputMode="numeric"
            autoComplete="off"
            placeholder="MM/AA"
            maxLength={5}
            disabled={isDisabled}
            aria-invalid={Boolean(fieldErrors.expirationDate)}
            required
          />
          {fieldErrors.expirationDate && (
            <p className="text-sm text-destructive">
              {fieldErrors.expirationDate}
            </p>
          )}
        </div>
        <div className="space-y-2">
          <label htmlFor="cvv" className="text-sm font-medium">
            CVV
          </label>
          <div className="relative">
            <LockKeyhole
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              readOnly
              id="cvv"
              value={paymentDetails.cvv}
              onChange={(event) => updateField("cvv", event.target.value)}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              className="pl-9"
              disabled={isDisabled}
              aria-invalid={Boolean(fieldErrors.cvv)}
              required
            />
          </div>
          {fieldErrors.cvv && (
            <p className="text-sm text-destructive">{fieldErrors.cvv}</p>
          )}
        </div>
      </div>

      <Button type="submit" className="w-full" disabled={isDisabled}>
        {isProcessing
          ? "Procesando pago simulado..."
          : "Confirmar pago simulado"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Datos ficticios de prueba. El formulario no solicita datos bancarios
        reales.
      </p>
    </form>
  )
}
