import { PAGE_MARGIN, type DocumentRecord, type LayoutCrop, type LayoutItem, type LayoutPage } from "./types";

export function itemKind(item: LayoutItem) {
  return item.kind ?? (item.pageId ? "image" : item.text != null ? "text" : "image");
}

export function isImageItem(item: LayoutItem) {
  return itemKind(item) === "image" && Boolean(item.pageId);
}

export function isTextItem(item: LayoutItem) {
  return itemKind(item) === "text";
}

export function isInvoiceListItem(item: LayoutItem) {
  return itemKind(item) === "invoice-list";
}

export function normalizeCrop(crop?: LayoutCrop | null): LayoutCrop {
  if (!crop) return { x: 0, y: 0, w: 1, h: 1 };
  const x = clamp01(crop.x);
  const y = clamp01(crop.y);
  const w = Math.max(0.08, Math.min(1 - x, crop.w));
  const h = Math.max(0.08, Math.min(1 - y, crop.h));
  return { x, y, w, h };
}

export function cropIsFull(crop?: LayoutCrop | null) {
  const c = normalizeCrop(crop);
  return c.x <= 0.001 && c.y <= 0.001 && c.w >= 0.999 && c.h >= 0.999;
}

export function makeTextItem(pageW: number, pageH: number, text = ""): LayoutItem {
  return {
    id: crypto.randomUUID(),
    kind: "text",
    text,
    x: PAGE_MARGIN,
    y: pageH - PAGE_MARGIN - 110,
    w: pageW - PAGE_MARGIN * 2,
    h: 110,
  };
}

export function makeInvoiceListItem(pageW: number, pageH: number): LayoutItem {
  return {
    id: crypto.randomUUID(),
    kind: "invoice-list",
    x: PAGE_MARGIN,
    y: PAGE_MARGIN,
    w: Math.min(188, pageW - PAGE_MARGIN * 2),
    h: Math.min(236, pageH - PAGE_MARGIN * 2),
  };
}

export function makeInvoiceSheet(pageW: number, pageH: number): LayoutPage {
  return {
    role: "invoices",
    items: [makeInvoiceListItem(pageW, pageH)],
  };
}

export function issuedDocs(docs: DocumentRecord[]) {
  return docs.filter((doc) => doc.kind === "issued");
}

function clamp01(n: number) {
  return Math.min(1, Math.max(0, n));
}
