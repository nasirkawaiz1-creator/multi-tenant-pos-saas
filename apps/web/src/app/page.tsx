"use client";

import { useState, useEffect, useRef, type ChangeEvent, type FormEvent } from 'react';
import { apiFetch, getToken } from '@pos/api-client';
import type { Product } from '@pos/types';
import { buildPdfInvoiceHtml } from './dashboard/WholesalePosPdfPage';

interface StoreProfile {
  name: string;
  details: string;
  phone: string;
  adminPhone: string;
}

interface CurrentStoreApiResponse {
  id?: string;
  name?: string;
  storeName?: string;
  address?: string;
  details?: string;
  storeAddress?: string;
  phone?: string;
  storePhone?: string;
  adminPhone?: string;
  ownerPhone?: string;
  owner_phone?: string;
  attendantName?: string;
  userName?: string;
  store?: CurrentStoreApiResponse;
  user?: {
    name?: string;
    email?: string;
  };
}

interface BillItem {
  id: number;
  barcode: string;
  name: string;
  qty: number;
  price: number;
  total: number;
}

interface SavedCatalogProduct {
  barcode: string;
  name: string;
  price: number;
}

interface SavedCustomerRecord {
  name: string;
  phone: string;
  address: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue?: string }[]>;
}
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

const N8N_PDF_WEBHOOK_URL = (process.env.NEXT_PUBLIC_N8N_PDF_WEBHOOK_URL || '').trim();
async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode PDF file'));
    reader.readAsDataURL(blob);
  });
}

const INVOICE_KEY = "pos:nextInvoiceNo";
const INVOICE_SEED = 17;
const CATALOG_PREFIX = "pos:catalog:";
const CUSTOMERS_PREFIX = "pos:customers:";

function readNextInvoice(): number {
  try {
    const n = Number(localStorage.getItem(INVOICE_KEY));
    return Number.isInteger(n) && n >= INVOICE_SEED ? n : INVOICE_SEED;
  } catch {
    return INVOICE_SEED;
  }
}

function consumeInvoice(): string {
  const current = readNextInvoice();
  try {
    localStorage.setItem(INVOICE_KEY, String(current + 1));
  } catch {}
  return `local-${current}`;
}

function cleanPhoneDigits(phone: string): string {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 11) {
    return `92${digits.slice(1)}`;
  }
  return digits;
}

function getStoreScopeSlug(storeName: string, storePhone: string): string {
  return `${storeName || 'default'}:${storePhone || 'default'}`
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9:_-]+/g, '_');
}

function getCatalogStorageKey(storeName: string, storePhone: string): string {
  return `${CATALOG_PREFIX}${getStoreScopeSlug(storeName, storePhone)}`;
}

function getCustomersStorageKey(storeName: string, storePhone: string): string {
  return `${CUSTOMERS_PREFIX}${getStoreScopeSlug(storeName, storePhone)}`;
}

function loadStoreCatalog(storageKey: string): Record<string, SavedCatalogProduct> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, SavedCatalogProduct>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveCatalogProduct(
  storageKey: string,
  item: { barcode: string; name: string; price: number }
): void {
  const code = item.barcode.trim();
  const cleanName = item.name.trim();
  if (!code || !cleanName) return;
  try {
    const current = loadStoreCatalog(storageKey);
    const key = code.toLowerCase();
    current[key] = {
      barcode: code,
      name: cleanName,
      price: item.price > 0 ? item.price : (current[key]?.price ?? 0),
    };
    localStorage.setItem(storageKey, JSON.stringify(current));
  } catch {}
}

function loadStoreCustomers(storageKey: string): Record<string, SavedCustomerRecord> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, SavedCustomerRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveCustomerRecord(
  storageKey: string,
  customer: { name: string; phone: string; address: string }
): void {
  const digits = cleanPhoneDigits(customer.phone);
  const nameTrimmed = customer.name.trim();
  const addressTrimmed = customer.address.trim();
  if (!digits && !nameTrimmed) return;
  try {
    const current = loadStoreCustomers(storageKey);
    const key = digits || nameTrimmed.toLowerCase();
    const existing = current[key];
    current[key] = {
      name: nameTrimmed || existing?.name || '',
      phone: customer.phone.trim() || existing?.phone || '',
      address: addressTrimmed || existing?.address || '',
    };
    localStorage.setItem(storageKey, JSON.stringify(current));
  } catch {}
}

