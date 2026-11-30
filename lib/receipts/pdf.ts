import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib"
import siteConfig from "@/site.config.mjs"
import {
  receiptNumber,
  type ReceiptLine,
  type ReceiptOrder,
  type ReceiptRow,
} from "./model"

export async function generateReceiptPdf(
  order: ReceiptOrder,
  lines: ReceiptLine[],
  receipt: ReceiptRow
) {
  const cents = (value: number | string) => Math.round(Number(value) * 100)
  if (
    !lines.length ||
    receipt.order_id !== order.id ||
    receipt.currency !== order.currency ||
    cents(receipt.total) !== cents(order.total) ||
    cents(receipt.subtotal) !== cents(order.total) ||
    lines.some(
      (l) =>
        !Number.isSafeInteger(l.quantity) ||
        l.quantity < 1 ||
        cents(l.subtotal) !== cents(l.unit_price) * l.quantity
    ) ||
    lines.reduce((sum, l) => sum + cents(l.subtotal), 0) !== cents(order.total)
  ) {
    throw new Error("Los importes históricos del comprobante no coinciden.")
  }
  const pdf = await PDFDocument.create()
  // El total del pedido ya incluye IGV; el subtotal mostrado es la base imponible.
  const subtotalBeforeIgv = Math.round(cents(order.total) / 1.18) / 100
  const igv = (cents(order.total) - cents(subtotalBeforeIgv)) / 100
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const blue = rgb(37 / 255, 99 / 255, 235 / 255)
  const ink = rgb(0.06, 0.09, 0.16)
  const muted = rgb(0.32, 0.4, 0.52)
  const border = rgb(0.78, 0.83, 0.9)
  const white = rgb(1, 1, 1)
  const width = 595.28,
    height = 841.89,
    margin = 36,
    right = width - margin
  const number = receiptNumber(receipt.receipt_number)
  const date = new Intl.DateTimeFormat("es-PE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "America/Lima",
  }).format(new Date(receipt.issued_at))
  const amount = (v: number | string) => Number(v).toFixed(2)
  const money = (v: number | string) =>
    (order.currency === "PEN" ? "S/ " : "US$ ") + amount(v)
  // Helvetica conserva los caracteres españoles. Otros símbolos se sustituyen
  // de manera explícita si no pertenecen al juego de caracteres de la fuente.
  function text(value: string) {
    return [...value.normalize("NFC").replace(/[\r\n\t]/g, " ")]
      .map((c) => {
        try {
          regular.encodeText(c)
          return c
        } catch {
          return "?"
        }
      })
      .join("")
  }
  function wrap(value: string, max: number, size = 9) {
    const output: string[] = []
    let line = ""
    for (const char of text(value)) {
      if (regular.widthOfTextAtSize(line + char, size) > max && line) {
        const split = line.lastIndexOf(" ")
        if (split > 0) {
          output.push(line.slice(0, split))
          line = line.slice(split + 1)
        } else {
          output.push(line)
          line = ""
        }
      }
      line += char
    }
    if (line) output.push(line)
    return output
  }
  let page: PDFPage
  let y = 0
  function draw(
    value: string,
    x: number,
    top: number,
    size = 9,
    color = ink,
    strong = false
  ) {
    page.drawText(text(value), {
      x,
      y: height - top - size,
      size,
      font: strong ? bold : regular,
      color,
    })
  }
  function rule(top: number, x = margin, end = right) {
    page.drawLine({
      start: { x, y: height - top },
      end: { x: end, y: height - top },
      thickness: 0.6,
      color: border,
    })
  }
  function header() {
    page = pdf.addPage([width, height])
    draw(siteConfig.name, margin, 28, 21, blue, true)
    draw("Tienda de productos tecnológicos", margin, 55, 9, muted)
    draw("Av. Comercio Tecnológico 456, Lima", margin, 70, 9, muted)
    page.drawRectangle({
      x: right - 150,
      y: height - 80,
      width: 150,
      height: 54,
      borderWidth: 0.6,
      borderColor: border,
      color: white,
    })
    draw("COMPROBANTE DE VENTA", right - 138, 37, 9)
    draw(number, right - 138, 57, 12, ink, true)
    rule(100)
    draw("Pedido: " + order.id, margin, 108, 8, muted)
    draw("DATOS DEL CLIENTE", margin, 137, 9, muted)
    const customer = [
      order.shipping_name,
      order.shipping_address,
      order.shipping_district +
        ", " +
        order.shipping_province +
        ", " +
        order.shipping_department,
    ].flatMap((v) => wrap(v, 245))
    customer.forEach((line, index) => draw(line, margin, 156 + index * 13))
    draw("DATOS DE LA COMPRA", 320, 137, 9, muted)
    draw("Fecha de emisión: " + date, 320, 156)
    draw("Moneda: " + order.currency, 320, 171)
    draw("Pago: Tarjeta", 320, 186)
    y = Math.max(229, 169 + customer.length * 13)
    tableHeader()
  }
  function tableHeader() {
    page.drawRectangle({
      x: margin,
      y: height - y - 25,
      width: right - margin,
      height: 25,
      color: blue,
    })
    draw("Producto", margin + 7, y + 7, 9, white, true)
    draw("Cant.", 320, y + 7, 9, white, true)
    draw("P. Unit.", 398, y + 7, 9, white, true)
    draw("Importe", right - 44, y + 7, 9, white, true)
    y += 25
  }
  header()
  for (const line of lines) {
    const parts = wrap(line.product_name, 267)
    let first = true
    while (parts.length) {
      if (y + 30 > height - 115) header()
      const count = Math.max(1, Math.floor((height - 115 - y - 14) / 13))
      const block = parts.splice(0, count)
      const rowHeight = Math.max(30, block.length * 13 + 14)
      block.forEach((part, i) => draw(part, margin + 7, y + 8 + i * 13))
      if (first) {
        draw(String(line.quantity), 331, y + 8)
        const unit = amount(line.unit_price),
          total = amount(line.subtotal)
        draw(unit, 435 - regular.widthOfTextAtSize(unit, 9), y + 8)
        draw(total, right - 6 - regular.widthOfTextAtSize(total, 9), y + 8)
      }
      y += rowHeight
      rule(y)
      first = false
    }
  }
  if (y + 124 > height - 115) header()
  y += 26
  draw("Subtotal", right - 160, y, 10, muted)
  draw(
    money(subtotalBeforeIgv),
    right - regular.widthOfTextAtSize(money(subtotalBeforeIgv), 10),
    y,
    10
  )
  draw("IGV", right - 160, y + 24, 10, muted)
  draw(
    money(igv),
    right - regular.widthOfTextAtSize(money(igv), 10),
    y + 24,
    10
  )
  rule(y + 50, right - 160)
  draw("TOTAL", right - 160, y + 66, 12, ink, true)
  draw(
    money(receipt.total),
    right - bold.widthOfTextAtSize(money(receipt.total), 12),
    y + 66,
    12,
    blue,
    true
  )
  for (const [index, p] of pdf.getPages().entries()) {
    page = p
    rule(height - 89)
    const footer = [
      "Gracias por tu compra",
      "Comprobante simulado.",
      "Sin validez tributaria.",
    ]
    footer.forEach((line, i) =>
      draw(
        line,
        (width - regular.widthOfTextAtSize(line, i ? 8 : 10)) / 2,
        height - 69 + i * 15,
        i ? 8 : 10,
        i ? muted : ink
      )
    )
    draw(
      "Página " + (index + 1) + " de " + pdf.getPageCount(),
      margin,
      height - 20,
      7,
      muted
    )
  }
  pdf.setTitle("Comprobante de venta " + number)
  pdf.setAuthor(siteConfig.name)
  pdf.setCreationDate(new Date(receipt.issued_at))
  return pdf.save()
}
