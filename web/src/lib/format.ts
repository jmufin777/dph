const MONTHS = [
  "leden",
  "únor",
  "březen",
  "duben",
  "květen",
  "červen",
  "červenec",
  "srpen",
  "září",
  "říjen",
  "listopad",
  "prosinec",
];

export function monthName(month: number) {
  return MONTHS[month - 1] ?? String(month);
}

export function periodLabel(year: number, month: number) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function money(value: string | number | null | undefined, currency = "CZK") {
  if (value === null || value === undefined || value === "") return "—";
  const n = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(n)) return "—";
  return new Intl.NumberFormat("cs-CZ", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(n);
}

export function isoDate(value: string | Date | number | null | undefined) {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    const fromNum = new Date(value);
    return Number.isNaN(fromNum.getTime()) ? null : fromNum.toISOString().slice(0, 10);
  }
  const raw = String(value).trim();
  const iso = raw.match(/^(20\d{2})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = raw.match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{2,4})/);
  if (dmy) {
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    const month = Number(dmy[2]);
    const day = Number(dmy[1]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

export function formatDate(value: string | Date | null | undefined) {
  const iso = isoDate(value);
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}. ${m}. ${y}`;
}

export function kindLabel(kind: string) {
  switch (kind) {
    case "issued":
      return "Příjem";
    case "received":
      return "Nákup";
    case "receipt":
      return "Paragon";
    case "credit":
      return "Dobropis";
    default:
      return "Ostatní";
  }
}

export function sourceLabel(source: string) {
  switch (source) {
    case "camera":
      return "Foto";
    case "idoklad":
      return "iDoklad";
    default:
      return "Nahrání";
  }
}

export function num(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isNaN(n) ? 0 : n;
}
