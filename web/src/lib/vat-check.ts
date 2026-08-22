import type { VatLine } from "./types";

export const CZ_VAT_RATES = [21, 12, 15, 10, 0] as const;

export type VatFields = {
  amount_net: number | null;
  amount_vat: number | null;
  amount_gross: number | null;
  vat_rate: number | null;
  kind?: string;
  duzp?: string | null;
  issue_date?: string | null;
  counterparty_name?: string | null;
  ico?: string | null;
  vat_breakdown?: VatLine[];
  analysis?: { vat_breakdown?: VatLine[] };
};

export type SolvedVat = {
  net: number;
  vat: number;
  gross: number;
  rate: number | null;
  breakdown: VatLine[];
};

export function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export function amountsClose(a: number, b: number, tol = 0.05) {
  return Math.abs(a - b) <= Math.max(tol, Math.abs(b) * 0.003);
}

export function expectedVat(net: number, rate: number) {
  return round2(net * (rate / 100));
}

function abs(n: number) {
  return Math.abs(n);
}

export function findMatchingRate(net: number, vat: number): number | null {
  if (abs(net) < 0.01 && abs(vat) < 0.01) return 0;
  if (abs(net) < 0.01) return null;
  const slack = Math.max(0.05, abs(net) * 0.004);
  for (const rate of CZ_VAT_RATES) {
    if (amountsClose(expectedVat(net, rate), vat, slack)) return rate;
  }
  return null;
}

export function ratesInText(text: string) {
  const found = new Set<number>();
  for (const match of text.matchAll(/\b(21|15|12|10)(?:[.,]\d{2})?\s*%/g)) {
    found.add(Number(match[1]));
  }
  return [...found];
}

export function moneyInText(text: string) {
  const values: number[] = [];
  const re = /(\d{1,3}(?:[.\u00a0 ]\d{3})+[.,]\d{2}|\d+[.,]\d{2})/g;
  for (const match of text.matchAll(re)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (/^\s*%/.test(text.slice(end, end + 3))) continue;
    const around = text.slice(Math.max(0, start - 1), end + 8);
    if (/\d{1,2}[.,]\d{2}[.,]\d{2,4}/.test(around)) continue;
    let cleaned = match[1].replace(/[\u00a0 ]/g, "");
    if (cleaned.includes(",") && cleaned.includes(".")) {
      cleaned =
        cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")
          ? cleaned.replace(/\./g, "").replace(",", ".")
          : cleaned.replace(/,/g, "");
    } else if (cleaned.includes(",")) {
      cleaned = cleaned.replace(/\.(?=\d{3}(?:\D|$))/g, "").replace(",", ".");
    }
    const n = Number(cleaned);
    if (Number.isFinite(n) && n >= 1 && n < 10_000_000) values.push(n);
  }
  for (const match of text.matchAll(/(\d{3,5})[-–]\s*(\d{2})\b/g)) {
    const n = Number(`${match[1]}.${match[2]}`);
    if (Number.isFinite(n) && n >= 1) values.push(n);
  }
  return values;
}

function tripleScore(net: number, vat: number, gross: number, rate: number | null) {
  const sumErr = Math.abs(round2(net + vat) - gross);
  const rateErr =
    rate != null ? Math.abs(expectedVat(net, rate) - vat) : findMatchingRate(net, vat) == null ? 1 : 0;
  return sumErr + rateErr;
}

export function pickBestGross(candidates: number[], vat: number, rate: number | null) {
  const uniq = uniqueAmounts(candidates.filter((v) => v >= 1));
  if (!uniq.length) return null;
  let best = uniq[0];
  let bestScore = Number.POSITIVE_INFINITY;
  for (const gross of uniq) {
    const net = rate != null ? round2(gross / (1 + rate / 100)) : round2(gross - vat);
    const usedRate = rate ?? findMatchingRate(net, vat);
    const score = tripleScore(net, vat, gross, usedRate);
    if (score + 0.0005 < bestScore) {
      best = gross;
      bestScore = score;
    }
  }
  return best;
}

function seenInOcr(value: number, ocr: number[]) {
  return ocr.some((item) => amountsClose(item, value, 0.05));
}

