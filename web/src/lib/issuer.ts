import type { DocumentKind } from "./types";

export function normalizeIco(value: string | null | undefined) {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits.length >= 8 ? digits.slice(0, 8) : digits;
}

export function looksLikeIco(value: string | null | undefined) {
  return /^\d{8}$/.test(normalizeIco(value));
}

function partyBlock(text: string, start: RegExp, stop: RegExp) {
  const match = text.match(start);
  if (!match || match.index === undefined) return "";
  const rest = text.slice(match.index);
  const stopAt = rest.slice(match[0].length).search(stop);
  return (stopAt >= 0 ? rest.slice(0, match[0].length + stopAt) : rest.slice(0, 900)).trim();
}

export function extractPartyIco(block: string) {
  if (!block) return null;
  const dic = block.match(/DI[ČC][:\s]*(CZ\d{8,10})/i)?.[1];
  return (
    block.match(/I[ČC0O][:\s]*(\d{8})/i)?.[1] ??
    dic?.replace(/^CZ/i, "").slice(0, 8) ??
    null
  );
}

export function listIcos(text: string) {
  const found = new Set<string>();
  for (const match of text.matchAll(/I[ČC0O][:\s]*(\d{8})/gi)) found.add(match[1]);
  for (const match of text.matchAll(/\bCZ(\d{8})\d?\b/gi)) found.add(match[1]);
  return [...found];
}

export function extractParties(text: string) {
  const supplier = partyBlock(
    text,
    /dodavatel|prod[aá]vaj[ií]c[ií]|vystavovatel|vystavil/i,
    /odb[eě]ratel|kupuj[ií]c[ií]|p[rř][ií]jemce|platebn[ií]\s+podm|iban|rekapitulace|souhrn\s+dph/i,
  );
  const customer = partyBlock(
    text,
    /odb[eě]ratel|kupuj[ií]c[ií]|p[rř][ií]jemce/i,
    /dodavatel|platebn[ií]\s+podm|iban|rekapitulace|souhrn\s+dph|zp[uů]sob\s+[uú]hrady|zp[uů]sob\s+platby/i,
  );
  return {
    supplier: { block: supplier, ico: extractPartyIco(supplier) },
    customer: { block: customer, ico: extractPartyIco(customer) },
  };
}

function isCredit(text: string) {
  const head = text.slice(0, 900);
  return /(?:^|\n)\s*(?:opravn[yý]\s+da[nň]ov[yý]\s+doklad|dobropis)\b/i.test(head);
}

function isReceipt(text: string) {
  const head = text.slice(0, 900);
  return /\b(?:paragon|[uú][cč]tenka)\b/i.test(head) && !/faktura/i.test(head);
}

export function classifyDocumentKind(
  text: string,
  hint?: DocumentKind | null,
  issuerIco?: string | null,
): DocumentKind {
  const credit = isCredit(text);
  const own = normalizeIco(issuerIco);
  const hasOwn = /^\d{8}$/.test(own);

  if (hasOwn) {
    const parties = extractParties(text);
    const inSupplier =
      parties.supplier.ico === own ||
      (Boolean(parties.supplier.block) &&
        parties.supplier.block.includes(own) &&
        parties.customer.ico !== own);
    const inCustomer =
      parties.customer.ico === own ||
      (Boolean(parties.customer.block) &&
        parties.customer.block.includes(own) &&
        parties.supplier.ico !== own);

    if (inSupplier && !inCustomer) return credit ? "credit" : "issued";
    if (inCustomer && !inSupplier) {
      if (credit) return "credit";
      if (isReceipt(text)) return "receipt";
      return "received";
    }

    if (text.includes(own)) {
      const idx = text.indexOf(own);
      const dod = text.search(/dodavatel|prod[aá]vaj[ií]c[ií]/i);
      const odb = text.search(/odb[eě]ratel|kupuj[ií]c[ií]/i);
      if (dod >= 0 && odb >= 0) {
        const nearerSupplier = Math.abs(idx - dod) <= Math.abs(idx - odb);
        if (nearerSupplier) return credit ? "credit" : "issued";
        if (credit) return "credit";
        if (isReceipt(text)) return "receipt";
        return "received";
      }
    }
  }

  if (hint === "issued") return credit ? "credit" : "issued";
  if (hint === "credit") return "credit";
  if (hint === "receipt") return isReceipt(text) ? "receipt" : hint;
  if (credit) return "credit";
  if (isReceipt(text)) return "receipt";
  return hint && hint !== "other" ? hint : "received";
}

export function isIncomeKind(kind: string) {
  return kind === "issued";
}
