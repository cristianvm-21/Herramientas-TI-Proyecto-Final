import { describe, expect, it } from "vitest"
import { PDFDocument } from "pdf-lib"
import { execFileSync, spawnSync } from "node:child_process"
import { mkdirSync, writeFileSync, unlinkSync } from "node:fs"
import { generateReceiptPdf } from "@/lib/receipts/pdf"
import { receiptNumber, receiptPath } from "@/lib/receipts/model"
import { exampleOrder, exampleLines, exampleReceipt } from "./fixtures/receipt"

const hasPoppler = !spawnSync("pdftotext", ["-v"]).error
describe("PDF de comprobantes", () => {
  it.skipIf(!hasPoppler)(
    "extrae subtotal e IGV que suman el total de 10796.00",
    async () => {
      const bytes = await generateReceiptPdf(
        { ...exampleOrder, total: 10796 },
        [
          {
            product_name: "Producto de prueba",
            quantity: 1,
            unit_price: 10796,
            subtotal: 10796,
          },
        ],
        { ...exampleReceipt, total: 10796, subtotal: 10796 }
      )
      mkdirSync("tmp/pdfs", { recursive: true })
      const path = "tmp/pdfs/igv-test.pdf"
      writeFileSync(path, bytes)
      const text = execFileSync("pdftotext", ["-layout", path, "-"], {
        encoding: "utf8",
      })
      expect(text).toMatch(/Subtotal\s+S\/\s+9149\.15/)
      expect(text).toMatch(/IGV\s+S\/\s+1646\.85/)
      expect(text.indexOf("IGV")).toBeGreaterThan(text.indexOf("Subtotal"))
      expect(text.indexOf("IGV")).toBeLessThan(text.indexOf("TOTAL"))
      expect(text).toMatch(/TOTAL\s+S\/\s+10796\.00/)
    }
  )
  it("conserva correlativos y rutas deterministas", () => {
    expect(receiptNumber(1)).toBe("TS-000001")
    expect(receiptNumber("1000000")).toBe("TS-1000000")
    expect(receiptPath(exampleOrder, exampleReceipt)).toBe(
      exampleOrder.user_id + "/TS-000001.pdf"
    )
  })
  it("genera un A4 válido con texto e importes históricos", async () => {
    const bytes = await generateReceiptPdf(
      exampleOrder,
      exampleLines,
      exampleReceipt
    )
    const pdf = await PDFDocument.load(bytes)
    expect(pdf.getPageCount()).toBe(1)
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.28)
    expect(pdf.getPage(0).getHeight()).toBeCloseTo(841.89)
    if (process.env.GENERATE_RECEIPT_EXAMPLE === "1") {
      mkdirSync("output/pdf", { recursive: true })
      writeFileSync("output/pdf/tech-store-example.pdf", bytes)
    }
  })
  it("rechaza totales inconsistentes", async () => {
    await expect(
      generateReceiptPdf(
        { ...exampleOrder, total: 1 },
        exampleLines,
        exampleReceipt
      )
    ).rejects.toThrow("históricos")
  })
  it.skipIf(!hasPoppler)(
    "extrae español, moneda y todas las líneas de un documento multipágina",
    async () => {
      const lines = Array.from({ length: 80 }, (_, i) => ({
        product_name:
          "Audífonos edición española número " +
          i +
          " - " +
          "descripción técnica extensa ".repeat(i === 0 ? 150 : 4),
        quantity: 2,
        unit_price: 10,
        subtotal: 20,
      }))
      const bytes = await generateReceiptPdf(
        { ...exampleOrder, total: 1600 },
        lines,
        { ...exampleReceipt, total: 1600, subtotal: 1600 }
      )
      expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(1)
      mkdirSync("tmp/pdfs", { recursive: true })
      const path = "tmp/pdfs/multipage-test.pdf"
      writeFileSync(path, bytes)
      const text = execFileSync("pdftotext", ["-layout", path, "-"], {
        encoding: "utf8",
      })
      if (process.env.GENERATE_RECEIPT_EXAMPLE !== "1") unlinkSync(path)
      expect(text).toContain("Audífonos edición española número 79")
      expect(text).toContain("TS-000001")
      expect(text).toContain("1600.00")
      expect(text).toContain("Pago: Tarjeta")
      expect(text).toContain("Sin validez tributaria.")
      for (const page of text.split("\f").filter((value) => value.trim())) {
        expect(page).toContain("Av. Comercio Tecnológico 456, Lima")
        expect(page).not.toContain("Pago simulado")
        const pageLines = page
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
        const footer = pageLines.indexOf("Gracias por tu compra")
        expect(pageLines.slice(footer, footer + 3)).toEqual([
          "Gracias por tu compra",
          "Comprobante simulado.",
          "Sin validez tributaria.",
        ])
      }
    }
  )
  it.skipIf(!hasPoppler)(
    "extrae las cifras del ejemplo y respeta USD",
    async () => {
      mkdirSync("tmp/pdfs", { recursive: true })
      const path = "tmp/pdfs/usd-test.pdf"
      const bytes = await generateReceiptPdf(
        { ...exampleOrder, currency: "USD" },
        exampleLines,
        { ...exampleReceipt, currency: "USD" }
      )
      writeFileSync(path, bytes)
      const text = execFileSync("pdftotext", ["-layout", path, "-"], {
        encoding: "utf8",
      })
      unlinkSync(path)
      for (const token of ["Apple AirPods", "119.80", "837.80", "US$", "USD"])
        expect(text).toContain(token)
      expect(text).toContain("Av. Comercio Tecnológico 456, Lima")
      expect(
        text.indexOf("Av. Comercio Tecnológico 456, Lima")
      ).toBeGreaterThan(text.indexOf("Tienda de productos tecnológicos"))
      expect(text).toContain("Pago: Tarjeta")
      expect(text).not.toContain("Pago simulado")
      expect(text).not.toContain("Comprobante simulado con fines académicos.")
    }
  )
})