function validIco(ico: string) {
  if (!/^\d{8}$/.test(ico)) return false;
  let sum = 0;
  for (let i = 0; i < 7; i++) sum += Number(ico[i]) * (8 - i);
  const rest = sum % 11;
  const check = rest === 0 ? 1 : rest === 1 ? 0 : 11 - rest;
  return check === Number(ico[7]);
}

function validIsoDate(value: string) {
  const match = value.match(/^(20\d{2})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const maxYear = new Date().getFullYear() + 1;
  return year >= 2015 && year <= maxYear;
}

export function completeVatFields<T extends VatFields>(fields: T): T {
  let net = fields.amount_net;
  let vat = fields.amount_vat;
  let gross = fields.amount_gross;
  let rate = fields.vat_rate;
  const credit = fields.kind === "credit";
  const sign = credit && (net ?? vat ?? gross ?? 0) < 0 ? -1 : 1;

  if (rate != null && !(CZ_VAT_RATES as readonly number[]).includes(rate)) {
    rate = findMatchingRate(net ?? 0, vat ?? 0) ?? rate;
  }

  if (rate != null && (CZ_VAT_RATES as readonly number[]).includes(rate)) {
    if (net != null && vat == null) vat = sign * expectedVat(abs(net), rate);
    if (gross != null && net == null && rate >= 0) {
      net = sign * round2(abs(gross) / (1 + rate / 100));
      vat = vat ?? sign * round2(abs(gross) - abs(net));
    }
    if (net != null && vat != null && gross == null) gross = round2(net + vat);
    if (net != null && gross != null && vat == null) vat = round2(gross - net);
  }

  if (net != null && vat != null && gross == null) gross = round2(net + vat);
  if (net != null && gross != null && vat == null) vat = round2(gross - net);
  if (vat != null && gross != null && net == null) net = round2(gross - vat);

  if (rate == null && net != null && vat != null) {
    rate = findMatchingRate(net, vat);
  }

  return {
    ...fields,
    amount_net: net,
    amount_vat: vat,
    amount_gross: gross,
    vat_rate: rate,
  };
}

export function vatFactCount(fields: VatFields) {
  return [fields.amount_net, fields.amount_vat, fields.amount_gross, fields.vat_rate].filter(
    (v) => v != null,
  ).length;
}

export function hasEnoughVatFacts(fields: VatFields) {
  const amounts = [fields.amount_net, fields.amount_vat, fields.amount_gross].filter(
    (v) => v != null,
  ).length;
  if (amounts >= 3) return true;
  if (fields.vat_rate != null && amounts >= 1) return true;
  if (amounts === 2 && fields.amount_net != null && fields.amount_vat != null) {
    return findMatchingRate(fields.amount_net, fields.amount_vat) != null;
  }
  return false;
}

function uniqueAmounts(values: number[]) {
  const out: number[] = [];
  for (const value of values) {
    if (!out.some((item) => Math.abs(item - value) < 0.015)) out.push(value);
  }
  return out;
}

function footerWindow(text: string) {
  const idx = text.search(
    /celkem\s+k\s+[uú]hrad|hrub[yý]\s+obrat|obrat\s+netto|celkem\s+eft|s[uo]ma\s+dph|tuma\s+dph|luma\s+dph|dph\s*[hz]\s*\d|celkov[aá]\s+[cč][aá]stka|[cč][aá]stka bez/i,
  );
  if (idx >= 0) return text.slice(idx);
  return text.slice(Math.floor(text.length * 0.5));
}

function fitGroup(amounts: number[], rate: number): VatLine | null {
  const uniq = uniqueAmounts(amounts.filter((v) => v >= 1));
  const hits: VatLine[] = [];
  for (const net of uniq) {
    const vat = expectedVat(net, rate);
    const gross = round2(net + vat);
    const vatSeen = uniq.some((item) => amountsClose(item, vat, Math.max(0.08, abs(net) * 0.004)));
    const seenGross = uniq.find((item) => amountsClose(item, gross, 1));
    if (vatSeen && seenGross) hits.push({ rate, net, vat, gross: seenGross });
    else if (vatSeen || seenGross) hits.push({ rate, net, vat, gross: seenGross ?? gross });
  }
  const max = uniq.length ? Math.max(...uniq) : 0;
  if (max >= 20) {
    const net = round2(max / (1 + rate / 100));
    const vat = round2(max - net);
    if (uniq.some((item) => amountsClose(item, vat) || amountsClose(item, net))) {
      hits.push({ rate, net, vat, gross: max });
    }
  }
  hits.sort((a, b) => b.gross - a.gross);
  return hits[0] ?? null;
}

function searchTriple(amounts: number[]): VatLine | null {
  const uniq = uniqueAmounts(amounts.filter((v) => v >= 1)).sort((a, b) => b - a);
  const hits: VatLine[] = [];
  for (const net of uniq) {
    for (const vat of uniq) {
      if (vat >= net) continue;
      const rate = findMatchingRate(net, vat);
      if (rate == null || rate === 0) continue;
      const gross = round2(net + vat);
      const found = uniq.find((item) => amountsClose(item, gross, 1));
      if (!found) continue;
      hits.push({ rate, net, vat, gross: found });
    }
  }
  hits.sort((a, b) => b.gross - a.gross);
  return hits[0] ?? null;
}

function parseRateBlocks(text: string) {
  const re = /DPH\s*[HZhZ]\s*(\d{1,2})[.,]\d{2}\s*%/gi;
  const matches = [...text.matchAll(re)];
  if (!matches.length) return [];
  const lines: VatLine[] = [];
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const rate = Number(match[1]);
    if (!(CZ_VAT_RATES as readonly number[]).includes(rate)) continue;
    const from = (match.index ?? 0) + match[0].length;
    const to = matches[i + 1]?.index ?? text.search(/s[uo]ma|tuma|luma|suna\s+DPH/i);
    const chunk = text.slice(from, to > from ? to : from + 280);
    const fitted = fitGroup(moneyInText(chunk), rate);
    if (fitted) lines.push(fitted);
  }
  return lines;
}

