import type {
  ReceiptOrder,
  ReceiptRow,
  ReceiptLine,
} from "@/lib/receipts/model"

export const exampleOrder: ReceiptOrder = {
  id: "70000000-0000-4000-8000-000000000001",
  user_id: "70000000-0000-4000-8000-000000000002",
  total: 837.8,
  currency: "PEN",
  shipping_name: "Cliente de prueba",
  shipping_address: "Av. Los Olivos 123",
  shipping_district: "Los Olivos",
  shipping_province: "Lima",
  shipping_department: "Lima",
}
export const exampleLines: ReceiptLine[] = [
  {
    product_name: "Apple AirPods",
    quantity: 1,
    unit_price: 499,
    subtotal: 499,
  },
  {
    product_name: "Logitech K120",
    quantity: 2,
    unit_price: 59.9,
    subtotal: 119.8,
  },
  {
    product_name: "Logitech G502",
    quantity: 1,
    unit_price: 219,
    subtotal: 219,
  },
]
export const exampleReceipt: ReceiptRow = {
  id: "70000000-0000-4000-8000-000000000003",
  receipt_number: 1,
  order_id: exampleOrder.id,
  issued_at: "2026-11-29T17:00:00Z",
  subtotal: 837.8,
  total: 837.8,
  currency: "PEN",
  pdf_path: null,
  processing_status: "pending",
}
