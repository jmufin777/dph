import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from "pdf-lib";
import sharp from "sharp";
import { A4_HEIGHT, A4_WIDTH, type DocumentRecord, type LayoutPage } from "./types";
import { getPage, listDocuments } from "./documents";
import { isImageItem, isInvoiceListItem, isTextItem, normalizeCrop } from "./layout-items";
import { readStored } from "./storage";
import { formatDate, periodLabel } from "./format";

function pdfSafe(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\x20-\x7E]/g, "");
}

function wrapText(text: string, font: { widthOfTextAtSize: (t: string, s: number) => number }, size: number, maxW: number) {
  const lines: string[] = [];
  for (const raw of text.split(/\n/)) {
    const words = raw.split(/\s+/).filter(Boolean);
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > maxW && line) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    lines.push(line);
  }
  return lines;
}

export async function exportLayoutPdf(opts: {
  pages: LayoutPage[];
  pageWidth?: number;
  pageHeight?: number;
  title: string;
  year: number;
  month: number;
  periodId?: string;
}) {
  const pageWidth = opts.pageWidth ?? A4_WIDTH;
  const pageHeight = opts.pageHeight ?? A4_HEIGHT;
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.TimesRoman);
  const fontBold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const documents = opts.periodId ? await listDocuments(opts.periodId) : [];

  if (!opts.pages.length) {
    opts.pages = [{ items: [] }];
  }

  for (const [index, layoutPage] of opts.pages.entries()) {
    const page = pdf.addPage([pageWidth, pageHeight]);
    page.drawRectangle({
      x: 0,
      y: 0,
      width: pageWidth,
      height: pageHeight,
      color: rgb(0.97, 0.94, 0.88),
    });
    page.drawText(pdfSafe(`Evidence DPH · ${periodLabel(opts.year, opts.month)}`), {
      x: 24,
      y: pageHeight - 18,
      size: 8,
      font: fontBold,
      color: rgb(0.42, 0.17, 0.17),
    });
    page.drawText(pdfSafe(`${opts.title}  ·  ${formatDate(new Date())}  ·  str. ${index + 1}`), {
      x: 24,
      y: 12,
      size: 8,
      font,
      color: rgb(0.35, 0.32, 0.27),
    });

    for (const item of layoutPage.items) {
      const x = item.x;
      const y = pageHeight - item.y - item.h;
      if (isTextItem(item)) {
        page.drawRectangle({
          x,
          y,
          width: item.w,
          height: item.h,
          color: rgb(1, 1, 1),
          borderColor: rgb(0.77, 0.71, 0.6),
          borderWidth: 0.6,
        });
        const lines = wrapText(pdfSafe(item.text || "Rozpis"), font, 9, item.w - 10);
        lines.slice(0, Math.floor((item.h - 10) / 11)).forEach((line, i) => {
          page.drawText(line, { x: x + 5, y: y + item.h - 16 - i * 11, size: 9, font, color: rgb(0.2, 0.18, 0.14) });
        });
        continue;
      }
      if (isInvoiceListItem(item)) {
        drawInvoiceTable(page, font, fontBold, documents, x, y, item.w, item.h);
        continue;
      }
      if (!isImageItem(item) || !item.pageId) continue;
      const docPage = await getPage(item.pageId);
      if (!docPage) continue;
      const raw = await readStored(docPage.storage_path);
      const crop = normalizeCrop(item.crop);
      let pipeline = sharp(raw);
      if (crop.x > 0.001 || crop.y > 0.001 || crop.w < 0.999 || crop.h < 0.999) {
        const meta = await pipeline.metadata();
        const srcW = meta.width ?? 1;
        const srcH = meta.height ?? 1;
        pipeline = sharp(raw).extract({
          left: Math.round(crop.x * srcW),
          top: Math.round(crop.y * srcH),
          width: Math.max(1, Math.round(crop.w * srcW)),
          height: Math.max(1, Math.round(crop.h * srcH)),
        });
      }
      const jpeg = await pipeline.jpeg({ quality: 88 }).toBuffer();
      const image = await pdf.embedJpg(jpeg);
      page.drawImage(image, { x, y, width: item.w, height: item.h });
    }
  }

  return Buffer.from(await pdf.save());
}

function vatNum(n: number) {
  return new Intl.NumberFormat("cs-CZ", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

function drawInvoiceTable(
  page: PDFPage,
  font: PDFFont,
  fontBold: PDFFont,
  documents: DocumentRecord[],
  x: number,
  y: number,
  w: number,
  h: number,
) {
  page.drawRectangle({
    x,
    y,
    width: w,
    height: h,
    color: rgb(1, 1, 1),
    borderColor: rgb(0.77, 0.71, 0.6),
    borderWidth: 0.5,
  });
  const left = documents
    .filter((d) => d.kind === "issued")
    .map((d) => Number(d.amount_vat ?? 0));
  const right = documents
    .filter((d) => d.kind === "received" || d.kind === "receipt")
    .map((d) => Number(d.amount_vat ?? 0));
  const rows = Math.max(left.length, right.length, 1);
  const leftSum = left.reduce((s, n) => s + n, 0);
  const rightSum = right.reduce((s, n) => s + n, 0);
  const colW = (w - 10) / 2;
  const size = 7;
  const lineH = 9;
  const rightAlign = (text: string, col: 0 | 1, yy: number, bold = false) => {
    const face = bold ? fontBold : font;
    const label = pdfSafe(text);
    page.drawText(label, {
      x: x + 5 + col * colW + colW - face.widthOfTextAtSize(label, size) - 3,
      y: yy,
      size,
      font: face,
      color: rgb(0.15, 0.13, 0.1),
    });
  };
  for (let i = 0; i < rows; i++) {
    const yy = y + h - 12 - i * lineH;
    if (yy < y + 28) break;
    if (left[i] != null) rightAlign(vatNum(left[i]), 0, yy);
    if (right[i] != null) rightAlign(vatNum(right[i]), 1, yy);
  }
  const used = Math.min(rows, Math.floor((h - 40) / lineH));
  const sumY = y + h - 14 - used * lineH;
  page.drawLine({
    start: { x: x + 5, y: sumY + 8 },
    end: { x: x + w - 5, y: sumY + 8 },
    thickness: 0.5,
    color: rgb(0.2, 0.18, 0.14),
  });
  rightAlign(vatNum(leftSum), 0, sumY, true);
  rightAlign(vatNum(rightSum), 1, sumY, true);
  rightAlign(vatNum(leftSum - rightSum), 1, sumY - 12, true);
}