function parseEft(text: string) {
  const match = text.match(
    /(?:celkem|elkem|lkem)\s+EFT[^0-9-]{0,16}(\d{1,3}(?:[.\s]\d{3})*[.,]\d{2}|\d+[.,]\d{2})/i,
  );
  return match ? moneyInText(match[1])[0] ?? null : null;
}

function parseWholeLabeled(text: string) {
  const gross = text.match(
    /(?:celkem|celkov[aá]\s+[cč][aá]stka)[ \t:.]{0,4}(\d{2,7})(?![.,]\d)(?:[ \t]*Kč)?\b/i,
  );
  const vat = text.match(/\bDPH[ \t]+(\d{2,7})(?![.,]\d)(?:[ \t]*Kč)?\b/i);
  const net = text.match(/\bbez\s+(?:DPH|dan[eě])[ \t:.]{0,4}(\d{2,7})(?![.,]\d)\b/i);
  return {
    gross: gross ? Number(gross[1]) : null,
    vat: vat ? Number(vat[1]) : null,
    net: net ? Number(net[1]) : null,
  };
}

function parsePayable(text: string) {
  const match = text.match(
    /celkem\s+k\s+[uú]hrad[eě][:\s]*(\d{1,3}(?:[.\s\u00a0]\d{3})+[.,]\d{2}|\d+[.,]\d{2})/i,
  );
  return match ? moneyInText(match[1])[0] ?? null : null;
}

function parseSumaDph(text: string) {
  const idx = text.search(/(?:s[uo]ma|tuma|luma|suna)\s+DPH/i);
  if (idx < 0) return null;
  const amounts = moneyInText(text.slice(idx, idx + 80));
  if (amounts.length < 2) return null;
  return { gross: amounts[0], vat: amounts[1] };
}

function parseRounding(text: string) {
  const match = text.match(/zaokrouhlen[ií]:?\s*(-?[\d.,]+)/i);
  if (!match) return 0;
  return moneyInText(match[1].replace("-", ""))[0]
    ? (match[1].trim().startsWith("-") ? -1 : 1) * (moneyInText(match[1].replace("-", ""))[0] ?? 0)
    : 0;
}

