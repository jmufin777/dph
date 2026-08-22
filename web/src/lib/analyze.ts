import {
  classifyDocumentKind,
  extractParties,
  listIcos,
  normalizeIco,
} from "./issuer";
import { isoDate } from "./format";
import { getSettings } from "./settings";
import type { DocumentAnalysis, DocumentKind, VatLine } from "./types";
import { completeVatFields, extractionProblems, solveVatFromText, vatFactCount } from "./vat-check";

export type AnalyzeOptions = {
  hintKind?: DocumentKind | null;
  issuerIco?: string | null;
};

export type ExtractedFields = {
  duzp: string | null;
  issue_date: string | null;
  doc_number: string | null;
  counterparty_name: string | null;
  ico: string | null;
  dic: string | null;
  currency: string;
  amount_net: number | null;
  amount_vat: number | null;
  amount_gross: number | null;
  vat_rate: number | null;
  kind: "received" | "issued" | "receipt" | "credit" | "other";
  analysis: DocumentAnalysis;
};

const DATE_RE = /\b(\d{1,2})[.\-/]\s*(\d{1,2})[.\-/]\s*(\d{2,4})\b/g;
const ISO_RE = /\b(20\d{2})-(\d{2})-(\d{2})\b/g;
const MONEY_RE = /(\d{1,3}(?:[.\s\u00a0]\d{3})+[.,]\d{2}|\d+[.,]\d{2})/g;
const JUNK_NUMBER = /^(objedn[aá]vk[yy]|strana|dokladu|faktury|dan[eě]|polozk|artikl|potvrzen)/i;

const KNOWN_FIRMS = [
  { name: "Bauhaus k.s.", ico: "49435388", aliases: ["bauhaus", "auraus", "araus", "bauhaup", "biuhaus"] },
  { name: "ČEZ a.s.", ico: "45274649", aliases: ["čez", "cez"] },
  { name: "Konecta Czech a.s.", ico: "26418037", aliases: ["konecta"] },
];

function compact(text: string) {
  return text
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/:\s*\n\s*/g, ": ")
    .replace(/\n{3,}/g, "\n\n");
}

