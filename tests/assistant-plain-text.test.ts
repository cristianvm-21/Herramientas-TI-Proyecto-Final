import { expect, it } from "vitest"
import { assistantPlainText } from "@/lib/ai/messages"

it("elimina los marcadores de negrita conservando producto, precio y stock", () => {
  expect(
    assistantPlainText(
      "El producto más económico es el **Logitech M185**, a **S/ 49.90**. Tiene **35 unidades disponibles**."
    )
  ).toBe(
    "El producto más económico es el Logitech M185, a S/ 49.90. Tiene 35 unidades disponibles."
  )
})

it("conserva texto normal, saltos de línea y asteriscos individuales", () => {
  expect(
    assistantPlainText("Logitech M185\nS/ 49.90\n* Stock referencial")
  ).toBe("Logitech M185\nS/ 49.90\n* Stock referencial")
})