export function solveVatFromText(text: string): SolvedVat | null {
  const footer = footerWindow(text);
  const blocks = parseRateBlocks(footer);
  const eft = parseEft(text) ?? parseEft(footer);
  const payable = parsePayable(text) ?? parsePayable(footer);
  const suma = parseSumaDph(footer);
  const rounding = parseRounding(text);
  const rates = ratesInText(text);

  if (blocks.length >= 1) {
    let lines = [...blocks];
    const totalGross = eft ?? suma?.gross ?? null;
    const totalVat = suma?.vat ?? null;
    if (lines.length === 1 && totalGross != null && !amountsClose(lines[0].gross, totalGross, 1)) {
      const restGross = round2(totalGross - lines[0].gross);
      const restVat = totalVat != null ? round2(totalVat - lines[0].vat) : null;
      const restNet = restVat != null ? round2(restGross - restVat) : round2(restGross / 1.12);
      const restRate =
        restVat != null ? findMatchingRate(restNet, restVat) : findMatchingRate(round2(restGross / 1.12), round2(restGross - restGross / 1.12));
      if (restGross >= 1 && restRate != null) {
        const rest: VatLine = {
          rate: restRate,
          net: restVat != null ? restNet : round2(restGross / (1 + restRate / 100)),
          vat: restVat ?? expectedVat(round2(restGross / (1 + restRate / 100)), restRate),
          gross: restGross,
        };
        lines = rest.rate === lines[0].rate ? lines : [rest, lines[0]].sort((a, b) => a.rate - b.rate);
      }
    }
    let net = round2(lines.reduce((s, line) => s + line.net, 0));
    const vat = round2(lines.reduce((s, line) => s + line.vat, 0));
    let gross = round2(lines.reduce((s, line) => s + line.gross, 0));
    const rate = lines.length === 1 ? lines[0].rate : null;
    const cousins = moneyInText(footer).filter((item) => Math.abs(item - gross) <= 0.15);
    const twins = cousins.flatMap((item) => {
      const cents = Math.round((item % 1) * 100);
      return cents % 10 === 3 ? [round2(item + 0.05)] : [];
    });
    const chosen = pickBestGross(
      [gross, totalGross, suma?.gross, eft, ...cousins, ...twins].filter((v): v is number => v != null),
      vat,
      rate,
    );
    if (chosen != null) {
      gross = chosen;
      if (rate != null && lines.length === 1) {
        net = round2(gross / (1 + rate / 100));
        lines = [{ rate, net, vat, gross }];
      } else if (lines.length === 1) {
        net = round2(gross - vat);
        lines = [{ ...lines[0], net, vat, gross }];
      }
    }
    if (net && vat && gross) return { net, vat, gross, rate, breakdown: lines };
  }

  const footerMoney = moneyInText(footer);
  const whole = parseWholeLabeled(text);
  const rate = rates.length === 1 ? rates[0] : rates.includes(21) && rates.length <= 2 ? 21 : rates[0] ?? null;

  const hintedGross = payable ?? eft ?? suma?.gross ?? whole.gross ?? null;
  const hintedVat = suma?.vat ?? whole.vat ?? null;

  if (hintedGross != null && rate != null) {
    const fitted = fitGroup(uniqueAmounts([hintedGross, hintedVat, ...footerMoney].filter((v): v is number => v != null)), rate);
    if (fitted && amountsClose(fitted.gross, hintedGross, 1)) {
      return { ...fitted, rate, breakdown: [fitted] };
    }
    const net = round2(hintedGross / (1 + rate / 100));
    const vat = hintedVat && amountsClose(hintedVat, expectedVat(net, rate), 1)
      ? hintedVat
      : expectedVat(net, rate);
    if (hintedVat == null || amountsClose(vat, hintedVat, 1) || amountsClose(net + vat + rounding, hintedGross, 1)) {
      return { net, vat, gross: hintedGross, rate, breakdown: [{ rate, net, vat, gross: hintedGross }] };
    }
  }

  if (whole.net != null && (hintedVat != null || hintedGross != null || rate != null)) {
    const fromWhole = completeVatFields({
      amount_net: whole.net,
      amount_vat: hintedVat,
      amount_gross: hintedGross,
      vat_rate: rate,
    });
    if (hasEnoughVatFacts(fromWhole) && fromWhole.amount_net && fromWhole.amount_vat && fromWhole.amount_gross) {
      const matched = findMatchingRate(fromWhole.amount_net, fromWhole.amount_vat);
      return {
        net: fromWhole.amount_net,
        vat: fromWhole.amount_vat,
        gross: fromWhole.amount_gross,
        rate: matched ?? fromWhole.vat_rate,
        breakdown:
          matched != null
            ? [{ rate: matched, net: fromWhole.amount_net, vat: fromWhole.amount_vat, gross: fromWhole.amount_gross }]
            : [],
      };
    }
  }

  if (hintedGross != null && hintedVat != null) {
    const net = round2(hintedGross - hintedVat);
    const matched = findMatchingRate(net, hintedVat);
    if (matched != null) {
      return {
        net,
        vat: hintedVat,
        gross: hintedGross,
        rate: matched,
        breakdown: [{ rate: matched, net, vat: hintedVat, gross: hintedGross }],
      };
    }
    if (rates.length > 1) {
      return { net, vat: hintedVat, gross: hintedGross, rate: null, breakdown: [] };
    }
  }

  if (rate != null) {
    const fitted = fitGroup(footerMoney, rate);
    if (fitted) return { ...fitted, rate, breakdown: [fitted] };
  }

  const triple = searchTriple(footerMoney);
  if (triple) return { net: triple.net, vat: triple.vat, gross: triple.gross, rate: triple.rate, breakdown: [triple] };
  return null;
}

