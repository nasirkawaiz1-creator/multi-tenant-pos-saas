"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";

export interface CatalogItem {
  code: string;
  name: string;
  price: number;
}

export interface BillLineItem {
  id: string;
  code: string;
  name: string;
  qty: number;
  netPrice: number;
  total: number;
}

export interface SavedCustomer {
  id: string;
  name: string;
  phone: string;
  address: string;
}

export interface StoreProfile {
  name: string;
  address?: string;
  phone?: string;
  ownerPhone?: string;
}

interface WholesalePosPdfPageProps {
  store?: StoreProfile | null;
  storeName?: string;
  storeAddress?: string;
  storePhone?: string;
  ownerPhone?: string;
  attendantName?: string;
  invoiceNumber?: string;
  catalog?: CatalogItem[];
  savedCustomers?: SavedCustomer[];
  onSendWhatsappPdf?: (payload: {
    targetType: "customer" | "owner" | "saved_customer";
    recipientName: string;
    recipientPhone: string;
    invoiceNo: string;
    invoiceDate: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    items: BillLineItem[];
    subtotal: number;
    grandTotal: number;
    htmlInvoice: string;
    whatsappUrl: string;
  }) => Promise<void> | void;
}

interface BarcodeDetectorResultItem {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect: (source: HTMLVideoElement) => Promise<BarcodeDetectorResultItem[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
}

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  length: number;
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionConstructorLike {
  new (): SpeechRecognitionInstanceLike;
}

function escapeHtml(value: string | number): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizePhoneForWhatsapp(phone: string): string {
  const digits = String(phone || "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0") && digits.length === 11) {
    return `92${digits.slice(1)}`;
  }
  return digits;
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

export default function WholesalePosPdfPage({
  store,
  storeName = "",
  storeAddress = "",
  storePhone = "",
  ownerPhone = "",
  attendantName = "",
  invoiceNumber,
  catalog = [],
  savedCustomers = [],
  onSendWhatsappPdf,
}: WholesalePosPdfPageProps) {
  const activeStoreName = (store?.name ?? storeName).trim();
  const activeStoreAddress = (store?.address ?? storeAddress).trim();
  const activeStorePhone = (store?.phone ?? storePhone).trim();
  const activeOwnerPhone = (store?.ownerPhone ?? ownerPhone ?? activeStorePhone).trim();

  const generatedInvoiceNo = useMemo(() => {
    if (invoiceNumber && invoiceNumber.trim()) return invoiceNumber.trim();
    const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, "");
    const suffix = Math.floor(100 + Math.random() * 900);
    return `INV-${stamp}-${suffix}`;
  }, [invoiceNumber, activeStoreName]);

  const [invoiceNo, setInvoiceNo] = useState(generatedInvoiceNo);
  const [attendant, setAttendant] = useState(attendantName);

  const [selectedSavedId, setSelectedSavedId] = useState<string>("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");

  const [barcodeInput, setBarcodeInput] = useState("");
  const [itemNameInput, setItemNameInput] = useState("");
  const [itemPriceInput, setItemPriceInput] = useState("");
  const [itemQtyInput, setItemQtyInput] = useState("1");

  const [voiceLang, setVoiceLang] = useState<"ur-PK" | "en-US">("ur-PK");
  const [isListening, setIsListening] = useState(false);

  const [items, setItems] = useState<BillLineItem[]>([]);
  const [sendTarget, setSendTarget] = useState<"customer" | "owner" | "saved_customer">("customer");
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [isSending, setIsSending] = useState(false);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string>("");