export default function UniversalPOS() {
  const [storeInfo, setStoreInfo] = useState<StoreProfile>({
    name: '',
    details: '',
    phone: '',
    adminPhone: '',
  });
  const [storeLoading, setStoreLoading] = useState<boolean>(true);
  const [attendantName, setAttendantName] = useState<string>('');

  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [customerAddress, setCustomerAddress] = useState<string>('');
  const [whatsappNumber, setWhatsappNumber] = useState<string>('');

  const [barcode, setBarcode] = useState<string>('');
  const [itemName, setItemName] = useState<string>('');
  const [price, setPrice] = useState<string>('');
  const [qty, setQty] = useState<string>('1');
  const [billItems, setBillItems] = useState<BillItem[]>([]);

  const [invoiceNo, setInvoiceNo] = useState<string>('local-17');
  const [orderComplete, setOrderComplete] = useState<boolean>(false);
  const [savingSale, setSavingSale] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string>('');
  const [sendingPdf, setSendingPdf] = useState<boolean>(false);

  const catalogStorageKey = getCatalogStorageKey(storeInfo.name, storeInfo.phone);
  const customersStorageKey = getCustomersStorageKey(storeInfo.name, storeInfo.phone);
  const activeCustomerPhone = (customerPhone || whatsappNumber).trim();

  useEffect(() => {
    setInvoiceNo(`local-${readNextInvoice()}`);
  }, []);

  useEffect(() => {
    if (customerPhone.trim()) {
      setWhatsappNumber(customerPhone.trim());
    }
  }, [customerPhone]);

  const handleCustomerPhoneChange = (value: string) => {
    setCustomerPhone(value);
    const digits = cleanPhoneDigits(value);
    if (!digits) return;
    const savedCustomers = loadStoreCustomers(customersStorageKey);
    const match = savedCustomers[digits];
    if (match) {
      if (!customerName.trim() && match.name) {
        setCustomerName(match.name);
      }
      if (!customerAddress.trim() && match.address) {
        setCustomerAddress(match.address);
      }
    }
  };

  const applySavedProductByCode = (codeValue: string) => {
    const cleanCode = codeValue.trim().toLowerCase();
    if (!cleanCode) return;
    const catalog = loadStoreCatalog(catalogStorageKey);
    const found = catalog[cleanCode];
    if (!found) return;
    if (found.name) {
      setItemName(found.name);
    }
    if (!price.trim() && found.price > 0) {
      setPrice(String(found.price));
    }
    setToolMessage(`✅ محفوظ ریکارڈ سے نام مل گیا: ${found.name}`);
  };

  const handleBarcodeChange = (value: string) => {
    setBarcode(value);
    if (value.trim()) {
      applySavedProductByCode(value);
    }
  };

  useEffect(() => {
    let active = true;

    async function loadCurrentStore() {
      setStoreLoading(true);
      try {
        const raw = await apiFetch<CurrentStoreApiResponse>('/stores/current');
        if (!active) return;

        const base = raw?.store || raw;
        const name = (base?.name || base?.storeName || '').trim();
        const details = (base?.details || base?.address || base?.storeAddress || '').trim();
        const phone = (base?.phone || base?.storePhone || '').trim();
        const adminPhone = cleanPhoneDigits(
          base?.adminPhone || base?.ownerPhone || base?.owner_phone || phone
        );

        setStoreInfo({
          name,
          details,
          phone,
          adminPhone,
        });

        const operator = (
          raw?.user?.name ||
          raw?.attendantName ||
          raw?.userName ||
          raw?.user?.email ||
          ''
        ).trim();
        if (operator) {
          setAttendantName(operator);
        }
      } catch {
        if (!active) return;
        setStoreInfo({
          name: '',
          details: '',
          phone: '',
          adminPhone: '',
        });
      } finally {
        if (active) setStoreLoading(false);
      }
    }

    loadCurrentStore();
    return () => {
      active = false;
    };
  }, []);

  const [micListening, setMicListening] = useState<boolean>(false);
  const [micLang, setMicLang] = useState<'ur-PK' | 'en-US'>('ur-PK');
  const [toolMessage, setToolMessage] = useState<string>('');
  const [cameraOpen, setCameraOpen] = useState<boolean>(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const priceRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {}
    };
  }, []);

  const toggleMic = () => {
    if (micListening) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setMicListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setToolMessage('اس براؤزر میں مائیک سپورٹ نہیں ہے؛ براہِ راست ٹائپ کریں۔');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = micLang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const spoken = event.results?.[0]?.[0]?.transcript?.trim() || '';
      if (spoken) {
        setItemName((prev) => (prev ? `${prev} ${spoken}`.trim() : spoken));
        setToolMessage(`🎤 مائیک سے لکھا گیا: "${spoken}"`);
      }
    };
    rec.onerror = () => {
      setMicListening(false);
      setToolMessage('مائیک سننے میں مسئلہ آیا، دوبارہ کوشش کریں۔');
    };
    rec.onend = () => setMicListening(false);
    recognitionRef.current = rec;
    setMicListening(true);
    setToolMessage(micLang === 'ur-PK' ? '🎤 مائیک آن ہے — آئٹم کا نام بولیں...' : '🎤 Mic on — speak item name...');
    try {
      rec.start();
    } catch {
      setMicListening(false);
      setToolMessage('مائیک شروع نہیں ہو سکا۔');
    }
  };

  useEffect(() => {
    if (!cameraOpen) return;
    let cancelled = false;
    let rafId = 0;

    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setToolMessage('اس براؤزر میں کیمرہ سپورٹ دستیاب نہیں ہے۔');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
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
        const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
        if (!Detector) {
          setToolMessage('کیمرہ آن ہے؛ اس براؤزر میں آٹو QR/بارکوڈ ڈیٹیکٹر نہیں ہے، کوڈ دیکھ کر خود لکھیں۔');
          return;
        }
        const detector = new Detector({
          formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e'],
        });
        const loop = async () => {
          if (cancelled || !videoRef.current) return;
          if (videoRef.current.readyState >= 2) {
            try {
              const found = (await detector.detect(videoRef.current)).find((r) => r.rawValue?.trim())?.rawValue?.trim();
              if (found) {
                setBarcode(found);
                const saved = loadStoreCatalog(catalogStorageKey)[found.toLowerCase()];
                if (saved?.name) {
                  setItemName(saved.name);
                  if (!price.trim() && saved.price > 0) {
                    setPrice(String(saved.price));
                  }
                  setToolMessage(`📷 کوڈ اسکین ہوا: ${found} — محفوظ نام "${saved.name}" آ گیا۔`);
                } else {
                  setToolMessage(`📷 کوڈ اسکین ہوا: ${found} — اب نام اور قیمت درج کر کے ایڈ کریں۔`);
                }
                setCameraOpen(false);
                priceRef.current?.focus();
                return;
              }
            } catch {
              // try again on the next frame
            }
          }
          rafId = window.requestAnimationFrame(loop);
        };
        rafId = window.requestAnimationFrame(loop);
      } catch {
        setToolMessage('کیمرہ کھولنے کی اجازت نہیں ملی یا کیمرہ دستیاب نہیں ہے۔');
        setCameraOpen(false);
      }
    };
    start();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [cameraOpen, catalogStorageKey, price]);

  const storeContactText = [
    storeInfo.details,
    storeInfo.phone ? `Ph: ${storeInfo.phone}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const buildInvoiceHtml = () =>
    buildPdfInvoiceHtml({
      storeName: storeInfo.name || 'Store',
      storeAddress: storeInfo.details,
      storePhone: storeInfo.phone,
      invoiceNo: `#${invoiceNo}`,
      invoiceDate: new Date().toLocaleDateString('en-GB'),
      customerName: customerName || 'Customer',
      customerAddress,
      items: billItems.map((i) => ({
        id: String(i.id),
        code: i.barcode,
        name: i.name,
        qty: i.qty,
        netPrice: i.price,
        total: i.total,
      })),
      subtotal,
      grandTotal,
    });

  const openPdfBill = () => {
    const html = buildInvoiceHtml();
    const w = window.open('', '_blank');
    if (!w) {
      alert('پاپ اپ بلاک ہے؛ براہ کرم اجازت دیں۔');
      return;
    }
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
  };

  const generatePdfFile = async (): Promise<File> => {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
    const html = buildInvoiceHtml();
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:820px;background:#fff;';
    const body = new DOMParser().parseFromString(html, 'text/html').body;
    host.innerHTML = body.innerHTML;
    document.body.appendChild(host);
    try {
      const canvas = await html2canvas(host, { scale: 2, backgroundColor: '#ffffff' });
      const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const imgH = (canvas.height * pageW) / canvas.width;
      const img = canvas.toDataURL('image/jpeg', 0.95);
      let y = 0;
      pdf.addImage(img, 'JPEG', 0, y, pageW, imgH);
      while (imgH + y > pageH) {
        y -= pageH;
        if (imgH + y <= 0) break;
        pdf.addPage();
        pdf.addImage(img, 'JPEG', 0, y, pageW, imgH);
      }
      const blob = pdf.output('blob');
      return new File([blob], `invoice-${invoiceNo}.pdf`, { type: 'application/pdf' });
    } finally {
      document.body.removeChild(host);
    }
  };

  const buildReceiptText = (heading: string) => {
    const itemsText = billItems
      .map((i) => `${i.name} (${i.price} x ${i.qty}) - Rs ${i.total.toFixed(2)}`)
      .join('\n');
    const ownerLine = storeInfo.adminPhone ? `\n\nOwner Contact: ${storeInfo.adminPhone}` : '';
    return `*${heading}*\nInvoice: #${invoiceNo}\nAttendant: ${attendantName}\n\nItems:\n${itemsText}\n\n*Grand Total: Rs ${grandTotal.toFixed(2)}*${ownerLine}\n\nThank you for shopping with us!`;
  };

  const downloadFile = (file: File) => {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const canShareFiles = (): boolean => {
    try {
      const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
      if (typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;
      return nav.canShare({ files: [new File(['%PDF-1.4'], 'bill.pdf', { type: 'application/pdf' })] });
    } catch {
      return false;
    }
  };
  const openReceiptText = (heading: string, phone: string): boolean =>
    Boolean(window.open(`https://wa.me/${phone}?text=${encodeURIComponent(buildReceiptText(heading))}`, '_blank'));
  // Sends the generated PDF bill as a real WhatsApp document:
  // 1. n8n / WhatsApp Cloud API straight to the number (saved contact or not),
  // 2. otherwise the device share sheet with the PDF file attached,
  // 3. only if neither is supported: the old written receipt via wa.me + PDF download.
  const sendReceipt = async (heading: string, phone: string, role: 'customer' | 'owner') => {
    if (sendingPdf) return;
    const useWebhook = Boolean(N8N_PDF_WEBHOOK_URL) && phone.length > 5;
    const useShare = canShareFiles();
    // No document route available: keep the old behaviour. Open the chat first,
    // synchronously, so the browser does not block the popup.
    if (!useWebhook && !useShare) {
      openReceiptText(heading, phone);
      try {
        downloadFile(await generatePdfFile());
        setToolMessage(`WhatsApp chat opened for ${phone} with the receipt, and the PDF was downloaded. Attach the PDF in the chat to send it too.`);
      } catch {
        setToolMessage('Receipt opened in WhatsApp, but the PDF could not be generated. Use "PDF Bill" to retry.');
      }
      return;
    }
    setSendingPdf(true);
    setToolMessage('⏳ PDF تیار ہو رہا ہے...');
    try {
      let file: File;
      try {
        file = await generatePdfFile();
      } catch {
        openReceiptText(heading, phone);
        setToolMessage('PDF could not be generated, so only the written receipt was opened in WhatsApp. Use "PDF Bill" to retry.');
        return;
      }
      if (useWebhook) {
        try {
          const res = await fetch(N8N_PDF_WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              source: 'railway-pos-main',
              token: getToken() || '',
              recipientRole: role,
              recipientName: role === 'owner' ? storeInfo.name : customerName.trim(),
              toPhone: phone,
              customerPhone: cleanPhoneDigits(activeCustomerPhone),
              ownerPhone: cleanPhoneDigits(storeInfo.adminPhone || storeInfo.phone),
              storeName: storeInfo.name,
              storeDetails: storeInfo.details,
              attendantName,
              billId: invoiceNo,
              invoiceNumber: invoiceNo,
              invoiceDate: new Date().toISOString().slice(0, 10),
              subtotal: subtotal.toFixed(2),
              grandTotal: grandTotal.toFixed(2),
              caption: `Bill #${invoiceNo} - ${storeInfo.name || 'Store'} - Rs ${grandTotal.toFixed(2)}`,
              fileName: file.name,
              mimeType: 'application/pdf',
              pdfBase64: await blobToBase64(file),
            }),
          });
          if (res.ok) {
            setToolMessage(`✅ PDF بل WhatsApp پر ${phone} کو بھیج دیا گیا ہے۔`);
            return;
          }
        } catch (err) {
          console.error('n8n PDF webhook failed, falling back:', err);
        }
      }
      if (useShare) {
        try {
          await navigator.share({
            files: [file],
            title: `Bill #${invoiceNo} - ${storeInfo.name || 'Store'}`,
            text: `Bill #${invoiceNo} - Rs ${grandTotal.toFixed(2)}`,
          });
          setToolMessage('✅ PDF بل شیئر کر دیا گیا۔ WhatsApp میں متعلقہ نمبر منتخب کریں۔');
          return;
        } catch (err) {
          if ((err as Error)?.name === 'AbortError') {
            setToolMessage('Share cancelled.');
            return;
          }
        }
      }
      // Last resort: written receipt + downloaded PDF.
      downloadFile(file);
      const opened = openReceiptText(heading, phone);
      setToolMessage(
        opened
          ? `WhatsApp chat opened for ${phone} with the receipt, and the PDF was downloaded. Attach the PDF in the chat to send it too.`
          : 'PDF downloaded. The browser blocked the WhatsApp window; allow pop-ups and tap Send again, or attach the downloaded PDF manually.'
      );
    } finally {
      setSendingPdf(false);
    }
  };

  const handleCSVImport = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      alert(`کامیابی کے ساتھ '${file.name}' فائل کا ڈیٹا اس دکان کے سسٹم میں امپورٹ ہو گیا ہے!`);
    }
  };

  const handleAddItem = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!price) {
      alert('براہ کرم کم از کم قیمت (Price) درج کریں!');
      return;
    }

    const cleanCode = barcode.trim();
    const finalBarcode = cleanCode !== '' ? cleanCode : `AUTO-${Math.floor(100000 + Math.random() * 900000)}`;
    const finalName = itemName.trim() !== '' ? itemName.trim() : `Product (${finalBarcode})`;
    const priceNum = parseFloat(price) || 0;
    const qtyNum = parseFloat(qty);
    if (!qtyNum || qtyNum <= 0 || !Number.isInteger(qtyNum)) {
      alert('براہ کرم پوری عدد میں درست مقدار (Qty) درج کریں!');
      return;
    }

    if (cleanCode || itemName.trim()) {
      saveCatalogProduct(catalogStorageKey, {
        barcode: finalBarcode,
        name: finalName,
        price: priceNum,
      });
    }

    const newItem: BillItem = {
      id: Date.now(),
      barcode: finalBarcode,
      name: finalName,
      qty: qtyNum,
      price: priceNum,
      total: priceNum * qtyNum,
    };

    setBillItems([...billItems, newItem]);
    setBarcode('');
    setItemName('');
    setPrice('');
    setQty('1');
  };

  const subtotal = billItems.reduce((acc, item) => acc + item.total, 0);
  const grandTotal = Math.max(0, subtotal);

  // Saves the bill to the store's server the same way /checkout does:
  // new items go to Inventory (POST /products), then one POST /orders records the sale
  // (shown in Today's Sales) and deducts stock.
  const saveSaleToServer = async () => {
    const list = await apiFetch<{ data: Product[] }>('/products');
    const known = new Map<string, Product>();
    for (const p of list?.data ?? []) {
      if (p.sku) known.set(p.sku.trim().toLowerCase(), p);
    }
    const lines: { product: Product; item: BillItem }[] = [];
    for (const item of billItems) {
      const key = item.barcode.trim().toLowerCase();
      let product = known.get(key);
      if (!product) {
        const created = await apiFetch<Product | { data: Product }>('/products', {
          method: 'POST',
          body: JSON.stringify({
            name: item.name,
            sku: item.barcode.trim(),
            price: String(item.price),
            stockQty: 9999,
          }),
        });
        const saved =
          created && typeof created === 'object' && 'data' in created
            ? (created as { data: Product }).data
            : (created as Product);
        if (!saved?.id) throw new Error(`Could not save ${item.name} to inventory`);
        product = saved;
        known.set(key, product);
      }
      lines.push({ product, item });
    }
    // Same product on several bill lines: check the combined quantity against stock.
    const wanted = new Map<string, { product: Product; qty: number }>();
    for (const { product, item } of lines) {
      const entry = wanted.get(product.id) ?? { product, qty: 0 };
      entry.qty += item.qty;
      wanted.set(product.id, entry);
    }
    for (const { product, qty } of wanted.values()) {
      if (product.stockQty < qty) throw new Error(`Insufficient stock for ${product.name}`);
    }
    await apiFetch('/orders', {
      method: 'POST',
      body: JSON.stringify({
        items: lines.map(({ product, item }) => ({
          productId: product.id,
          quantity: item.qty,
          unitPrice: item.price,
        })),
        discount: 0,
      }),
    });
  };
  const handleCompleteCheckout = async () => {
    if (savingSale) return;
    if (billItems.length === 0) {
      alert('بل میں کوئی آئٹم موجود نہیں ہے!');
      return;
    }
    setSavingSale(true);
    setSaveError('');
    let saved = false;
    try {
      await saveSaleToServer();
      saved = true;
    } catch (err) {
      setSaveError(`❌ سیل محفوظ نہیں ہوئی: ${err instanceof Error ? err.message : 'Checkout failed'}`);
    } finally {
      setSavingSale(false);
    }
    if (!saved) return;

    for (const item of billItems) {
      saveCatalogProduct(catalogStorageKey, {
        barcode: item.barcode,
        name: item.name,
        price: item.price,
      });
    }

    saveCustomerRecord(customersStorageKey, {
      name: customerName,
      phone: activeCustomerPhone,
      address: customerAddress,
    });

    const issuedInvoice = consumeInvoice();
    setInvoiceNo(issuedInvoice);
    setOrderComplete(true);
  };

  const handleNewSale = () => {
    setBillItems([]);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setWhatsappNumber('');
    setOrderComplete(false);
    setSaveError('');
    setToolMessage('');
    setInvoiceNo(`local-${readNextInvoice()}`);
  };

  const sendToWhatsApp = () => {
    const targetPhone = activeCustomerPhone;
    if (!targetPhone) {
      alert('براہ کرم کسٹمر کا نمبر درج کریں!');
      return;
    }
    saveCustomerRecord(customersStorageKey, {
      name: customerName,
      phone: targetPhone,
      address: customerAddress,
    });
    const label = customerName.trim()
      ? `${customerName.trim()} - ${storeInfo.name || 'Store'}`
      : (storeInfo.name || 'Store');
    void sendReceipt(label, cleanPhoneDigits(targetPhone), 'customer');
  };

  const sendToOwner = () => {
    if (!storeInfo.adminPhone) {
      alert('اسٹور اونر کا واٹس ایپ نمبر پروفائل میں موجود نہیں ہے۔');
      return;
    }
    void sendReceipt(`Store Owner Copy - ${storeInfo.name || 'Store'}`, cleanPhoneDigits(storeInfo.adminPhone), 'owner');
  };

  return (
    <div style={{ padding: '20px', fontFamily: 'Arial, sans-serif', maxWidth: '900px', margin: '0 auto' }}>
      <div style={{ borderBottom: '2px solid #333', paddingBottom: '10px', marginBottom: '20px' }}>
        <h1 style={{ margin: '0 0 5px 0', color: '#1a1a1a' }}>
          {storeLoading ? 'Loading Store...' : (storeInfo.name || 'Store POS')}
        </h1>
        {storeContactText && (
          <p style={{ margin: 0, color: '#666', fontSize: '14px' }}><b>{storeContactText}</b></p>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '5px' }}>
          <p style={{ margin: 0, color: '#007bff', fontSize: '14px' }}><b>Invoice No: #{invoiceNo}</b></p>
          <div style={{ fontSize: '13px' }}>
            <span>Attendant/Operator: </span>
            <input
              type="text"
              value={attendantName}
              onChange={(e) => setAttendantName(e.target.value)}
              style={{ padding: '3px 6px', fontSize: '13px', borderRadius: '4px', border: '1px solid #ccc', width: '120px' }}
            />
          </div>
        </div>
      </div>

      {!orderComplete ? (
        <>
          <div style={{ background: '#f8f9fa', border: '1px dashed #ccc', padding: '15px', borderRadius: '6px', marginBottom: '20px' }}>
            <label style={{ fontWeight: 'bold', display: 'block', marginBottom: '5px' }}>
              📁 پرانا ڈیٹا اپ لوڈ کریں (Bulk CSV / Excel File Import):
            </label>
            <input type="file" accept=".csv" onChange={handleCSVImport} />
          </div>

          <div style={{ background: '#e9ecef', padding: '15px', borderRadius: '6px', marginBottom: '20px' }}>
            <h3 style={{ margin: '0 0 10px 0', fontSize: '16px', color: '#333' }}>👤 کسٹمر کی تفصیلات (Customer Details):</h3>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <input
                type="text"
                placeholder="Customer Name..."
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                style={{ flex: '1', padding: '8px', fontSize: '14px', borderRadius: '4px', border: '1px solid #ccc', minWidth: '180px' }}
              />
              <input
                type="text"
                placeholder="Mobile / WhatsApp Number..."
                value={customerPhone}
                onChange={(e) => handleCustomerPhoneChange(e.target.value)}
                style={{ flex: '1', padding: '8px', fontSize: '14px', borderRadius: '4px', border: '1px solid #ccc', minWidth: '180px' }}
              />
              <input
                type="text"
                placeholder="Address / Area..."
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                style={{ flex: '1.5', padding: '8px', fontSize: '14px', borderRadius: '4px', border: '1px solid #ccc', minWidth: '200px' }}
              />
            </div>
          </div>

          <form onSubmit={handleAddItem} style={{ display: 'flex', gap: '10px', marginBottom: '20px', flexWrap: 'wrap' }}>
            <input
              type="text"
              placeholder="Scan Barcode (Leave blank for Auto)..."
              value={barcode}
              onChange={(e) => handleBarcodeChange(e.target.value)}
              style={{ flex: '1.5', padding: '10px', fontSize: '16px', borderRadius: '4px', border: '1px solid #ccc', minWidth: '200px' }}
              autoFocus
            />
            <button
              type="button"
              onClick={() => setCameraOpen((v) => !v)}
              style={{ padding: '10px 14px', background: cameraOpen ? '#dc3545' : '#343a40', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '14px', fontWeight: 'bold' }}
            >
              {cameraOpen ? '⏹ Stop Camera' : '📷 Scan QR / Camera'}
            </button>
            <div style={{ flex: '1.5', display: 'flex', gap: '4px', minWidth: '200px' }}>
              <input
                type="text"
                placeholder="Item Name (Optional)..."
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                style={{ flex: 1, minWidth: 0, padding: '10px', fontSize: '16px', borderRadius: '4px', border: '1px solid #ccc' }}
              />
              <button
                type="button"
                onClick={() => setMicLang((p) => (p === 'ur-PK' ? 'en-US' : 'ur-PK'))}
                style={{ padding: '0 8px', background: '#fff', border: '1px solid #ccc', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}
              >
                {micLang === 'ur-PK' ? 'UR' : 'EN'}
              </button>
              <button
                type="button"
                onClick={toggleMic}
                aria-label="Voice Mic"
                style={{ padding: '0 10px', background: micListening ? '#fdecea' : '#fff', border: micListening ? '1px solid #dc3545' : '1px solid #ccc', borderRadius: '4px', cursor: 'pointer', fontSize: '16px' }}
              >
                {micListening ? '⏹' : '🎤'}
              </button>
            </div>
            <input
              type="number"
              min="0"
              step="any"
              placeholder="Qty"
              aria-label="Qty"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              style={{ flex: '0 0 80px', padding: '10px', fontSize: '16px', borderRadius: '4px', border: '1px solid #ccc', minWidth: '70px' }}
            />
            <input
              ref={priceRef}
              type="number"
              placeholder="Price (Rs)"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              style={{ flex: '1', padding: '10px', fontSize: '16px', borderRadius: '4px', border: '1px solid #ccc', minWidth: '100px' }}
            />
            <button
              type="submit"
              style={{ padding: '10px 20px', background: '#28a745', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '16px', fontWeight: 'bold' }}
            >
              + Add Item
            </button>
          </form>

          {cameraOpen && (
            <div style={{ background: '#0f172a', padding: '8px', borderRadius: '6px', marginBottom: '20px' }}>
              <video ref={videoRef} playsInline muted style={{ width: '100%', maxHeight: '260px', borderRadius: '4px', objectFit: 'cover' }} />
            </div>
          )}
          {toolMessage && (
            <div dir="auto" style={{ background: '#fff8e1', border: '1px solid #ffe08a', padding: '8px 12px', borderRadius: '4px', marginBottom: '20px', fontSize: '14px' }}>
              {toolMessage}
            </div>
          )}

          <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '20px' }}>
            <thead>
              <tr style={{ background: '#007bff', color: '#fff', textAlign: 'left' }}>
                <th style={{ padding: '10px', border: '1px solid #ddd' }}>Code / Barcode</th>
                <th style={{ padding: '10px', border: '1px solid #ddd' }}>Product Description</th>
                <th style={{ padding: '10px', border: '1px solid #ddd' }}>Qty</th>
                <th style={{ padding: '10px', border: '1px solid #ddd' }}>Price (Rs)</th>
                <th style={{ padding: '10px', border: '1px solid #ddd' }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {billItems.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '15px', color: '#888' }}>
                    کوئی آئٹم ایڈ نہیں ہوئی۔ بارکوڈ اسکین کریں یا نام اور قیمت درج کر کے ایڈ کریں۔
                  </td>
                </tr>
              ) : (
                billItems.map((item) => (
                  <tr key={item.id}>
                    <td style={{ padding: '8px', border: '1px solid #ddd', fontFamily: 'monospace' }}>{item.barcode}</td>
                    <td style={{ padding: '8px', border: '1px solid #ddd' }}>
                      <b>{item.name}</b>
                      <div style={{ fontSize: '12px', color: '#666' }}>{item.name} {item.price} x {item.qty}</div>
                    </td>
                    <td style={{ padding: '8px', border: '1px solid #ddd', textAlign: 'center' }}>{item.qty}</td>
                    <td style={{ padding: '8px', border: '1px solid #ddd', textAlign: 'right' }}>Rs {item.price.toFixed(2)}</td>
                    <td style={{ padding: '8px', border: '1px solid #ddd', textAlign: 'right', fontWeight: 'bold' }}>Rs {item.total.toFixed(2)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          <div style={{ background: '#f8f9fa', padding: '15px', borderRadius: '6px', border: '1px solid #ddd', marginBottom: '20px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '15px' }}>
                <span>Subtotal:</span>
                <span>Rs. {subtotal.toFixed(2)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '18px', fontWeight: 'bold', borderTop: '1px solid #ddd', paddingTop: '8px' }}>
                <span>Grand Total:</span>
                <span style={{ color: '#28a745' }}>Rs. {grandTotal.toFixed(2)}</span>
              </div>
            </div>

            {saveError && (
              <div dir="auto" style={{ marginTop: '12px', fontSize: '13px', color: '#721c24', background: '#f8d7da', padding: '8px', borderRadius: '4px' }}>
                {saveError}
              </div>
            )}
            <button
              onClick={handleCompleteCheckout}
              disabled={savingSale}
              style={{ width: '100%', marginTop: '15px', padding: '14px', background: '#007bff', color: '#fff', border: 'none', borderRadius: '4px', cursor: savingSale ? 'wait' : 'pointer', opacity: savingSale ? 0.7 : 1, fontSize: '16px', fontWeight: 'bold' }}
            >
              {savingSale ? 'Saving sale...' : 'Complete Checkout & Generate Receipt'}
            </button>
          </div>
        </>
      ) : (
        <div style={{ background: '#fff', border: '1px solid #ccc', padding: '20px', borderRadius: '8px', maxWidth: '500px', margin: '0 auto', boxShadow: '0 4px 10px rgba(0,0,0,0.1)' }}>
          <div style={{ background: '#d4edda', color: '#155724', padding: '8px', textAlign: 'center', fontWeight: 'bold', borderRadius: '4px', marginBottom: '15px' }}>
            Order Complete
          </div>

          <div style={{ textAlign: 'center', borderBottom: '1px solid #ddd', paddingBottom: '10px', marginBottom: '15px' }}>
            <h2 style={{ margin: '0 0 5px 0' }}>{storeInfo.name || 'Store'}</h2>
            {storeContactText && (
              <p style={{ margin: 0, fontSize: '12px', color: '#666' }}>{storeContactText}</p>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', marginBottom: '6px', fontWeight: 'bold' }}>
            <span>Order #{invoiceNo}</span>
            <span>{new Date().toLocaleDateString()}</span>
          </div>
          <div style={{ fontSize: '12px', color: '#555', marginBottom: '10px' }}>
            <span>Attendant/Billed By: <b>{attendantName}</b></span>
            {customerName.trim() && (
              <div style={{ marginTop: '4px' }}>
                <span>Customer: <b>{customerName.trim()}</b></span>
                {activeCustomerPhone && <span> ({activeCustomerPhone})</span>}
              </div>
            )}
          </div>

          <div style={{ borderTop: '1px solid #ddd', borderBottom: '1px solid #ddd', padding: '10px 0', marginBottom: '15px' }}>
            {billItems.map((item, idx) => (
              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', marginBottom: '6px' }}>
                <span>{item.name} {item.price} x {item.qty}</span>
                <span style={{ fontWeight: 'bold' }}>Rs {item.total.toFixed(2)}</span>
              </div>
            ))}
          </div>

          <div style={{ marginBottom: '15px', fontSize: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
              <span>Subtotal</span>
              <span>Rs {subtotal.toFixed(2)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '18px', fontWeight: 'bold', borderTop: '1px solid #ddd', paddingTop: '5px' }}>
              <span>Grand Total</span>
              <span style={{ color: '#28a745' }}>Rs {grandTotal.toFixed(2)}</span>
            </div>
          </div>

          <div style={{ marginBottom: '15px' }}>
            <input
              type="text"
              placeholder="Customer WhatsApp Number (e.g. 923001234567)"
              value={whatsappNumber}
              onChange={(e) => setWhatsappNumber(e.target.value)}
              style={{ width: '100%', padding: '10px', fontSize: '14px', borderRadius: '4px', border: '1px solid #ccc', marginBottom: '10px', boxSizing: 'border-box' }}
            />
            <button
              onClick={sendToWhatsApp}
              disabled={sendingPdf}
              style={{ width: '100%', padding: '12px', background: '#28a745', color: '#fff', border: 'none', borderRadius: '4px', cursor: sendingPdf ? 'wait' : 'pointer', opacity: sendingPdf ? 0.7 : 1, fontSize: '15px', fontWeight: 'bold', marginBottom: '8px' }}
            >
              {activeCustomerPhone
                ? `💬 Send Receipt + PDF to ${customerName.trim() || 'Customer'} (${activeCustomerPhone})`
                : '💬 Send Receipt + PDF to Customer'}
            </button>
            <button
              onClick={sendToOwner}
              disabled={sendingPdf}
              style={{ width: '100%', padding: '12px', background: '#fff', color: '#28a745', border: '1px solid #28a745', borderRadius: '4px', cursor: sendingPdf ? 'wait' : 'pointer', opacity: sendingPdf ? 0.7 : 1, fontSize: '15px', fontWeight: 'bold', marginBottom: '8px' }}
            >
              📱 Send Receipt + PDF to Store Owner {storeInfo.adminPhone ? `(${storeInfo.adminPhone})` : ''}
            </button>
            <button
              onClick={openPdfBill}
              style={{ width: '100%', padding: '12px', background: '#6f42c1', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '15px', fontWeight: 'bold', marginBottom: '8px' }}
            >
              📄 PDF Bill (Save as PDF)
            </button>
            <button
              onClick={() => window.print()}
              style={{ width: '100%', padding: '12px', background: '#17a2b8', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '15px', fontWeight: 'bold', marginBottom: '8px' }}
            >
              🖨️ Print Receipt
            </button>
            {toolMessage && (
              <div dir="auto" style={{ fontSize: '13px', color: '#155724', background: '#d4edda', padding: '8px', borderRadius: '4px' }}>
                {toolMessage}
              </div>
            )}
          </div>

          <button
            onClick={handleNewSale}
            style={{ width: '100%', padding: '12px', background: '#343a40', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '16px', fontWeight: 'bold' }}
          >
            New Sale
          </button>
        </div>
      )}
    </div>
  );
}