function toIso(d: string, m: string, y: string) {
  const month = Number(m);
  const day = Number(d);
  let year = y;
  if (year.length === 2) year = `20${year}`;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (Number(year) < 2000 || Number(year) > 2100) return null;
  return `${year}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

function parseAmount(raw: string) {
  let cleaned = raw.replace(/\s/g, "").replace(/Kč|CZK|EUR|USD/gi, "");
  if (cleaned.includes(",") && cleaned.includes(".")) {
    cleaned =
      cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")
        ? cleaned.replace(/\./g, "").replace(",", ".")
        : cleaned.replace(/,/g, "");
  } else if (cleaned.includes(",")) {
    cleaned = cleaned.replace(/\.(?=\d{3}(?:\D|$))/g, "").replace(",", ".");
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function amountsIn(text: string, from = 0, len = text.length) {
  const slice = text.slice(from, from + len);
  const found: { value: number; index: number }[] = [];
  for (const match of slice.matchAll(MONEY_RE)) {
    const end = (match.index ?? 0) + match[0].length;
    if (/^\s*%/.test(slice.slice(end, end + 3))) continue;
    const value = parseAmount(match[1]);
    if (value !== null && value >= 1 && value < 10_000_000) {
      found.push({ value, index: from + (match.index ?? 0) });
    }
  }
  return found;
}

function moneyAfter(text: string, labels: RegExp, window = 220, pick: "first" | "max" | "last" = "first") {
  const global = new RegExp(labels.source, labels.flags.includes("g") ? labels.flags : `${labels.flags}g`);
  const found: { value: number; index: number }[] = [];
  for (const match of text.matchAll(global)) {
    if (match.index === undefined) continue;
    found.push(...amountsIn(text, match.index, window));
  }
  if (!found.length) return null;
  if (pick === "max") return found.reduce((a, b) => (a.value >= b.value ? a : b)).value;
  if (pick === "last") return found[found.length - 1].value;
  return found[0].value;
}

function datesIn(text: string) {
  const dates: string[] = [];
  for (const match of text.matchAll(DATE_RE)) {
    const iso = toIso(match[1], match[2], match[3]);
    if (iso) dates.push(iso);
  }
  for (const match of text.matchAll(ISO_RE)) {
    dates.push(`${match[1]}-${match[2]}-${match[3]}`);
  }
  return dates;
}

function dateAfterLabel(text: string, labels: RegExp, window = 80) {
  const block = text.match(labels);
  if (!block || block.index === undefined) return null;
  return datesIn(text.slice(block.index, block.index + window))[0] ?? null;
}

function labeledValue(text: string, labels: RegExp) {
  const match = text.match(labels);
  if (!match) return null;
  const value = (match[1] ?? "").trim();
  if (!value || JUNK_NUMBER.test(value)) return null;
  return value;
}

function extractIcoDic(text: string) {
  for (const firm of KNOWN_FIRMS) {
    if (text.includes(firm.ico)) {
      const dic = text.match(new RegExp(`CZ${firm.ico}\\d?`, "i"))?.[0] ?? `CZ${firm.ico}`;
      return { ico: firm.ico, dic };
    }
  }
  const supplierPart = text.split(/odb[eě]ratel|odberatel|p[rř][ií]jemce/i)[0] ?? text;
  const supplierDic = supplierPart.match(/DI[ČC][:\s]*(CZ\d{8,10})/i)?.[1] ?? null;
  const supplierIco =
    supplierPart.match(/I[ČC0O][:\s]*(\d{8})/i)?.[1] ??
    supplierDic?.replace(/^CZ/i, "").slice(0, 8) ??
    null;
  const labeledIco = text.match(/\bI[ČC0O][:\s]+(\d{8})\b/i);
  const labeledDic = text.match(/\bDI[ČC][:\s]+(CZ\d{8,10})\b/i);
  return {
    ico: supplierIco ?? labeledIco?.[1] ?? null,
    dic: supplierDic ?? labeledDic?.[1] ?? null,
  };
}

function pickCounterparty(
  text: string,
  kind: ExtractedFields["kind"],
  fallbackIco: string | null,
  fallbackDic: string | null,
  issuerIco?: string | null,
) {
  const own = normalizeIco(issuerIco);
  const parties = extractParties(text);
  const preferCustomer = kind === "issued" || kind === "credit";
  const block = preferCustomer ? parties.customer.block : parties.supplier.block;
  const others = listIcos(text).filter((item) => item !== own);
  let ico = (preferCustomer ? parties.customer.ico : parties.supplier.ico) ?? fallbackIco;
  if (own && ico === own) ico = others[0] ?? null;
  if (!ico) ico = others[0] ?? null;
  const dic =
    ico && fallbackDic?.includes(ico)
      ? fallbackDic
      : ico
        ? (text.match(new RegExp(`CZ${ico}\\d?`, "i"))?.[0] ?? `CZ${ico}`)
        : fallbackDic;
  return {
    ico,
    dic: own && dic?.includes(own) && ico !== own ? (ico ? `CZ${ico}` : null) : dic,
    nameSource: block || text,
  };
}

const SKIP_NAME =
  /strana\s+\d|da[nň]ov[yý]\s+doklad|kontakt na|telefon|e-mail|duzp|datum|č[ií]slo|origin[aá]l|kopie|^[čc]ist[aá]$|energie|zítřka|objedn[aá]vk|z[aá]kazn[ií]k|dodavatel|odb[eě]ratel|komer[cč]n[ií]\s+bank/i;

function normalizeToken(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function editDistance(a: string, b: string) {
  const rows = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (__, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
    }
  }
  return rows[a.length][b.length];
}

function knownFirm(text: string, ico: string | null) {
  const compactText = normalizeToken(text);
  for (const firm of KNOWN_FIRMS) {
    if (ico === firm.ico || text.includes(firm.ico)) return firm.name;
    if (firm.aliases.some((alias) => compactText.includes(normalizeToken(alias)))) return firm.name;
    const alias = firm.aliases[0];
    const tokens = text.split(/[^\p{L}]+/u).map(normalizeToken).filter((t) => t.length >= 5);
    if (tokens.some((token) => editDistance(token, normalizeToken(alias)) <= 2)) return firm.name;
  }
  return null;
}

function companyName(text: string, ico: string | null) {
  const known = knownFirm(text, ico);
  if (known) return known;
  const afterParty = text.match(
    /(?:dodavatel|odb[eě]ratel|prod[aá]vaj[ií]c[ií]|kupuj[ií]c[ií])[:\s]+([A-ZÁ-Ž][^\n]{2,70})/i,
  );
  if (afterParty?.[1] && !SKIP_NAME.test(afterParty[1])) {
    return afterParty[1].replace(/\s+/g, " ").trim();
  }
  const firm = text.match(
    /\b((?:[A-ZÁ-Ž][\wÁ-ž.&-]+\s+){0,3}[A-ZÁ-Ž][\wÁ-ž.&-]{2,40})\s+(s\.\s*r\.\s*o\.|k\.\s*s\.|a\.\s*s\.|v\.\s*o\.\s*s\.|spol\.\s*s\s*r\.\s*o\.)/i,
  );
  if (firm && !SKIP_NAME.test(firm[1])) {
    return `${firm[1].trim()} ${firm[2].replace(/\s+/g, "")}`;
  }
  const line = text
    .split("\n")
    .map((row) => row.trim().replace(/[,;]+$/, ""))
    .find(
      (row) =>
        row.length > 3 &&
        /[A-Za-zÁ-ž]{3,}/.test(row) &&
        !SKIP_NAME.test(row) &&
        !/\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4}/.test(row),
    );
  return line ?? null;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function closestAmount(values: number[], target: number, tolerance = 0.05) {
  let best: number | null = null;
  let bestDiff = tolerance;
  for (const value of values) {
    const diff = Math.abs(value - target);
    if (diff <= bestDiff) {
      best = value;
      bestDiff = diff;
    }
  }
  return best;
}

function extractAmounts(text: string, vatRate: number | null) {
  const all = amountsIn(text).map((item) => item.value);
  let net = moneyAfter(
    text,
    /z[aá]klad(?:\s+dan[eě])?|[cč][aá]stka bez(?:\s+DPH)?|bez dan[eě]|bez DPH|obrat netto/i,
    160,
    "first",
  );
  let gross = moneyAfter(
    text,
    /fakturovan[aá]\s+[cč][aá]stka|celkov[aá]\s+[cč][aá]stka|celkov[yý]\s+sou[cč]et|zaplaceno|k\s+[uú]hrad[eě]/i,
    280,
    "max",
  );
  const payable = moneyAfter(text, /celkem\s+k\s+[uú]hrad[eě]/i, 80, "first");
  if (payable) gross = payable;
  const eft = moneyAfter(text, /(?:celkem|elkem|lkem)\s+EFT/i, 80, "first");
  if (!payable && eft && eft > 20) gross = eft;

  let vat = moneyAfter(
    text,
    /(?:v[yý][sš]e|suma|tuma|luma|suna)\s+DPH|DPH\s*\(\s*\d+[.,]?\d*\s*%\s*\)/i,
    80,
    "first",
  );
  if (vat !== null && net !== null && Math.abs(vat - net) < 0.05) vat = null;

  if (net !== null && vatRate !== null) {
    const expectedVat = round2(net * (vatRate / 100));
    vat = closestAmount(all, expectedVat, 0.05) ?? vat;
    const expectedGross = round2(net + expectedVat);
    const rounded = closestAmount(all, expectedGross, 1);
    if (rounded && rounded !== net) gross = rounded;
    else if (!gross || gross === net) gross = closestAmount(all, expectedGross, 1) ?? expectedGross;
  }

  if ((gross === null || gross === net) && !eft) {
    const card = moneyAfter(text, /mastercard|master\s*card|visa|maestro/i, 50, "first");
    if (card && card > 20 && card !== net) gross = card;
  }
  if (net !== null && vat !== null && (gross === null || gross === net)) {
    const expected = round2(net + vat);
    gross = closestAmount(all, expected, 1) ?? expected;
  }
  if (gross !== null && net !== null && vat === null && gross > net) {
    vat = round2(gross - net);
  }
  return { net, vat, gross };
}

export function extractFromText(rawText: string, options: AnalyzeOptions = {}): ExtractedFields {
  const text = compact(rawText);
  const ids = extractIcoDic(text);
  const kind = classifyDocumentKind(text, options.hintKind, options.issuerIco);
  const party = pickCounterparty(text, kind, ids.ico, ids.dic, options.issuerIco);
  const ico = party.ico;
  const dic = party.dic;

  const eetDate = (() => {
    const match = text.match(/\b(\d{1,2})[.](\d{1,2})[.](\d{2,4})\s+\d{1,2}:\d{2}/);
    return match ? toIso(match[1], match[2], match[3]) : null;
  })();
  const duzp =
    dateAfterLabel(
      text,
      /DUZP|uskute[cč]n[eě]n[ií] zdaniteln|zdaniteln[eé]ho pln[eě]n[ií]|uskut\.?\s*zda[nň]\.?\s*pln|vystaven[ií1l]\s*=\s*DU[Z7]P|Date of taxable/i,
      360,
    ) ??
    dateAfterLabel(text, /EET:|mastercard|master\s*card|datum:/i) ??
    eetDate;

  const issue = dateAfterLabel(text, /datum vystaven|vystaveno|date of issue|datum dokladu/i, 360);
  const duzpFinal = duzp ?? issue;

  const eetNumber = text.match(/EET:\s*pokladna\/doklad:\s*(\d{3,5}\/\d{5,10})/i)?.[1] ?? null;
  const titleNumber = text.match(
    /faktura\s*[-–—:]?\s*da[nň]ov[yý]\s+doklad\s+(\d{5,12})/i,
  )?.[1];
  const factNumber = text.match(
    /da[nň]ov[yý]\s+doklad\s*[-–—]?\s*faktura\s*č\.?\s*(\d{3,20})/i,
  )?.[1];
  const vsNumber = text.match(/variabiln[ií][:\s]+(\d{5,12})/i)?.[1];
  const docNumber =
    titleNumber ??
    labeledValue(
      text,
      /(?:[cč][ií]slo\s+da[nň]ov[eé]ho\s+dokladu|[cč][ií]slo\s+faktury|[cč][ií]slo\s+dokladu|faktura(?:\s+č\.|\s+c\.|\s+cislo)?)[:\s]*([A-Z0-9][A-Z0-9\/-]{2,23})/i,
    ) ??
    factNumber ??
    vsNumber ??
    labeledValue(text, /(?:eviden[cč]n[ií]\s+[cč][ií]slo)[:\s]*([A-Z0-9][A-Z0-9\/-]{2,23})/i) ??
    eetNumber;

  const rateMatch = text.match(/(?:sazba\s+)?DPH\s*\(?\s*(21|12|15|10|0)\s*%/i);
  const labeledRate = rateMatch ? Number(rateMatch[1]) : null;
  const solved = solveVatFromText(text);
  const fallback = extractAmounts(text, solved?.rate ?? labeledRate);
  const amount_net = solved?.net ?? fallback.net;
  const amount_vat = solved?.vat ?? fallback.vat;
  const amount_gross = solved?.gross ?? fallback.gross;
  const vat_rate = solved?.rate ?? labeledRate;

  const vat_breakdown: VatLine[] =
    solved?.breakdown?.length
      ? solved.breakdown
      : vat_rate !== null && amount_net !== null && amount_vat !== null && amount_gross !== null
        ? [{ rate: vat_rate, net: amount_net, vat: amount_vat, gross: amount_gross }]
        : [];

  const completed = completeVatFields({
    duzp: duzpFinal,
    issue_date: issue ?? duzpFinal,
    doc_number: docNumber,
    counterparty_name: companyName(party.nameSource, ico),
    ico,
    dic,
    currency: /\bEUR\b/.test(text) && !/\bCZK\b/.test(text) ? "EUR" : "CZK",
    amount_net,
    amount_vat,
    amount_gross,
    vat_rate,
    kind,
    analysis: {
      engine: solved ? "rules" : "regex",
      confidence: solved ? 0.88 : 0.55,
      vat_breakdown,
      facts: vatFactCount({
        amount_net,
        amount_vat,
        amount_gross,
        vat_rate,
      }),
    },
  });
  completed.analysis.facts = vatFactCount(completed);
  return completed;
}

function asNumber(value: unknown) {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") return parseAmount(value);
  return null;
}

export { extractionProblems } from "./vat-check";

function keep<T>(next: T | null | undefined, prev: T): T {
  if (next == null || next === "") return prev;
  return next;
}

function mergeExtracted(
  seed: ExtractedFields,
  parsed: Partial<ExtractedFields>,
  engine: string,
  confidence: number,
  notes: string,
): ExtractedFields {
  return completeVatFields({
    ...seed,
    duzp: isoDate(parsed.duzp) ?? seed.duzp,
    issue_date: isoDate(parsed.issue_date) ?? seed.issue_date,
    doc_number: keep(parsed.doc_number, seed.doc_number),
    counterparty_name: keep(parsed.counterparty_name, seed.counterparty_name),
    ico: keep(parsed.ico, seed.ico),
    dic: keep(parsed.dic, seed.dic),
    currency: keep(parsed.currency, seed.currency),
    amount_net: asNumber(parsed.amount_net) ?? seed.amount_net,
    amount_vat: asNumber(parsed.amount_vat) ?? seed.amount_vat,
    amount_gross: asNumber(parsed.amount_gross) ?? seed.amount_gross,
    vat_rate: asNumber(parsed.vat_rate) ?? seed.vat_rate,
    kind: keep(parsed.kind, seed.kind),
    analysis: {
      engine,
      confidence,
      vat_breakdown: parsed.analysis?.vat_breakdown ?? seed.analysis.vat_breakdown,
      notes,
    },
  });
}

function preferBetter(current: ExtractedFields, candidate: ExtractedFields, ocrText: string) {
  return extractionProblems(candidate, ocrText).length < extractionProblems(current, ocrText).length
    ? candidate
    : current;
}

async function refineWithAi(
  text: string,
  seed: ExtractedFields,
  model: string,
  options: AnalyzeOptions = {},
): Promise<ExtractedFields | null> {
  const settings = await getSettings();
  if (!settings.openai_api_key || !model) return null;

  const res = await fetch(`${settings.openai_base_url.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${settings.openai_api_key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            `Jsi účetní asistent pro evidenci DPH v ČR. Z OCR textu daňového dokladu vytáhni strukturovaná pole. Data ve formátu YYYY-MM-DD. Částky jako čísla. kind: received|issued|receipt|credit|other.${
              seed.kind === "issued" || options.hintKind === "issued"
                ? " Tento doklad je vydaná faktura (příjem): kind=issued. IČ/jméno ber z odběratele, ne z nás."
                : " Titulek „Faktura - daňový doklad“ je přijatá faktura (received), ne dobropis."
            }${
              options.issuerIco
                ? ` Naše IČO je ${options.issuerIco}. Když je toto IČO u dodavatele, kind=issued a protistrana je odběratel. Když je u odběratele, kind=received a protistrana je dodavatel.`
                : ""
            } Dobropis jen když je to opravný daňový doklad. Číslo dokladu není číslo objednávky. Odpověz jen JSON.`,
        },
        {
          role: "user",
          content: `OCR:\n${text.slice(0, 12000)}\n\nNávrh:\n${JSON.stringify(seed)}\n\nChybí nebo nesedí: ${extractionProblems(seed, text).join(", ") || "nic"}`,
        },
      ],
    }),
    signal: AbortSignal.timeout(40_000),
  });

  if (!res.ok) return null;
  const payload = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const raw = payload.choices?.[0]?.message?.content;
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<ExtractedFields>;
    return mergeExtracted(seed, parsed, `vision+${model}`, 0.82, model);
  } catch {
    return null;
  }
}

