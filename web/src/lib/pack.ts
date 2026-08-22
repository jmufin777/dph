import { makeInvoiceListItem } from "./layout-items";
import {
  A4_HEIGHT,
  A4_WIDTH,
  PAGE_GAP,
  PAGE_MARGIN,
  type DocumentPage,
  type DocumentRecord,
  type LayoutItem,
  type LayoutPage,
} from "./types";

export type Packable = {
  document: DocumentRecord;
  page: DocumentPage;
};

export const NARROW_COLS = 4;
export const NORMAL_COLS = 3;

function sizeOf(item: Packable) {
  return {
    w: item.page.width_px ?? item.document.width_px ?? 1000,
    h: item.page.height_px ?? item.document.height_px ?? 1400,
  };
}

export function isNarrowDoc(width: number, height: number) {
  if (width <= 0 || height <= 0) return false;
  const ar = width / height;
  return height > width && ar < 0.58;
}

function colsFor(item: Packable) {
  const { w, h } = sizeOf(item);
  return isNarrowDoc(w, h) ? NARROW_COLS : NORMAL_COLS;
}

function colWidth(pageWidth: number, cols: number) {
  const usableW = pageWidth - PAGE_MARGIN * 2;
  return (usableW - PAGE_GAP * (cols - 1)) / cols;
}

export function autoPack(items: Packable[], pageWidth = A4_WIDTH, pageHeight = A4_HEIGHT): LayoutPage[] {
  const usableH = pageHeight - PAGE_MARGIN * 2;
  const pages: LayoutPage[] = [];
  let current: LayoutItem[] = [];
  let cursorX = PAGE_MARGIN;
  let cursorY = PAGE_MARGIN;
  let rowH = 0;
  let rowCols = 0;
  let rowCount = 0;

  const flushPage = () => {
    if (current.length) pages.push({ items: current });
    current = [];
    cursorX = PAGE_MARGIN;
    cursorY = PAGE_MARGIN;
    rowH = 0;
    rowCols = 0;
    rowCount = 0;
  };

  const flushRow = () => {
    cursorX = PAGE_MARGIN;
    cursorY += rowH + PAGE_GAP;
    rowH = 0;
    rowCols = 0;
    rowCount = 0;
  };

  for (const item of items) {
    const cols = colsFor(item);
    const { w, h } = sizeOf(item);
    const cellW = colWidth(pageWidth, cols);
    let scale = cellW / Math.max(w, 1);
    let pw = cellW;
    let ph = h * scale;

    if (rowCount > 0 && rowCols !== cols) flushRow();

    if (cursorY + ph > pageHeight - PAGE_MARGIN + 1) {
      if (rowCount > 0 || current.length) flushPage();
      if (ph > usableH) {
        scale = usableH / Math.max(h, 1);
        pw = Math.min(cellW, w * scale);
        ph = usableH;
      }
    }

    current.push({
      id: crypto.randomUUID(),
      documentId: item.document.id,
      pageId: item.page.id,
      x: cursorX + (cellW - pw) / 2,
      y: cursorY,
      w: pw,
      h: ph,
    });
    rowH = Math.max(rowH, ph);
    rowCols = cols;
    rowCount += 1;
    cursorX += cellW + PAGE_GAP;
    if (rowCount >= cols) flushRow();
  }

  if (current.length) pages.push({ items: current });
  return pages.length ? pages : [{ items: [] }];
}

function packIssuedOnInvoiceSheets(
  issued: Packable[],
  pageWidth = A4_WIDTH,
  pageHeight = A4_HEIGHT,
): LayoutPage[] {
  const table = makeInvoiceListItem(pageWidth, pageHeight);
  const pages: LayoutPage[] = [];
  let current: LayoutItem[] = [table];
  let x = table.x + table.w + PAGE_GAP;
  let y = PAGE_MARGIN;
  let colW = pageWidth - PAGE_MARGIN - x;
  if (colW < 90) {
    x = PAGE_MARGIN;
    y = table.y + table.h + PAGE_GAP;
    colW = pageWidth - PAGE_MARGIN * 2;
  }

  const flush = () => {
    if (current.length) pages.push({ role: "invoices", items: current });
    current = [];
    x = PAGE_MARGIN;
    y = PAGE_MARGIN;
    colW = pageWidth - PAGE_MARGIN * 2;
  };

  for (const item of issued) {
    const { w, h } = sizeOf(item);
    let scale = colW / Math.max(w, 1);
    let pw = colW;
    let ph = h * scale;
    if (y + ph > pageHeight - PAGE_MARGIN + 1) {
      flush();
      scale = Math.min(colW / Math.max(w, 1), (pageHeight - PAGE_MARGIN * 2) / Math.max(h, 1));
      pw = w * scale;
      ph = h * scale;
    }
    current.push({
      id: crypto.randomUUID(),
      kind: "image",
      documentId: item.document.id,
      pageId: item.page.id,
      x,
      y,
      w: pw,
      h: ph,
    });
    y += ph + PAGE_GAP;
  }

  if (current.length) pages.push({ role: "invoices", items: current });
  return pages.length ? pages : [{ role: "invoices", items: [table] }];
}

export function packPeriodLayout(
  groups: { document: DocumentRecord; pages: DocumentPage[] }[],
  pageWidth = A4_WIDTH,
  pageHeight = A4_HEIGHT,
): LayoutPage[] {
  const issued: Packable[] = [];
  const other: Packable[] = [];
  for (const group of groups) {
    for (const page of group.pages) {
      const packable = { document: group.document, page };
      if (group.document.kind === "issued") issued.push(packable);
      else other.push(packable);
    }
  }
  return [...packIssuedOnInvoiceSheets(issued, pageWidth, pageHeight), ...autoPack(other, pageWidth, pageHeight)];
}
