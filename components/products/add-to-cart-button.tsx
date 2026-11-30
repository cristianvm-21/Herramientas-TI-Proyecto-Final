"use client"

import { ShoppingCart } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useCartStore } from "@/stores/cart-store"
import type { Product } from "@/types/product"

type AddToCartButtonProps = {
  product: Product
  quantity?: number
  className?: string
}

export function AddToCartButton({
  product,
  quantity = 1,
  className,
}: AddToCartButtonProps) {
  const knownQuantity = useCartStore(
    (state) =>
      state.items.find((i) => i.productId === product.id)?.quantity ?? 0
  )
  const unavailable = knownQuantity + quantity > product.stock
  const addItem = useCartStore((state) => state.addItem)

  return (
    <Button
      type="button"
      className={className}
      disabled={unavailable}
      onClick={() =>
        addItem(
          {
            productId: product.id,
            title: product.title,
            image: product.image,
            price: product.price,
            stock: product.stock,
          },
          quantity
        )
      }
    >
      <ShoppingCart aria-hidden="true" />
      {product.stock === 0
        ? "Agotado"
        : unavailable
          ? "Límite de stock"
          : "Agregar al carrito"}
    </Button>
  )
}
