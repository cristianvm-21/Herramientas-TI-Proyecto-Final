import { createClient } from "@supabase/supabase-js"

import type { Category, Product } from "@/types/product"

const productFields = "id, name, description, price, stock, image_url, category_id, categories!inner(name)"

type ProductRow = {
  id: number
  name: string
  description: string
  price: number | string
  stock: number
  image_url: string
  category_id: number
  categories: { name: string }
}

function createCatalogClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

  if (!url || !key) {
    throw new Error("Falta la configuración pública de Supabase.")
  }

  return createClient(url, key, {
    accessToken: async () => null,
  })
}

function toProduct(row: ProductRow): Product {
  const price = Number(row.price)

  if (!Number.isFinite(price) || price < 0 || (typeof row.price === "string" && !row.price.trim())) {
    throw new Error("El precio del producto no es válido.")
  }

  return {
    id: row.id,
    title: row.name,
    description: row.description,
    price,
    stock: row.stock,
    image: row.image_url,
    categoryId: row.category_id,
    category: row.categories.name,
  }
}

function selectActiveProducts() {
  return createCatalogClient().from("products").select(productFields).eq("active", true)
}

export async function getProducts(): Promise<Product[]> {
  const { data, error } = await selectActiveProducts()
    .order("id")
    .overrideTypes<ProductRow[], { merge: false }>()

  if (error) throw new Error("No se pudo cargar el catálogo.", { cause: error })
  return data.map(toProduct)
}

export async function getProductById(id: number): Promise<Product | null> {
  if (!isCatalogId(id)) return null

  const { data, error } = await selectActiveProducts()
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<ProductRow | null, { merge: false }>()

  if (error) throw new Error("No se pudo cargar el producto.", { cause: error })
  return data ? toProduct(data) : null
}

export async function getCategories(): Promise<Category[]> {
  const { data, error } = await createCatalogClient()
    .from("categories")
    .select("id, name")
    .order("name")
    .overrideTypes<Category[], { merge: false }>()

  if (error) throw new Error("No se pudieron cargar las categorías.", { cause: error })
  return data
}

export async function getProductsByCategory(categoryId: number): Promise<Product[]> {
  if (!isCatalogId(categoryId)) return []

  const { data, error } = await selectActiveProducts()
    .eq("category_id", categoryId)
    .order("id")
    .overrideTypes<ProductRow[], { merge: false }>()

  if (error) throw new Error("No se pudieron cargar los productos de la categoría.", { cause: error })
  return data.map(toProduct)
}

function isCatalogId(id: number) {
  return Number.isInteger(id) && id > 0 && id <= 2_147_483_647
}
