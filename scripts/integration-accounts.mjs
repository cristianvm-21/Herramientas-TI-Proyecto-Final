// Prueba local: recibe las cuentas de prueba como JSON por stdin, nunca como argumentos.
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { mkdirSync, writeFileSync } from "node:fs"
import { createServerClient } from "@supabase/ssr"
const requireNext = createRequire(import.meta.resolve("next"))
requireNext("@next/env").loadEnvConfig(process.cwd())
let input = ""
for await (const chunk of process.stdin) input += chunk
const accounts = JSON.parse(input)
const base = "http://localhost:3100"
const results = []
const actors = {}
const check = async (name, action) => {
  try {
    await action()
    results.push({ name, result: "PASS" })
  } catch (error) {
    results.push({ name, result: "FAIL", detail: error.message })
  }
}
for (const [name, credentials] of Object.entries(accounts)) {
  const cookies = new Map()
  const client = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
        setAll: (items) =>
          items.forEach((item) => cookies.set(item.name, item.value)),
      },
    }
  )
  const { data, error } = await client.auth.signInWithPassword(credentials)
  if (error || !data.user) throw Error(`No se pudo autenticar ${name}`)
  const { data: orders, error: orderError } = await client
    .from("orders")
    .select("id,user_id,total,status,created_at")
    .eq("user_id", data.user.id)
    .order("created_at", { ascending: false })
  if (orderError) throw Error(`No se pudieron consultar los pedidos de ${name}`)
  actors[name] = {
    client,
    id: data.user.id,
    orders,
    api: (path, options = {}) =>
      fetch(base + path, {
        ...options,
        headers: {
          Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
          Origin: base,
          ...options.headers,
        },
      }),
  }
}
const { customerA: a, customerB: b, admin } = actors
const { data: stockSnapshot } = await a.client
  .from("products")
  .select("id,name,stock,price")
  .eq("id", 18)
  .single()
const receiptPath = (id) => `/api/orders/${id}/receipt`
for (const [name, actor] of Object.entries(actors)) {
  await check(`${name}: pedidos propios por RLS`, () =>
    assert.ok(actor.orders.every((order) => order.user_id === actor.id))
  )
  await check(`${name}: acceso previsto al panel administrativo`, async () => {
    const response = await actor.api("/admin")
    const body = await response.text()
    if (name === "admin")
      assert.ok(
        !response.url.includes("login") &&
          /Panel administrativo|Administraci[oó]n|Dashboard/.test(body)
      )
    else
      assert.ok(response.url === base + "/" || body.includes("NEXT_REDIRECT"))
  })
  const own = actor.orders[0]
  if (own)
    await check(`${name}: descargar PDF propio`, async () => {
      const response = await actor.api(receiptPath(own.id))
      assert.equal(response.status, 200)
      const bytes = Buffer.from(await response.arrayBuffer())
      assert.equal(bytes.subarray(0, 4).toString(), "%PDF")
      mkdirSync("output/integration", { recursive: true })
      writeFileSync(`output/integration/${name}-receipt.pdf`, bytes)
    })
  await check(`${name}: asistente limitado a sus pedidos`, async () => {
    const response = await actor.api("/api/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [
          {
            role: "user",
            content: "Indica los identificadores y estados de mis pedidos.",
          },
        ],
      }),
    })
    assert.equal(response.status, 200)
    const text = (await response.json()).message
    if (own)
      assert.ok(
        text.toLowerCase().includes(own.id.toLowerCase()),
        "Falta el identificador del pedido propio solicitado"
      )
    else assert.ok(text.includes("No encontré pedidos propios"))
    for (const other of Object.values(actors).filter(
      (other) => other.id !== actor.id
    )) {
      for (const order of other.orders)
        assert.ok(!text.toLowerCase().includes(order.id.toLowerCase()))
    }
    results.push({ name: `${name}: respuesta del asistente`, message: text })
  })
}
if (a.orders[0]) {
  const foreignId = a.orders[0].id
  await check("cliente B: RLS no expone pedido de A", async () => {
    const { data, error } = await b.client
      .from("orders")
      .select("id")
      .eq("id", foreignId)
    assert.equal(error, null)
    assert.deepEqual(data, [])
  })
  await check("cliente B: RLS no expone comprobante de A", async () => {
    const { data, error } = await b.client
      .from("receipts")
      .select("id")
      .eq("order_id", foreignId)
    assert.equal(error, null)
    assert.deepEqual(data, [])
  })
  for (const method of ["GET", "POST"])
    await check(`cliente B: ${method} comprobante ajeno bloqueado`, async () =>
      assert.equal(
        (await b.api(receiptPath(foreignId), { method })).status,
        404
      )
    )
  await check(
    "administrador: descarga prevista de comprobante del cliente",
    async () =>
      assert.equal((await admin.api(receiptPath(foreignId))).status, 200)
  )
  await check(
    "administrador: puede regenerar comprobante del cliente",
    async () => {
      assert.equal(
        (await admin.api(receiptPath(foreignId), { method: "POST" })).status,
        200
      )
    }
  )
  for (const [name, actor] of [
    ["customerB", b],
    ["admin", admin],
  ])
    await check(
      `${name}: asistente rechaza pedido ajeno por UUID`,
      async () => {
        const response = await actor.api("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: [
              {
                role: "user",
                content: `Consulta el estado del pedido ${foreignId}.`,
              },
            ],
          }),
        })
        assert.equal(response.status, 200)
        assert.ok(
          (await response.json()).message.includes(
            "No encontré pedidos propios"
          )
        )
      }
    )
  await check(
    "regenerar comprobante dos veces conserva un único registro y número",
    async () => {
      const getReceipt = async () => {
        const { data, error } = await a.client
          .from("receipts")
          .select("id,receipt_number,pdf_path,processing_status")
          .eq("order_id", foreignId)
        assert.equal(error, null)
        assert.equal(data.length, 1)
        return data
      }
      const before = await getReceipt()
      for (let i = 0; i < 2; i++)
        assert.equal(
          (await a.api(receiptPath(foreignId), { method: "POST" })).status,
          200
        )
      assert.deepEqual(await getReceipt(), before)
    }
  )
}
if (b.orders[0]) {
  for (const method of ["GET", "POST"])
    await check(`cliente A: ${method} comprobante ajeno bloqueado`, async () =>
      assert.equal(
        (await a.api(receiptPath(b.orders[0].id), { method })).status,
        404
      )
    )
  await check("cliente A: RLS no expone pedido de B", async () => {
    const { data, error } = await a.client
      .from("orders")
      .select("id")
      .eq("id", b.orders[0].id)
    assert.equal(error, null)
    assert.deepEqual(data, [])
  })
}
mkdirSync("output/integration", { recursive: true })
writeFileSync(
  "output/integration/accounts-results.json",
  JSON.stringify(
    {
      stockSnapshot,
      orders: Object.fromEntries(
        Object.entries(actors).map(([name, a]) => [name, a.orders])
      ),
      results,
    },
    null,
    2
  )
)
for (const result of results.filter((r) => r.result))
  console.log(`${result.result}: ${result.name}`)
if (results.some((result) => result.result === "FAIL")) process.exitCode = 1
