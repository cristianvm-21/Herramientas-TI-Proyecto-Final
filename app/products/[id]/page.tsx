import { notFound } from "next/navigation"

import { ProductDetailContent } from "@/components/products/product-detail-content"
import { getProductById } from "@/lib/api/products"

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const productId = Number(id)
  if (!/^\d+$/.test(id)) notFound()

  const result = await getProductById(productId)
    .then((product) => ({ product, isNotFound: product === null }))
    .catch(() => ({ product: null, isNotFound: false }))

  if (result.isNotFound) notFound()
  return <ProductDetailContent productId={productId} initialProduct={result.product} />
}
