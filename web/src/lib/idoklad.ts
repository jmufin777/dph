import { getSettings } from "./settings";

const TOKEN_URL = "https://identity.idoklad.cz/server/connect/token";
const API = "https://api.idoklad.cz/v3";

export type IdokladDoc = {
  id: number;
  type: "IssuedInvoices" | "ReceivedInvoices" | "CreditNotes" | "ReceivedReceipts";
  kind: "issued" | "received" | "credit" | "receipt";
  documentNumber: string;
  dateOfTaxing: string | null;
  dateOfIssue: string | null;
  partner: string | null;
  ico: string | null;
  dic: string | null;
  currency: string;
  totalWithoutVat: number | null;
  vat: number | null;
  totalWithVat: number | null;
  vatRate: number | null;
  raw: Record<string, unknown>;
};

type TokenCache = { token: string; exp: number };
let tokenCache: TokenCache | null = null;

async function token() {
  if (tokenCache && tokenCache.exp > Date.now() + 30_000) return tokenCache.token;
  const settings = await getSettings();
  if (!settings.idoklad_client_id || !settings.idoklad_client_secret) {
    throw new Error("iDoklad Client ID / Secret nejsou vyplněné v Nastavení.");
  }
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: settings.idoklad_client_id,
    client_secret: settings.idoklad_client_secret,
    scope: "idoklad_api",
  });
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) {
    throw new Error(`iDoklad autentizace selhala (${res.status}).`);
  }
  const data = (await res.json()) as { access_token: string; expires_in?: number };
  tokenCache = {
    token: data.access_token,
    exp: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
  return tokenCache.token;
}

async function api<T>(path: string) {
  const res = await fetch(`${API}${path}`, {
    headers: { authorization: `Bearer ${await token()}`, accept: "application/json" },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`iDoklad ${path} → ${res.status} ${text.slice(0, 240)}`);
  }
  return (await res.json()) as T;
}

type ListResponse = {
  Data?: {
    Items?: Record<string, unknown>[];
    TotalItems?: number;
  };
  Items?: Record<string, unknown>[];
};

function itemsOf(payload: ListResponse) {
  return payload.Data?.Items ?? payload.Items ?? [];
}

function asNumber(value: unknown) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value !== "") {
    const n = Number(value);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}

function asDate(value: unknown) {
  if (!value) return null;
  return String(value).slice(0, 10);
}

function mapDoc(
  row: Record<string, unknown>,
  type: IdokladDoc["type"],
  kind: IdokladDoc["kind"],
): IdokladDoc {
  const prices = (row.Prices ?? {}) as Record<string, unknown>;
  const partner = (row.Partner ?? row.Purchaser ?? {}) as Record<string, unknown>;
  return {
    id: Number(row.Id),
    type,
    kind,
    documentNumber: String(row.DocumentNumber ?? row.DocumentSerialNumber ?? row.Id),
    dateOfTaxing: asDate(row.DateOfTaxing ?? row.DateOfVatApplication),
    dateOfIssue: asDate(row.DateOfIssue),
    partner: String(partner.Name ?? partner.CompanyName ?? row.PartnerName ?? "") || null,
    ico: (partner.IdentificationNumber as string) ?? null,
    dic: (partner.VatIdentificationNumber as string) ?? null,
    currency: String(row.CurrencyCode ?? "CZK"),
    totalWithoutVat: asNumber(prices.TotalWithoutVat ?? row.TotalWithoutVat),
    vat: asNumber(prices.Vat ?? prices.TotalVat ?? row.Vat),
    totalWithVat: asNumber(prices.TotalWithVat ?? row.TotalWithVat),
    vatRate: asNumber(row.VatRate ?? row.VatRateType),
    raw: row,
  };
}

function filterQuery(from: string, to: string) {
  return encodeURIComponent(`DateOfTaxing~gte~${from}|DateOfTaxing~lte~${to}`);
}

async function listSection(
  path: IdokladDoc["type"],
  kind: IdokladDoc["kind"],
  from: string,
  to: string,
) {
  const collected: IdokladDoc[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const payload = await api<ListResponse>(
      `/${path}?page=${page}&pageSize=200&filter=${filterQuery(from, to)}`,
    );
    const rows = itemsOf(payload);
    collected.push(...rows.map((row) => mapDoc(row, path, kind)));
    if (rows.length < 200) break;
  }
  return collected;
}

export async function fetchByDuzp(from: string, to: string) {
  const groups = await Promise.allSettled([
    listSection("IssuedInvoices", "issued", from, to),
    listSection("ReceivedInvoices", "received", from, to),
    listSection("CreditNotes", "credit", from, to),
    listSection("ReceivedReceipts", "receipt", from, to),
  ]);

  const docs: IdokladDoc[] = [];
  const errors: string[] = [];
  for (const group of groups) {
    if (group.status === "fulfilled") docs.push(...group.value);
    else errors.push(group.reason instanceof Error ? group.reason.message : String(group.reason));
  }
  return { docs, errors };
}

export async function downloadPdf(type: IdokladDoc["type"], id: number) {
  const candidates = [
    `/${type}/${id}/GetPdf`,
    `/${type}/${id}/Pdf`,
    `/${type}/${id}/Document`,
    `/${type}/${id}/Attachment`,
  ];
  const auth = `Bearer ${await token()}`;
  for (const path of candidates) {
    const res = await fetch(`${API}${path}`, {
      headers: { authorization: auth, accept: "application/pdf,application/octet-stream,*/*" },
    });
    if (!res.ok) continue;
    const ctype = res.headers.get("content-type") ?? "";
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 80) continue;
    if (ctype.includes("json")) continue;
    if (buf.subarray(0, 4).toString() === "%PDF") {
      return { buffer: buf, mime: "application/pdf" as const };
    }
  }
  return null;
}

export async function pingIdoklad() {
  await token();
  await api("/IssuedInvoices?page=1&pageSize=1");
}
