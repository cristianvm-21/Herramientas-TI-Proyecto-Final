import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { getCategories, getProductById, getProducts, getProductsByCategory } from "@/lib/api/products"

const projectUrl = "https://catalog.example.test"
const publishableKey = "sb_publishable_catalog_test"
const productRow = {
  id: 7,
  name: "Monitor de prueba",
  description: "Pantalla de 24 pulgadas.",
  price: "259.90",
  stock: 0,
  image_url: `${projectUrl}/storage/v1/object/public/product-images/monitor.webp`,
  category_id: 3,
  categories: { name: "Monitores" },
}

function mockDataApi(data: unknown, status = 200) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(data, { status }))
  vi.stubGlobal("fetch", fetch)
  return fetch
}

describe("catálogo de Supabase", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", projectUrl)
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", publishableKey)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it("solicita únicamente productos activos y convierte los campos del catálogo", async () => {
    const fetch = mockDataApi([productRow])
    await expect(getProducts()).resolves.toEqual([{
      id: 7,
      title: productRow.name,
      description: productRow.description,
      price: 259.9,
      stock: 0,
      image: productRow.image_url,
      categoryId: 3,
      category: "Monitores",
    }])

    const [input, init] = fetch.mock.calls[0]!
    const url = new URL(String(input))
    expect(url.pathname).toBe("/rest/v1/products")
    expect(url.searchParams.get("active")).toBe("eq.true")
    expect(url.searchParams.get("select")).toContain("categories!inner(name)")
    expect(url.searchParams.get("order")).toBe("id.asc")
    expect(new Headers(init?.headers).get("apikey")).toBe(publishableKey)
  })

  it("busca por identificador y devuelve null cuando la API devuelve cero filas", async () => {
    const fetch = mockDataApi([])
    await expect(getProductById(12)).resolves.toBeNull()
    const url = new URL(String(fetch.mock.calls[0]?.[0]))
    expect(url.searchParams.get("id")).toBe("eq.12")
    expect(url.searchParams.get("active")).toBe("eq.true")
  })

  it("devuelve un producto existente con un precio numérico", async () => {
    mockDataApi([{ ...productRow, price: 259.9 }])
    await expect(getProductById(7)).resolves.toMatchObject({ id: 7, price: 259.9 })
  })

  it("lista las categorías por nombre", async () => {
    const categories = [{ id: 3, name: "Monitores" }]
    const fetch = mockDataApi(categories)
    await expect(getCategories()).resolves.toEqual(categories)
    const url = new URL(String(fetch.mock.calls[0]?.[0]))
    expect(url.pathname).toBe("/rest/v1/categories")
    expect(url.searchParams.get("order")).toBe("name.asc")
  })

  it("aplica el filtro de categoría junto con el de productos activos", async () => {
    const fetch = mockDataApi([productRow])
    await expect(getProductsByCategory(3)).resolves.toMatchObject([{ categoryId: 3 }])
    const url = new URL(String(fetch.mock.calls[0]?.[0]))
    expect(url.searchParams.get("category_id")).toBe("eq.3")
    expect(url.searchParams.get("active")).toBe("eq.true")
  })

  it("descarta identificadores fuera del rango de PostgreSQL sin consultar la API", async () => {
    const fetch = mockDataApi([])
    await expect(getProductById(2_147_483_648)).resolves.toBeNull()
    await expect(getProductsByCategory(-1)).resolves.toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })

  it("distingue un fallo de Supabase de un catálogo sin resultados", async () => {
    mockDataApi({ code: "42501", message: "permission denied" }, 403)
    await expect(getProducts()).rejects.toThrow("No se pudo cargar el catálogo.")
  })

  it("rechaza un precio que no representa un importe", async () => {
    mockDataApi([{ ...productRow, price: "NaN" }])
    await expect(getProducts()).rejects.toThrow("El precio del producto no es válido.")
  })
})
