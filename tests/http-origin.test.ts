import { expect, it } from "vitest"
import { hasSameOrigin } from "@/lib/http/origin"

it("acepta el Host público aunque Next use el puerto interno del contenedor", () => {
  const request = new Request("http://0.0.0.0:3000/api/assistant", {
    headers: { host: "localhost:3100", origin: "http://localhost:3100" },
  })
  expect(hasSameOrigin(request)).toBe(true)
})

it("rechaza orígenes ajenos, otro puerto, otro protocolo y ausencia de Origin", () => {
  for (const origin of [
    "https://ajeno.test",
    "http://localhost:3200",
    "https://localhost:3100",
    "null",
    "",
  ]) {
    expect(
      hasSameOrigin(
        new Request("http://0.0.0.0:3000/api/assistant", {
          headers: { host: "localhost:3100", origin },
        })
      )
    ).toBe(false)
  }
})

it("no confía en un X-Forwarded-Host enviado por el cliente", () => {
  expect(
    hasSameOrigin(
      new Request("http://localhost:3100/api/assistant", {
        headers: {
          host: "localhost:3100",
          origin: "http://ajeno.test",
          "x-forwarded-host": "ajeno.test",
        },
      })
    )
  ).toBe(false)
})