  const barcodeRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);

  useEffect(() => {
    setInvoiceNo(generatedInvoiceNo);
  }, [generatedInvoiceNo]);

  useEffect(() => {
    setAttendant(attendantName);
  }, [attendantName]);

  useEffect(() => {
    setSelectedSavedId("");
    setCustomerName("");
    setCustomerPhone("");
    setCustomerAddress("");
    setItems([]);
    setStatusMessage("");
  }, [activeStoreName, activeStorePhone]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const toggleMic = () => {
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructorLike;
      webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechCtor) {
      setStatusMessage("اس براؤزر میں وائس مائیک سپورٹ دستیاب نہیں ہے۔");
      return;
    }

    const recognition = new SpeechCtor();
    recognition.lang = voiceLang;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      const startIdx = event.resultIndex ?? 0;
      const parts: string[] = [];
      for (let i = startIdx; i < event.results.length; i++) {
        const transcript = event.results[i]?.[0]?.transcript?.trim();
        if (transcript) parts.push(transcript);
      }
      if (parts.length > 0) {
        const spoken = parts.join(" ");
        setItemNameInput((prev) => (prev ? `${prev} ${spoken}`.trim() : spoken));
        setStatusMessage(`آواز درج ہو گئی: "${spoken}"`);
      }
    };

    recognition.onerror = () => {
      setIsListening(false);
      setStatusMessage("مائیک سے آواز سننے میں مسئلہ آیا، دوبارہ کوشش کریں۔");
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  };

  const addItemToBill = (overrideCode?: string) => {
    const rawCode = (overrideCode ?? barcodeInput).trim();
    const matched = rawCode
      ? catalog.find((c) => c.code.toLowerCase() === rawCode.toLowerCase())
      : undefined;

    const finalCode = rawCode || `AUTO-${items.length + 1}`;
    const finalName = itemNameInput.trim() || matched?.name || `Product ${finalCode}`;
    const finalPrice =
      itemPriceInput.trim() !== "" ? Math.max(0, Number(itemPriceInput)) : matched?.price ?? 0;
    const finalQty = Math.max(1, Number(itemQtyInput) || 1);

    setItems((prev) => {
      const existingIdx = prev.findIndex(
        (row) => row.code.toLowerCase() === finalCode.toLowerCase() && row.netPrice === finalPrice
      );
      if (existingIdx >= 0) {
        const updated = [...prev];
        const existingRow = updated[existingIdx];
        if (existingRow) {
          const nextQty = existingRow.qty + finalQty;
          updated[existingIdx] = {
            ...existingRow,
            qty: nextQty,
            total: nextQty * existingRow.netPrice,
          };
        }
        return updated;
      }
      return [
        ...prev,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          code: finalCode,
          name: finalName,
          qty: finalQty,
          netPrice: finalPrice,
          total: finalQty * finalPrice,
        },
      ];
    });

    setBarcodeInput("");
    setItemNameInput("");
    setItemPriceInput("");
    setItemQtyInput("1");
    setStatusMessage(`"${finalName}" بل میں شامل ہو گئی۔`);
    barcodeRef.current?.focus();
  };

  const stopCameraScanner = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    if (!cameraOpen) return;

    let cancelled = false;
    let rafId = 0;

    const startCamera = async () => {
      setCameraError("");
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setCameraError("اس براؤزر میں کیمرہ سپورٹ دستیاب نہیں ہے۔");
          return;
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const DetectorCtor = (
          window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }
        ).BarcodeDetector;

        if (!DetectorCtor) {
          setCameraError(
            "کیمرہ آن ہے؛ اس براؤزر میں آٹو QR/بارکوڈ ڈیٹیکٹر نہیں ہے، کوڈ دیکھ کر نیچے خانے میں لکھیں یا ایڈ کریں۔"
          );
          return;
        }

        const detector = new DetectorCtor({
          formats: ["qr_code", "code_128", "code_39", "ean_13", "ean_8", "upc_a", "upc_e"],
        });

        const scanLoop = async () => {
          if (cancelled || !videoRef.current) return;
          if (videoRef.current.readyState >= 2) {
            try {
              const results = await detector.detect(videoRef.current);
              const detectedCode = results.find((r) => Boolean(r.rawValue?.trim()))?.rawValue?.trim();
              if (detectedCode) {
                setBarcodeInput(detectedCode);
                addItemToBill(detectedCode);
                stopCameraScanner();
                return;
              }
            } catch {
              // اگلے فریم میں دوبارہ کوشش
            }
          }
          rafId = window.requestAnimationFrame(scanLoop);
        };

        rafId = window.requestAnimationFrame(scanLoop);
      } catch {
        setCameraError("کیمرہ کھولنے کی اجازت نہیں ملی یا کیمرہ دستیاب نہیں ہے۔");
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraOpen]);

  const handleSelectSavedCustomer = (id: string) => {
    setSelectedSavedId(id);
    const found = savedCustomers.find((c) => c.id === id);
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phone);
      setCustomerAddress(found.address);
      setSendTarget("saved_customer");
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const parsed: BillLineItem[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const cols = line.split(",").map((c) => c.trim());
      if (i === 0 && /code|barcode|item/i.test(cols[0] || "")) continue;
      const code = cols[0] || `AUTO-${i + 1}`;
      const name = cols[1] || `Item ${code}`;
      const qty = Math.max(1, Number(cols[2] || 1));
      const price = Math.max(0, Number(cols[3] || 0));
      parsed.push({
        id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        code,
        name,
        qty,
        netPrice: price,
        total: qty * price,
      });
    }

    if (parsed.length > 0) {
      setItems((prev) => [...prev, ...parsed]);
      setStatusMessage(`${parsed.length} آئٹمز CSV سے بل میں شامل ہو گئیں۔`);
    }
  };

  const subtotal = useMemo(() => items.reduce((sum, item) => sum + item.total, 0), [items]);
  const grandTotal = subtotal;

  const resolveRecipient = () => {
    const saved = savedCustomers.find((c) => c.id === selectedSavedId);
    if (sendTarget === "owner") {
      return { name: activeStoreName || "Store Owner", phone: activeOwnerPhone };
    }
    if (sendTarget === "saved_customer" && saved) {
      return { name: saved.name, phone: saved.phone };
    }
    return { name: customerName || "Customer", phone: customerPhone };
  };

  const openPrintableInvoice = (htmlInvoice: string) => {
    const printWin = window.open("", "_blank", "width=900,height=700");
    if (!printWin) return;
    printWin.document.open();
    printWin.document.write(htmlInvoice);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 250);
  };

  const handleCompleteAndSendPdf = async () => {
    if (items.length === 0) {
      setStatusMessage("پہلے کم از کم ایک پروڈکٹ اسکین یا ایڈ کریں۔");
      return;
    }

    const recipient = resolveRecipient();
    const waDigits = normalizePhoneForWhatsapp(recipient.phone);
    if (!waDigits) {
      setStatusMessage("منتخب آپشن کے لیے درست موبائل نمبر موجود نہیں ہے۔");
      return;
    }

    const invoiceDate = new Date().toLocaleDateString("en-GB");
    const htmlInvoice = buildPdfInvoiceHtml({
      storeName: activeStoreName || "Store",
      storeAddress: activeStoreAddress,
      storePhone: activeStorePhone,
      invoiceNo,
      invoiceDate,
      customerName: customerName || recipient.name,
      customerAddress,
      items,
      subtotal,
      grandTotal,
    });

    const summaryLines = [
      activeStoreName ? `*${activeStoreName}*` : "*Invoice*",
      activeStoreAddress ? activeStoreAddress : "",
      activeStorePhone ? `Ph: ${activeStorePhone}` : "",
      `Invoice: ${invoiceNo} | Date: ${invoiceDate}`,
      `Customer: ${customerName || recipient.name}`,
      ...items.map(
        (i, idx) => `${idx + 1}. ${i.name} (${i.qty} x ${i.netPrice.toFixed(0)} = ${i.total.toFixed(0)})`
      ),
      `Grand Total: Rs. ${grandTotal.toFixed(2)}`,
    ].filter(Boolean);

    const whatsappUrl = `https://wa.me/${waDigits}?text=${encodeURIComponent(summaryLines.join("\n"))}`;

    setIsSending(true);
    try {
      openPrintableInvoice(htmlInvoice);

      if (onSendWhatsappPdf) {
        await onSendWhatsappPdf({
          targetType: sendTarget,
          recipientName: recipient.name,
          recipientPhone: recipient.phone.trim(),
          invoiceNo,
          invoiceDate,
          customerName: customerName || recipient.name,
          customerPhone,
          customerAddress,
          items,
          subtotal,
          grandTotal,
          htmlInvoice,
          whatsappUrl,
        });
      } else {
        window.open(whatsappUrl, "_blank", "noopener,noreferrer");
      }

      setStatusMessage(
        `PDF بل اور واٹس ایپ لنک ${recipient.name} (${recipient.phone.trim()}) کے لیے تیار ہو گیا۔`
      );
    } catch {
      setStatusMessage("PDF / WhatsApp بھیجنے میں مسئلہ آیا، دوبارہ کوشش کریں۔");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div style={{ maxWidth: 520, margin: "0 auto", padding: 16, fontFamily: "sans-serif" }}>
      <div style={{ borderBottom: "1px solid #e5e7eb", paddingBottom: 12, marginBottom: 14 }}>
        <h2 style={{ margin: 0, fontSize: 20 }}>
          {activeStoreName || "Loading Store Profile..."}
        </h2>
        {(activeStoreAddress || activeStorePhone) && (
          <p style={{ margin: "4px 0", fontSize: 13, color: "#4b5563" }}>
            {[activeStoreAddress, activeStorePhone ? `Ph: ${activeStorePhone}` : ""]
              .filter(Boolean)
              .join(" | ")}
          </p>
        )}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            marginTop: 8,
          }}
        >
          <span style={{ fontWeight: 700, color: "#2563eb" }}>Invoice No: {invoiceNo}</span>
          <label style={{ fontSize: 12 }}>
            Attendant/Operator:{" "}
            <input
              value={attendant}
              onChange={(e) => setAttendant(e.target.value)}
              style={{ border: "1px solid #d1d5db", borderRadius: 4, padding: "4px 8px", width: 130 }}
            />
          </label>
        </div>
      </div>

      {/* Bulk CSV / Excel File Import */}
      <div
        style={{
          border: "1px solid #e5e7eb",
          borderRadius: 8,
          padding: 12,
          marginBottom: 14,
          background: "#fafafa",
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>
          Bulk CSV / Excel File Import:
        </div>
        <input type="file" accept=".csv,.txt" onChange={handleCsvUpload} />
      </div>

      {/* Customer Details + Already Saved Customer */}
      <div style={{ background: "#f3f4f6", borderRadius: 8, padding: 12, marginBottom: 14 }}>
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>Customer Details:</div>

        {savedCustomers.length > 0 && (
          <select
            value={selectedSavedId}
            onChange={(e) => handleSelectSavedCustomer(e.target.value)}
            style={{
              width: "100%",
              padding: 8,
              borderRadius: 6,
              border: "1px solid #d1d5db",
              marginBottom: 8,
              background: "#fff",
            }}
          >
            <option value="">-- Already Saved Customer Select کریں --</option>
            {savedCustomers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.phone})
              </option>
            ))}
          </select>
        )}

        <input
          placeholder="Customer Name..."
          value={customerName}
          onChange={(e) => setCustomerName(e.target.value)}
          style={{
            width: "100%",
            padding: 8,
            borderRadius: 6,
            border: "1px solid #d1d5db",
            marginBottom: 8,
            background: "#fff",
          }}
        />
        <input
          placeholder="Mobile Number..."
          value={customerPhone}
          onChange={(e) => setCustomerPhone(e.target.value)}
          style={{
            width: "100%",
            padding: 8,
            borderRadius: 6,
            border: "1px solid #d1d5db",
            marginBottom: 8,
            background: "#fff",
          }}
        />
        <input
          placeholder="Address / Area..."
          value={customerAddress}
          onChange={(e) => setCustomerAddress(e.target.value)}
          style={{
            width: "100%",
            padding: 8,
            borderRadius: 6,
            border: "1px solid #d1d5db",
            background: "#fff",
          }}
        />
      </div>

      {/* Barcode / QR Scan + Camera Scanner + Voice Mic + Manual Entry */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <input
            ref={barcodeRef}
            placeholder="Scan Barcode / QR (Leave blank for Auto)..."
            value={barcodeInput}
            onChange={(e) => setBarcodeInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addItemToBill(barcodeInput);
              }
            }}
            style={{
              flex: 1,
              padding: 10,
              borderRadius: 6,
              border: "1.5px solid #111827",
            }}
          />
          <button
            type="button"
            onClick={() => (cameraOpen ? stopCameraScanner() : setCameraOpen(true))}
            style={{
              background: cameraOpen ? "#dc2626" : "#0f172a",
              color: "#fff",
              border: "none",
              borderRadius: 6,
              padding: "0 12px",
              fontWeight: 700,
              fontSize: 12,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {cameraOpen ? "Stop Camera" : "Scan QR / Camera"}
          </button>
        </div>

        {cameraOpen && (
          <div
            style={{
              border: "1px solid #cbd5e1",
              borderRadius: 8,
              padding: 8,
              marginBottom: 8,
              background: "#0f172a",
              color: "#fff",
            }}
          >
            <video
              ref={videoRef}
              playsInline
              muted
              style={{ width: "100%", maxHeight: 220, borderRadius: 6, objectFit: "cover" }}
            />
            {cameraError && (
              <div style={{ marginTop: 6, fontSize: 12, color: "#fde047" }} dir="rtl">
                {cameraError}
              </div>
            )}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 110px 75px", gap: 8, marginBottom: 8 }}>
          <input
            placeholder="Item Name (Optional)..."
            value={itemNameInput}
            onChange={(e) => setItemNameInput(e.target.value)}
            style={{ padding: 8, borderRadius: 6, border: "1px solid #d1d5db" }}
          />
          <input
            type="number"
            placeholder="Price (Rs)"
            value={itemPriceInput}
            onChange={(e) => setItemPriceInput(e.target.value)}
            style={{ padding: 8, borderRadius: 6, border: "1px solid #d1d5db" }}
          />
          <input
            type="number"
            min={1}
            placeholder="Qty"
            value={itemQtyInput}
            onChange={(e) => setItemQtyInput(e.target.value)}
            style={{ padding: 8, borderRadius: 6, border: "1px solid #d1d5db" }}
          />
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => addItemToBill()}
            style={{
              background: "#16a34a",
              color: "#fff",
              border: "none",
              borderRadius: 6,
              padding: "9px 16px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            + Add Item
          </button>

          <button
            type="button"
            onClick={toggleMic}
            style={{
              background: isListening ? "#dc2626" : "#334155",
              color: "#fff",
              border: "none",
              borderRadius: 6,
              padding: "9px 12px",
              fontWeight: 700,
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            {isListening ? "Stop Mic" : "Mic"}
          </button>

          <button
            type="button"
            onClick={() => setVoiceLang((prev) => (prev === "ur-PK" ? "en-US" : "ur-PK"))}
            style={{
              background: "#f1f5f9",
              color: "#0f172a",
              border: "1px solid #cbd5e1",
              borderRadius: 6,
              padding: "8px 10px",
              fontWeight: 700,
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            {voiceLang === "ur-PK" ? "UR" : "EN"}
          </button>
        </div>
      </div>

      {/* Items Table */}
      <div style={{ overflowX: "auto", marginBottom: 14 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ background: "#2563eb", color: "#fff" }}>
              <th style={{ padding: 8, textAlign: "left" }}>Code / Barcode</th>
              <th style={{ padding: 8, textAlign: "left" }}>Product Description</th>
              <th style={{ padding: 8, textAlign: "center" }}>Qty</th>
              <th style={{ padding: 8, textAlign: "right" }}>Price (Rs)</th>
              <th style={{ padding: 8, textAlign: "right" }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: 14, textAlign: "center", color: "#6b7280" }} dir="rtl">
                  کوئی آئٹم ایڈ نہیں ہوئی۔ بارکوڈ/QR اسکین کریں یا نام اور قیمت درج کر کے ایڈ کریں۔
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id} style={{ borderBottom: "1px solid #e5e7eb" }}>
                  <td style={{ padding: 8 }}>{item.code}</td>
                  <td style={{ padding: 8 }}>{item.name}</td>
                  <td style={{ padding: 8, textAlign: "center" }}>{item.qty}</td>
                  <td style={{ padding: 8, textAlign: "right" }}>{item.netPrice.toFixed(2)}</td>
                  <td style={{ padding: 8, textAlign: "right" }}>{item.total.toFixed(2)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Totals + 3 WhatsApp PDF Options */}
      <div style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
          <span>Subtotal:</span>
          <strong>Rs. {subtotal.toFixed(2)}</strong>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12, fontSize: 16 }}>
          <strong>Grand Total:</strong>
          <strong style={{ color: "#16a34a" }}>Rs. {grandTotal.toFixed(2)}</strong>
        </div>

        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
          WhatsApp PDF کس کو بھیجنا ہے؟
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr 1fr",
            gap: 6,
            marginBottom: 12,
            fontSize: 12,
          }}
        >
          <button
            type="button"
            onClick={() => setSendTarget("customer")}
            style={{
              padding: "8px 6px",
              borderRadius: 6,
              border: sendTarget === "customer" ? "2px solid #2563eb" : "1px solid #d1d5db",
              background: sendTarget === "customer" ? "#eff6ff" : "#fff",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Customer
          </button>
          <button
            type="button"
            onClick={() => setSendTarget("owner")}
            style={{
              padding: "8px 6px",
              borderRadius: 6,
              border: sendTarget === "owner" ? "2px solid #2563eb" : "1px solid #d1d5db",
              background: sendTarget === "owner" ? "#eff6ff" : "#fff",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Owner
          </button>
          <button
            type="button"
            onClick={() => setSendTarget("saved_customer")}
            style={{
              padding: "8px 6px",
              borderRadius: 6,
              border: sendTarget === "saved_customer" ? "2px solid #2563eb" : "1px solid #d1d5db",
              background: sendTarget === "saved_customer" ? "#eff6ff" : "#fff",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Saved Customer
          </button>
        </div>

        <button
          type="button"
          disabled={isSending}
          onClick={handleCompleteAndSendPdf}
          style={{
            width: "100%",
            background: "#2563eb",
            color: "#fff",
            border: "none",
            borderRadius: 8,
            padding: "12px 14px",
            fontWeight: 700,
            fontSize: 15,
            cursor: "pointer",
          }}
        >
          {isSending ? "Generating PDF & Sending..." : "Complete Checkout & Send PDF"}
        </button>

        {statusMessage && (
          <div style={{ marginTop: 10, fontSize: 13, color: "#1f2937", fontWeight: 600 }} dir="rtl">
            {statusMessage}
          </div>
        )}
      </div>
    </div>
  );
}
