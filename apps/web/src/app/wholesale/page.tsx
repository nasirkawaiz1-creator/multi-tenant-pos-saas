"use client";

import { useEffect, useState } from "react";
import { apiFetch, getToken } from "@pos/api-client";
import type { Product } from "@pos/types";
import WholesalePosPdfPage, { type CatalogItem } from "../dashboard/WholesalePosPdfPage";

interface StoreProfile {
  name?: string;
  details?: string;
  phone?: string;
}

// Normalise a Pakistani number to the international form wa.me expects (03xx... -> 923xx...).
function toWaNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0")) return `92${digits.slice(1)}`;
  return digits;
}

export default function WholesalePage() {
  const [store, setStore] = useState<StoreProfile | null>(null);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);

  useEffect(() => {
    if (!getToken()) {
      window.location.href = "/login";
      return;
    }
    apiFetch<StoreProfile>("/stores/current")
      .then((res) => setStore(res ?? {}))
      .catch(() => setStore({}));
    apiFetch<{ data: Product[] }>("/products")
      .then((res) =>
        setCatalog((res?.data ?? []).map((p) => ({ code: p.sku, name: p.name, price: Number(p.price) })))
      )
      .catch(() => setCatalog([]));
  }, []);

  if (!store) return <div style={{ padding: 16 }}>Loading...</div>;

  return (
    <div>
      <div style={{ maxWidth: 520, margin: "0 auto", padding: "12px 16px 0", fontFamily: "sans-serif", fontSize: 13 }}>
        <a href="/dashboard">← Dashboard</a> · <a href="/checkout">Classic Checkout</a>
      </div>
      <WholesalePosPdfPage
        storeName={store.name || "Store"}
        storeAddress={store.details || ""}
        storePhone={store.phone || ""}
        ownerPhone={store.phone || ""}
        catalog={catalog}
        onSendWhatsappPdf={(payload) => {
          // Open the printable invoice (use Print -> Save as PDF), then a wa.me chat with the bill summary.
          const w = window.open("", "_blank");
          if (w) {
            w.document.write(payload.htmlInvoice);
            w.document.close();
          }
          const lines = payload.items.map((i) => `${i.name} x${i.qty} = Rs ${i.total}`).join("\n");
          const text = `Invoice ${payload.invoiceNo} (${payload.invoiceDate})\n${lines}\nTotal: Rs ${payload.grandTotal}`;
          window.open(
            `https://wa.me/${toWaNumber(payload.recipientPhone)}?text=${encodeURIComponent(text)}`,
            "_blank"
          );
        }}
      />
    </div>
  );
}