export function extractionProblems(fields: VatFields, ocrText = ""): string[] {
  const problems: string[] = [];
  const net = fields.amount_net;
  const vat = fields.amount_vat;
  const gross = fields.amount_gross;
  const rate = fields.vat_rate;
  const credit = fields.kind === "credit";
  const mixed = (fields.vat_breakdown ?? fields.analysis?.vat_breakdown ?? []).length > 1;
  if (!hasEnoughVatFacts(fields)) {
    problems.push("málo údajů (potřeba 3: částky, nebo částka + sazba)");
  }

  if (net != null && vat != null && gross != null) {
    const sum = round2(net + vat);
    const matched = findMatchingRate(net, vat);
    const slack = matched != null ? 1 : 0.1;
    if (!amountsClose(sum, gross, slack)) {
      problems.push("základ + DPH nesedí na celkem");
    }
  }

  if (!credit) {
    if (net != null && net < 0) problems.push("základ je záporný");
    if (vat != null && vat < 0) problems.push("DPH je záporné");
    if (gross != null && gross < 0) problems.push("celkem je záporné");
    if (net != null && vat != null && vat > net + 0.1 && abs(net) >= 1) {
      problems.push("DPH je větší než základ");
    }
    if (net != null && gross != null && gross + 0.05 < net) {
      problems.push("celkem je menší než základ");
    }
  }

  if (!mixed && net != null && vat != null && abs(net) >= 1) {
    const matched = findMatchingRate(net, vat);
    if (matched == null) problems.push("nesedí ani na jednu sazbu DPH");
    else if (rate != null && rate !== matched && rate !== 0) {
      problems.push(`sazba ${rate} % nesedí, vychází ${matched} %`);
    }
  }

  if (rate != null && net != null && vat != null && rate > 0) {
    if (!amountsClose(expectedVat(net, rate), vat, Math.max(0.08, abs(net) * 0.004))) {
      problems.push("křížový výpočet DPH nesedí");
    }
  }
  if (rate != null && rate > 0 && net != null && gross != null && amountsClose(net, gross, 0.02)) {
    problems.push("celkem = základ při nenulové sazbě");
  }

  const mentioned = ratesInText(ocrText);
  if (mentioned.includes(21) && rate === 0 && vat === 0 && net != null && abs(net) >= 1) {
    problems.push("v textu je 21 %, výsledek má 0 %");
  }

  const ocrMoney = ocrText ? moneyInText(ocrText) : [];
  if (ocrMoney.length > 0 && (net != null || gross != null)) {
    const netOk = net == null || seenInOcr(net, ocrMoney);
    const grossOk = gross == null || seenInOcr(gross, ocrMoney);
    if (!netOk && !grossOk) problems.push("částky nejsou v OCR");
  }

  if (net != null && (abs(net) === 21 || abs(net) === 12 || abs(net) === 15 || abs(net) === 10)) {
    if (gross != null && abs(gross) < 30) problems.push("částka vypadá jako sazba DPH");
  }

  if (!fields.duzp) problems.push("chybí DUZP");
  else if (!validIsoDate(fields.duzp)) problems.push("DUZP je nesmysl");
  if (fields.issue_date && !validIsoDate(fields.issue_date)) problems.push("datum vystavení je nesmysl");
  if (!fields.counterparty_name) problems.push("chybí dodavatel");
  if (fields.ico && !validIco(fields.ico)) problems.push("IČO neprojde kontrolou");

  return problems;
}
