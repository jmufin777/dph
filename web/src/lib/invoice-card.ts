import sharp from "sharp";
import type { IdokladDoc } from "./idoklad";
import { formatDate, money } from "./format";

function esc(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function renderIdokladCard(doc: IdokladDoc) {
  const kind =
    doc.kind === "issued"
      ? "Vydaná faktura"
      : doc.kind === "credit"
        ? "Dobropis"
        : doc.kind === "receipt"
          ? "Přijatá účtenka"
          : "Přijatá faktura";

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754" viewBox="0 0 1240 1754">
  <rect width="1240" height="1754" fill="#f7f1e4"/>
  <rect x="48" y="48" width="1144" height="1658" fill="#fffdf7" stroke="#1c1915" stroke-width="3"/>
  <rect x="48" y="48" width="18" height="1658" fill="#9b2c2c"/>
  <text x="100" y="140" font-family="Georgia, serif" font-size="28" fill="#9b2c2c" letter-spacing="4">DPH · IDOKLAD</text>
  <text x="100" y="210" font-family="Georgia, serif" font-size="54" fill="#1c1915">${esc(kind)}</text>
  <text x="100" y="270" font-family="ui-monospace, monospace" font-size="28" fill="#5c5346">${esc(doc.documentNumber)}</text>
  <line x1="100" y1="310" x2="1140" y2="310" stroke="#c4b59a" stroke-width="1.5"/>
  <text x="100" y="390" font-family="Georgia, serif" font-size="22" fill="#5c5346">Protistrana</text>
  <text x="100" y="440" font-family="Georgia, serif" font-size="36" fill="#1c1915">${esc(doc.partner ?? "—")}</text>
  <text x="100" y="500" font-family="ui-sans-serif, sans-serif" font-size="24" fill="#5c5346">IČ ${esc(doc.ico ?? "—")}   DIČ ${esc(doc.dic ?? "—")}</text>
  <text x="100" y="620" font-family="Georgia, serif" font-size="22" fill="#5c5346">DUZP</text>
  <text x="100" y="670" font-family="Georgia, serif" font-size="40" fill="#1c1915">${esc(formatDate(doc.dateOfTaxing))}</text>
  <text x="620" y="620" font-family="Georgia, serif" font-size="22" fill="#5c5346">Vystaveno</text>
  <text x="620" y="670" font-family="Georgia, serif" font-size="40" fill="#1c1915">${esc(formatDate(doc.dateOfIssue))}</text>
  <rect x="100" y="760" width="1040" height="280" fill="#f3ead8"/>
  <text x="140" y="830" font-family="Georgia, serif" font-size="22" fill="#5c5346">Základ</text>
  <text x="140" y="890" font-family="ui-sans-serif, sans-serif" font-size="36" fill="#1c1915">${esc(money(doc.totalWithoutVat, doc.currency))}</text>
  <text x="520" y="830" font-family="Georgia, serif" font-size="22" fill="#5c5346">DPH</text>
  <text x="520" y="890" font-family="ui-sans-serif, sans-serif" font-size="36" fill="#1c1915">${esc(money(doc.vat, doc.currency))}</text>
  <text x="860" y="830" font-family="Georgia, serif" font-size="22" fill="#5c5346">Celkem</text>
  <text x="860" y="890" font-family="ui-sans-serif, sans-serif" font-size="36" fill="#1c1915">${esc(money(doc.totalWithVat, doc.currency))}</text>
  <text x="100" y="1600" font-family="ui-sans-serif, sans-serif" font-size="20" fill="#8a7d68">Importováno z iDokladu podle DUZP. Originální PDF nebylo v API dostupné — karta slouží jako náhrada v sestavě.</text>
</svg>`;

  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
}
