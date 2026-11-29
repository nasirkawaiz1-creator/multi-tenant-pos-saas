"use client";

export interface BillLineItem {
  id: string;
  code: string;
  name: string;
  qty: number;
  netPrice: number;
  total: number;
}

function escapeHtml(value: string | number): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildPdfInvoiceHtml(params: {
  storeName: string;
  storeAddress: string;
  storePhone: string;
  invoiceNo: string;
  invoiceDate: string;
  customerName: string;
  customerAddress: string;
  items: BillLineItem[];
  subtotal: number;
  grandTotal: number;
}): string {
  const rowsHtml = params.items
    .map(
      (item, idx) => `
      <tr style="background:${idx % 2 === 1 ? "#f9fafb" : "#ffffff"};">
        <td style="border:1px solid #4b5563;padding:7px 8px;">${escapeHtml(item.code || "-")}</td>
        <td style="border:1px solid #4b5563;padding:7px 8px;">${escapeHtml(item.name)}</td>
        <td style="border:1px solid #4b5563;padding:7px 8px;text-align:center;">${item.qty.toFixed(2)}</td>
        <td style="border:1px solid #4b5563;padding:7px 8px;text-align:right;">${item.netPrice.toFixed(2)}</td>
        <td style="border:1px solid #4b5563;padding:7px 8px;text-align:right;">${item.total.toFixed(2)}</td>
      </tr>`
    )
    .join("");

  const contactLine = [params.storeAddress, params.storePhone ? `Ph: ${params.storePhone}` : ""]
    .filter(Boolean)
    .join(" | ");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Invoice ${escapeHtml(params.invoiceNo)}</title>
</head>
<body style="font-family:Arial,Helvetica,sans-serif;margin:0;padding:20px;color:#111827;">
  <div style="max-width:820px;margin:0 auto;border:1.5px solid #111827;padding:20px;">
    <div style="text-align:right;font-size:12px;color:#4b5563;">Page 1 of 1</div>
    <div style="text-align:center;border-bottom:2px solid #111827;padding-bottom:10px;margin-bottom:14px;">
      <div style="font-size:24px;font-weight:800;text-transform:uppercase;">${escapeHtml(params.storeName || "Store Invoice")}</div>
      ${contactLine ? `<div style="font-size:12px;color:#374151;margin-top:4px;">${escapeHtml(contactLine)}</div>` : ""}
    </div>

    <table style="width:100%;border-collapse:collapse;margin-bottom:14px;font-size:13px;">
      <tr>
        <td style="border:1px solid #374151;padding:7px 10px;width:62%;"><strong>Customer Name:</strong> ${escapeHtml(params.customerName || "Walk-in Customer")}</td>
        <td style="border:1px solid #374151;padding:7px 10px;width:38%;"><strong>Inv No:</strong> ${escapeHtml(params.invoiceNo)}</td>
      </tr>
      <tr>
        <td style="border:1px solid #374151;padding:7px 10px;"><strong>Address:</strong> ${escapeHtml(params.customerAddress || "-")}</td>
        <td style="border:1px solid #374151;padding:7px 10px;"><strong>Inv Date:</strong> ${escapeHtml(params.invoiceDate)}</td>
      </tr>
    </table>

    <table style="width:100%;border-collapse:collapse;margin-bottom:14px;font-size:13px;">
      <thead>
        <tr style="background:#1f2937;color:#ffffff;">
          <th style="border:1px solid #1f2937;padding:8px;text-align:left;width:16%;">Item Code</th>
          <th style="border:1px solid #1f2937;padding:8px;text-align:left;width:42%;">Product(s)</th>
          <th style="border:1px solid #1f2937;padding:8px;text-align:center;width:10%;">Qty</th>
          <th style="border:1px solid #1f2937;padding:8px;text-align:right;width:15%;">Net Price</th>
          <th style="border:1px solid #1f2937;padding:8px;text-align:right;width:17%;">Total</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <div style="display:flex;justify-content:space-between;gap:16px;align-items:flex-start;">
      <div dir="rtl" style="flex:1;text-align:right;font-size:14px;line-height:1.8;background:#f9fafb;border:1px solid #d1d5db;padding:10px 12px;">
        مال ملتے ہی چیک کر لیں، بعد میں کمی کی کوئی ذمہ داری نہیں ہوگی۔<br/>
        نوٹ: ٹوٹ پھوٹ کی کوئی ذمہ داری نہیں ہے۔
      </div>
      <table style="width:240px;border-collapse:collapse;font-size:13px;">
        <tr>
          <td style="border:1px solid #374151;padding:7px 10px;background:#f3f4f6;"><strong>Subtotal</strong></td>
          <td style="border:1px solid #374151;padding:7px 10px;text-align:right;font-weight:700;">Rs. ${params.subtotal.toFixed(2)}</td>
        </tr>
        <tr style="background:#111827;color:#ffffff;">
          <td style="border:1px solid #111827;padding:7px 10px;"><strong>Total</strong></td>
          <td style="border:1px solid #111827;padding:7px 10px;text-align:right;font-weight:800;">Rs. ${params.grandTotal.toFixed(2)}</td>
        </tr>
      </table>
    </div>
  </div>
</body>
</html>`;
}