function lockKind(fields: ExtractedFields, text: string, options: AnalyzeOptions) {
  return {
    ...fields,
    kind: classifyDocumentKind(text, options.hintKind ?? fields.kind, options.issuerIco),
  };
}

export async function analyzeOcrText(text: string, options: AnalyzeOptions = {}) {
  const seed = extractFromText(text, options);
  const settings = await getSettings();
  const cheap = process.env.OPENAI_MODEL_CHEAP || "gemini-2.5-flash-lite";
  const strong = settings.openai_model || "gemini-3.5-flash-lite";

  let current = seed;
  if (!settings.openai_api_key || extractionProblems(current, text).length === 0) {
    return lockKind(current, text, options);
  }

  const first = await refineWithAi(text, current, cheap, options);
  if (first) current = preferBetter(current, first, text);
  if (extractionProblems(current, text).length === 0) return lockKind(current, text, options);
  if (strong === cheap) return lockKind(current, text, options);

  const second = await refineWithAi(text, current, strong, options);
  if (second) current = preferBetter(current, second, text);
  const leftover = extractionProblems(current, text);
  if (leftover.length > 0) {
    current = {
      ...current,
      analysis: {
        ...current.analysis,
        confidence: Math.min(current.analysis.confidence ?? 0.5, 0.55),
        notes: `${current.analysis.notes ?? current.analysis.engine ?? "ai"}; stále: ${leftover.join(", ")}`,
      },
    };
  }
  return lockKind(current, text, options);
}
